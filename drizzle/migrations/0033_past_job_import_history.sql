CREATE OR REPLACE FUNCTION public.past_job_imports(_project text) RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(json_agg(json_build_object('at',x.at,'by',x.by,'kind',x.kind,'workbook_id',x.record_id) ORDER BY x.at, x.record_id),'[]'::json)
 FROM (
  SELECT DISTINCT a.at, coalesce(nullif(a.actor_name,''),'') AS by, CASE WHEN a.action='insert' THEN 'import' ELSE 'reimport' END AS kind, a.record_id
  FROM public.audit_log a
  WHERE public.is_staff() AND a.dataset='live' AND a.table_name='workbooks' AND a.action IN ('insert','reimported')
   AND a.record_id IN (SELECT w.id FROM public.workbooks w JOIN public.projects p ON p.dataset=w.dataset AND p.id=w.project_id
                       WHERE w.dataset='live' AND w.project_id=_project AND p.doc->>'past' IS NOT NULL)
 ) x
$$;
REVOKE ALL ON FUNCTION public.past_job_imports(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.past_job_imports(text) TO authenticated;