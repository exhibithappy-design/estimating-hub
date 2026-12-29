-- Past versions stay immutable, except while an admin re-imports that exact version through apply_past_plan.
create or replace function public.guard_past_history() returns trigger language plpgsql set search_path=public as $$
begin
 if old.doc->>'past' is not null then
  if tg_op='DELETE' then raise exception 'Past jobs cannot be deleted'; end if;
  if tg_table_name='workbooks' and (new.doc::jsonb-'time') is distinct from (old.doc::jsonb-'time') and not (current_setting('eh.past_reimport',true)=old.id and public.is_admin()) then raise exception 'Past job versions are immutable'; end if;
  if tg_table_name='projects' and (new.doc::jsonb-'wbs'-'signed'-'outcome') is distinct from (old.doc::jsonb-'wbs'-'signed'-'outcome') then raise exception 'Past jobs cannot be changed'; end if;
  if tg_table_name='projects' and not (new.doc->'wbs')::jsonb @> (old.doc->'wbs')::jsonb then raise exception 'Past versions cannot be removed'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;return new;
end $$;
create or replace function public.workbooks_lock_guard() returns trigger language plpgsql set search_path=public as $$
begin
  if old.status in ('issued', 'signed') and new.status = old.status
     and (new.doc::jsonb - 'time') is distinct from (old.doc::jsonb - 'time')
     and not (old.doc->>'past' is not null and current_setting('eh.past_reimport',true)=old.id and public.is_admin()) then
    raise exception 'Version % is % and read only', old.id, old.status using errcode = '42501';
  end if;
  return new;
