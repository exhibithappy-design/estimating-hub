CREATE OR REPLACE FUNCTION public.hub_delete_restore(_request json) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE p public.projects; w public.workbooks; ds text:=coalesce(_request->>'dataset','live'); op text:=_request->>'action'; target text:=_request->>'id'; batch text; stamp timestamptz:=now(); hist jsonb; info jsonb; ws json; latest json; all_job boolean; total integer; records json; ids json; room_warnings json;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'estimator')) THEN RAISE EXCEPTION 'Only admins and estimators may manage versions'; END IF;
 IF ds<>'live' THEN RAISE EXCEPTION 'Sample data is read only'; END IF;
 IF op='recent' THEN
  SELECT coalesce(json_agg(x ORDER BY x.deleted_at DESC),'[]') INTO records FROM (
   SELECT p.id,'project' AS kind,p.job_no,p.client,p.show,p.deleted_at,coalesce(pp.name,'Not recorded') AS deleted_by,p.deleted_data, greatest(0,ceil(extract(epoch FROM (p.deleted_at+interval '30 days'-now()))/86400)) AS days_left FROM public.projects p LEFT JOIN public.profiles pp ON pp.user_id=p.deleted_by WHERE p.dataset=ds AND p.deleted_at>now()-interval '30 days'
   UNION ALL
   SELECT w.id,'version',p.job_no,p.client,p.show,w.deleted_at,coalesce(pp.name,'Not recorded'),w.deleted_data,greatest(0,ceil(extract(epoch FROM (w.deleted_at+interval '30 days'-now()))/86400)) FROM public.workbooks w JOIN public.projects p ON p.dataset=w.dataset AND p.id=w.project_id LEFT JOIN public.profiles pp ON pp.user_id=w.deleted_by WHERE w.dataset=ds AND w.deleted_at>now()-interval '30 days' AND p.deleted_at IS NULL
  ) x; RETURN json_build_object('items',records);
 END IF;
 IF op IN ('deleteVersion','versionInfo','editVersion','render') THEN
  SELECT * INTO w FROM public.workbooks WHERE dataset=ds AND id=target AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That version is not available'; END IF; target:=w.project_id;
 END IF;
 IF op='restore' THEN
  IF _request->>'kind'='version' THEN SELECT * INTO w FROM public.workbooks WHERE dataset=ds AND id=target FOR UPDATE; IF NOT FOUND OR w.deleted_at IS NULL THEN RAISE EXCEPTION 'That deleted version is not available'; END IF; target:=w.project_id; batch:=w.deleted_data->>'batch'; stamp:=w.deleted_at;
  ELSE SELECT deleted_data->>'batch',deleted_at INTO batch,stamp FROM public.projects WHERE dataset=ds AND id=target AND deleted_at IS NOT NULL; IF NOT FOUND THEN RAISE EXCEPTION 'That deleted job is not available'; END IF; END IF;
  IF stamp<=now()-interval '30 days' THEN RAISE EXCEPTION 'The 30-day restore window has ended'; END IF;
 END IF;
 SELECT * INTO p FROM public.projects WHERE dataset=ds AND id=target FOR UPDATE;
 IF NOT FOUND OR (op<>'restore' AND p.deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'That project is not available'; END IF;
 SELECT count(*) INTO total FROM public.workbooks WHERE dataset=ds AND project_id=p.id AND deleted_at IS NULL;
 SELECT doc INTO latest FROM public.workbooks WHERE dataset=ds AND project_id=p.id AND deleted_at IS NULL ORDER BY vno DESC,id DESC LIMIT 1;
 SELECT coalesce(json_agg(json_build_object('name',coalesce(head->>'client',p.client)||' · '||coalesce(head->>'jobno',p.job_no),'published_at',body->'pub'->>'at')),'[]') INTO room_warnings FROM public.rooms WHERE dataset=ds AND project_id=p.id AND NOT offline AND (op NOT IN ('deleteVersion','versionInfo') OR body->'pub'->>'wbId'=w.id);
 info:=jsonb_build_object('project',p.doc,'version',w.doc,'versions',total,'rooms',room_warnings,'linked_projects',(SELECT coalesce(json_agg(doc->>'jobno'),'[]') FROM public.projects WHERE dataset=ds AND deleted_at IS NULL AND doc->'basedOn'->>'project'=p.id));
 IF op IN ('versionInfo','jobInfo') THEN RETURN info::json; END IF;
 PERFORM set_config('eh.hub_internal','yes',true);
 IF op='render' THEN
  IF w.doc->>'past' IS NULL THEN RAISE EXCEPTION 'This render editor is for past jobs'; END IF;
  IF json_typeof(_request->'img') NOT IN ('object','null') THEN RAISE EXCEPTION 'Invalid render'; END IF;
  IF json_typeof(_request->'img')='object' AND (coalesce(_request->'img'->>'kind','')<>'upload' OR coalesce(_request->'img'->>'data','')!~ '^https://' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='renders' AND name=_request->'img'->>'path' AND name LIKE auth.uid()::text||'/'||w.id||'/%')) THEN RAISE EXCEPTION 'Render must be an uploaded image'; END IF;
  UPDATE public.workbooks SET doc=jsonb_set(doc::jsonb,'{img}',coalesce(_request->'img','null'::json)::jsonb)::json WHERE dataset=ds AND id=w.id;
 ELSIF op='editVersion' THEN
  IF w.doc->>'past' IS NOT NULL THEN RAISE EXCEPTION 'Use Edit past job details'; END IF;
  IF coalesce(_request->>'phase','') NOT IN ('Big Idea','C&C','R&A') THEN RAISE EXCEPTION 'Pick a valid phase'; END IF;
  UPDATE public.workbooks SET doc=jsonb_set(jsonb_set(doc::jsonb,'{label}',to_jsonb(left(coalesce(_request->>'label',''),200))),'{version,phase}',to_jsonb(_request->>'phase'))::json,phase=_request->>'phase' WHERE dataset=ds AND id=w.id;
 ELSIF op IN ('deleteVersion','deleteJob') THEN
  all_job:=op='deleteJob' OR (total=1 AND p.doc->>'past' IS NOT NULL);
  IF op='deleteJob' AND p.doc->>'past' IS NULL THEN RAISE EXCEPTION 'Live projects keep Close and Cancel'; END IF;
  IF op='deleteVersion' AND total<=1 AND p.doc->>'past' IS NULL THEN RAISE EXCEPTION 'A project needs at least one version'; END IF;
  IF op='deleteJob' AND nullif(_request->>'job_number','') IS DISTINCT FROM nullif(p.job_no,'') THEN RAISE EXCEPTION 'Type the job number to confirm'; END IF;
  IF op='deleteVersion' AND (json_array_length(room_warnings)>0 OR w.status='signed' OR w.doc->'past'->>'outcome'='Signed' OR all_job) AND coalesce((_request->>'understood')::boolean,false)=false THEN RAISE EXCEPTION 'Tick I understand before deleting'; END IF;
  batch:=gen_random_uuid()::text;
  info:=info||jsonb_build_object('batch',batch,'whole_job',all_job,'total',coalesce(w.doc->'issuedValues'->>'investment',latest->'issuedValues'->>'investment'),'label',coalesce(w.doc->>'label',''),'file',w.doc->'past'->>'filename');
  UPDATE public.workbooks SET deleted_at=stamp,deleted_by=auth.uid(),deleted_data=info::json WHERE dataset=ds AND project_id=p.id AND deleted_at IS NULL AND (all_job OR id=w.id);
  IF all_job THEN UPDATE public.projects SET deleted_at=stamp,deleted_by=auth.uid(),deleted_data=info::json WHERE dataset=ds AND id=p.id; END IF;
  UPDATE public.rooms SET offline=true WHERE dataset=ds AND project_id=p.id AND (all_job OR body->'pub'->>'wbId'=w.id);
 ELSIF op='restore' THEN
  UPDATE public.workbooks SET deleted_at=NULL,deleted_by=NULL,deleted_data=NULL WHERE dataset=ds AND project_id=p.id AND deleted_data->>'batch'=batch;
  UPDATE public.projects SET deleted_at=NULL,deleted_by=NULL,deleted_data=NULL WHERE dataset=ds AND id=p.id AND deleted_data->>'batch'=batch;
  -- Never restore a published snapshot: explicit publication is required.
  UPDATE public.rooms SET offline=true WHERE dataset=ds AND project_id=p.id AND (w.id IS NULL OR body->'pub'->>'wbId'=w.id);
 ELSE RAISE EXCEPTION 'Unknown version action'; END IF;
 hist:=jsonb_build_object('who',public.current_profile_name(),'when',now(),'changes',jsonb_build_array(jsonb_build_object('field',op,'from','','to',CASE WHEN op='deleteVersion' THEN 'Deleted version '||w.id WHEN op='deleteJob' THEN 'Deleted past job' WHEN op='restore' THEN 'Restored. Proposal rooms remain offline' WHEN op='render' THEN 'Render updated' ELSE 'Version details updated' END)));
 UPDATE public.projects SET doc=jsonb_set(doc::jsonb,'{history}',coalesce(doc::jsonb->'history','[]')||jsonb_build_array(hist))::json WHERE dataset=ds AND id=p.id;
 -- Remove affected publish stamps so the adapter cannot automatically republish a restored room.
 IF op IN ('deleteVersion','deleteJob','restore') THEN
  UPDATE public.projects SET doc=(CASE WHEN all_job OR (w.id IS NULL AND op='restore') THEN doc::jsonb-'pub'-'pubc' ELSE (CASE WHEN doc->'pub'->>'wbId'=w.id THEN doc::jsonb-'pub' ELSE doc::jsonb END)||CASE WHEN doc::jsonb?'pubc' THEN jsonb_build_object('pubc',coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(doc::jsonb->'pubc') WHERE value->>'wbId' IS DISTINCT FROM w.id),'{}')) ELSE '{}'::jsonb END END)::json WHERE dataset=ds AND id=p.id;
 END IF;
 INSERT INTO public.audit_log(actor,actor_name,tool,table_name,record_id,dataset,action,before,after) VALUES(auth.uid(),public.current_profile_name(),'Version management',CASE WHEN op='deleteJob' THEN 'projects' ELSE 'workbooks' END,coalesce(w.id,p.id),ds,op,p.doc,info::json);
 PERFORM set_config('eh.hub_internal','',true);
 SELECT coalesce(json_agg(doc),'[]') INTO ws FROM public.workbooks WHERE dataset=ds AND project_id=p.id AND deleted_at IS NULL;
 SELECT CASE WHEN deleted_at IS NULL THEN doc ELSE NULL END INTO records FROM public.projects WHERE dataset=ds AND id=p.id;
 SELECT coalesce(json_agg(id),'[]') INTO ids FROM public.workbooks WHERE dataset=ds AND project_id=p.id AND deleted_at IS NOT NULL;
 RETURN json_build_object('records',CASE WHEN records IS NULL THEN '[]'::json ELSE json_build_array(json_build_object('project',records,'workbooks',ws)) END,'deleted_project',CASE WHEN records IS NULL THEN p.id END,'deleted_versions',ids);
