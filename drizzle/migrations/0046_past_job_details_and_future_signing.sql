-- Current database definitions with only the approved past-job corrections. No data rewrite.
CREATE OR REPLACE FUNCTION public.update_past_job_details(_updates json)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u jsonb; p public.projects; w public.workbooks; d jsonb; wd jsonb; changes jsonb; changed jsonb; result jsonb:='[]'; skipped jsonb:='[]'; outcome text; est text; sd text; wid text; key text; before_value jsonb; after_value jsonb; old_date text; show_name text; show_key uuid; name_check json;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'estimator')) THEN RAISE EXCEPTION 'Only admins and estimators may edit past jobs' USING errcode='42501'; END IF;
 IF _updates IS NULL OR json_typeof(_updates)<>'array' OR json_array_length(_updates) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Choose 1 to 60 jobs'; END IF;
 FOR u IN SELECT value FROM jsonb_array_elements(_updates::jsonb) ORDER BY value->>'project_id' LOOP
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(u) k WHERE k NOT IN ('project_id','outcome','signed_date','estimator','w','d','show')) THEN RAISE EXCEPTION 'Unknown edit field'; END IF;
  SELECT * INTO p FROM public.projects WHERE dataset='live' AND id=u->>'project_id' FOR UPDATE;
  IF NOT FOUND OR p.deleted_at IS NOT NULL OR p.doc->>'past' IS NULL THEN RAISE EXCEPTION 'Only imported live past jobs use this editor'; END IF;
  d:=p.doc::jsonb; outcome:=CASE WHEN u?'outcome' THEN lower(coalesce(u->>'outcome','')) ELSE coalesce(d->>'outcome','') END;
  IF outcome NOT IN ('','signed','lost','archived') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
  IF (u?'w' OR u?'d' OR u?'show') AND json_array_length(_updates)<>1 THEN RAISE EXCEPTION 'Booth size and Show can only be edited for one job'; END IF;
  IF u?'w' THEN IF coalesce(u->>'w','') !~ '^([0-9]+([.][0-9]+)?|[.][0-9]+)$' OR (u->>'w')::numeric<=0 THEN RAISE EXCEPTION 'Enter a positive booth width'; END IF; d:=d||jsonb_build_object('w',(u->>'w')::numeric); END IF;
  IF u?'d' THEN IF coalesce(u->>'d','') !~ '^([0-9]+([.][0-9]+)?|[.][0-9]+)$' OR (u->>'d')::numeric<=0 THEN RAISE EXCEPTION 'Enter a positive booth depth'; END IF; d:=d||jsonb_build_object('d',(u->>'d')::numeric); END IF;
  show_name:=p.show; show_key:=p.show_id;
  IF u?'show' THEN
   show_name:=btrim(coalesce(u->>'show',''));show_key:=NULL;
   IF show_name<>'' THEN
    name_check:=public.hub_name_check('show',show_name);
    IF name_check->>'status'='question' THEN RAISE EXCEPTION 'Check the show name before saving'; END IF;
    show_key:=public.hub_known_name('show',show_name);
    IF show_key IS NULL THEN show_key:=public.hub_answer_name('show',show_name,NULL,false); END IF;
   END IF;
   d:=d||jsonb_build_object('show',show_name,'showId',show_key);
  END IF;
  est:=CASE WHEN u?'estimator' THEN coalesce(nullif(u->>'estimator',''),'Estimator not recorded') ELSE p.estimator END;
  IF u?'estimator' AND est<>'Estimator not recorded' AND NOT EXISTS(SELECT 1 FROM public.profiles pp JOIN public.user_roles r ON r.user_id=pp.user_id WHERE pp.name=est AND r.role IN ('admin','estimator')) THEN RAISE EXCEPTION 'Pick a current estimator'; END IF;
  SELECT id INTO wid FROM public.workbooks WHERE dataset='live' AND project_id=p.id AND deleted_at IS NULL ORDER BY coalesce((doc->'past'->>'revision')::integer,vno) DESC,id DESC LIMIT 1;
  old_date:=coalesce(d->'signed'->>'date','');
  sd:=CASE WHEN outcome<>'signed' THEN '' WHEN u?'signed_date' THEN coalesce(u->>'signed_date','') ELSE old_date END;
  IF sd<>'' THEN IF sd !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Enter a full signed date'; END IF; PERFORM sd::date; END IF;
  d:=d||jsonb_build_object('outcome',outcome,'est',est,'signed',CASE WHEN outcome='signed' THEN jsonb_build_object('wid',coalesce(p.doc->'signed'->>'wid',wid),'date',nullif(sd,'')) ELSE 'null'::jsonb END);
  changes:='[]';
  FOR key IN SELECT unnest(ARRAY['outcome','estimator','signed_date','w','d','show']) LOOP
   before_value:=CASE key WHEN 'outcome' THEN to_jsonb(coalesce(p.doc->>'outcome','')) WHEN 'estimator' THEN to_jsonb(p.estimator) WHEN 'signed_date' THEN to_jsonb(old_date) ELSE p.doc::jsonb->key END;
   after_value:=CASE key WHEN 'outcome' THEN to_jsonb(outcome) WHEN 'estimator' THEN to_jsonb(est) WHEN 'signed_date' THEN to_jsonb(sd) ELSE d->key END;
   IF before_value IS DISTINCT FROM after_value THEN changes:=changes||jsonb_build_array(jsonb_build_object('field',key,'from',before_value,'to',after_value)); END IF;
  END LOOP;
  changed:='[]';
  IF jsonb_array_length(changes)>0 THEN
   d:=jsonb_set(d,'{history}',coalesce(d->'history','[]')||jsonb_build_array(jsonb_build_object('who',public.current_profile_name(),'when',now(),'changes',changes)));
   PERFORM set_config('eh.past_details',p.id,true);
   UPDATE public.projects SET doc=d::json,estimator=est,show=show_name,show_id=show_key WHERE dataset='live' AND id=p.id;
   FOR w IN SELECT * FROM public.workbooks WHERE dataset='live' AND project_id=p.id AND deleted_at IS NULL ORDER BY id FOR UPDATE LOOP
    wd:=w.doc::jsonb;
    IF u?'outcome' THEN wd:=jsonb_set(wd,'{past,outcome}',to_jsonb(initcap(outcome))); END IF;
    -- Estimator-only edits preserve every version's own date. Clear dates only when leaving Signed.
    IF outcome<>'signed' AND u?'outcome' THEN wd:=jsonb_set(wd-'signedAt','{past,signedDate}','""');
    ELSIF outcome='signed' AND u?'signed_date' THEN wd:=jsonb_set(wd-'signedAt','{past,signedDate}',to_jsonb(sd)); IF sd<>'' THEN wd:=wd||jsonb_build_object('signedAt',sd); END IF; END IF;
    IF wd IS DISTINCT FROM w.doc::jsonb THEN UPDATE public.workbooks SET doc=wd::json,status=CASE WHEN nullif(wd->>'signedAt','') IS NOT NULL THEN 'signed' ELSE 'issued' END WHERE dataset='live' AND id=w.id; END IF;
    changed:=changed||jsonb_build_array(wd);
   END LOOP;
   PERFORM set_config('eh.past_details','',true);
   INSERT INTO public.audit_log(actor,actor_name,tool,table_name,record_id,dataset,action,before,after) VALUES(auth.uid(),public.current_profile_name(),'Edit past job details','projects',p.id,'live','past_job_edited',p.doc,json_build_object('changes',changes));
  ELSE SELECT coalesce(jsonb_agg(doc),'[]') INTO changed FROM public.workbooks WHERE dataset='live' AND project_id=p.id AND deleted_at IS NULL; END IF;
  result:=result||jsonb_build_array(jsonb_build_object('project',d,'workbooks',changed));
 END LOOP;
 RETURN json_build_object('records',result,'skipped',skipped);
