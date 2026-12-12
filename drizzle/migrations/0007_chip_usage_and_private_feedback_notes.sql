CREATE TABLE public.chip_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  user_name text,
  turn_id uuid NOT NULL,
  kind text NOT NULL,
  model text NOT NULL,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chip_usage_user_created_idx ON public.chip_usage (user_id, created_at DESC);
GRANT SELECT ON public.chip_usage TO authenticated;
GRANT ALL ON public.chip_usage TO service_role;
ALTER TABLE public.chip_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read all Chip usage, others their own" ON public.chip_usage
  FOR SELECT TO authenticated
  USING ((select public.is_admin()) OR user_id = (select auth.uid()));

DROP POLICY "Staff read feedback" ON public.feedback;
CREATE POLICY "Team admins read all feedback, others their own" ON public.feedback
  FOR SELECT TO authenticated
  USING ((select public.is_team_admin()) OR ((select public.is_staff()) AND created_by = (select auth.uid())));

DROP POLICY "Staff read notifications" ON public.notifications;
CREATE POLICY "Staff read notifications, admin kinds for admins" ON public.notifications
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin())
    OR ((select public.is_staff()) AND coalesce(kind, '') NOT IN ('assistant', 'rates'))
  );