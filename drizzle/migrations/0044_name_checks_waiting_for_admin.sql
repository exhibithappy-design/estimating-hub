-- "Waiting for an admin to combine" (Alex, Dec 31 2026). Additive only: one new nullable column and a replaced function.
-- No row is deleted, renamed or rewritten here; older app versions call hub_answer_name exactly as before.
alter table public.name_checks add column if not exists remembered json;
comment on column public.name_checks.remembered is 'What a Same answer remembered on a waiting pair (target and name keys), so Different clears exactly that';
create or replace function public.hub_answer_name(k text,n text,target uuid default null,separate boolean default false) returns uuid language plpgsql security definer set search_path=public as $$declare i uuid;nm text;c record;x json;prev uuid;wait boolean:=false;keys json:='[]'::json;begin
 if not(public.is_admin() or public.has_role(auth.uid(),'estimator')) then raise exception 'Only estimators and admins can answer names';end if;
 if k not in ('client','show') or nullif(btrim(n),'') is null then raise exception 'A name is required';end if;
 perform pg_advisory_xact_lock(hashtextextended(k||':'||public.hub_name_key(n),0));
 -- Different on a pair that is waiting for an admin: the remembered Same answer is cleared first, exactly as it was written.
 if separate then for c in select id,remembered from public.name_checks where kind=k and a=n and status='waiting' loop
  if not public.is_admin() then raise exception 'Only an admin can answer a pair that is waiting to be combined';end if;
  for x in select * from json_array_elements(coalesce(c.remembered->'keys','[]'::json)) loop
   if x->>'before' is null then delete from public.name_aliases where kind=k and name_key=x->>'key' and target_id=(c.remembered->>'target')::uuid;
   else update public.name_aliases set target_id=(x->>'before')::uuid,confirmed_by=auth.uid(),confirmed_at=now() where kind=k and name_key=x->>'key' and target_id=(c.remembered->>'target')::uuid;end if;
  end loop;end loop;end if;
 i:=public.hub_known_name(k,n);if i is not null and target is null and not separate then return i;end if;
 if target is not null and not separate then i:=public.hub_canonical(k,target);if k='client' then select name into nm from clients where id=i;else select name into nm from shows where id=i;end if;if nm is null then raise exception 'Name not found';end if;
  -- Both names already have saved records: the answer is remembered and the pair waits for an admin to combine it.
  wait:=exists(select 1 from public.name_checks where kind=k and a=n and a_id is not null and b_id is not null and public.hub_canonical(k,b_id)=i and status in('open','waiting'));
 else if k='client' then insert into public.clients(name,source) values(btrim(n),'estimating') on conflict(name) do update set name=excluded.name returning id into i;else insert into public.shows(name,name_key) values(btrim(regexp_replace(n,'\m(19|20)[0-9]{2}\M','','g')),public.hub_name_key(n)) on conflict(name_key) do update set name=excluded.name returning id into i;end if;end if;
 if wait then
  select target_id into prev from public.name_aliases where kind=k and name_key=public.hub_name_key(n);
  if prev is distinct from i then
   insert into public.name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(n),n,i,auth.uid()) on conflict(kind,name_key) do update set target_id=excluded.target_id,confirmed_by=excluded.confirmed_by,confirmed_at=now();
   keys:=json_build_array(json_build_object('key',public.hub_name_key(n),'before',prev));
  end if;
 else insert into public.name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(n),n,i,auth.uid()) on conflict(kind,name_key) do nothing;end if;
 if k='show' and not separate and n~'\m(19|20)[0-9]{2}\M' then insert into public.name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(regexp_replace(n,'\m(19|20)[0-9]{2}\M','','g')),n,i,auth.uid()) on conflict do nothing;
  if found and wait then keys:=(keys::jsonb||jsonb_build_array(jsonb_build_object('key',public.hub_name_key(regexp_replace(n,'\m(19|20)[0-9]{2}\M','','g')),'before',null)))::json;end if;end if;
 if wait then update public.name_checks set status='waiting',confirmed_by=auth.uid(),confirmed_at=now(),remembered=case when status='waiting' then remembered else json_build_object('target',i,'keys',keys) end
  where kind=k and a=n and a_id is not null and b_id is not null and public.hub_canonical(k,b_id)=i and status in('open','waiting');end if;
 update public.name_checks set status=case when separate then 'distinct' else 'same' end,confirmed_by=auth.uid(),confirmed_at=now() where kind=k and a=n and (status='open' or (separate and status='waiting'));
 insert into public.audit_log(actor,actor_name,tool,table_name,record_id,action,after) values(auth.uid(),public.current_profile_name(),'Name check','name_aliases',i::text,'name_answer',json_build_object('kind',k,'name',n,'target',i,'separate',separate,'waiting',wait));return i;end$$;