END $function$
;
CREATE OR REPLACE FUNCTION public.guard_past_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE privileged boolean; details boolean; importing boolean; reimporting boolean; a jsonb; b jsonb;
BEGIN
 IF public.hub_internal_edit() THEN IF TG_OP='DELETE' THEN RETURN old; ELSE RETURN new; END IF; END IF;
 IF old.doc->>'past' IS NOT NULL THEN
  IF tg_op='DELETE' THEN RAISE EXCEPTION 'Past jobs cannot be deleted'; END IF;
  privileged:=current_user=pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.update_past_job_details(json)'::regprocedure));
  details:=privileged AND current_setting('eh.past_details',true)=old.id;
  importing:=privileged AND current_setting('eh.past_import',true)='yes';
  reimporting:=importing AND current_setting('eh.past_reimport',true)=old.id AND public.is_admin();
  a:=old.doc::jsonb; b:=new.doc::jsonb;
  IF tg_table_name='projects' THEN
   IF details THEN
    IF (a-'outcome'-'signed'-'est'-'history'-'w'-'d'-'show'-'showId') IS DISTINCT FROM (b-'outcome'-'signed'-'est'-'history'-'w'-'d'-'show'-'showId') OR (to_jsonb(old)-'doc'-'estimator'-'updated_at'-'updated_by'-'show'-'show_id') IS DISTINCT FROM (to_jsonb(new)-'doc'-'estimator'-'updated_at'-'updated_by'-'show'-'show_id') THEN RAISE EXCEPTION 'Only past job details may change'; END IF;
   ELSIF importing THEN
    IF (a-'wbs'-'signed') IS DISTINCT FROM (b-'wbs'-'signed') OR NOT (b->'wbs') @> (a->'wbs') OR (to_jsonb(old)-'doc'-'updated_at'-'updated_by') IS DISTINCT FROM (to_jsonb(new)-'doc'-'updated_at'-'updated_by') THEN RAISE EXCEPTION 'Past job history is immutable'; END IF;
   ELSIF to_jsonb(old)-'updated_at'-'updated_by' IS DISTINCT FROM to_jsonb(new)-'updated_at'-'updated_by' THEN RAISE EXCEPTION 'Use Edit past job details'; END IF;
  ELSE
   details:=privileged AND current_setting('eh.past_details',true)=old.project_id;
   IF details THEN
    a:=jsonb_set(a-'signedAt','{past}',(a->'past')-'outcome'-'signedDate'); b:=jsonb_set(b-'signedAt','{past}',(b->'past')-'outcome'-'signedDate');
    IF a IS DISTINCT FROM b OR (to_jsonb(old)-'doc'-'status'-'updated_at'-'updated_by') IS DISTINCT FROM (to_jsonb(new)-'doc'-'status'-'updated_at'-'updated_by') THEN RAISE EXCEPTION 'Past job prices and lines are immutable'; END IF;
   ELSIF NOT reimporting AND ((a-'time') IS DISTINCT FROM (b-'time') OR (to_jsonb(old)-'doc'-'updated_at'-'updated_by') IS DISTINCT FROM (to_jsonb(new)-'doc'-'updated_at'-'updated_by')) THEN RAISE EXCEPTION 'Past job versions are immutable'; END IF;
  END IF;
 END IF;
 RETURN new;
