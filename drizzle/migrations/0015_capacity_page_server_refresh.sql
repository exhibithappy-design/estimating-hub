create or replace function public.mark_capacity_stale()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  _set text;
begin
  if tg_argv[0] = 'dataset' then
    if tg_op = 'DELETE' then _set := old.dataset; else _set := new.dataset; end if;
    if _set is distinct from 'live' then return null; end if;
  end if;
  insert into public.sync_state (key, doc, updated_at)
  values ('capacity_stale', '{}'::json, clock_timestamp())
  on conflict (key) do update set updated_at = excluded.updated_at;
  return null;
end $$;
revoke all on function public.mark_capacity_stale() from public, anon, authenticated;

create trigger projects_capacity after insert or update or delete on public.projects
  for each row execute function public.mark_capacity_stale('dataset');
create trigger workbooks_capacity after insert or update or delete on public.workbooks
  for each row execute function public.mark_capacity_stale('dataset');
create trigger team_capacity after insert or update or delete on public.team
  for each row execute function public.mark_capacity_stale('dataset');
create trigger settings_capacity after insert or update or delete on public.settings
  for each row execute function public.mark_capacity_stale('dataset');
create trigger time_off_capacity after insert or update or delete on public.time_off
  for each row execute function public.mark_capacity_stale('all');
create trigger profiles_capacity after insert or update or delete on public.profiles
  for each row execute function public.mark_capacity_stale('all');

-- The published copy is written by the server only. A browser's write is skipped, not refused:
-- a tab still open on an older version must not show a save error.
create or replace function public.capacity_page_server_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then return null; end if;
  return new;
end $$;
revoke all on function public.capacity_page_server_only() from public, anon, authenticated;
create trigger capacity_page_server_only before insert or update on public.capacity_page
  for each row execute function public.capacity_page_server_only();