END $$;
-- IDs only: live-update listeners can distinguish a tombstone from a failed fetch.
CREATE FUNCTION public.hub_deleted_ids(_dataset text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT public.is_staff() THEN RAISE EXCEPTION 'Sign in first'; END IF; RETURN json_build_object('projects',(SELECT coalesce(json_agg(id),'[]') FROM public.projects WHERE dataset=_dataset AND deleted_at IS NOT NULL),'workbooks',(SELECT coalesce(json_agg(id),'[]') FROM public.workbooks WHERE dataset=_dataset AND deleted_at IS NOT NULL)); END $$;
REVOKE ALL ON FUNCTION public.hub_deleted_ids(text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.hub_deleted_ids(text) TO authenticated;
-- Old clients must not lose a hidden version ID on an unrelated live-project save.
CREATE FUNCTION public.hub_keep_deleted_version_ids() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE missing jsonb; BEGIN
 IF NOT public.hub_internal_edit() AND old.doc->>'past' IS NULL THEN
 SELECT jsonb_agg(value) INTO missing FROM jsonb_array_elements(coalesce(old.doc::jsonb->'wbs','[]')) WHERE EXISTS(SELECT 1 FROM public.workbooks w WHERE w.dataset=old.dataset AND w.id=value#>>'{}' AND w.deleted_at IS NOT NULL) AND NOT coalesce(new.doc::jsonb->'wbs','[]') @> jsonb_build_array(value);
 IF missing IS NOT NULL THEN new.doc:=jsonb_set(new.doc::jsonb,'{wbs}',coalesce(new.doc::jsonb->'wbs','[]')||missing)::json; END IF;
 END IF; RETURN new; END $$;
CREATE TRIGGER hub_keep_deleted_version_ids BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.hub_keep_deleted_version_ids();
-- Only the scheduled service may remove an expired copy; there is no app permanent-delete action.
CREATE FUNCTION public.hub_expired_versions() RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Scheduled cleanup only'; END IF;
 RETURN (SELECT coalesce(json_agg(x),'[]') FROM (SELECT w.id,w.project_id,w.doc->'past'->>'sourcePath' AS source_path,w.doc->'img'->>'path' AS render_path FROM public.workbooks w WHERE w.dataset='live' AND w.deleted_at<=now()-interval '30 days' ORDER BY w.deleted_at,w.id LIMIT 10) x);
END $$;
CREATE FUNCTION public.hub_purge_expired_version(_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE pid text; BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Scheduled cleanup only'; END IF;
 SELECT project_id INTO pid FROM public.workbooks WHERE dataset='live' AND id=_id AND deleted_at<=now()-interval '30 days' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM set_config('eh.hub_internal','yes',true);
 DELETE FROM public.workbooks WHERE dataset='live' AND id=_id AND deleted_at<=now()-interval '30 days';
 DELETE FROM public.projects WHERE dataset='live' AND id=pid AND deleted_at<=now()-interval '30 days' AND NOT EXISTS(SELECT 1 FROM public.workbooks w WHERE w.dataset='live' AND w.project_id=pid);
 PERFORM set_config('eh.hub_internal','',true); RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.hub_expired_versions(),public.hub_purge_expired_version(text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hub_expired_versions(),public.hub_purge_expired_version(text) TO service_role;
-- Purging issued versions is still possible only from the service-owned handler above.
DO $patch$ DECLARE def text; BEGIN SELECT pg_get_functiondef('public.workbooks_lock_guard_delete()'::regprocedure) INTO def;def:=replace(def,E'BEGIN\n',E'BEGIN\n IF public.hub_internal_edit() THEN RETURN old; END IF;\n');EXECUTE def;END $patch$;
