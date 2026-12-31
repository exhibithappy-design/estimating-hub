-- Run only on the dedicated throwaway database, never on Lovable Cloud.
INSERT INTO profiles VALUES('00000000-0000-0000-0000-000000000001','Test Admin'),('00000000-0000-0000-0000-000000000002','Adam Forbes');
INSERT INTO user_roles VALUES('00000000-0000-0000-0000-000000000001','admin'),('00000000-0000-0000-0000-000000000002','estimator');
INSERT INTO projects(dataset,id,job_no,client,show,estimator,status,show_open,doc,deleted_at) VALUES
('live','future','1','A','Original','Test Admin','archived','2099-01-01','{"id":"future","past":{},"outcome":"","est":"Test Admin","w":30,"d":30,"show":"Original","signed":null,"wbs":["active","deleted"]}',null),
('live','other','2','B','Original','Test Admin','archived','2099-01-01','{"id":"other","past":{},"outcome":"","est":"Test Admin","signed":null,"wbs":[]}',null),
('live','deleted-job','3','C','Original','Test Admin','archived','2099-01-01','{"id":"deleted-job","past":{},"outcome":"","est":"Test Admin","signed":null,"wbs":[]}',now());
INSERT INTO workbooks(dataset,id,project_id,vno,status,doc,deleted_at) VALUES
('live','active','future',1,'issued','{"id":"active","past":{"revision":0,"outcome":"","signedDate":""},"job":{"w":30,"d":30,"show":"Original"},"issuedValues":{"investment":203784.25},"items":[{"qty":2,"price":100}]}',null),
('live','deleted','future',9,'issued','{"id":"deleted","past":{"revision":8,"outcome":"","signedDate":""},"issuedValues":{"investment":100},"items":[{"qty":1}]}',now());
CREATE TEMP TABLE originals AS SELECT id,doc::text AS doc FROM workbooks;
SET ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
-- Future Signed works in bulk, and the latest usable workbook excludes deleted versions.
SELECT update_past_job_details('[{"project_id":"future","outcome":"Signed","signed_date":"2026-12-31"},{"project_id":"other","outcome":"Signed"}]');
DO $$ BEGIN IF (SELECT doc->>'outcome' FROM projects WHERE id='future')<>'signed' OR (SELECT doc->>'outcome' FROM projects WHERE id='other')<>'signed' OR (SELECT doc->'signed'->>'wid' FROM projects WHERE id='future')<>'active' THEN RAISE EXCEPTION 'Future Signed or deleted-version selection failed'; END IF; END $$;
-- Booth size and Show change the project only, with recorded old/new values.
SELECT update_past_job_details('[{"project_id":"future","w":10,"d":40,"show":"Completely New Exhibition"}]');
DO $$ BEGIN IF NOT (SELECT doc::jsonb @> '{"w":10,"d":40,"show":"Completely New Exhibition"}' FROM projects WHERE id='future') OR (SELECT show_id FROM projects WHERE id='future') IS NULL THEN RAISE EXCEPTION 'Project size/show correction failed'; END IF;
 IF NOT (SELECT doc::jsonb->'history' @> '[{"changes":[{"field":"w","from":30,"to":10},{"field":"d","from":30,"to":40},{"field":"show","from":"Original","to":"Completely New Exhibition"}]}]' FROM projects WHERE id='future') THEN RAISE EXCEPTION 'Size/show history missing'; END IF;
 IF (SELECT doc->'job'->>'w' FROM workbooks WHERE id='active')<>'30' OR (SELECT doc->'job'->>'show' FROM workbooks WHERE id='active')<>'Original' THEN RAISE EXCEPTION 'Locked workbook details changed'; END IF;
 END $$;
-- Atomic refusals: deleted job, bulk size/show, invalid size, unresolved show match.
DO $$ DECLARE blocked boolean; BEGIN
 blocked:=false;BEGIN PERFORM update_past_job_details('[{"project_id":"deleted-job","outcome":"Signed"}]');EXCEPTION WHEN OTHERS THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Deleted job accepted';END IF;
 blocked:=false;BEGIN PERFORM update_past_job_details('[{"project_id":"future","w":20},{"project_id":"other","w":20}]');EXCEPTION WHEN OTHERS THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Bulk size accepted';END IF;
 blocked:=false;BEGIN PERFORM update_past_job_details('[{"project_id":"future","w":0}]');EXCEPTION WHEN OTHERS THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Invalid size accepted';END IF;
 blocked:=false;BEGIN PERFORM update_past_job_details('[{"project_id":"future","show":"Completely New Exhibitions"}]');EXCEPTION WHEN OTHERS THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Unresolved show match accepted';END IF;
 blocked:=false;BEGIN UPDATE projects SET doc=jsonb_set(doc::jsonb,'{w}','90')::json WHERE id='future';EXCEPTION WHEN OTHERS THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Direct project edit accepted';END IF;
 END $$;
-- Past-only standby estimator remains valid through the protected editor.
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',false);
SELECT update_past_job_details('[{"project_id":"future","estimator":"Adam Forbes"}]');
SELECT set_config('test.uid','',false);
DO $$ DECLARE blocked boolean:=false; BEGIN BEGIN PERFORM update_past_job_details('[{"project_id":"future","outcome":"Lost"}]');EXCEPTION WHEN insufficient_privilege THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Signed-out edit accepted';END IF;END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT doc->'issuedValues'->>'investment' FROM workbooks WHERE id='active')<>'203784.25' OR (SELECT doc->'items' FROM workbooks WHERE id='active')::jsonb IS DISTINCT FROM (SELECT doc::jsonb->'items' FROM originals WHERE id='active') THEN RAISE EXCEPTION 'Issued prices or lines changed';END IF;
 IF (SELECT doc::text FROM workbooks WHERE id='deleted') IS DISTINCT FROM (SELECT doc FROM originals WHERE id='deleted') OR (SELECT doc->>'outcome' FROM projects WHERE id='deleted-job')<>'' THEN RAISE EXCEPTION 'Deleted record changed';END IF;
 END $$;
-- The actual import save also permits future Signed; the private source check remains.
INSERT INTO storage.objects VALUES('past-jobs','00000000-0000-0000-0000-000000000001/source.xlsx');
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
SELECT apply_past_plan('{"operation":"import","records":[{"project":{"id":"future-import","jobno":"100","client":"Test","show":"Future","showOpen":"2099-01-01","status":"archived","outcome":"signed","signed":null,"est":"Test Admin","past":{},"wbs":["future-w"]},"workbook":{"id":"future-w","pid":"future-import","vno":1,"version":{"phase":"C&C","status":"Issued"},"past":{"outcome":"Signed","sourcePath":"00000000-0000-0000-0000-000000000001/source.xlsx","revision":0},"frozenCard":{"scope":"past-job"},"issuedValues":{"investment":109140.44}}}]}');
DO $$ BEGIN IF (SELECT doc->>'outcome' FROM projects WHERE id='future-import')<>'signed' THEN RAISE EXCEPTION 'Future Signed import failed';END IF;END $$;
SELECT 'PASS current editor, future Signed import/edit, project-only size/show history, name checks, role gates, deleted records and immutable prices' AS result;
