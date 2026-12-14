CREATE TABLE public.user_activity (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.user_activity TO authenticated;
GRANT ALL ON public.user_activity TO service_role;

ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_activity_select_own_or_team_admin"
  ON public.user_activity FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.is_team_admin());

-- A person's own time in the app: first use, and the most recent (at most one write per five minutes).
CREATE OR REPLACE FUNCTION public.mark_seen()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.user_activity (user_id) values (auth.uid())
  on conflict (user_id) do update set last_seen_at = now()
    where public.user_activity.last_seen_at < now() - interval '5 minutes';
end;
$$;

-- Everyone with an account, with their first and latest time in the app: admins and team leads only.
CREATE OR REPLACE FUNCTION public.team_activity()
RETURNS TABLE (email text, first_seen_at timestamptz, last_seen_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  if not public.is_team_admin() then
    raise exception 'Admins and team leads only' using errcode = '42501';
  end if;
  return query
    select p.email, a.first_seen_at, a.last_seen_at
    from public.profiles p
    left join public.user_activity a on a.user_id = p.user_id;
end;
$$;

REVOKE ALL ON FUNCTION public.mark_seen() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.team_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_seen() TO authenticated;
GRANT EXECUTE ON FUNCTION public.team_activity() TO authenticated;

-- The sign-ins known to be the person's own (the others on record were set-up checks).
INSERT INTO public.user_activity (user_id, first_seen_at, last_seen_at) VALUES
  ('ddbef894-4e82-4d03-9f1d-47137a9626a6', '2026-12-13 03:07:11+00', '2026-12-13 03:07:11+00'),
  ('ca869f99-c84f-4eaf-be13-f57d8aeb363e', '2026-12-14 19:30:55+00', '2026-12-14 19:30:55+00');