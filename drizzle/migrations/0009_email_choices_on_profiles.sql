ALTER TABLE public.profiles ADD COLUMN notify json NOT NULL DEFAULT '{}'::json;
COMMENT ON COLUMN public.profiles.notify IS 'The person''s choices in Settings > Notifications (the prototype''s ME.np). A key set to false is off; anything else is on.';

CREATE OR REPLACE FUNCTION public.set_my_notify(_notify json)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if _notify is null or json_typeof(_notify) <> 'object' or length(_notify::text) > 2000 then
    raise exception 'Not a set of choices' using errcode = '22023';
  end if;
  update public.profiles set notify = _notify where user_id = auth.uid();
end;
$function$;

REVOKE ALL ON FUNCTION public.set_my_notify(json) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_notify(json) TO authenticated;