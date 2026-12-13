-- Step 9: MCP write tools. A preview and, once applied, a batch are the same row.
alter table public.audit_log add column if not exists batch_id text;
create index if not exists audit_log_batch_idx on public.audit_log (batch_id) where batch_id is not null;

CREATE OR REPLACE FUNCTION public.write_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _before json;
  _after json;
  _row json;
  _headers json;
  _keys text[];
begin
  if tg_op = 'UPDATE' then
    if old.doc::text = new.doc::text
       and (to_jsonb(old) - 'doc' - 'updated_at' - 'updated_by') = (to_jsonb(new) - 'doc' - 'updated_at' - 'updated_by') then
      return null;
    end if;
  end if;
  if tg_op <> 'INSERT' then _before := to_json(old); end if;
  if tg_op <> 'DELETE' then _after := to_json(new); end if;
  _row := coalesce(_after, _before);

  -- Shows and workbooks are large and saved often: a change records only the parts of the
  -- record that changed (their values before and after, as stored), plus the row's columns.
  if tg_op = 'UPDATE' and tg_table_name in ('projects', 'workbooks') then
    select array_agg(k) into _keys from (
      select coalesce(o.key, n.key) as k
      from json_each(old.doc) o full join json_each(new.doc) n on o.key = n.key
      where o.value::text is distinct from n.value::text
    ) changed;
    _keys := coalesce(_keys, '{}');
    -- Time logged on a version is not an edit to it.
    if tg_table_name = 'workbooks' and _keys = array['time']
       and (to_jsonb(old) - 'doc' - 'updated_at' - 'updated_by') = (to_jsonb(new) - 'doc' - 'updated_at' - 'updated_by') then
      return null;
    end if;
    _before := json_build_object(
      'columns', (to_jsonb(old) - 'doc')::json,
      'doc_changed', coalesce((select json_object_agg(o.key, o.value) from json_each(old.doc) o where o.key = any(_keys)), '{}'::json),
      'doc_absent', (select coalesce(json_agg(k), '[]'::json) from unnest(_keys) k where not exists (select 1 from json_each(old.doc) o where o.key = k)));
    _after := json_build_object(
      'columns', (to_jsonb(new) - 'doc')::json,
      'doc_changed', coalesce((select json_object_agg(n.key, n.value) from json_each(new.doc) n where n.key = any(_keys)), '{}'::json),
      'doc_absent', (select coalesce(json_agg(k), '[]'::json) from unnest(_keys) k where not exists (select 1 from json_each(new.doc) n where n.key = k)));
  end if;

  begin
    _headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    _headers := null;
  end;
  insert into public.audit_log (actor, actor_name, tool, batch_id, table_name, record_id, dataset, action, before, after)
  values (
    auth.uid(),
    (select p.name from public.profiles p where p.user_id = auth.uid()),
    case when auth.uid() is null then 'system' else coalesce(_headers ->> 'x-hub-tool', 'app') end,
    nullif(_headers ->> 'x-hub-batch', ''),
    tg_table_name,
    case tg_table_name when 'settings' then _row ->> 'key' else _row ->> 'id' end,
    _row ->> 'dataset',
    lower(tg_op),
    _before,
    _after);
  return null;
end $function$;

create table public.mcp_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  actor_name text,
  dataset text not null check (dataset in ('live','sample')),
  tool text not null,
  target_table text not null check (target_table in ('workbooks','projects')),
  target_id text not null,
  args_hash text not null,
  base_updated_at timestamptz not null,
  patch json not null,
  patch_del json not null default '[]',
  undo json not null default '[]',
  report json not null default '{}',
  undoes uuid,
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
create index mcp_changes_target_idx on public.mcp_changes (dataset, target_table, target_id);
create index mcp_changes_undoes_idx on public.mcp_changes (undoes) where undoes is not null;

grant select, insert, update on public.mcp_changes to authenticated;
grant all on public.mcp_changes to service_role;
alter table public.mcp_changes enable row level security;

create policy "Staff read previews and batches" on public.mcp_changes
  for select to authenticated using ((select public.is_staff()));
create policy "Staff add their own previews" on public.mcp_changes
  for insert to authenticated with check ((select public.is_staff()) and user_id = (select auth.uid()));
create policy "People apply only their own previews" on public.mcp_changes
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- What a preview holds is fixed once made: only the applied mark may be set, once.
create or replace function public.mcp_changes_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  if old.applied_at is not null then raise exception 'This batch was already applied.'; end if;
  if (to_jsonb(new) - 'applied_at') <> (to_jsonb(old) - 'applied_at') then
    raise exception 'A preview cannot be changed.';
  end if;
  return new;
end $$;
create trigger mcp_changes_guard before update on public.mcp_changes
  for each row execute function public.mcp_changes_guard();
