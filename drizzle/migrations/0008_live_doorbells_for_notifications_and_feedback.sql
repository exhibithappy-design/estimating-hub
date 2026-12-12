CREATE OR REPLACE FUNCTION public.ring_hub_note()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;
begin
  for r in
    select n.dataset, json_agg(json_build_object('id', n.id)) as changed
    from new_rows n group by n.dataset
  loop
    perform realtime.send(
      jsonb_build_object('table', 'notifications', 'op', 'save', 'rows', r.changed::jsonb),
      'change', 'hub:' || r.dataset, true);
  end loop;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.ring_hub_feedback()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare changed json;
begin
  select json_agg(json_build_object('id', n.id)) into changed from new_rows n;
  if changed is not null then
    perform realtime.send(
      jsonb_build_object('table', 'feedback', 'op', 'save', 'rows', changed::jsonb),
      'change', 'hub:live', true);
  end if;
  return null;
end $function$;

REVOKE EXECUTE ON FUNCTION public.ring_hub_note() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ring_hub_feedback() FROM public, anon, authenticated;

CREATE TRIGGER notifications_ring AFTER INSERT ON public.notifications
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_hub_note();
CREATE TRIGGER feedback_ring_added AFTER INSERT ON public.feedback
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_hub_feedback();
CREATE TRIGGER feedback_ring_changed AFTER UPDATE ON public.feedback
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_hub_feedback();