END $function$
;
CREATE OR REPLACE FUNCTION public.apply_past_plan(_plan json, _preview uuid DEFAULT NULL::uuid, _hash text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 perform set_config('eh.past_import','yes',true); for pair in select value from json_array_elements(plan->'records') loop
  p:=pair->'project';w:=pair->'workbook';
  if _preview is not null and plan->>'operation'='import' then
   select jsonb_set(w::jsonb,'{past,sourcePath}',to_jsonb(v->'workbook'->'past'->>'sourcePath'))::json into w from json_array_elements(_plan->'records') v where v->'workbook'->>'id'=w->>'id';
  end if;
  if p->>'id' is null or w->>'id' is null or w->>'pid'<>p->>'id' or nullif(p->>'client','') is null then raise exception 'Invalid project record'; end if;
  perform pg_advisory_xact_lock(hashtext('past-job:'||(p->>'jobno')));
  if plan->>'operation'='reimport' then
   -- An admin reads the same workbook again into the version it already is. Never a new version.
   if not public.has_role(auth.uid(),'admin') then raise exception 'Only an admin can re-import a past job version' using errcode='42501'; end if;
   if p->>'past' is null or w->>'past' is null or w->'frozenCard'->>'scope'<>'past-job' or w->'version'->>'status'<>'Issued' or coalesce(w->'past'->>'outcome','') not in ('','Signed','Lost','Archived') then raise exception 'History must be locked with an explicit outcome'; end if;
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
   if p->>'past' is null or w->>'past' is null or w->'frozenCard'->>'scope'<>'past-job' or p->>'status'<>'archived' or w->'version'->>'status'<>'Issued' or coalesce(w->'past'->>'outcome','') not in ('','Signed','Lost','Archived') then raise exception 'History must be locked with an explicit outcome'; end if;
   if w->'past'->>'sourcePath' not like auth.uid()::text||'/%' or not exists(select 1 from storage.objects where bucket_id='past-jobs' and name=w->'past'->>'sourcePath') then raise exception 'Private source file missing'; end if;
   select * into have from public.projects where dataset='live' and ((nullif(p->>'jobno','') is not null and job_no=p->>'jobno') or (nullif(p->>'jobno','') is null and id=p->>'id')) for update;
   if found then
    if have.doc->>'past' is null or have.id<>p->>'id' then raise exception 'Job number belongs to an existing non-past project'; end if;
    if exists(select 1 from public.workbooks where dataset='live' and project_id=have.id and doc->'past'->>'revision'=w->'past'->>'revision') then raise exception 'Already in the Hub'; end if;
    if have.client is distinct from p->>'client' then raise exception 'Same job number, different client'; end if; w:=jsonb_set(w::jsonb,'{past,outcome}',to_jsonb(initcap(coalesce(have.doc->>'outcome',''))))::json; w:=(w::jsonb-'signedAt')::json; if have.doc->>'outcome'='signed' and nullif(have.doc->'signed'->>'date','') is not null then w:=jsonb_set(w::jsonb,'{signedAt}',to_jsonb(have.doc->'signed'->>'date'))::json; end if; ids:=((have.doc->'wbs')::jsonb || jsonb_build_array(w->>'id'))::json;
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
 perform set_config('eh.past_import','',true); if _preview is not null then update public.mcp_changes set applied_at=now() where id=_preview;end if;
 return json_build_object('imported',count_done,'records',plan->'records');
end $function$
;