end $$;
create or replace function public.apply_past_plan(_plan json, _preview uuid default null, _hash text default null) returns json language plpgsql security definer set search_path=public as $$
declare plan json:=_plan; pair json; p json; w json; have public.projects; oldw public.workbooks; ids json; pr public.mcp_changes; count_done integer:=0; outcome text; est text; source_id text;
begin
 if not public.is_staff() or not (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'estimator')) then raise exception 'Admin or estimator required' using errcode='42501'; end if;
 if _preview is not null then
  select * into pr from public.mcp_changes where id=_preview for update;
  if pr.id is null or pr.user_id<>auth.uid() or pr.dataset<>'live' or pr.tool not in ('import_past_jobs','start_project_from_past_job') or pr.applied_at is not null or pr.created_at<now()-interval '15 minutes' or pr.args_hash<>_hash then raise exception 'Preview expired, changed or already applied'; end if;
  plan:=pr.patch;
 end if;
 if plan->>'operation' not in ('import','start','reimport') or (plan->>'operation'='reimport' and _preview is not null) or json_array_length(plan->'records') not between 1 and 25 then raise exception 'Invalid past job plan'; end if;
 perform set_config('request.headers',json_build_object('x-hub-tool',coalesce(plan->>'tool','Past job import'),'x-hub-batch',coalesce(_preview::text,plan->>'batch'))::text,true);
 for pair in select value from json_array_elements(plan->'records') loop
  p:=pair->'project';w:=pair->'workbook';
  if _preview is not null and plan->>'operation'='import' then
   select jsonb_set(w::jsonb,'{past,sourcePath}',to_jsonb(v->'workbook'->'past'->>'sourcePath'))::json into w from json_array_elements(_plan->'records') v where v->'workbook'->>'id'=w->>'id';
  end if;
  if p->>'id' is null or w->>'id' is null or w->>'pid'<>p->>'id' or nullif(p->>'client','') is null then raise exception 'Invalid project record'; end if;
  perform pg_advisory_xact_lock(hashtext('past-job:'||(p->>'jobno')));
  if plan->>'operation'='reimport' then
   -- An admin reads the same workbook again into the version it already is. Never a new version.
   if not public.has_role(auth.uid(),'admin') then raise exception 'Only an admin can re-import a past job version' using errcode='42501'; end if;
   if p->>'past' is null or w->>'past' is null or w->'frozenCard'->>'scope'<>'past-job' or w->'version'->>'status'<>'Issued' or w->'past'->>'outcome' not in ('Signed','Lost','Archived') then raise exception 'History must be locked with an explicit outcome'; end if;
   if not exists(select 1 from storage.objects where bucket_id='past-jobs' and name=w->'past'->>'sourcePath') then raise exception 'Private source file missing'; end if;
   select * into have from public.projects where dataset='live' and id=p->>'id' and job_no=p->>'jobno' for update;
   if not found or have.doc->>'past' is null then raise exception 'Past job not found'; end if;
   select * into oldw from public.workbooks where dataset='live' and id=w->>'id' and project_id=have.id and doc->'past'->>'revision'=w->'past'->>'revision' for update;
   if not found or (w->>'vno')::integer<>oldw.vno then raise exception 'That version is not in the Hub'; end if;
   perform set_config('eh.past_reimport',oldw.id,true);
   update public.workbooks set doc=w,status=case when w->>'signedAt' is not null then 'signed' else 'issued' end,rate_card_version=w->>'rcv' where dataset='live' and id=oldw.id;
   perform set_config('eh.past_reimport','',true);
   if w->'past'->>'outcome'='Signed' and ((have.doc->'signed'->>'wid') is null or have.doc->'signed'->>'wid'=oldw.id or oldw.vno > coalesce((select vno from public.workbooks where dataset='live' and id=have.doc->'signed'->>'wid'),0)) then
    update public.projects set doc=jsonb_set(have.doc::jsonb,'{signed}',jsonb_build_object('wid',oldw.id,'date',w->>'signedAt'))::json where dataset='live' and id=have.id;
   elsif w->'past'->>'outcome'<>'Signed' and have.doc->'signed'->>'wid'=oldw.id then
    update public.projects set doc=jsonb_set(have.doc::jsonb,'{signed}','null'::jsonb)::json where dataset='live' and id=have.id;
   end if;
   insert into public.audit_log(actor,actor_name,tool,table_name,record_id,dataset,action,after) values(auth.uid(),public.current_profile_name(),'Past job re-import','workbooks',oldw.id,'live','reimported',json_build_object('filename',w->'past'->>'filename','revision',w->'past'->>'revision','version',oldw.vno));
   count_done:=count_done+1; continue;
  end if;
  if plan->>'operation'='import' then
   if p->>'past' is null or w->>'past' is null or w->'frozenCard'->>'scope'<>'past-job' or p->>'status'<>'archived' or w->'version'->>'status'<>'Issued' or w->'past'->>'outcome' not in ('Signed','Lost','Archived') then raise exception 'History must be locked with an explicit outcome'; end if;
   if w->'past'->>'sourcePath' not like auth.uid()::text||'/%' or not exists(select 1 from storage.objects where bucket_id='past-jobs' and name=w->'past'->>'sourcePath') then raise exception 'Private source file missing'; end if;
   select * into have from public.projects where dataset='live' and job_no=p->>'jobno' for update;
   if found then
    if have.doc->>'past' is null or have.id<>p->>'id' then raise exception 'Job number belongs to an existing non-past project'; end if;
    if exists(select 1 from public.workbooks where dataset='live' and project_id=have.id and doc->'past'->>'revision'=w->'past'->>'revision') then raise exception 'Already in the Hub'; end if;
    ids:=((have.doc->'wbs')::jsonb || jsonb_build_array(w->>'id'))::json;
    p:=jsonb_set(have.doc::jsonb,'{wbs}',ids::jsonb)::json;
    if w->'past'->>'outcome'='Signed' and ((have.doc->'signed'->>'wid') is null or (w->>'vno')::integer > coalesce((select vno from public.workbooks where dataset='live' and id=have.doc->'signed'->>'wid'),0)) then p:=jsonb_set(p::jsonb,'{signed}',jsonb_build_object('wid',w->>'id','date',w->>'signedAt'))::json; end if;
    update public.projects set doc=p where dataset='live' and id=have.id;
   else
    insert into public.projects(dataset,id,job_no,client,show,estimator,status,show_open,due,doc) values('live',p->>'id',p->>'jobno',p->>'client',p->>'show',p->>'est','archived',nullif(p->>'showOpen','')::date,nullif(p->>'due','')::date,p);
   end if;
  else
   if w->>'rcv' is distinct from (select version from public.rate_cards where status='published' order by published_at desc,updated_at desc limit 1) then raise exception 'Published rate card changed; preview again'; end if;
   if p->>'past' is not null or w->>'past' is not null or w->>'frozenCard' is not null or p->>'status'<>'active' or w->'version'->>'status'<>'Draft' then raise exception 'New work must be a live draft'; end if;
   if nullif(p->>'jobno','') is null or nullif(p->>'show','') is null or nullif(p->>'showOpen','') is null or nullif(p->>'installStart','') is null then raise exception 'Enter new show details'; end if;
   if exists(select 1 from public.projects where dataset='live' and job_no=p->>'jobno') then raise exception 'New job number is already used'; end if;
   est:=p->>'est';if not exists(select 1 from public.profiles pp join public.user_roles r on pp.user_id=r.user_id where pp.name=est and r.role in ('admin','estimator')) then raise exception 'Pick a current estimator'; end if;
   source_id:=p->'basedOn'->>'project';
   if not exists(select 1 from public.workbooks where dataset='live' and id=p->'basedOn'->>'workbook' and project_id=source_id) then raise exception 'Source version missing'; end if;
   if _preview is not null and not exists(select 1 from public.workbooks where dataset='live' and id=p->'basedOn'->>'workbook' and updated_at=pr.base_updated_at) then raise exception 'Source changed after preview'; end if;
   insert into public.projects(dataset,id,job_no,client,show,estimator,status,show_open,due,doc) values('live',p->>'id',p->>'jobno',p->>'client',p->>'show',est,'active',(p->>'showOpen')::date,nullif(p->>'due','')::date,p);
   insert into public.notifications(id,kind,target,dataset,doc) values('past-start-'||(p->>'id'),'assigned',est,'live',json_build_object('id','past-start-'||(p->>'id'),'kind','assigned','text','Assigned '||(p->>'show')||' to '||est,'at',now(),'link',json_build_object('proj',p->>'id'),'read',false,'for',est));
   insert into public.audit_log(actor,actor_name,tool,table_name,record_id,dataset,action,after) values(auth.uid(),public.current_profile_name(),'Start from past job','projects',source_id,'live','derived',json_build_object('project',p->>'id','workbook',w->>'id'));
  end if;
  insert into public.workbooks(dataset,id,project_id,vno,phase,round,status,rate_card_version,doc) values('live',w->>'id',p->>'id',(w->>'vno')::integer,w->'version'->>'phase',1,case when w->>'signedAt' is not null then 'signed' when w->'version'->>'status'='Issued' then 'issued' else 'draft' end,w->>'rcv',w);
  count_done:=count_done+1;
 end loop;
 if _preview is not null then update public.mcp_changes set applied_at=now() where id=_preview;end if;
 return json_build_object('imported',count_done,'records',plan->'records');
end $$;
