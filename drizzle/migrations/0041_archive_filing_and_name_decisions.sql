alter table public.clients add column combined_into uuid references public.clients(id);
create index clients_combined_into_idx on public.clients(combined_into);
create table public.shows(id uuid primary key default gen_random_uuid(),name text not null,name_key text not null unique,combined_into uuid references public.shows(id));
create index shows_combined_into_idx on public.shows(combined_into);
alter table public.projects add column show_id uuid references public.shows(id);
alter table public.projects add column filing_year integer;
create index projects_show_id_idx on public.projects(show_id);
create table public.name_aliases(kind text not null,name_key text not null,name text not null,target_id uuid not null,confirmed_by uuid,confirmed_at timestamptz not null default now(),primary key(kind,name_key));
create index name_aliases_target_idx on public.name_aliases(kind,target_id);
create table public.name_checks(id uuid primary key default gen_random_uuid(),kind text not null,a text not null,b text not null,a_id uuid,b_id uuid,status text not null default 'open',confirmed_by uuid,confirmed_at timestamptz,unique(kind,a,b));
create index name_checks_open_idx on public.name_checks(status,kind,id);
create table public.name_combinations(id uuid primary key default gen_random_uuid(),kind text not null,from_id uuid not null,to_id uuid not null,moved json not null,alias_before json,actor uuid not null,created_at timestamptz not null default now(),undone_at timestamptz);
grant select on public.shows,public.name_aliases,public.name_checks,public.name_combinations to authenticated;
grant all on public.shows,public.name_aliases,public.name_checks,public.name_combinations to service_role;
alter table public.shows enable row level security;alter table public.name_aliases enable row level security;alter table public.name_checks enable row level security;alter table public.name_combinations enable row level security;
create policy staff_read_shows on public.shows for select to authenticated using ((select public.is_staff()));
create policy staff_read_name_aliases on public.name_aliases for select to authenticated using ((select public.is_staff()));
create policy staff_read_name_checks on public.name_checks for select to authenticated using ((select public.is_staff()));
create policy staff_read_combinations on public.name_combinations for select to authenticated using ((select public.is_staff()));
create function public.hub_name_key(n text) returns text language sql immutable set search_path=public as $$select regexp_replace(regexp_replace(lower(coalesce(n,'')),'\m(incorporated|inc|llc|ltd|limited|corporation|corp)\M\.?','','g'),'[^a-z0-9]','','g')$$;
create function public.hub_name_distance(a text,b text) returns integer language plpgsql immutable set search_path=public as $$declare prev integer[];curr integer[];i integer;j integer;begin
 prev:=array(select generate_series(0,length(b)));for i in 1..length(a) loop curr:=array[i];for j in 1..length(b) loop curr:=array_append(curr,least(curr[j]+1,prev[j+1]+1,prev[j]+case when substr(a,i,1)=substr(b,j,1) then 0 else 1 end));end loop;prev:=curr;end loop;return prev[length(b)+1];end$$;
create function public.hub_close_name(a text,b text,k text) returns boolean language sql immutable set search_path=public as $$select public.hub_name_key(a)<>public.hub_name_key(b) and public.hub_name_key(a)<>'' and public.hub_name_key(b)<>'' and not(k='show' and ((a~*'\mwest\M' and b~*'\meast\M') or (a~*'\meast\M' and b~*'\mwest\M'))) and (position(public.hub_name_key(a) in public.hub_name_key(b))>0 or position(public.hub_name_key(b) in public.hub_name_key(a))>0 or public.hub_name_distance(public.hub_name_key(a),public.hub_name_key(b))<=2 or public.hub_name_key(a)=regexp_replace(lower(b),'(\m[a-z])[a-z]*|[^a-z]','\1','g') or public.hub_name_key(b)=regexp_replace(lower(a),'(\m[a-z])[a-z]*|[^a-z]','\1','g'))$$;
create function public.hub_canonical(k text,i uuid) returns uuid language plpgsql stable security definer set search_path=public as $$declare n uuid;seen uuid[]:=array[]::uuid[];begin
 loop if i is null or i=any(seen) then return i;end if;seen:=array_append(seen,i);if k='client' then select combined_into into n from public.clients where id=i;else select combined_into into n from public.shows where id=i;end if;if n is null then return i;end if;i:=n;end loop;end$$;
create function public.hub_known_name(k text,n text) returns uuid language plpgsql stable security definer set search_path=public as $$declare i uuid;begin
 select target_id into i from public.name_aliases where kind=k and name_key=public.hub_name_key(n);
 if i is null then if k='client' then select id into i from public.clients where public.hub_name_key(name)=public.hub_name_key(n) order by combined_into nulls first,id limit 1;else select id into i from public.shows where name_key=public.hub_name_key(n) limit 1;end if;end if;
 if i is null and k='show' and n~'\m(19|20)[0-9]{2}\M' then select target_id into i from public.name_aliases where kind=k and name_key=public.hub_name_key(regexp_replace(n,'\m(19|20)[0-9]{2}\M','','g'));end if;
 return public.hub_canonical(k,i);end$$;
