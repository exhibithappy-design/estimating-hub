-- 1. Sample data: readable by every staff member, written by admins only (write policies unchanged).
alter policy "Staff read projects" on public.projects using ((select public.is_staff()));
alter policy "Staff read workbooks" on public.workbooks using ((select public.is_staff()));
alter policy "Staff read notifications" on public.notifications using ((select public.is_staff()));

alter policy "Staff add decks" on storage.objects
  with check (bucket_id = 'decks' and ((select public.is_admin()) or ((select public.is_staff()) and name not like 'sample/%')));
alter policy "Staff replace decks" on storage.objects
  using (bucket_id = 'decks' and ((select public.is_admin()) or ((select public.is_staff()) and name not like 'sample/%')))
  with check (bucket_id = 'decks' and ((select public.is_admin()) or ((select public.is_staff()) and name not like 'sample/%')));
alter policy "Staff remove decks" on storage.objects
  using (bucket_id = 'decks' and ((select public.is_admin()) or ((select public.is_staff()) and name not like 'sample/%')));

-- 2. Clients: a live project links to its client by name; sample projects never do.
create or replace function public.link_project_client()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _name text := nullif(btrim(new.client), '');
  _id uuid;
begin
  if new.dataset <> 'live' or _name is null then
    new.client_id := null;
    return new;
  end if;
  -- An unchanged name keeps its link, so a client renamed by the Hub sync stays linked.
  if tg_op = 'UPDATE' and new.client is not distinct from old.client
     and old.dataset = 'live' and old.client_id is not null then
    new.client_id := old.client_id;
    return new;
  end if;
  select id into _id from public.clients where name = _name;
  if _id is null then
    insert into public.clients (name, source)
    values (_name, 'estimating')
    on conflict (name) do update set name = excluded.name
    returning id into _id;
  end if;
  new.client_id := _id;
  return new;
end;
$$;
revoke execute on function public.link_project_client() from public, anon, authenticated;

create trigger projects_link_client
  before insert or update on public.projects
  for each row execute function public.link_project_client();

create trigger clients_stamp_time
  before update on public.clients
  for each row execute function public.stamp_time();

-- The later sync from the Client Solutions Hub: match by its client ID, else adopt the
-- record of the same name that has no Hub ID yet, else add.
create or replace function public.upsert_hub_client(_hub_client_id text, _name text, _doc json default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _id uuid;
  _clean text := nullif(btrim(_name), '');
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    raise exception 'Only an admin or the sync may change Hub clients' using errcode = '42501';
  end if;
  if nullif(btrim(_hub_client_id), '') is null or _clean is null then
    raise exception 'A Hub client ID and a name are required' using errcode = '22023';
  end if;
  select id into _id from public.clients where hub_client_id = _hub_client_id;
  if _id is null then
    select id into _id from public.clients where name = _clean and hub_client_id is null;
  end if;
  if _id is null then
    insert into public.clients (name, hub_client_id, source, synced_at, doc)
    values (_clean, _hub_client_id, 'client-solutions-hub', now(), _doc)
    returning id into _id;
  else
    update public.clients
       set name = _clean, hub_client_id = _hub_client_id, source = 'client-solutions-hub',
           synced_at = now(), doc = coalesce(_doc, doc)
     where id = _id;
  end if;
  return _id;
end;
$$;
revoke execute on function public.upsert_hub_client(text, text, json) from public, anon;
grant execute on function public.upsert_hub_client(text, text, json) to authenticated, service_role;

-- 3. Profile photos: each person's own file, <user id>/avatar.jpg in the avatars bucket.
create policy "Staff read avatars" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select public.is_staff()));
create policy "Own avatar add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (select public.is_staff())
    and name = (select auth.uid())::text || '/avatar.jpg');
create policy "Own avatar replace" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (select public.is_staff())
    and name = (select auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and (select public.is_staff())
    and name = (select auth.uid())::text || '/avatar.jpg');
create policy "Own avatar remove" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (select public.is_staff())
    and name = (select auth.uid())::text || '/avatar.jpg');

-- Only admins may change a profile; this changes the photo path of one's own, nothing else.
create or replace function public.set_my_avatar_path(_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if _path is not null and _path <> auth.uid()::text || '/avatar.jpg' then
    raise exception 'Not your photo' using errcode = '42501';
  end if;
  update public.profiles set avatar_path = _path where user_id = auth.uid();
end;
$$;
revoke execute on function public.set_my_avatar_path(text) from public, anon;
grant execute on function public.set_my_avatar_path(text) to authenticated, service_role;

-- 4. Time spent viewing a version that is someone else's to change.
create table public.view_time (
  dataset text not null check (dataset in ('sample', 'live')),
  workbook_id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entries json not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (dataset, workbook_id, user_id),
  foreign key (dataset, workbook_id) references public.workbooks (dataset, id) on delete cascade
);
create index view_time_user_idx on public.view_time (user_id);

grant select, insert, update, delete on public.view_time to authenticated;
grant all on public.view_time to service_role;
alter table public.view_time enable row level security;

create policy "Staff read view time" on public.view_time for select to authenticated
  using ((select public.is_staff()));
create policy "Own view time add" on public.view_time for insert to authenticated
  with check (user_id = (select auth.uid()) and dataset = 'live' and (select public.is_staff()));
create policy "Own view time change" on public.view_time for update to authenticated
  using (user_id = (select auth.uid()) and dataset = 'live' and (select public.is_staff()))
  with check (user_id = (select auth.uid()) and dataset = 'live' and (select public.is_staff()));
create policy "Own view time remove" on public.view_time for delete to authenticated
  using (user_id = (select auth.uid()) and dataset = 'live' and (select public.is_staff()));

create trigger view_time_stamp_time
  before insert or update on public.view_time
  for each row execute function public.stamp_time();
