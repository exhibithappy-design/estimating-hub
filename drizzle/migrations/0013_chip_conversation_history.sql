CREATE TABLE public.chip_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  about_show text CHECK (about_show IS NULL OR char_length(about_show) <= 200),
  about_version text CHECK (about_version IS NULL OR char_length(about_version) <= 80),
  project_id text,
  workbook_id text,
  dataset text CHECK (dataset IS NULL OR dataset IN ('sample', 'live')),
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chip_conversations_user_idx ON public.chip_conversations (user_id, updated_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chip_conversations TO authenticated;
GRANT ALL ON public.chip_conversations TO service_role;
ALTER TABLE public.chip_conversations ENABLE ROW LEVEL SECURITY;

-- Private to the person who had the conversation. There is no admin policy on purpose.
CREATE POLICY chip_conversations_own ON public.chip_conversations
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_staff()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_staff()));

CREATE TABLE public.chip_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.chip_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  position integer NOT NULL CHECK (position >= 0),
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  body text NOT NULL DEFAULT '',
  steps jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(steps) = 'array'),
  changes jsonb,
  files jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(files) = 'array' AND pg_column_size(files) < 8000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, position)
);
CREATE INDEX chip_messages_user_idx ON public.chip_messages (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chip_messages TO authenticated;
GRANT ALL ON public.chip_messages TO service_role;
ALTER TABLE public.chip_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY chip_messages_own ON public.chip_messages
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_staff()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.chip_conversations c
      WHERE c.id = conversation_id AND c.user_id = (SELECT auth.uid())
    )
  );

-- A new message moves its conversation to the top of the list. Runs as the person, so the
-- conversation's own rule still decides.
CREATE FUNCTION public.chip_touch_conversation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  UPDATE public.chip_conversations SET updated_at = now() WHERE id = NEW.conversation_id;
  RETURN NEW;
END $$;
CREATE TRIGGER chip_messages_touch AFTER INSERT ON public.chip_messages
  FOR EACH ROW EXECUTE FUNCTION public.chip_touch_conversation();

-- Marks the conversation a person has open (null: none), so it follows them to another device.
CREATE FUNCTION public.set_chip_current(_id uuid) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  UPDATE public.chip_conversations
     SET is_current = COALESCE(id = _id, false)
   WHERE user_id = auth.uid() AND (is_current OR id = _id);
$$;
REVOKE EXECUTE ON FUNCTION public.set_chip_current(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chip_current(uuid) TO authenticated;