-- Initial roster scan is run once here, never during page draws.
insert into public.shows(name,name_key) select distinct regexp_replace(btrim(show),'\s+',' ','g'),public.hub_name_key(show) from public.projects where dataset='live' and nullif(btrim(show),'') is not null on conflict(name_key) do nothing;
insert into public.name_checks(kind,a,b,a_id,b_id) select 'client',a.name,b.name,a.id,b.id from public.clients a join public.clients b on a.id<b.id where public.hub_close_name(a.name,b.name,'client') on conflict do nothing;
insert into public.name_checks(kind,a,b,a_id,b_id) select 'show',a.name,b.name,a.id,b.id from public.shows a join public.shows b on a.id<b.id where public.hub_close_name(a.name,b.name,'show') on conflict do nothing;
create function public.hub_name_check(k text,n text) returns json language plpgsql security definer set search_path=public as $$declare i uuid;r record;c json;begin
 if not public.is_staff() then raise exception 'Sign in as staff';end if;if k not in ('client','show') then raise exception 'Invalid name kind';end if;i:=public.hub_known_name(k,n);if i is not null then return json_build_object('id',i,'status','matched');end if;
 for r in select id,name from public.clients where k='client' and combined_into is null union all select id,name from public.shows where k='show' and combined_into is null loop
 if public.hub_close_name(n,r.name,k) then insert into public.name_checks(kind,a,b,b_id) values(k,n,r.name,r.id) on conflict(kind,a,b) do nothing;end if;end loop;
 select coalesce(json_agg(json_build_object('check_id',id,'id',b_id,'name',b)),'[]'::json) into c from public.name_checks where kind=k and a=n and status='open';
 return json_build_object('status',case when json_array_length(c)>0 then 'question' else 'new' end,'candidates',c);end$$;
create function public.hub_answer_name(k text,n text,target uuid default null,separate boolean default false) returns uuid language plpgsql security definer set search_path=public as $$declare i uuid;nm text;begin
 if not(public.is_admin() or public.has_role(auth.uid(),'estimator')) then raise exception 'Only estimators and admins can answer names';end if;
 if k not in ('client','show') or nullif(btrim(n),'') is null then raise exception 'A name is required';end if;
 perform pg_advisory_xact_lock(hashtextextended(k||':'||public.hub_name_key(n),0));i:=public.hub_known_name(k,n);if i is not null and target is null and not separate then return i;end if;
 if target is not null and not separate then i:=public.hub_canonical(k,target);if k='client' then select name into nm from clients where id=i;else select name into nm from shows where id=i;end if;if nm is null then raise exception 'Name not found';end if;
 else if k='client' then insert into public.clients(name,source) values(btrim(n),'estimating') on conflict(name) do update set name=excluded.name returning id into i;else insert into public.shows(name,name_key) values(btrim(regexp_replace(n,'\m(19|20)[0-9]{2}\M','','g')),public.hub_name_key(n)) on conflict(name_key) do update set name=excluded.name returning id into i;end if;end if;
 insert into public.name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(n),n,i,auth.uid()) on conflict(kind,name_key) do nothing;
 if k='show' and not separate and n~'\m(19|20)[0-9]{2}\M' then insert into public.name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(regexp_replace(n,'\m(19|20)[0-9]{2}\M','','g')),n,i,auth.uid()) on conflict do nothing;end if;
 update public.name_checks set status=case when separate then 'distinct' else 'same' end,confirmed_by=auth.uid(),confirmed_at=now() where kind=k and a=n and status='open';
 insert into public.audit_log(actor,actor_name,tool,table_name,record_id,action,after) values(auth.uid(),public.current_profile_name(),'Name check','name_aliases',i::text,'name_answer',json_build_object('kind',k,'name',n,'target',i,'separate',separate));return i;end$$;
create or replace function public.link_project_client() returns trigger language plpgsql security definer set search_path=public as $$declare i uuid;begin
 if new.dataset<>'live' then new.client_id:=null;return new;end if;
 if public.hub_internal_edit() and new.client_id is not null then new.client_id:=public.hub_canonical('client',new.client_id);return new;end if;
 if tg_op='UPDATE' and new.client is not distinct from old.client then new.client_id:=public.hub_canonical('client',old.client_id);return new;end if;
 i:=public.hub_known_name('client',new.client);new.client_id:=i;return new;end$$;
create or replace function public.upsert_hub_client(_hub_client_id text,_name text,_doc json default null) returns uuid language plpgsql security definer set search_path=public as $$declare i uuid;begin
 if coalesce(auth.role(),'')<>'service_role' and not public.is_admin() then raise exception 'Only an admin or the sync may change Hub clients';end if;
 select public.hub_canonical('client',id) into i from clients where hub_client_id=_hub_client_id;
 i:=coalesce(i,public.hub_known_name('client',_name));if i is null then raise exception 'Name check required before creating this client';end if;
 update public.clients set hub_client_id=coalesce(hub_client_id,_hub_client_id),source='client-solutions-hub',synced_at=now(),doc=coalesce(_doc,doc) where id=i;return i;end$$;
