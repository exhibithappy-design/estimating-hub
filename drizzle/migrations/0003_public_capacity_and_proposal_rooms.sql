-- Public capacity page: one saved copy of what the prototype's public view shows.
CREATE TABLE public.capacity_page (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  doc json NOT NULL,
  photos json,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.capacity_page TO authenticated;
GRANT ALL ON public.capacity_page TO service_role;
ALTER TABLE public.capacity_page ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read the capacity page" ON public.capacity_page FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Staff add the capacity page" ON public.capacity_page FOR INSERT TO authenticated WITH CHECK (public.is_staff());
CREATE POLICY "Staff refresh the capacity page" ON public.capacity_page FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE TRIGGER capacity_page_stamp BEFORE INSERT OR UPDATE ON public.capacity_page FOR EACH ROW EXECUTE FUNCTION public.stamp_row();

-- Read by link token only, and only while the link is on. Names shown must match the setting.
CREATE FUNCTION public.public_capacity(_token text) RETURNS json
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT json_build_object('doc', c.doc, 'photos', c.photos, 'updated_at', c.updated_at)
  FROM public.settings s
  JOIN public.capacity_page c ON true
  WHERE s.key = 'TCFG'
    AND length(coalesce(_token, '')) >= 6
    AND (s.doc::jsonb #>> '{cap,token}') = _token
    AND coalesce(s.doc::jsonb #>> '{cap,on}', 'false') = 'true'
    AND coalesce(c.doc::jsonb ->> 'names', 'false') = coalesce(s.doc::jsonb #>> '{cap,names}', 'false')
$$;
REVOKE ALL ON FUNCTION public.public_capacity(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_capacity(text) TO anon, authenticated, service_role;

-- Published proposal rooms, frozen at publish, one row per concept ('' when there is one).
CREATE TABLE public.rooms (
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,120}$'),
  concept text NOT NULL DEFAULT '',
  dataset text NOT NULL DEFAULT 'live' CHECK (dataset = 'live'),
  project_id text NOT NULL,
  valid_until date NOT NULL,
  head json NOT NULL,
  body json NOT NULL,
  confirmed json,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (slug, concept),
  FOREIGN KEY (dataset, project_id) REFERENCES public.projects (dataset, id) ON DELETE CASCADE
);
CREATE INDEX rooms_project_idx ON public.rooms (dataset, project_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rooms TO authenticated;
GRANT ALL ON public.rooms TO service_role;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.may_publish_room(_project_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.dataset = 'live' AND p.id = _project_id AND p.estimator = public.current_profile_name()
  )
$$;
REVOKE ALL ON FUNCTION public.may_publish_room(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.may_publish_room(text) TO authenticated, service_role;

CREATE POLICY "Staff read rooms" ON public.rooms FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Admins or the estimator publish rooms" ON public.rooms FOR INSERT TO authenticated WITH CHECK (public.may_publish_room(project_id));
CREATE POLICY "Admins or the estimator update rooms" ON public.rooms FOR UPDATE TO authenticated USING (public.may_publish_room(project_id)) WITH CHECK (public.may_publish_room(project_id));
CREATE POLICY "Admins or the estimator remove rooms" ON public.rooms FOR DELETE TO authenticated USING (public.may_publish_room(project_id));
CREATE TRIGGER rooms_stamp BEFORE INSERT OR UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.stamp_row();

-- Read by address only. Past its valid-until day (Los Angeles) a room gives its title and dates, never its contents.
CREATE FUNCTION public.public_room(_slug text) RETURNS json
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (SELECT (now() AT TIME ZONE 'America/Los_Angeles')::date AS today)
  SELECT json_build_object(
    'today', (SELECT today FROM d),
    'rooms', coalesce((
      SELECT json_agg(json_build_object(
        'concept', r.concept,
        'valid_until', r.valid_until,
        'head', r.head,
        'body', CASE WHEN r.valid_until >= d.today THEN r.body END,
        'confirmed', CASE WHEN r.valid_until >= d.today THEN r.confirmed END
      ) ORDER BY r.concept)
      FROM public.rooms r, d
      WHERE r.slug = _slug
    ), '[]'::json)
  )
$$;
REVOKE ALL ON FUNCTION public.public_room(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_room(text) TO anon, authenticated, service_role;

-- The client's "confirm options" in a room that is still valid. Null undoes it.
CREATE FUNCTION public.room_confirm(_slug text, _concept text, _confirmed json) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  done integer;
BEGIN
  IF _confirmed IS NOT NULL AND (json_typeof(_confirmed) <> 'object' OR length(_confirmed::text) > 8000) THEN
    RETURN false;
  END IF;
  UPDATE public.rooms r
     SET confirmed = CASE WHEN _confirmed IS NULL THEN NULL
                          ELSE (_confirmed::jsonb || jsonb_build_object('by', 'The client'))::json END
   WHERE r.slug = _slug AND r.concept = coalesce(_concept, '')
     AND r.valid_until >= (now() AT TIME ZONE 'America/Los_Angeles')::date
     AND (r.confirmed IS NULL OR (r.confirmed::jsonb ->> 'carried') IS NULL);
  GET DIAGNOSTICS done = ROW_COUNT;
  RETURN done > 0;
END
$$;
REVOKE ALL ON FUNCTION public.room_confirm(text, text, json) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.room_confirm(text, text, json) TO anon, authenticated, service_role;

-- A design deck can be downloaded by a visitor only while a valid published room shows it.
CREATE FUNCTION public.room_deck_visible(_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.valid_until >= (now() AT TIME ZONE 'America/Los_Angeles')::date
      AND _name = 'live/' || (r.body::jsonb #>> '{pub,snap,deck,wbId}') || '.pdf'
  )
$$;
REVOKE ALL ON FUNCTION public.room_deck_visible(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.room_deck_visible(text) TO anon, authenticated, service_role;

CREATE POLICY "Room visitors read published decks" ON storage.objects FOR SELECT TO anon
  USING (bucket_id = 'decks' AND public.room_deck_visible(name));