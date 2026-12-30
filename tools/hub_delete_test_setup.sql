CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT coalesce(current_setting('test.role',true),'authenticated')$$;
ALTER TABLE public.workbooks ADD COLUMN concept text;
CREATE TABLE public.rooms(slug text,concept text,dataset text,project_id text,valid_until date,head json,body json,confirmed json,updated_at timestamptz,updated_by uuid);
CREATE FUNCTION public.current_room_address(text,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION public.public_room(_slug text) RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT json_build_object('rooms',coalesce((SELECT json_agg(r.body) FROM public.rooms r WHERE r.slug = _slug AND public.current_room_address(r.slug,r.project_id)), '[]'::json)) $$;
CREATE FUNCTION public.workbooks_lock_guard_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF old.status IN ('signed','issued') THEN RAISE EXCEPTION 'Locked'; END IF; RETURN old; END $$;
CREATE TRIGGER guard_past_project BEFORE UPDATE OR DELETE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.guard_past_history();
CREATE TRIGGER guard_past_workbook BEFORE UPDATE OR DELETE ON public.workbooks FOR EACH ROW EXECUTE FUNCTION public.guard_past_history();
CREATE TRIGGER workbooks_lock_guard BEFORE UPDATE ON public.workbooks FOR EACH ROW EXECUTE FUNCTION public.workbooks_lock_guard();
CREATE TRIGGER workbooks_lock_guard_delete BEFORE DELETE ON public.workbooks FOR EACH ROW EXECUTE FUNCTION public.workbooks_lock_guard_delete();
ALTER TABLE public.workbooks ADD FOREIGN KEY(dataset,project_id) REFERENCES public.projects(dataset,id) ON DELETE CASCADE;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY; ALTER TABLE public.workbooks ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.projects FOR SELECT TO authenticated USING(public.is_staff());
CREATE POLICY staff_read ON public.workbooks FOR SELECT TO authenticated USING(public.is_staff());
CREATE POLICY staff_update ON public.projects FOR UPDATE TO authenticated USING(public.is_staff()) WITH CHECK(public.is_staff());
CREATE POLICY staff_update ON public.workbooks FOR UPDATE TO authenticated USING(public.is_staff()) WITH CHECK(public.is_staff());
GRANT USAGE ON SCHEMA public,auth TO authenticated;GRANT SELECT,UPDATE ON public.projects,public.workbooks TO authenticated;
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000001','Test Estimator'),('00000000-0000-0000-0000-000000000002','Test Brand rep');
INSERT INTO public.user_roles VALUES ('00000000-0000-0000-0000-000000000001','estimator'),('00000000-0000-0000-0000-000000000002','team_lead');
INSERT INTO public.projects(dataset,id,job_no,client,show,estimator,status,doc) VALUES
 ('live','test-11182','11182','Test RMC','Test IMEX','Test Estimator','archived','{"id":"test-11182","jobno":"11182","client":"Test RMC","show":"Test IMEX","past":{},"outcome":"signed","signed":{"wid":"test-r5","date":"2026-08-01"},"est":"Test Estimator","wbs":["test-r5"],"history":[{"who":"Before","when":"2026-08-01","changes":[]}]}'),
 ('live','two','2','Test','Test','Test Estimator','archived','{"id":"two","jobno":"2","client":"Test","show":"Test","past":{},"wbs":["two-1","two-2"]}'),
 ('live','live-project','3','Test','Test','Test Estimator','active','{"id":"live-project","jobno":"3","client":"Test","show":"Test","wbs":["live-1","live-2"],"pub":{"wbId":"live-2"}}');
INSERT INTO public.workbooks(dataset,id,project_id,vno,status,doc) VALUES
 ('live','test-r5','test-11182',6,'issued','{"id":"test-r5","pid":"test-11182","past":{"revision":5,"outcome":"Signed","filename":"11182 R5.xlsx"},"version":{"status":"Issued","phase":"C&C"},"issuedValues":{"investment":113767.72,"subtotal":100000},"items":[{"sku":"Keep","qty":2}],"frozenCard":{"scope":"past-job"}}'),
 ('live','two-1','two',1,'issued','{"id":"two-1","pid":"two","past":{"outcome":"Archived"},"version":{"status":"Issued","phase":"C&C"},"issuedValues":{"investment":10}}'),
 ('live','two-2','two',2,'issued','{"id":"two-2","pid":"two","past":{"outcome":"Archived"},"version":{"status":"Issued","phase":"C&C"},"issuedValues":{"investment":20}}'),
 ('live','live-1','live-project',1,'draft','{"id":"live-1","pid":"live-project","version":{"phase":"C&C","status":"Draft"},"items":[{"price":10}]}'),
 ('live','live-2','live-project',2,'signed','{"id":"live-2","pid":"live-project","version":{"phase":"R&A","status":"Issued"},"signedAt":"2026-12-01","items":[{"price":20}]}');
INSERT INTO public.rooms VALUES ('test-room','', 'live','live-project','2027-12-31','{"client":"Test","jobno":"3"}','{"pub":{"wbId":"live-2","at":"2026-12-01"},"secret":"proposal"}',NULL,NULL,NULL);
INSERT INTO storage.objects VALUES('renders','00000000-0000-0000-0000-000000000001/test-r5/image.jpg');
