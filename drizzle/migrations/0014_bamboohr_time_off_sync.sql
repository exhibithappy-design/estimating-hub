CREATE TABLE public.sync_state (
  key text PRIMARY KEY,
  doc json NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sync_state TO authenticated;
GRANT ALL ON public.sync_state TO service_role;
ALTER TABLE public.sync_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read sync state" ON public.sync_state
  FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

-- Entries synced from BambooHR are changed only by the sync (service role), never from the app.
CREATE POLICY "BambooHR time off is not added in the app" ON public.time_off
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (source <> 'bamboohr' AND bamboohr_request_id IS NULL);
CREATE POLICY "BambooHR time off is not changed in the app" ON public.time_off
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (source <> 'bamboohr' AND bamboohr_request_id IS NULL)
  WITH CHECK (source <> 'bamboohr' AND bamboohr_request_id IS NULL);
CREATE POLICY "BambooHR time off is not removed in the app" ON public.time_off
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (source <> 'bamboohr' AND bamboohr_request_id IS NULL);