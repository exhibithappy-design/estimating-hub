-- Optional outcomes and a narrow, audited details-only edit path. No stored job is rewritten here.
DO $patch$
DECLARE def text;
BEGIN
 SELECT pg_get_functiondef('public.apply_past_plan(json,uuid,text)'::regprocedure) INTO def;
 def:=replace(def, 'w->''past''->>''outcome'' not in (''Signed'',''Lost'',''Archived'')', 'coalesce(w->''past''->>''outcome'','''') not in ('''',''Signed'',''Lost'',''Archived'')');
 def:=replace(def, 'for pair in select value', 'perform set_config(''eh.past_import'',''yes'',true); for pair in select value');
 def:=replace(def, 'if _preview is not null then update public.mcp_changes', 'perform set_config(''eh.past_import'','''',true); if _preview is not null then update public.mcp_changes');
 -- Existing jobs keep their own details, even if a caller supplies different choices.
 def:=replace(def, 'ids:=((have.doc', 'if have.client is distinct from p->>''client'' then raise exception ''Same job number, different client''; end if; w:=jsonb_set(w::jsonb,''{past,outcome}'',to_jsonb(initcap(coalesce(have.doc->>''outcome'',''''))))::json; w:=(w::jsonb-''signedAt'')::json; if have.doc->>''outcome''=''signed'' and nullif(have.doc->''signed''->>''date'','''') is not null then w:=jsonb_set(w::jsonb,''{signedAt}'',to_jsonb(have.doc->''signed''->>''date''))::json; end if; ids:=((have.doc');
 EXECUTE def;
END $patch$;
CREATE OR REPLACE FUNCTION public.guard_past_history() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE privileged boolean; details boolean; importing boolean; reimporting boolean; a jsonb; b jsonb;
BEGIN
 IF old.doc->>'past' IS NOT NULL THEN
  IF tg_op='DELETE' THEN RAISE EXCEPTION 'Past jobs cannot be deleted'; END IF;
  privileged:=current_user=pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.update_past_job_details(json)'::regprocedure));
  details:=privileged AND current_setting('eh.past_details',true)=old.id;
  importing:=privileged AND current_setting('eh.past_import',true)='yes';
  reimporting:=importing AND current_setting('eh.past_reimport',true)=old.id AND public.is_admin();
  a:=old.doc::jsonb; b:=new.doc::jsonb;
  IF tg_table_name='projects' THEN
   IF details THEN
    IF (a-'outcome'-'signed'-'est'-'history') IS DISTINCT FROM (b-'outcome'-'signed'-'est'-'history') OR (to_jsonb(old)-'doc'-'estimator'-'updated_at'-'updated_by') IS DISTINCT FROM (to_jsonb(new)-'doc'-'estimator'-'updated_at'-'updated_by') THEN RAISE EXCEPTION 'Only past job details may change'; END IF;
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
END $$;
CREATE OR REPLACE FUNCTION public.workbooks_lock_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF old.status IN ('issued','signed') AND new.status=old.status AND (new.doc::jsonb-'time') IS DISTINCT FROM (old.doc::jsonb-'time')
 AND NOT (old.doc->>'past' IS NOT NULL AND current_user=pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.update_past_job_details(json)'::regprocedure)) AND (current_setting('eh.past_details',true)=old.project_id OR (current_setting('eh.past_reimport',true)=old.id AND public.is_admin()))) THEN RAISE EXCEPTION 'Version % is read only',old.id USING errcode='42501'; END IF;
 RETURN new;
END $$;
CREATE OR REPLACE FUNCTION public.update_past_job_details(_updates json) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u jsonb; p public.projects; w public.workbooks; d jsonb; wd jsonb; changes jsonb; changed jsonb; result jsonb:='[]'; skipped jsonb:='[]'; outcome text; est text; sd text; wid text; key text; before_value jsonb; after_value jsonb; old_date text;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'estimator')) THEN RAISE EXCEPTION 'Only admins and estimators may edit past jobs' USING errcode='42501'; END IF;
 IF _updates IS NULL OR json_typeof(_updates)<>'array' OR json_array_length(_updates) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Choose 1 to 60 jobs'; END IF;
 FOR u IN SELECT value FROM jsonb_array_elements(_updates::jsonb) ORDER BY value->>'project_id' LOOP
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(u) k WHERE k NOT IN ('project_id','outcome','signed_date','estimator')) THEN RAISE EXCEPTION 'Unknown edit field'; END IF;
  SELECT * INTO p FROM public.projects WHERE dataset='live' AND id=u->>'project_id' FOR UPDATE;
  IF NOT FOUND OR p.doc->>'past' IS NULL THEN RAISE EXCEPTION 'Only imported live past jobs use this editor'; END IF;
  d:=p.doc::jsonb; outcome:=CASE WHEN u?'outcome' THEN lower(coalesce(u->>'outcome','')) ELSE coalesce(d->>'outcome','') END;
  IF outcome NOT IN ('','signed','lost','archived') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
  IF outcome='signed' AND u?'outcome' AND p.show_open>(now() AT TIME ZONE 'America/Los_Angeles')::date THEN skipped:=skipped||jsonb_build_array(jsonb_build_object('project_id',p.id,'job_number',p.job_no,'reason','Current estimate: can''t be Signed')); CONTINUE; END IF;
  IF u?'signed_date' AND outcome='signed' AND p.show_open>(now() AT TIME ZONE 'America/Los_Angeles')::date THEN RAISE EXCEPTION 'Current estimate: can''t be Signed'; END IF;
  est:=CASE WHEN u?'estimator' THEN coalesce(nullif(u->>'estimator',''),'Estimator not recorded') ELSE p.estimator END;
  IF u?'estimator' AND est<>'Estimator not recorded' AND NOT EXISTS(SELECT 1 FROM public.profiles pp JOIN public.user_roles r ON r.user_id=pp.user_id WHERE pp.name=est AND r.role IN ('admin','estimator')) THEN RAISE EXCEPTION 'Pick a current estimator'; END IF;
  SELECT id INTO wid FROM public.workbooks WHERE dataset='live' AND project_id=p.id ORDER BY coalesce((doc->'past'->>'revision')::integer,vno) DESC,id DESC LIMIT 1;
  old_date:=coalesce(d->'signed'->>'date','');
  sd:=CASE WHEN outcome<>'signed' THEN '' WHEN u?'signed_date' THEN coalesce(u->>'signed_date','') ELSE old_date END;
  IF sd<>'' THEN IF sd !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Enter a full signed date'; END IF; PERFORM sd::date; END IF;
  d:=d||jsonb_build_object('outcome',outcome,'est',est,'signed',CASE WHEN outcome='signed' THEN jsonb_build_object('wid',coalesce(p.doc->'signed'->>'wid',wid),'date',nullif(sd,'')) ELSE 'null'::jsonb END);
  changes:='[]';
  FOR key IN SELECT unnest(ARRAY['outcome','estimator','signed_date']) LOOP
   before_value:=CASE key WHEN 'outcome' THEN to_jsonb(coalesce(p.doc->>'outcome','')) WHEN 'estimator' THEN to_jsonb(p.estimator) ELSE to_jsonb(old_date) END;
   after_value:=CASE key WHEN 'outcome' THEN to_jsonb(outcome) WHEN 'estimator' THEN to_jsonb(est) ELSE to_jsonb(sd) END;
   IF before_value IS DISTINCT FROM after_value THEN changes:=changes||jsonb_build_array(jsonb_build_object('field',key,'from',before_value,'to',after_value)); END IF;
  END LOOP;
  changed:='[]';
  IF jsonb_array_length(changes)>0 THEN
   d:=jsonb_set(d,'{history}',coalesce(d->'history','[]')||jsonb_build_array(jsonb_build_object('who',public.current_profile_name(),'when',now(),'changes',changes)));
   PERFORM set_config('eh.past_details',p.id,true);
   UPDATE public.projects SET doc=d::json,estimator=est WHERE dataset='live' AND id=p.id;
   FOR w IN SELECT * FROM public.workbooks WHERE dataset='live' AND project_id=p.id ORDER BY id FOR UPDATE LOOP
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
  ELSE SELECT coalesce(jsonb_agg(doc),'[]') INTO changed FROM public.workbooks WHERE dataset='live' AND project_id=p.id; END IF;
  result:=result||jsonb_build_array(jsonb_build_object('project',d,'workbooks',changed));
 END LOOP;
 RETURN json_build_object('records',result,'skipped',skipped);
END $$;
REVOKE ALL ON FUNCTION public.update_past_job_details(json) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.update_past_job_details(json) TO authenticated;