create function public.hub_combine_names(k text,from_id uuid,to_id uuid) returns uuid language plpgsql security definer set search_path=public as $$declare batch uuid:=gen_random_uuid();m json;oldname text;col text;begin
 if not public.is_admin() then raise exception 'Only admins can combine';end if;if k not in('client','show') or from_id=to_id then raise exception 'Pick two different names';end if;
 to_id:=public.hub_canonical(k,to_id);if from_id=to_id then raise exception 'Already combined';end if;
 if k='client' then select name into oldname from clients where id=from_id;col:='client_id';else select name into oldname from shows where id=from_id;col:='show_id';end if;if oldname is null then raise exception 'Name not found';end if;
 perform set_config('eh.hub_internal','yes',true);
 execute format('select coalesce(json_agg(json_build_object(''dataset'',dataset,''id'',id,''from'',%I,''at'',updated_at)),''[]''::json) from projects where %I=$1',col,col) into m using from_id;
 execute format('update projects set %I=$1 where %I=$2',col,col) using to_id,from_id;
 if k='client' then update clients set combined_into=to_id where id=from_id;else update shows set combined_into=to_id where id=from_id;end if;
 insert into name_combinations(id,kind,from_id,to_id,moved,actor) values(batch,k,from_id,to_id,m,auth.uid());
 insert into name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(oldname),oldname,to_id,auth.uid()) on conflict(kind,name_key) do update set target_id=excluded.target_id,confirmed_by=excluded.confirmed_by,confirmed_at=now();
 update name_checks set status='same',confirmed_by=auth.uid(),confirmed_at=now() where kind=k and ((a_id=from_id and b_id=to_id) or (b_id=from_id and a_id=to_id));
 insert into audit_log(actor,actor_name,tool,table_name,record_id,action,after,batch_id) values(auth.uid(),public.current_profile_name(),'Combine names','name_combinations',batch::text,'combine',json_build_object('kind',k,'from',from_id,'to',to_id,'moved',m),batch::text);
 return batch;end$$;
create function public.hub_undo_names(batch uuid) returns integer language plpgsql security definer set search_path=public as $$declare c name_combinations;r json;n integer:=0;col text;begin
 if not public.is_admin() then raise exception 'Only admins can undo';end if;select * into c from name_combinations where id=batch for update;if c.id is null or c.undone_at is not null then raise exception 'Combination not available';end if;
 perform set_config('eh.hub_internal','yes',true);col:=case when c.kind='client' then 'client_id' else 'show_id' end;
 if c.kind='client' then update clients set combined_into=null where id=c.from_id;else update shows set combined_into=null where id=c.from_id;end if;
 for r in select * from json_array_elements(c.moved) loop execute format('update projects set %I=$1 where dataset=$2 and id=$3 and %I=$4',col,col) using c.from_id,r->>'dataset',r->>'id',c.to_id;get diagnostics n=row_count;end loop;
 update name_aliases set target_id=c.from_id,confirmed_by=auth.uid(),confirmed_at=now() where kind=c.kind and target_id=c.to_id and name_key=(select public.hub_name_key(name) from clients where id=c.from_id union all select public.hub_name_key(name) from shows where id=c.from_id limit 1);
 update name_combinations set undone_at=now() where id=batch;
 insert into audit_log(actor,actor_name,tool,table_name,record_id,action,batch_id) values(auth.uid(),public.current_profile_name(),'Undo names','name_combinations',batch::text,'undo_combine',batch::text);return n;end$$;
-- Backfill filing links only; do not touch doc, prices, lines, or original files.
select set_config('eh.hub_internal','yes',true);
update public.projects set show_id=public.hub_known_name('show',show) where dataset='live';
update public.projects p set filing_year=nullif(s.past_summary->>'year','')::integer from public.past_workbook_summaries s where p.dataset=s.dataset and p.id=s.project_id and s.vno=(select max(t.vno) from public.past_workbook_summaries t where t.dataset=s.dataset and t.project_id=s.project_id);
revoke all on function public.hub_canonical(text,uuid),public.hub_known_name(text,text),public.hub_name_check(text,text),public.hub_answer_name(text,text,uuid,boolean),public.hub_combine_names(text,uuid,uuid),public.hub_undo_names(uuid) from public,anon;
grant execute on function public.hub_canonical(text,uuid),public.hub_known_name(text,text),public.hub_name_check(text,text),public.hub_answer_name(text,text,uuid,boolean),public.hub_combine_names(text,uuid,uuid),public.hub_undo_names(uuid) to authenticated,service_role;
