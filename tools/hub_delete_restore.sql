-- Keep original documents and frozen cards intact during the 30-day restore window.
ALTER TABLE public.projects ADD COLUMN deleted_at timestamptz, ADD COLUMN deleted_by uuid, ADD COLUMN deleted_data json;
ALTER TABLE public.workbooks ADD COLUMN deleted_at timestamptz, ADD COLUMN deleted_by uuid, ADD COLUMN deleted_data json;
ALTER TABLE public.rooms ADD COLUMN offline boolean NOT NULL DEFAULT false;
CREATE INDEX projects_deleted_idx ON public.projects(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX workbooks_deleted_idx ON public.workbooks(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE POLICY "Deleted projects are hidden" ON public.projects AS RESTRICTIVE FOR ALL TO authenticated USING (deleted_at IS NULL) WITH CHECK (deleted_at IS NULL);
CREATE POLICY "Deleted versions are hidden" ON public.workbooks AS RESTRICTIVE FOR ALL TO authenticated USING (deleted_at IS NULL AND EXISTS(SELECT 1 FROM public.projects p WHERE p.dataset=workbooks.dataset AND p.id=workbooks.project_id AND p.deleted_at IS NULL)) WITH CHECK (deleted_at IS NULL);
-- Only these security-definer handlers may bypass the legacy immutable-document guards.
CREATE FUNCTION public.hub_delete_restore(_request json) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
  info:=info||jsonb_build_object('batch',batch,'whole_job',all_job,'total',coalesce(w.doc->'issuedValues'->>'total',latest->'issuedValues'->>'total'),'label',coalesce(w.doc->>'label',''),'file',w.doc->'past'->>'filename');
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
CREATE FUNCTION public.hub_internal_edit() RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT current_setting('eh.hub_internal',true)='yes' AND current_user=pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.hub_delete_restore(json)'::regprocedure))
$$;
-- Resolve the reference above when the handler exists below (SQL bodies resolve on execution).
REVOKE ALL ON FUNCTION public.hub_delete_restore(json),public.hub_internal_edit() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.hub_delete_restore(json),public.hub_internal_edit() TO authenticated;
DO $patch$ DECLARE def text; fn text; BEGIN
 FOREACH fn IN ARRAY ARRAY['guard_past_history()','workbooks_lock_guard()'] LOOP
  SELECT pg_get_functiondef(('public.'||fn)::regprocedure) INTO def;
  def:=replace(def,E'BEGIN\n',E'BEGIN\n IF public.hub_internal_edit() THEN IF TG_OP=''DELETE'' THEN RETURN old; ELSE RETURN new; END IF; END IF;\n'); EXECUTE def;
 END LOOP;
 SELECT pg_get_functiondef('public.update_past_job_details(json)'::regprocedure) INTO def;
 def:=replace(def,'IF NOT FOUND OR p.doc->>''past'' IS NULL','IF NOT FOUND OR p.deleted_at IS NOT NULL OR p.doc->>''past'' IS NULL');
 def:=replace(def,'WHERE dataset=''live'' AND project_id=p.id','WHERE dataset=''live'' AND project_id=p.id AND deleted_at IS NULL'); EXECUTE def;
 SELECT pg_get_functiondef('public.public_room(text)'::regprocedure) INTO def;
 def:=replace(def,'WHERE r.slug = _slug','WHERE NOT r.offline AND EXISTS (SELECT 1 FROM public.projects p WHERE p.dataset=r.dataset AND p.id=r.project_id AND p.deleted_at IS NULL) AND EXISTS(SELECT 1 FROM public.workbooks w WHERE w.dataset=r.dataset AND w.id=r.body->''pub''->>''wbId'' AND w.deleted_at IS NULL) AND r.slug = _slug'); EXECUTE def;
END $patch$;
-- A deliberate publish switches the room back on; unrelated confirmations cannot do so.
CREATE FUNCTION public.hub_room_republish() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF new.body::text IS DISTINCT FROM old.body::text AND NOT public.hub_internal_edit() THEN new.offline:=false; END IF; RETURN new; END $$;
CREATE TRIGGER hub_room_republish BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.hub_room_republish();
