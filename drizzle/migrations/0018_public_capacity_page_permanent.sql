CREATE FUNCTION public.public_capacity_page() RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT json_build_object('doc', c.doc, 'photos', c.photos, 'updated_at', c.updated_at)
  FROM public.settings s
  JOIN public.capacity_page c ON true
  WHERE s.key = 'TCFG' AND s.dataset = 'live'
    AND coalesce(s.doc::jsonb #>> '{cap,on}', 'false') = 'true'
    AND coalesce(c.doc::jsonb ->> 'names', 'false') = coalesce(s.doc::jsonb #>> '{cap,names}', 'false')
$function$;

REVOKE ALL ON FUNCTION public.public_capacity_page() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_capacity_page() TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.public_capacity(text) IS 'DEPRECATED: replaced by public_capacity_page(); the capacity page has one permanent address and no code.';