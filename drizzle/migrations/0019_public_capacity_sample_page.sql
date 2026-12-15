CREATE TABLE public.capacity_sample_page (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  doc json NOT NULL,
  photos json,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.capacity_sample_page FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.capacity_sample_page TO service_role;
ALTER TABLE public.capacity_sample_page ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.capacity_sample_page IS 'The public capacity page made from the sample set. Written and read by the server only; visitors get it through public_capacity_sample().';

CREATE FUNCTION public.public_capacity_sample() RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT json_build_object('doc', c.doc, 'photos', c.photos, 'updated_at', c.updated_at)
  FROM public.settings s
  JOIN public.capacity_sample_page c ON true
  WHERE s.key = 'TCFG' AND s.dataset = 'live'
    AND coalesce(s.doc::jsonb #>> '{cap,on}', 'false') = 'true'
$function$;
REVOKE ALL ON FUNCTION public.public_capacity_sample() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_capacity_sample() TO anon, authenticated, service_role;

create or replace function public.mark_capacity_stale()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  _set text;
  _key text := 'capacity_stale';
begin
  if tg_argv[0] = 'dataset' then
    if tg_op = 'DELETE' then _set := old.dataset; else _set := new.dataset; end if;
    if _set is distinct from 'live' then _key := 'capacity_sample_stale'; end if;
  end if;
  insert into public.sync_state (key, doc, updated_at)
  values (_key, '{}'::json, clock_timestamp())
  on conflict (key) do update set updated_at = excluded.updated_at;
  return null;
end $$;
revoke all on function public.mark_capacity_stale() from public, anon, authenticated;