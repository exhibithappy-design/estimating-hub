create table public.data_gaps (
  id uuid primary key default gen_random_uuid(),
  dataset text not null default 'live' check (dataset in ('sample','live')),
  area text not null check (area in ('inventory','letters','glossary','freight')),
  gap text not null,
  rc_table text not null check (rc_table in ('inventory','glossary','freight_lanes','letters')),
  item text not null check (char_length(item) between 1 and 200),
  item_name text check (char_length(item_name) <= 300),
  field text not null check (field in ('hrs','cost','retail','name','used','check')),
  problem text not null check (char_length(problem) between 1 and 1000),
  used_value text check (char_length(used_value) <= 300),
  job text check (char_length(job) <= 300),
  project_id text,
  workbook_id text,
  source text not null default 'person' check (source in ('person','claude')),
  reason text check (char_length(reason) <= 1000),
  reported_by uuid,
  reporter_name text not null default '',
  status text not null default 'open' check (status in ('open','accepted','rejected','duplicate')),
  decided_by uuid,
  decider_name text,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  applied json,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index data_gaps_open_idx on public.data_gaps (dataset, status, created_at desc);
create index data_gaps_reporter_idx on public.data_gaps (reported_by);

grant select, insert, update on public.data_gaps to authenticated;
grant all on public.data_gaps to service_role;
alter table public.data_gaps enable row level security;

create policy "Admins read every data gap, others their own" on public.data_gaps for select to authenticated
  using ((select public.is_admin()) or ((select public.is_staff()) and reported_by = (select auth.uid())));
create policy "Staff report data gaps" on public.data_gaps for insert to authenticated
  with check ((select public.is_staff()) and reported_by = (select auth.uid()) and status = 'open');
create policy "Admins decide data gaps" on public.data_gaps for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.data_gap_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare _name text;
begin
  _name := coalesce((select p.name from public.profiles p where p.user_id = auth.uid()), '');
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.reported_by := auth.uid(); end if;
    new.reporter_name := case when new.source = 'claude' then 'Claude, asked by ' || _name else _name end;
    new.status := 'open'; new.decided_by := null; new.decider_name := null; new.decided_at := null;
    new.decision_note := null; new.applied := null; new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  new.id := old.id; new.dataset := old.dataset; new.area := old.area; new.gap := old.gap; new.rc_table := old.rc_table;
  new.item := old.item; new.item_name := old.item_name; new.field := old.field; new.problem := old.problem;
  new.used_value := old.used_value; new.job := old.job; new.project_id := old.project_id; new.workbook_id := old.workbook_id;
  new.source := old.source; new.reason := old.reason; new.reported_by := old.reported_by; new.reporter_name := old.reporter_name;
  new.created_at := old.created_at;
  if new.status is distinct from old.status then
    if old.status <> 'open' then raise exception 'This report was already decided.'; end if;
    new.decided_by := auth.uid(); new.decider_name := _name; new.decided_at := now();
  else
    new.decided_by := old.decided_by; new.decider_name := old.decider_name; new.decided_at := old.decided_at;
    new.decision_note := old.decision_note; new.applied := old.applied;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger data_gaps_stamp before insert or update on public.data_gaps
  for each row execute function public.data_gap_stamp();

create or replace function public.data_gap_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare _headers json; _tool text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return null; end if;
  begin _headers := nullif(current_setting('request.headers', true), '')::json; exception when others then _headers := null; end;
  _tool := case when auth.uid() is null then 'system' else coalesce(_headers ->> 'x-hub-tool', 'app') end;
  insert into public.audit_log (actor, actor_name, tool, table_name, record_id, dataset, action, before, after)
  values (auth.uid(), (select p.name from public.profiles p where p.user_id = auth.uid()), _tool, 'data_gaps', new.id::text, new.dataset,
    case when tg_op = 'INSERT' then 'insert' else 'update' end,
    case when tg_op = 'INSERT' then null else json_build_object('status', old.status) end,
    json_build_object('status', new.status, 'reported_by', new.reporter_name, 'decided_by', new.decider_name,
      'rate_card_table', new.rc_table, 'item', new.item, 'field', new.field, 'problem', new.problem,
      'value_used', new.used_value, 'job', new.job, 'note', new.decision_note, 'written_to_draft', new.applied));
  return null;
end $$;
create trigger data_gaps_audit after insert or update on public.data_gaps
  for each row execute function public.data_gap_audit();

create or replace function public.data_gap_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; _id text; _text text; _at text; _days int;
begin
  for r in
    select n.dataset, n.source, n.reporter_name, count(*) as n, min(n.item) as item, min(n.problem) as problem
    from new_rows n group by n.dataset, n.source, n.reporter_name
  loop
    _id := 'g' || substr(md5(random()::text || clock_timestamp()::text), 1, 11);
    _text := case
      when r.n = 1 then r.reporter_name || ' reported a data gap: ' || r.item || '. ' || left(r.problem, 160)
      else r.reporter_name || ' sent ' || r.n || ' data gap reports' end;
    _text := replace(replace(replace(replace(_text, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
    -- The sample set is stored as of Nov 6 2026 and shown moved forward to today.
    _days := case when r.dataset = 'sample' then (now() at time zone 'America/Los_Angeles')::date - date '2026-11-06' else 0 end;
    _at := to_char((now() - make_interval(days => _days)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    insert into public.notifications (dataset, id, kind, target, doc)
    values (r.dataset, _id, 'rates', '{"health":"queue"}',
      json_build_object('id', _id, 'kind', 'rates', 'text', _text, 'at', _at, 'link', json_build_object('health', 'queue'), 'read', false));
  end loop;
  return null;
end $$;
create trigger data_gaps_notify after insert on public.data_gaps
  referencing new table as new_rows for each statement execute function public.data_gap_notify();

create table public.data_health_owners (
  area text primary key check (area in ('inventory','letters','glossary','freight','publishing')),
  owner text not null default '' check (char_length(owner) <= 120),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
grant select, update on public.data_health_owners to authenticated;
grant all on public.data_health_owners to service_role;
alter table public.data_health_owners enable row level security;
create policy "Staff read data health owners" on public.data_health_owners for select to authenticated using ((select public.is_staff()));
create policy "Admins change data health owners" on public.data_health_owners for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create or replace function public.data_health_owner_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin new.area := old.area; new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
create trigger data_health_owners_stamp before update on public.data_health_owners
  for each row execute function public.data_health_owner_stamp();
insert into public.data_health_owners (area, owner) values
  ('inventory', 'Nohely Velez'), ('letters', 'Sam Grandmaison'), ('glossary', 'Naomi Maggio'), ('freight', ''), ('publishing', 'Melissa Hengst');

create table public.data_health_trend (
  version text primary key,
  published_at date,
  counts json not null,
  recorded_at timestamptz not null default now(),
  recorded_by uuid default auth.uid()
);
grant select, insert on public.data_health_trend to authenticated;
grant all on public.data_health_trend to service_role;
alter table public.data_health_trend enable row level security;
create policy "Staff read the data health trend" on public.data_health_trend for select to authenticated using ((select public.is_staff()));
create policy "Admins record the data health trend" on public.data_health_trend for insert to authenticated with check ((select public.is_admin()));