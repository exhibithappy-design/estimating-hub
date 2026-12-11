-- Estimating Hub, Build order step 3: tables, access rules and the rate card seed.
-- Every `doc` column is type json (not jsonb): json keeps the prototype's objects byte for
-- byte, including key order, which the legacy screens iterate in.

create type public.app_role as enum ('admin', 'team_lead', 'estimator');

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- people ----------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_idx on public.profiles (lower(email));
create index profiles_name_idx on public.profiles (name);
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
-- Anyone with a role is staff. A signed-up account without a role sees nothing.
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid())
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
$$;
-- The prototype's can('team.output') / can('team.manage'): Admin or Team lead.
create or replace function public.is_team_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin', 'team_lead'))
$$;
-- The signed-in person's name, as the prototype matches people by name (ME.name).
create or replace function public.current_profile_name()
returns text language sql stable security definer set search_path = public as $$
  select name from public.profiles where user_id = auth.uid()
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_team_admin() from public, anon;
revoke execute on function public.current_profile_name() from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.is_staff() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_team_admin() to authenticated, service_role;
grant execute on function public.current_profile_name() to authenticated, service_role;

grant select, insert, update, delete on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Staff read profiles" on public.profiles for select to authenticated
  using ((select public.is_staff()) or user_id = (select auth.uid()));
-- Names decide who owns a workbook, so only admins change profiles.
create policy "Admins add profiles" on public.profiles for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins change profiles" on public.profiles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins remove profiles" on public.profiles for delete to authenticated
  using ((select public.is_admin()));

grant select, insert, update, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Own role or admin reads roles" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Admins add roles" on public.user_roles for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins change roles" on public.user_roles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins remove roles" on public.user_roles for delete to authenticated
  using ((select public.is_admin()));

-- ---------- TEAM ----------
create table public.team (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  access text,
  sort_order integer not null default 0,
  doc json not null,
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.team to authenticated;
grant all on public.team to service_role;
alter table public.team enable row level security;
create policy "Staff read team" on public.team for select to authenticated using ((select public.is_staff()));
create policy "Team admins add team" on public.team for insert to authenticated with check ((select public.is_team_admin()));
create policy "Team admins change team" on public.team for update to authenticated
  using ((select public.is_team_admin())) with check ((select public.is_team_admin()));
create policy "Team admins remove team" on public.team for delete to authenticated using ((select public.is_team_admin()));

-- ---------- DIR ----------
create table public.contacts (
  id text primary key,
  name text not null,
  role text,
  team text,
  doc json not null,
  updated_at timestamptz not null default now()
);
create index contacts_name_idx on public.contacts (name);
grant select, insert, update, delete on public.contacts to authenticated;
grant all on public.contacts to service_role;
alter table public.contacts enable row level security;
create policy "Staff read contacts" on public.contacts for select to authenticated using ((select public.is_staff()));
create policy "Staff add contacts" on public.contacts for insert to authenticated with check ((select public.is_staff()));
create policy "Staff change contacts" on public.contacts for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Admins remove contacts" on public.contacts for delete to authenticated using ((select public.is_admin()));

-- ---------- clients ----------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  hub_client_id text unique,
  stream_account_id text,
  exhibitforce_customer_no text,
  source text,
  synced_at timestamptz,
  doc json,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.clients to authenticated;
grant all on public.clients to service_role;
alter table public.clients enable row level security;
create policy "Staff read clients" on public.clients for select to authenticated using ((select public.is_staff()));
create policy "Staff add clients" on public.clients for insert to authenticated with check ((select public.is_staff()));
create policy "Staff change clients" on public.clients for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Admins remove clients" on public.clients for delete to authenticated using ((select public.is_admin()));

-- ---------- PROJ ----------
-- The prototype numbers records p101, w1 ... per data set, so the key is (dataset, id).
create table public.projects (
  dataset text not null default 'live' check (dataset in ('sample', 'live')),
  id text not null,
  job_no text,
  client text,
  client_id uuid references public.clients(id) on delete set null,
  show text,
  estimator text,
  status text,
  show_open date,
  due date,
  doc json not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (dataset, id)
);
create index projects_estimator_idx on public.projects (dataset, estimator);
create index projects_client_id_idx on public.projects (client_id);
create index projects_status_idx on public.projects (dataset, status);
grant select, insert, update, delete on public.projects to authenticated;
grant all on public.projects to service_role;
alter table public.projects enable row level security;
-- The sample set is for admins only.
create policy "Staff read projects" on public.projects for select to authenticated
  using ((select public.is_admin()) or (dataset = 'live' and (select public.is_staff())));
create policy "Admins or the estimator add projects" on public.projects for insert to authenticated
  with check ((select public.is_admin()) or (dataset = 'live' and estimator = (select public.current_profile_name())));
create policy "Admins or the estimator change projects" on public.projects for update to authenticated
  using ((select public.is_admin()) or (dataset = 'live' and estimator = (select public.current_profile_name())))
  with check ((select public.is_admin()) or (dataset = 'live' and estimator = (select public.current_profile_name())));
create policy "Admins remove projects" on public.projects for delete to authenticated using ((select public.is_admin()));

-- ---------- WBK ----------
create table public.workbooks (
  dataset text not null default 'live' check (dataset in ('sample', 'live')),
  id text not null,
  project_id text not null,
  vno integer,
  phase text,
  round integer,
  status text not null default 'draft' check (status in ('draft', 'issued', 'signed')),
  rate_card_version text,
  concept text,
  doc json not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (dataset, id),
  foreign key (dataset, project_id) references public.projects (dataset, id) on delete cascade
);
create index workbooks_project_idx on public.workbooks (dataset, project_id);
grant select, insert, update, delete on public.workbooks to authenticated;
grant all on public.workbooks to service_role;
alter table public.workbooks enable row level security;
create policy "Staff read workbooks" on public.workbooks for select to authenticated
  using ((select public.is_admin()) or (dataset = 'live' and (select public.is_staff())));
create policy "Admins or the estimator add workbooks" on public.workbooks for insert to authenticated
  with check ((select public.is_admin()) or (dataset = 'live' and exists (
    select 1 from public.projects p where p.dataset = workbooks.dataset and p.id = workbooks.project_id
      and p.estimator = (select public.current_profile_name()))));
create policy "Admins or the estimator change workbooks" on public.workbooks for update to authenticated
  using ((select public.is_admin()) or (dataset = 'live' and exists (
    select 1 from public.projects p where p.dataset = workbooks.dataset and p.id = workbooks.project_id
      and p.estimator = (select public.current_profile_name()))))
  with check ((select public.is_admin()) or (dataset = 'live' and exists (
    select 1 from public.projects p where p.dataset = workbooks.dataset and p.id = workbooks.project_id
      and p.estimator = (select public.current_profile_name()))));
create policy "Admins remove workbooks" on public.workbooks for delete to authenticated using ((select public.is_admin()));

-- Issued and signed versions are read only for everyone, admins included. The only change
-- allowed on one is a status move (sign, reopen), which is how the prototype unlocks it.
create or replace function public.workbooks_lock_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status in ('issued', 'signed') and new.status = old.status
     and new.doc::text is distinct from old.doc::text then
    raise exception 'Version % is % and read only', old.id, old.status using errcode = '42501';
  end if;
  return new;
end $$;
create trigger workbooks_lock_guard before update on public.workbooks
  for each row execute function public.workbooks_lock_guard();
create or replace function public.workbooks_lock_guard_delete()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status in ('issued', 'signed') then
    raise exception 'Version % is % and read only', old.id, old.status using errcode = '42501';
  end if;
  return old;
end $$;
create trigger workbooks_lock_guard_delete before delete on public.workbooks
  for each row execute function public.workbooks_lock_guard_delete();

-- ---------- RCS ----------
create table public.rate_cards (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at date,
  published_by text,
  note text,
  doc json not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create unique index rate_cards_published_version_idx on public.rate_cards (version) where status = 'published';
create unique index rate_cards_one_draft_idx on public.rate_cards (status) where status = 'draft';
grant select, insert, update, delete on public.rate_cards to authenticated;
grant all on public.rate_cards to service_role;
alter table public.rate_cards enable row level security;
create policy "Staff read rate cards" on public.rate_cards for select to authenticated using ((select public.is_staff()));
create policy "Admins add rate cards" on public.rate_cards for insert to authenticated with check ((select public.is_admin()));
-- A published version never changes; only the draft is edited.
create policy "Admins change the draft rate card" on public.rate_cards for update to authenticated
  using ((select public.is_admin()) and status = 'draft') with check ((select public.is_admin()));
create policy "Admins remove the draft rate card" on public.rate_cards for delete to authenticated
  using ((select public.is_admin()) and status = 'draft');

-- ---------- NOTES ----------
create table public.notifications (
  id text primary key,
  created_at timestamptz not null default now(),
  kind text,
  target text,
  doc json not null
);
create index notifications_created_at_idx on public.notifications (created_at desc);
grant select, insert, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "Staff read notifications" on public.notifications for select to authenticated using ((select public.is_staff()));
create policy "Staff add notifications" on public.notifications for insert to authenticated with check ((select public.is_staff()));
create policy "Staff change notifications" on public.notifications for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Admins remove notifications" on public.notifications for delete to authenticated using ((select public.is_admin()));

-- ---------- MARKS ----------
create table public.user_marks (
  user_id uuid primary key,
  doc json not null,
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.user_marks to authenticated;
grant all on public.user_marks to service_role;
alter table public.user_marks enable row level security;
create policy "Own marks read" on public.user_marks for select to authenticated using (user_id = (select auth.uid()) and (select public.is_staff()));
create policy "Own marks add" on public.user_marks for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_staff()));
create policy "Own marks change" on public.user_marks for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_staff())) with check (user_id = (select auth.uid()) and (select public.is_staff()));
create policy "Own marks remove" on public.user_marks for delete to authenticated using (user_id = (select auth.uid()));

-- ---------- TCFG and settings screens ----------
create table public.settings (
  key text primary key,
  doc json not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
grant select, insert, update, delete on public.settings to authenticated;
grant all on public.settings to service_role;
alter table public.settings enable row level security;
create policy "Staff read settings" on public.settings for select to authenticated using ((select public.is_staff()));
create policy "Team admins add settings" on public.settings for insert to authenticated with check ((select public.is_team_admin()));
create policy "Team admins change settings" on public.settings for update to authenticated
  using ((select public.is_team_admin())) with check ((select public.is_team_admin()));
create policy "Admins remove settings" on public.settings for delete to authenticated using ((select public.is_admin()));

-- ---------- time off (TCFG.ooo) ----------
create table public.time_off (
  id text primary key,
  person text not null,
  date_from date not null,
  date_to date not null,
  half_day boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'bamboohr')),
  bamboohr_request_id text unique,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index time_off_person_idx on public.time_off (person, date_from);
grant select, insert, update, delete on public.time_off to authenticated;
grant all on public.time_off to service_role;
alter table public.time_off enable row level security;
create policy "Staff read time off" on public.time_off for select to authenticated using ((select public.is_staff()));
create policy "Own or team admins add time off" on public.time_off for insert to authenticated
  with check ((select public.is_team_admin()) or ((select public.is_staff()) and person = (select public.current_profile_name())));
create policy "Own or team admins change time off" on public.time_off for update to authenticated
  using ((select public.is_team_admin()) or person = (select public.current_profile_name()) or created_by = (select auth.uid()))
  with check ((select public.is_team_admin()) or person = (select public.current_profile_name()));
create policy "Own or team admins remove time off" on public.time_off for delete to authenticated
  using ((select public.is_team_admin()) or person = (select public.current_profile_name()) or created_by = (select auth.uid()));

-- The reason sits in its own table because fewer people may read it: that person, whoever
-- entered it, and admins or team leads (the prototype's rule). Never the public capacity page.
create table public.time_off_reasons (
  time_off_id text primary key references public.time_off(id) on delete cascade,
  reason text not null
);
grant select, insert, update, delete on public.time_off_reasons to authenticated;
grant all on public.time_off_reasons to service_role;
alter table public.time_off_reasons enable row level security;
create policy "Reason read by person, author, team admins" on public.time_off_reasons for select to authenticated
  using ((select public.is_team_admin()) or exists (select 1 from public.time_off t where t.id = time_off_id
    and (t.person = (select public.current_profile_name()) or t.created_by = (select auth.uid()))));
create policy "Reason added by person, author, team admins" on public.time_off_reasons for insert to authenticated
  with check ((select public.is_team_admin()) or exists (select 1 from public.time_off t where t.id = time_off_id
    and (t.person = (select public.current_profile_name()) or t.created_by = (select auth.uid()))));
create policy "Reason changed by person, author, team admins" on public.time_off_reasons for update to authenticated
  using ((select public.is_team_admin()) or exists (select 1 from public.time_off t where t.id = time_off_id
    and (t.person = (select public.current_profile_name()) or t.created_by = (select auth.uid()))))
  with check ((select public.is_team_admin()) or exists (select 1 from public.time_off t where t.id = time_off_id
    and (t.person = (select public.current_profile_name()) or t.created_by = (select auth.uid()))));
create policy "Reason removed by person, author, team admins" on public.time_off_reasons for delete to authenticated
  using ((select public.is_team_admin()) or exists (select 1 from public.time_off t where t.id = time_off_id
    and (t.person = (select public.current_profile_name()) or t.created_by = (select auth.uid()))));

-- ---------- audit log ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  actor_name text,
  tool text,
  table_name text not null,
  record_id text,
  before json,
  after json,
  at timestamptz not null default now()
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_record_idx on public.audit_log (table_name, record_id);
grant select, insert on public.audit_log to authenticated;
grant all on public.audit_log to service_role;
alter table public.audit_log enable row level security;
create policy "Admins read the audit log" on public.audit_log for select to authenticated using ((select public.is_admin()));
create policy "Staff write their own audit entries" on public.audit_log for insert to authenticated
  with check ((select public.is_staff()) and actor = (select auth.uid()));

-- ---------- decks bucket: design deck PDFs (by workbook id) and Fastlane PDFs (fl-<project id>) ----------
create policy "Staff read decks" on storage.objects for select to authenticated
  using (bucket_id = 'decks' and (select public.is_staff()));
create policy "Staff add decks" on storage.objects for insert to authenticated
  with check (bucket_id = 'decks' and (select public.is_staff()));
create policy "Staff replace decks" on storage.objects for update to authenticated
  using (bucket_id = 'decks' and (select public.is_staff())) with check (bucket_id = 'decks' and (select public.is_staff()));
create policy "Staff remove decks" on storage.objects for delete to authenticated
  using (bucket_id = 'decks' and (select public.is_staff()));

-- ---------- seed: rate card 2026.11, the exact text of seed/rate-card-2026.11.json ----------
insert into public.rate_cards (version, status, published_at, published_by, note, doc) values
  ('2026.11', 'published', '2026-11-03', 'Seeded from 2.5', 'Starting values from the V2.5 workbook.', $rc_seed${
 "global": [
  {
   "k": "tax_lv",
   "label": "Las Vegas sales tax",
   "v": 0.08375,
   "fmt": "pct",
   "grp": "general"
  },
  {
   "k": "low_mu",
   "label": "Low markup override",
   "v": 1.43,
   "fmt": "x",
   "grp": "general"
  },
  {
   "k": "deposit",
   "label": "Deposit due on signature",
   "v": 0.7,
   "fmt": "pct",
   "grp": "general"
  },
  {
   "k": "valid_days",
   "label": "Proposal valid for (days)",
   "v": 14,
   "fmt": "num",
   "grp": "general"
  },
  {
   "k": "margin_floor",
   "label": "Margin floor before manager approval",
   "v": 0.3,
   "fmt": "pct",
   "grp": "general"
  },
  {
   "k": "odc_pct",
   "label": "Rental ODC",
   "v": 0.04,
   "fmt": "pct",
   "grp": "general"
  },
  {
   "k": "nb_mu",
   "label": "New Build material markup",
   "v": 1.5,
   "fmt": "x",
   "grp": "general"
  },
  {
   "k": "cp_mu",
   "label": "Client Purchase material markup",
   "v": 1.65,
   "fmt": "x",
   "grp": "general"
  },
  {
   "k": "wh_always",
   "label": "Warehouse client handling, every job (hrs)",
   "v": 8,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "am_hrs",
   "label": "AM hours, default",
   "v": 16,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "gfx_hrs",
   "label": "Graphics hours per new graphic",
   "v": 1.5,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "gfx_old_hrs",
   "label": "Graphics hours per existing graphic",
   "v": 0.75,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "hang_hrs",
   "label": "Hanging sign labor moved from Showroom (hrs)",
   "v": 8,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "prop_hrs",
   "label": "Production hours per Steelhead property",
   "v": 2,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "runner_on",
   "label": "Showroom runner on by default (1 = yes)",
   "v": 1,
   "fmt": "num",
   "grp": "labor"
  },
  {
   "k": "id_mu",
   "label": "I&D markup",
   "v": 1.3,
   "fmt": "x",
   "grp": "id"
  },
  {
   "k": "dismantle_ratio",
   "label": "Dismantle as share of install",
   "v": 0.5,
   "fmt": "pct",
   "grp": "id"
  },
  {
   "k": "complex_uplift",
   "label": "Complex build install uplift",
   "v": 0.2,
   "fmt": "pct",
   "grp": "id"
  },
  {
   "k": "curve_floor",
   "label": "Economies of scale floor",
   "v": 0.6,
   "fmt": "num",
   "grp": "id"
  },
  {
   "k": "curve_k",
   "label": "Economies of scale slope",
   "v": 0.33,
   "fmt": "num",
   "grp": "id"
  },
  {
   "k": "curve_base",
   "label": "Economies of scale base hours",
   "v": 120,
   "fmt": "num",
   "grp": "id"
  },
  {
   "k": "genie",
   "label": "Genie per day",
   "v": 350,
   "fmt": "money",
   "grp": "id"
  },
  {
   "k": "sqft_hrs",
   "label": "Install hours per booth sq ft (SH Items row 2)",
   "v": 0.00757407,
   "fmt": "num",
   "grp": "id"
  },
  {
   "k": "line_min_hrs",
   "label": "Install lines under this many hours count as zero",
   "v": 0.05,
   "fmt": "num",
   "grp": "id"
  },
  {
   "k": "buffer",
   "label": "Freight buffer",
   "v": 0.2,
   "fmt": "pct",
   "grp": "freight"
  },
  {
   "k": "mu_long",
   "label": "Long-haul freight markup",
   "v": 1.3,
   "fmt": "x",
   "grp": "freight"
  },
  {
   "k": "two_trucks_sqft",
   "label": "Two trucks over (sq ft)",
   "v": 2500,
   "fmt": "num",
   "grp": "freight"
  },
  {
   "k": "stale_days",
   "label": "Flag quotes older than (days)",
   "v": 45,
   "fmt": "num",
   "grp": "freight"
  },
  {
   "k": "av_service",
   "label": "AV service charge",
   "v": 0.03,
   "fmt": "pct",
   "grp": "vendors"
  },
  {
   "k": "furn_mu",
   "label": "Furniture markup",
   "v": 2,
   "fmt": "x",
   "grp": "vendors"
  },
  {
   "k": "afr_fee",
   "label": "AFR furniture fee",
   "v": 0.02,
   "fmt": "pct",
   "grp": "vendors"
  },
  {
   "k": "hang_single",
   "label": "Hanging sign, single sided ($/sq ft)",
   "v": 12,
   "fmt": "money",
   "grp": "vendors"
  },
  {
   "k": "hang_double",
   "label": "Hanging sign, double sided ($/sq ft)",
   "v": 14,
   "fmt": "money",
   "grp": "vendors"
  },
  {
   "k": "hang_mu",
   "label": "Hanging sign markup",
   "v": 2,
   "fmt": "x",
   "grp": "vendors"
  },
  {
   "k": "letters_mu",
   "label": "3D letters markup (worksheet prices are retail at 2x, so cost is half)",
   "v": 2,
   "fmt": "x",
   "grp": "vendors"
  },
  {
   "k": "rand_mu",
   "label": "Random item markup, default",
   "v": 1.5,
   "fmt": "x",
   "grp": "vendors"
  }
 ],
 "labor": [
  {
   "role": "Showroom",
   "cost": 45,
   "mu": 2
  },
  {
   "role": "Showroom Runner",
   "cost": 42.5,
   "mu": 2
  },
  {
   "role": "Showroom Hanging Sign",
   "cost": 45,
   "mu": 2
  },
  {
   "role": "Production @ 0 m/u (3D logos)",
   "cost": 0,
   "mu": 0
  },
  {
   "role": "Production @ 0 m/u & rate (endcaps)",
   "cost": 47.5,
   "mu": 0
  },
  {
   "role": "Production (relam & newbuild)",
   "cost": 47.5,
   "mu": 2
  },
  {
   "role": "Warehouse",
   "cost": 42.5,
   "mu": 2
  },
  {
   "role": "Graphics",
   "cost": 45,
   "mu": 2
  },
  {
   "role": "Detailing - PKG",
   "cost": 55,
   "mu": 2
  },
  {
   "role": "Detailing - New Build/MISC",
   "cost": 55,
   "mu": 2
  },
  {
   "role": "AM",
   "cost": 60,
   "mu": 2
  },
  {
   "role": "PM",
   "cost": 60,
   "mu": 2
  },
  {
   "role": "Design",
   "cost": 62.5,
   "mu": 2
  },
  {
   "role": "Creative Resources (graphic design )",
   "cost": 55,
   "mu": 2
  }
 ],
 "onsite": [
  {
   "item": "ST Days (weekday)",
   "cost": 375,
   "mu": 2.13333333333333
  },
  {
   "item": "OT Days (weekend)",
   "cost": 475,
   "mu": 2.02105263157895
  },
  {
   "item": "Travel - West Coast",
   "cost": 600,
   "mu": 1.2
  },
  {
   "item": "Travel - East Of Texas",
   "cost": 750,
   "mu": 1.2
  },
  {
   "item": "Big Booth Bonus? (1,500 sqft +)",
   "cost": 1000,
   "mu": 2
  },
  {
   "item": "Parking / Misc",
   "cost": 40,
   "mu": 1.2
  },
  {
   "item": "Rideshare",
   "cost": 125,
   "mu": 1.2
  },
  {
   "item": "Hotel",
   "cost": 375,
   "mu": 1.2
  },
  {
   "item": "Per Diem",
   "cost": 85,
   "mu": 1.2
  },
  {
   "item": "OT Buffer",
   "cost": 270,
   "mu": 2.13333
  }
 ],
 "tier_wh": [
  {
   "upTo": 199,
   "hours": 12
  },
  {
   "upTo": 399,
   "hours": 18
  },
  {
   "upTo": 899,
   "hours": 36
  },
  {
   "upTo": 1199,
   "hours": 42
  },
  {
   "upTo": 2500,
   "hours": 48
  },
  {
   "upTo": 999999,
   "hours": 100
  }
 ],
 "tier_run": [
  {
   "upTo": 400,
   "hours": 2
  },
  {
   "upTo": 800,
   "hours": 4
  },
  {
   "upTo": 1200,
   "hours": 8
  },
  {
   "upTo": 999999,
   "hours": 12
  }
 ],
 "tier_det": [
  {
   "upTo": 200,
   "hours": 16
  },
  {
   "upTo": 400,
   "hours": 24
  },
  {
   "upTo": 899,
   "hours": 36
  },
  {
   "upTo": 1199,
   "hours": 40
  },
  {
   "upTo": 2500,
   "hours": 48
  },
  {
   "upTo": 999999,
   "hours": 60
  }
 ],
 "id_rates": [
  {
   "city": "Anaheim",
   "st": 210,
   "ot": 321
  },
  {
   "city": "Atlanta",
   "st": 138,
   "ot": 214
  },
  {
   "city": "Boston",
   "st": 261,
   "ot": 380
  },
  {
   "city": "Chicago",
   "st": 211,
   "ot": 292
  },
  {
   "city": "DC/Baltimore",
   "st": 171,
   "ot": 280
  },
  {
   "city": "Denver",
   "st": 153,
   "ot": 250
  },
  {
   "city": "Indianapolis",
   "st": 149,
   "ot": 242
  },
  {
   "city": "Las Vegas",
   "st": 147,
   "ot": 223
  },
  {
   "city": "Miami",
   "st": 157,
   "ot": 251
  },
  {
   "city": "Nashville",
   "st": 144,
   "ot": 226
  },
  {
   "city": "New Orleans",
   "st": 152,
   "ot": 242
  },
  {
   "city": "New York (expo)",
   "st": 213,
   "ot": 343
  },
  {
   "city": "New York (Carp)",
   "st": 299,
   "ot": 395
  },
  {
   "city": "Orlando",
   "st": 151,
   "ot": 240
  },
  {
   "city": "Philadelphia",
   "st": 233,
   "ot": 349
  },
  {
   "city": "Phoenix",
   "st": 148,
   "ot": 237
  },
  {
   "city": "San Francisco",
   "st": 217,
   "ot": 331
  },
  {
   "city": "Seattle",
   "st": 181,
   "ot": 299
  },
  {
   "city": "Texas",
   "st": 148,
   "ot": 208
  },
  {
   "city": "Atlantic City",
   "st": 182,
   "ot": 291
  },
  {
   "city": "Charlotte",
   "st": 144,
   "ot": 217
  },
  {
   "city": "Cincinnati",
   "st": 162,
   "ot": 218
  },
  {
   "city": "Cleveland",
   "st": 162,
   "ot": 218
  },
  {
   "city": "Columbus",
   "st": 162,
   "ot": 218
  },
  {
   "city": "Detroit",
   "st": 209,
   "ot": 289
  },
  {
   "city": "Hawaii",
   "st": 214,
   "ot": 328
  },
  {
   "city": "Minneapolis",
   "st": 209,
   "ot": 289
  },
  {
   "city": "Pittsburgh",
   "st": 187,
   "ot": 291
  },
  {
   "city": "Reno",
   "st": 213,
   "ot": 332
  },
  {
   "city": "Salt Lake City",
   "st": 165,
   "ot": 292
  },
  {
   "city": "Tampa",
   "st": 152,
   "ot": 241
  }
 ],
 "freight_lanes": [
  {
   "city": "Anaheim, CA",
   "champion": 3175,
   "superior": 4100,
   "team": 3200,
   "ea": 3170,
   "asset": 3200,
   "used": 3250.42,
   "updated": null
  },
  {
   "city": "San Francisco, CA",
   "champion": 4625,
   "superior": 4900,
   "team": 4150,
   "ea": 3860,
   "asset": 5200,
   "used": 4150,
   "updated": null
  },
  {
   "city": "Denver, CO",
   "champion": 6200,
   "superior": 6000,
   "team": 6200,
   "ea": 5530,
   "asset": 6500,
   "used": 6200,
   "updated": null
  },
  {
   "city": "Dallas, TX",
   "champion": 7250,
   "superior": 7800,
   "team": 8000,
   "ea": 6610,
   "asset": 9500,
   "used": 7250,
   "updated": null
  },
  {
   "city": "Austin, TX",
   "champion": 7700,
   "superior": 8300,
   "team": 7850,
   "ea": 7477,
   "asset": 9000,
   "used": 7850,
   "updated": null
  },
  {
   "city": "Chicago, IL",
   "champion": 9250,
   "superior": 8400,
   "team": 9600,
   "ea": 9310,
   "asset": 12000,
   "used": 9310,
   "updated": null
  },
  {
   "city": "New York, NY",
   "champion": 12900,
   "superior": 13200,
   "team": 13595,
   "ea": 13440,
   "asset": 13000,
   "used": 13595,
   "updated": null
  },
  {
   "city": "Atlanta, GA",
   "champion": 11400,
   "superior": 10150,
   "team": 11550,
   "ea": 11760,
   "asset": 14000,
   "used": 11760,
   "updated": null
  },
  {
   "city": "Orlando, FL",
   "champion": 11800,
   "superior": 11400,
   "team": 11850,
   "ea": 12010,
   "asset": 16000,
   "used": 11850,
   "updated": null
  },
  {
   "city": "New Orleans, LA",
   "champion": 10000,
   "superior": 9500,
   "team": 8950,
   "ea": 9200,
   "asset": 7300,
   "used": 9200,
   "updated": null
  },
  {
   "city": "Baltimore, VA / Washington, D.C.",
   "champion": 12800,
   "superior": 14700,
   "team": 11600,
   "ea": 12200,
   "asset": 10200,
   "used": 12800,
   "updated": null
  },
  {
   "city": "Phoenix, AZ",
   "champion": 3000,
   "superior": 3000,
   "team": 3150,
   "ea": null,
   "asset": 2400,
   "used": 3150,
   "updated": null
  },
  {
   "city": "Nashville, TN",
   "champion": 10250,
   "superior": 10000,
   "team": 9800,
   "ea": 9100,
   "asset": 8500,
   "used": 10250,
   "updated": null
  }
 ],
 "freight_local": [
  {
   "service": "Steelhead Flatbed / BoxTruck",
   "cost": 155,
   "mu": 1.5,
   "ship": 2
  },
  {
   "service": "Local Half (advanced WHSE)",
   "cost": 620,
   "mu": 1.5,
   "ship": 1
  },
  {
   "service": "Local Half",
   "cost": 620,
   "mu": 1.5,
   "ship": null
  },
  {
   "service": "Local Full",
   "cost": 900,
   "mu": 1.5,
   "ship": null
  }
 ],
 "adv_wh": [
  {
   "city": "Anaheim, CA (South Cal)",
   "cost": 525,
   "mu": 1.3
  },
  {
   "city": "San Francisco, CA (North Cal)",
   "cost": 625,
   "mu": 1.3
  },
  {
   "city": "Dallas, TX",
   "cost": 645,
   "mu": 1.3
  },
  {
   "city": "Orlando, Fl",
   "cost": 970,
   "mu": 1.3
  },
  {
   "city": "Chicago, IL",
   "cost": 800,
   "mu": 1.3
  },
  {
   "city": "New York City, NY",
   "cost": 1045,
   "mu": 1.3
  },
  {
   "city": "New Orleans, LA",
   "cost": 850,
   "mu": 1.3
  },
  {
   "city": "Atlanta, GA",
   "cost": 825,
   "mu": 1.3
  }
 ],
 "misc": [
  {
   "desc": "2.44 ENDCAPS (linear ft)",
   "cost": 2.5,
   "mu": 2
  },
  {
   "desc": "4.88 ENDCAPS (linear ft)",
   "cost": 4,
   "mu": 2
  },
  {
   "desc": "7.87 ENDCAPS (linear ft)",
   "cost": 5,
   "mu": 2
  },
  {
   "desc": "2.55 Lit Endcaps - Aluvision (linear ft)",
   "cost": 25,
   "mu": 2
  },
  {
   "desc": "C90 Lit Endcaps (linear ft)",
   "cost": 45,
   "mu": 2
  },
  {
   "desc": "Constru (linear ft)",
   "cost": 3,
   "mu": 10
  },
  {
   "desc": "Constru Connectors (QTY)",
   "cost": 20,
   "mu": 10
  },
  {
   "desc": "Constru Lighting premium strip",
   "cost": 10.89,
   "mu": 1.5
  },
  {
   "desc": "Constu Misc",
   "cost": 162.97,
   "mu": 1.5
  },
  {
   "desc": "White - 1/8\" - 4x8 - PVC",
   "cost": 38,
   "mu": 1.5
  },
  {
   "desc": "White - 1/8\" - 4x10 - PVC",
   "cost": 45,
   "mu": 1.5
  },
  {
   "desc": "Backers - Plywood - Shop Maple - 1/2\" - 4x8",
   "cost": 49.4,
   "mu": 1.5
  },
  {
   "desc": "Backers - Plywood - Shop Maple - 1/2\" - 4x10",
   "cost": 126,
   "mu": 1.5
  },
  {
   "desc": "Per sqft of cladding",
   "cost": 6,
   "mu": 1.5
  },
  {
   "desc": "# of Ceiling Panels",
   "cost": 260.92,
   "mu": 1.5
  },
  {
   "desc": "#Black - 1/2\" - 4x8 - Acrylic",
   "cost": 337.68,
   "mu": 1.5
  },
  {
   "desc": "#Black - 1/4\" - 4x8 - Acrylic",
   "cost": 185,
   "mu": 1.5
  },
  {
   "desc": "#Black - 1/8\" - 4x8 - Acrylic",
   "cost": 100.24,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/2\" - 4x8 - Acrylic",
   "cost": 316.31,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/2\" - 5x8 - Acrylic",
   "cost": 306,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/2\" - 6x8 - Acrylic",
   "cost": 354.81,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/4\" - 4x8 - Acrylic",
   "cost": 160,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/4\" - 5x8 - Acrylic",
   "cost": 188.38,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/4\" - 6x8 - Acrylic",
   "cost": 240,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/8\" - 4x8 - Acrylic",
   "cost": 84,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/8\" - 5x8 - Acrylic",
   "cost": 102.53,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 1/8\" - 6x8 - Acrylic",
   "cost": 134,
   "mu": 1.5
  },
  {
   "desc": "#Clear - 3/4\" - 4x8 - Acrylic",
   "cost": 557.65,
   "mu": 1.5
  },
  {
   "desc": "#Milk - 1/2\" - 4x8 - Acrylic",
   "cost": 310,
   "mu": 1.5
  },
  {
   "desc": "#Milk - 1/4\" - 4x8 - Acrylic",
   "cost": 185,
   "mu": 1.5
  },
  {
   "desc": "#Milk - 1/8\" - 4x10 - Acrylic",
   "cost": 120,
   "mu": 1.5
  },
  {
   "desc": "#Milk - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "mu": 1.5
  },
  {
   "desc": "#P95 - 1/2\" - 4x8 - Acrylic",
   "cost": 375,
   "mu": 1.5
  },
  {
   "desc": "#P95 - 1/4\" - 4x10 - Acrylic",
   "cost": 209.38,
   "mu": 1.5
  },
  {
   "desc": "#P95 - 1/4\" - 4x8 - Acrylic",
   "cost": 195,
   "mu": 1.5
  },
  {
   "desc": "#P95 - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "mu": 1.5
  },
  {
   "desc": "#Smoke Gray - 1/2\" - 4x8 - Acrylic",
   "cost": 605.09,
   "mu": 1.5
  },
  {
   "desc": "#Smoke Gray - 1/4\" - 4x8 - Acrylic",
   "cost": 239.01,
   "mu": 1.5
  },
  {
   "desc": "#Smoke Gray - 1/8\" - 4x8 - Acrylic",
   "cost": 175.98,
   "mu": 1.5
  },
  {
   "desc": "#White Opaque - 1/2\" - 4x8 - Acrylic",
   "cost": 248,
   "mu": 1.5
  },
  {
   "desc": "#White Opaque - 1/4\" - 4x8 - Acrylic",
   "cost": 185,
   "mu": 1.5
  },
  {
   "desc": "#White Opaque - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "mu": 1.5
  },
  {
   "desc": "#White Opaque - 3/4\" - 4x8 - Acrylic",
   "cost": 445,
   "mu": 1.5
  }
 ],
 "flooring": [
  {
   "desc": "SQFT - Standard 32oz carpet",
   "cost": 1.25,
   "mu": 2
  },
  {
   "desc": "# of --- 1/2\" - Pad ----- # - 5'x40' Padding Rolls",
   "cost": 82.5,
   "mu": 2
  },
  {
   "desc": "# of --- 1\" - Pad ----- # - 5'x40' Padding Rolls",
   "cost": 168.05,
   "mu": 2
  },
  {
   "desc": "SQFT Turf (Premium 12\" Turf)",
   "cost": 2.22,
   "mu": 2
  },
  {
   "desc": "SQFT Vinyl",
   "cost": 2.3,
   "mu": 2
  },
  {
   "desc": "SQFT - Vinyl Pad 1/4\" ----- # - 10'x50' Padding Rolls",
   "cost": 1.1,
   "mu": 2
  },
  {
   "desc": "California Carpet Stewardship Assessment",
   "cost": 0.12,
   "mu": 2
  },
  {
   "desc": "Carpet Bag - Delicate Colors - 10' x 20' (fits this much)",
   "cost": 105,
   "mu": 2
  },
  {
   "desc": "Inlay Labor",
   "cost": 500,
   "mu": 2
  },
  {
   "desc": "Wood Pallets - 4'x10'",
   "cost": 182.5,
   "mu": 2
  },
  {
   "desc": "Shipping tube - holds vinyl floor up to 10x60",
   "cost": 189,
   "mu": 2
  },
  {
   "desc": "Recycling Carpet / Vinyl",
   "cost": 0.15,
   "mu": 2
  },
  {
   "desc": "Recycling Turf",
   "cost": 0.1,
   "mu": 2
  },
  {
   "desc": "Binding For Carpet (When vinyl & carpet mix)",
   "cost": 2.5,
   "mu": 2
  },
  {
   "desc": "ESTIMATOR FILL IN LOCATION AND AMOUNT >",
   "cost": 650,
   "mu": 2
  },
  {
   "desc": "California Tax (8.75%)",
   "cost": 0.0875,
   "mu": 2,
   "rate": true
  },
  {
   "desc": "Chicago Tax (10%)",
   "cost": 0.1,
   "mu": 2,
   "rate": true
  }
 ],
 "pads": [
  {
   "upTo": 200,
   "rolls": 1
  },
  {
   "upTo": 220,
   "rolls": 2
  },
  {
   "upTo": 400,
   "rolls": 2
  },
  {
   "upTo": 600,
   "rolls": 4
  },
  {
   "upTo": 800,
   "rolls": 4
  },
  {
   "upTo": 900,
   "rolls": 4
  },
  {
   "upTo": 1200,
   "rolls": 6
  },
  {
   "upTo": 1500,
   "rolls": 8
  },
  {
   "upTo": 1600,
   "rolls": 8
  }
 ],
 "av": [
  {
   "desc": "24\" & 27\" LCD TV",
   "cost": 250,
   "mu": 1.5
  },
  {
   "desc": "32\" HD LED TV",
   "cost": 300,
   "mu": 1.5
  },
  {
   "desc": "40\" 4K LED TV",
   "cost": 350,
   "mu": 1.5
  },
  {
   "desc": "43\" 4K LED TV",
   "cost": 350,
   "mu": 1.5
  },
  {
   "desc": "50\" 4K LED TV",
   "cost": 450,
   "mu": 1.5
  },
  {
   "desc": "55\" HD or 4K LED TV",
   "cost": 500,
   "mu": 1.5
  },
  {
   "desc": "60\" HD or 4K LED TV",
   "cost": 575,
   "mu": 1.5
  },
  {
   "desc": "65\" HD or 4K LED TV",
   "cost": 700,
   "mu": 1.5
  },
  {
   "desc": "70\" 4K LED Monitor",
   "cost": 875,
   "mu": 1.5
  },
  {
   "desc": "75\" 4K LED Monitor",
   "cost": 975,
   "mu": 1.5
  },
  {
   "desc": "85\" HD LED Monitor",
   "cost": 1800,
   "mu": 1.5
  },
  {
   "desc": "55\" Touchscreen",
   "cost": 1700,
   "mu": 1.5
  },
  {
   "desc": "4K Media Player",
   "cost": 65,
   "mu": 1.5
  },
  {
   "desc": "Mouse / Keyboard",
   "cost": 20,
   "mu": 1.5
  },
  {
   "desc": "Laptop",
   "cost": 150,
   "mu": 1.5
  },
  {
   "desc": "4K 60 HDMI GANA Switch",
   "cost": 60,
   "mu": 1.5
  },
  {
   "desc": "Ipad",
   "cost": 150,
   "mu": 1.5
  },
  {
   "desc": "# of LED Tiles 2.5mm",
   "cost": 185,
   "mu": 1.5
  },
  {
   "desc": "Mic & Speaker Package",
   "cost": 455,
   "mu": 1.5
  },
  {
   "desc": "Additional LED Materials",
   "cost": 1000,
   "mu": 1.5
  },
  {
   "desc": "Delivery Fee",
   "cost": 85,
   "mu": 1.5
  },
  {
   "desc": "AV Tech Airfare",
   "cost": 650,
   "mu": 1.5
  },
  {
   "desc": "AV Tech Room",
   "cost": 400,
   "mu": 1.5
  },
  {
   "desc": "AV Tech PerDeim",
   "cost": 95,
   "mu": 1.5
  },
  {
   "desc": "AV Tech Transpo",
   "cost": 500,
   "mu": 1.5
  },
  {
   "desc": "AV Tech Labor",
   "cost": 950,
   "mu": 1.5
  },
  {
   "desc": "AV Prestage Labor",
   "cost": 1800,
   "mu": 1.5
  },
  {
   "desc": "AV Tech Labor (Las Vegas)",
   "cost": 950,
   "mu": 1.5
  },
  {
   "desc": "AV Prestage Labor (Las Vegas)",
   "cost": 1800,
   "mu": 1.5
  }
 ],
 "substrates": [
  {
   "name": "1st / 2nd Surface w/ White (Rec Ctr) - 1/8\" Acrylic Both Sides",
   "finish": "Velcro",
   "cost": 25,
   "mu": 2
  },
  {
   "name": "Blank - Stock Color - Blank Block Out Fabric",
   "finish": "SEG",
   "cost": 5,
   "mu": 2.25
  },
  {
   "name": "Direct Print - 1/2\" Acrylic",
   "finish": "N/A",
   "cost": 20,
   "mu": 2
  },
  {
   "name": "Direct Print - 1/2\" PVC",
   "finish": "Velcro",
   "cost": 10.5,
   "mu": 2
  },
  {
   "name": "Direct Print - 1/4\" Acrylic",
   "finish": "N/A",
   "cost": 15.5,
   "mu": 2
  },
  {
   "name": "Direct Print - 1/4\" PVC",
   "finish": "Velcro",
   "cost": 7.5,
   "mu": 2
  },
  {
   "name": "Direct Print - 1/8\" Acrylic",
   "finish": "N/A",
   "cost": 12.5,
   "mu": 2
  },
  {
   "name": "Direct Print - 1/8\" Acrylic - Backlit",
   "finish": "Velcro",
   "cost": 15.5,
   "mu": 2
  },
  {
   "name": "Direct Print - 1/8\" PVC",
   "finish": "Velcro",
   "cost": 6,
   "mu": 2
  },
  {
   "name": "Direct Print - D Bond",
   "finish": "N/A",
   "cost": 7.5,
   "mu": 2
  },
  {
   "name": "Dye Sublimation - Backlit Fabric",
   "finish": "SEG",
   "cost": 8.5,
   "mu": 2.25
  },
  {
   "name": "Dye Sublimation - Block Out Fabric",
   "finish": "SEG",
   "cost": 5,
   "mu": 2.25
  },
  {
   "name": "Dye Sublimation - Opaque (SEG)",
   "finish": "SEG",
   "cost": 7,
   "mu": 2.25
  },
  {
   "name": "Dye Sublimation - Opaque (SEG) Lg Format - Sewn Seams",
   "finish": "SEG",
   "cost": 9,
   "mu": 2.25
  },
  {
   "name": "Dye Sublimation - UV Multi-Pass Backlit Fabric",
   "finish": "SEG",
   "cost": 13,
   "mu": 2.25
  },
  {
   "name": "PMS Match - Vinyl - Adhesive",
   "finish": "Adhesive",
   "cost": 10.2,
   "mu": 2.25
  },
  {
   "name": "PMS Match - Vinyl - Adhesive - Installed",
   "finish": "Adhesive - Installed",
   "cost": 12,
   "mu": 2.25
  },
  {
   "name": "PMS Match - Vinyl - Cut & Weeded",
   "finish": "Cut and Weeded",
   "cost": 12,
   "mu": 2.25
  },
  {
   "name": "PMS Match - Vinyl - Cut & Weeded - Installed",
   "finish": "Cut and Weeded - Installed",
   "cost": 13.5,
   "mu": 2.25
  }
 ],
 "gfx_fees": [
  {
   "item": "# of Door in Fabric?",
   "cost": 158.2,
   "mu": 2.25
  },
  {
   "item": "ColorMatching Fee?",
   "cost": 150,
   "mu": 2
  },
  {
   "item": "New Client Shipper?",
   "cost": 325,
   "mu": 2
  },
  {
   "item": "Vinyl Minimum",
   "cost": 150,
   "mu": 2.25
  }
 ],
 "letters": [
  {
   "name": "3-D Stock PVC 1/2\"",
   "group": "PVC",
   "omc": 400.0,
   "b18": 47.63,
   "b36": 73.45,
   "b48": 79.0,
   "mins": 30.0
  },
  {
   "name": "3-D Stock PVC 3/4\"",
   "group": "PVC",
   "omc": 400.0,
   "b18": 62.81,
   "b36": 98.53,
   "b48": 107.38,
   "mins": 45.0
  },
  {
   "name": "3-D Stock PVC 1\"",
   "group": "PVC",
   "omc": 400.0,
   "b18": 70.71,
   "b36": 130.13,
   "b48": 146.88,
   "mins": 45.0
  },
  {
   "name": "3-D Painted Acrylic 1/2\"",
   "group": "Acrylic",
   "omc": 400.0,
   "b18": 57.9,
   "b36": 114.51,
   "b48": 130.33,
   "mins": 30.0
  },
  {
   "name": "3-D Painted Acrylic 3/4\"",
   "group": "Acrylic",
   "omc": 400.0,
   "b18": 81.84,
   "b36": 174.66,
   "b48": 202.54,
   "mins": 45.0
  },
  {
   "name": "3-D Painted Acrylic 1\"",
   "group": "Acrylic",
   "omc": 400.0,
   "b18": 89.84,
   "b36": 206.66,
   "b48": 242.54,
   "mins": 45.0
  },
  {
   "name": "3-D Halo Lit",
   "group": "Halo",
   "omc": 400.0,
   "b18": 172.79,
   "b36": 248.01,
   "b48": 283.72,
   "mins": 90.0
  },
  {
   "name": "3-D Push Through Lit",
   "group": "Push",
   "omc": 400.0,
   "b18": 200.89,
   "b36": 363.56,
   "b48": 435.7,
   "mins": 60.0
  },
  {
   "name": "Pierced Cut Lit, new badge, laminate",
   "group": "PiercedNew",
   "omc": 400.0,
   "b18": 166.86,
   "b36": 353.7,
   "b48": 429.31,
   "mins": 30.0
  },
  {
   "name": "Pierced Cut Lit, new badge, painted",
   "group": "PiercedNew",
   "omc": 400.0,
   "b18": 179.88,
   "b36": 370.18,
   "b48": 446.94,
   "mins": 45.0
  },
  {
   "name": "Pierced Cut Lit, existing badge, laminate",
   "group": "PiercedOld",
   "omc": 400.0,
   "b18": 30.25,
   "b36": 44.13,
   "b48": 48.75,
   "mins": 15.0
  },
  {
   "name": "Pierced Cut Lit, existing badge, painted",
   "group": "PiercedOld",
   "omc": 400.0,
   "b18": 34.25,
   "b36": 48.13,
   "b48": 52.75,
   "mins": 20.0
  },
  {
   "name": "3-D Painted Edge Lit Plex",
   "group": "Plex",
   "omc": 400.0,
   "b18": 600.0,
   "b36": 1000.0,
   "b48": 1200.0,
   "mins": 180.0
  }
 ],
 "creative": [
  {
   "upTo": 2499,
   "fee": 500,
   "kind": "flat",
   "revisions": 1
  },
  {
   "upTo": 2500,
   "fee": 500,
   "kind": "flat",
   "revisions": 2
  },
  {
   "upTo": 50000,
   "fee": 0.15,
   "kind": "pct",
   "revisions": 3
  },
  {
   "upTo": 95000,
   "fee": 0.1,
   "kind": "pct",
   "revisions": 5
  },
  {
   "upTo": 999999,
   "fee": 0,
   "kind": "enterprise",
   "revisions": 0
  }
 ],
 "tax_states": [
  {
   "state": "Alabama",
   "rate": 0.0943
  },
  {
   "state": "Alaska",
   "rate": 0.0182
  },
  {
   "state": "Arizona",
   "rate": 0.0841
  },
  {
   "state": "Arkansas",
   "rate": 0.0946
  },
  {
   "state": "California",
   "rate": 0.088
  },
  {
   "state": "Colorado",
   "rate": 0.0786
  },
  {
   "state": "Connecticut",
   "rate": 0.0635
  },
  {
   "state": "Delaware",
   "rate": 0.066
  },
  {
   "state": "Florida",
   "rate": 0.0695
  },
  {
   "state": "Georgia",
   "rate": 0.0742
  },
  {
   "state": "Hawaii",
   "rate": 0.045
  },
  {
   "state": "Idaho",
   "rate": 0.0603
  },
  {
   "state": "Illinois",
   "rate": 0.0889
  },
  {
   "state": "Indiana",
   "rate": 0.07
  },
  {
   "state": "Iowa",
   "rate": 0.0694
  },
  {
   "state": "Kansas",
   "rate": 0.0877
  },
  {
   "state": "Kentucky",
   "rate": 0.06
  },
  {
   "state": "Louisiana",
   "rate": 0.1012
  },
  {
   "state": "Maine",
   "rate": 0.055
  },
  {
   "state": "Maryland",
   "rate": 0.06
  },
  {
   "state": "Massachusetts",
   "rate": 0.0625
  },
  {
   "state": "Michigan",
   "rate": 0.06
  },
  {
   "state": "Minnesota",
   "rate": 0.0812
  },
  {
   "state": "Mississippi",
   "rate": 0.0706
  },
  {
   "state": "Missouri",
   "rate": 0.0841
  },
  {
   "state": "Montana",
   "rate": 0.059
  },
  {
   "state": "Nebraska",
   "rate": 0.0697
  },
  {
   "state": "Nevada",
   "rate": 0
  },
  {
   "state": "New Hampshire",
   "rate": 0.03
  },
  {
   "state": "New Jersey",
   "rate": 0.066
  },
  {
   "state": "New Mexico",
   "rate": 0.0763
  },
  {
   "state": "New York",
   "rate": 0.0853
  },
  {
   "state": "North Carolina",
   "rate": 0.07
  },
  {
   "state": "North Dakota",
   "rate": 0.0705
  },
  {
   "state": "Ohio",
   "rate": 0.0723
  },
  {
   "state": "Oklahoma",
   "rate": 0.09
  },
  {
   "state": "Oregon",
   "rate": 0.06
  },
  {
   "state": "Pennsylvania",
   "rate": 0.0634
  },
  {
   "state": "Rhode Island",
   "rate": 0.07
  },
  {
   "state": "South Carolina",
   "rate": 0.075
  },
  {
   "state": "South Dakota",
   "rate": 0.0611
  },
  {
   "state": "Tennessee",
   "rate": 0.0956
  },
  {
   "state": "Texas",
   "rate": 0.082
  },
  {
   "state": "Utah",
   "rate": 0.0732
  },
  {
   "state": "Vermont",
   "rate": 0.0637
  },
  {
   "state": "Virginia",
   "rate": 0.0577
  },
  {
   "state": "Washington",
   "rate": 0.0943
  },
  {
   "state": "West Virginia",
   "rate": 0.0657
  },
  {
   "state": "Wisconsin",
   "rate": 0.057
  },
  {
   "state": "Wyoming",
   "rate": 0.0544
  }
 ],
 "materials": [
  {
   "cat": "Acrylic",
   "item": "Black - 1/2\" - 4x8 - Acrylic",
   "cost": 337.68,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Black - 1/4\" - 4x8 - Acrylic",
   "cost": 185,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Black - 1/8\" - 4x8 - Acrylic",
   "cost": 100.24,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/2\" - 4x8 - Acrylic",
   "cost": 316.31,
   "size": "48L x 96W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/2\" - 5x8 - Acrylic",
   "cost": 306,
   "size": "60L x 96W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/2\" - 6x8 - Acrylic",
   "cost": 365,
   "size": "72L x 96W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/4\" - 6x8 - Acrylic",
   "cost": 240,
   "size": "72L x 96W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/8\" - 4x8 - Acrylic",
   "cost": 85.96,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 3/4\" - 4x8 - Acrylic",
   "cost": 557.65,
   "size": "48L x 96W x 0.75H in"
  },
  {
   "cat": "Acrylic",
   "item": "Milk - 1/2\" - 4x8 - Acrylic",
   "cost": 316.02,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Milk - 1/4\" - 4x8 - Acrylic",
   "cost": 185,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Milk - 1/8\" - 4x10 - Acrylic",
   "cost": 120,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Milk - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/2\" - 4x8 - Acrylic",
   "cost": 375,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/4\" - 4x10 - Acrylic",
   "cost": 209.38,
   "size": "120L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/4\" - 4x8 - Acrylic",
   "cost": 195,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Smoke Gray - 1/2\" - 4x8 - Acrylic",
   "cost": 605.09,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Smoke Gray - 1/4\" - 4x8 - Acrylic",
   "cost": 239.01,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Smoke Gray - 1/8\" - 4x8 - Acrylic",
   "cost": 175.98,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 1/2\" - 4x8 - Acrylic",
   "cost": 319,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 1/4\" - 4x8 - Acrylic",
   "cost": 209.02,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 1/8\" - 4x8 - Acrylic",
   "cost": 104,
   "size": "48L x 96W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 3/4\" - 4x8 - Acrylic",
   "cost": 445,
   "size": "96L x 48W x 0.75H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/4\" - 4x8 - Acrylic",
   "cost": 160,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/4\" - 5x8 - Acrylic",
   "cost": 188.38,
   "size": "96L x 60W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/8\" - 5x8 - Acrylic",
   "cost": 138.79,
   "size": "96L x 60W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/8\" - 6x8 - Acrylic",
   "cost": 134,
   "size": "96L x 72W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Milk - 1/8\" - 4x10 - Acrylic",
   "cost": 120,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Milk - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/2\" - 4x8 - Acrylic",
   "cost": 375,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/4\" - 4x10 - Acrylic",
   "cost": 209.38,
   "size": "120L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/4\" - 4x8 - Acrylic",
   "cost": 195,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "P95 - 1/8\" - 4x8 - Acrylic",
   "cost": 95,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Smoke Gray - 1/2\" - 4x8 - Acrylic",
   "cost": 605.09,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "Smoke Gray - 1/4\" - 4x8 - Acrylic",
   "cost": 239.01,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Smoke Gray - 1/8\" - 4x8 - Acrylic",
   "cost": 175.98,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 1/2\" - 4x8 - Acrylic",
   "cost": 319,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 1/4\" - 4x8 - Acrylic",
   "cost": 209.02,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 1/8\" - 4x8 - Acrylic",
   "cost": 104,
   "size": "48L x 96W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "White Opaque - 3/4\" - 4x8 - Acrylic",
   "cost": 445,
   "size": "96L x 48W x 0.75H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/4\" - 4x8 - Acrylic",
   "cost": 160,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/4\" - 5x8 - Acrylic",
   "cost": 188.38,
   "size": "96L x 60W x 0.25H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/8\" - 5x8 - Acrylic",
   "cost": 138.79,
   "size": "96L x 60W x 0.13H in"
  },
  {
   "cat": "Acrylic",
   "item": "Clear - 1/8\" - 6x8 - Acrylic",
   "cost": 134,
   "size": "96L x 72W x 0.13H in"
  },
  {
   "cat": "Aluminum",
   "item": "Angled-Bar - Sharp Corner - 1/8\" - 2\" x 2\" x 16ft",
   "cost": 60,
   "size": "192L x 2W x 2H in"
  },
  {
   "cat": "Aluminum",
   "item": "Round Tube - 1/8\" Wall - 6\" x 20ft",
   "cost": 360,
   "size": "240L x 6W in"
  },
  {
   "cat": "Aluminum",
   "item": "Sheet - 1/4\" 4x10",
   "cost": 800,
   "size": "120L x 48W x 0.25H in"
  },
  {
   "cat": "Aluminum",
   "item": "Sheet - 1/4\" 4x8",
   "cost": 650,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "Aluminum",
   "item": "Sheet - 1/8\" 4x10",
   "cost": 420,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "Aluminum",
   "item": "Sheet - 1/8\" 4x8",
   "cost": 330,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 1\" x 1\" x 20ft",
   "cost": 68,
   "size": "240L x 1W x 1H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 1\" x 3\" x 24ft",
   "cost": 190,
   "size": "288L x 1W x 3H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 1\" x 4\" x 24ft",
   "cost": 228,
   "size": "288L x 1W x 4H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 1\" x 6\" x 24ft",
   "cost": 320,
   "size": "288L x 1W x 6H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 1.5\" x 1.5\" x 20ft",
   "cost": 110,
   "size": "240L x 1.5W x 1.5H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 1.5\" x 2.5\" x 24ft",
   "cost": 155,
   "size": "288L x 1.5W x 2.5H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 2\" x 10\" x 24ft",
   "cost": 360,
   "size": "288L x 10W x 2H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 2\" x 2\" x 20ft",
   "cost": 150,
   "size": "240L x 2W x 2H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 2\" x 3\" x 24ft",
   "cost": 180,
   "size": "288L x 2W x 3H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 2\" x 4\" x 24ft",
   "cost": 175,
   "size": "288L x 2W x 4H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 2\" x 6\" x 20ft",
   "cost": 306.67,
   "size": "240L x 2W x 6H in"
  },
  {
   "cat": "Aluminum",
   "item": "Tube - 1/8\" Wall - 2.5\" x 2.5\" x 24ft",
   "cost": 200,
   "size": "288L x 2.5W x 2.5H in"
  },
  {
   "cat": "Dibond",
   "item": "Black - Gloss - 1/8\" - 4x10 - Dibond",
   "cost": 139.25,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "Dibond",
   "item": "Black - Gloss - 1/8\" - 4x8 - Dibond",
   "cost": 103.16,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Dibond",
   "item": "Black - Gloss - 1/8\" - 5x10 - Dibond",
   "cost": 130.25,
   "size": "120L x 60W x 0.13H in"
  },
  {
   "cat": "Dibond",
   "item": "White - Gloss - 1/8\" - 4x8 - Dibond",
   "cost": 138,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Dibond",
   "item": "White - Gloss - 1/8\" - 5x10 - Dibond",
   "cost": 230.03,
   "size": "120L x 60W x 0.13H in"
  },
  {
   "cat": "Dibond",
   "item": "White - Matte - 1/8\" - 4x8 - Dibond",
   "cost": 89.98,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Gaitorboard",
   "item": "1/2\" - 4x8 - Gaitorboard",
   "cost": 115.48,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "Laminate",
   "item": "Black - Gloss - 4x8 - Laminate",
   "cost": 93.76,
   "size": "96L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Black - Gloss - 5x12 - Laminate",
   "cost": 175.8,
   "size": "144L x 60W in"
  },
  {
   "cat": "Laminate",
   "item": "Black - Matte - 4x8 - Laminate",
   "cost": 82.56,
   "size": "96L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Black - Matte - 5x12 - Laminate",
   "cost": 154.8,
   "size": "144L x 60W in"
  },
  {
   "cat": "Laminate",
   "item": "White - Gloss - 4x10 - Laminate",
   "cost": 68.4,
   "size": "96L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "White - Gloss - 4x8 - Laminate",
   "cost": 54.72,
   "size": "96L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "White - Gloss - 5x12 - Laminate",
   "cost": 102.6,
   "size": "144L x 60W in"
  },
  {
   "cat": "Laminate",
   "item": "White - Matte - 4x10 - Laminate",
   "cost": 103.2,
   "size": "120L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "White - Matte - 4x8 - Laminate",
   "cost": 92.48,
   "size": "96L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Gray - Gloss - 4x10 - Laminate",
   "cost": 170.52,
   "size": "120L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Gray - Matte - 4x10 - Laminate",
   "cost": 138.55,
   "size": "120L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Aged Ash - Textured - 4x8 - Laminate",
   "cost": 69.44,
   "size": "96L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Aged Ash - Textured - 5x12 - Laminate",
   "cost": 128.4,
   "size": "144L x 60W in"
  },
  {
   "cat": "Laminate",
   "item": "Camel Elm - Matte - 4x8 - Laminate",
   "cost": 76.98,
   "size": "96L x 48W x 96H in"
  },
  {
   "cat": "Laminate",
   "item": "Camel Elm - Matte - 5x12 - Laminate",
   "cost": 141.91,
   "size": "96L x 60W x 144H in"
  },
  {
   "cat": "Laminate",
   "item": "Bleached Legno - Matte - 4x10 - Laminate",
   "cost": 76.8,
   "size": "120L x 48W in"
  },
  {
   "cat": "Laminate",
   "item": "Bleached Legno - Matte - 4x8 - Laminate",
   "cost": 61.44,
   "size": "96L x 48W in"
  },
  {
   "cat": "Lighting",
   "item": "LED 8W Adjustable Gimbal Light",
   "cost": 32.4,
   "size": "4L x 2.25W x 1.4H in"
  },
  {
   "cat": "Lighting",
   "item": "RGBW LED STRIP (price Per ft)",
   "cost": 5.26,
   "size": ""
  },
  {
   "cat": "Lighting",
   "item": "RGBW LED Strip Premium (price per ft)",
   "cost": 10.89,
   "size": ""
  },
  {
   "cat": "Lighting",
   "item": "Driver & Power Supply",
   "cost": 39.5,
   "size": ""
  },
  {
   "cat": "Lighting",
   "item": "Controller",
   "cost": 69.8,
   "size": ""
  },
  {
   "cat": "PVC",
   "item": "1\" - 4x8 - PVC",
   "cost": 358.72,
   "size": "96L x 48W x 1H in"
  },
  {
   "cat": "PVC",
   "item": "Black - 1/2\" - 4x8 - PVC",
   "cost": 153,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "PVC",
   "item": "Black - 1/2\" - 5x10 - PVC",
   "cost": 231.92,
   "size": "120L x 60W x 0.5H in"
  },
  {
   "cat": "PVC",
   "item": "Black - 1/8\" - 4x10 - PVC",
   "cost": 44.64,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "PVC",
   "item": "Black - 1/8\" - 4x8 - PVC",
   "cost": 42,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "PVC",
   "item": "Gray - 1/8\" - 4x8 - PVC",
   "cost": 55.32,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "PVC",
   "item": "White - 1/2\" - 4x8 - PVC",
   "cost": 146,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "PVC",
   "item": "White - 1/2\" - 5x10 - PVC",
   "cost": 177,
   "size": "120L x 60W x 0.5H in"
  },
  {
   "cat": "PVC",
   "item": "White - 1/4\" - 4x8 - PVC",
   "cost": 78,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "PVC",
   "item": "White - 1/8\" - 4x10 - PVC",
   "cost": 41,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "PVC",
   "item": "White - 1/8\" - 4x8 - PVC",
   "cost": 35.38,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "SEGTrack",
   "item": "SEG Track - 16FT",
   "cost": 75,
   "size": "192L in"
  },
  {
   "cat": "Steel",
   "item": "Flat Bar - 1/8\" - 2.5\" x 20ft",
   "cost": 36,
   "size": "240L x 2.5W x 0.13H in"
  },
  {
   "cat": "Steel",
   "item": "Flat Bar - 1/8\" - 3\" x 20ft",
   "cost": 40,
   "size": "240L x 3W x 0.13H in"
  },
  {
   "cat": "Steel",
   "item": "Sheet - 1/4\" - 4x10",
   "cost": 450,
   "size": "120L x 48W x 0.25H in"
  },
  {
   "cat": "Steel",
   "item": "Sheet - 1/8\" - 4x10",
   "cost": 240,
   "size": "120L x 48W x 0.13H in"
  },
  {
   "cat": "Steel",
   "item": "Sheet - 1/8\" - 4x8",
   "cost": 220,
   "size": "96L x 48W x 0.13H in"
  },
  {
   "cat": "Steel",
   "item": "Tube - Square - 1/4\" Wall - 2.5\" x 2.5\" x 20ft",
   "cost": 118,
   "size": "240L x 2.5W x 2.5H in"
  },
  {
   "cat": "Steel",
   "item": "Tube - Square - 1/8\" Wall - 2\" x 2\" x 24ft",
   "cost": 80,
   "size": "288L x 2W x 2H in"
  },
  {
   "cat": "Steel",
   "item": "Tube - Square - 1/8\" Wall - 2.5\" x 2.5\" x 24ft",
   "cost": 88,
   "size": "288L x 2.5W x 2.5H in"
  },
  {
   "cat": "Steel",
   "item": "Tube - Square - 1/8\" Wall - 3\" x 3\" x 24ft",
   "cost": 122,
   "size": "288L x 3W x 3H in"
  },
  {
   "cat": "Steel",
   "item": "H-Bar - 1/20 Wall Thickness x 0.7 x 1.06 x 6ft",
   "cost": 16.33,
   "size": "72L x 0.7W x 1.06H in"
  },
  {
   "cat": "Steel",
   "item": "U-Channel - 1/16 Wall Thickness - 3/4 x 3/4 x 8ft",
   "cost": 26,
   "size": "96L x 0.75W x 0.75H in"
  },
  {
   "cat": "Steel",
   "item": "Z-Bar - 1/8 Wall Thickness x 2-1/2 x 1-1/4 x 6ft",
   "cost": 58.34,
   "size": "72L x 2.5W x 1.25H in"
  },
  {
   "cat": "Ultraboard",
   "item": "White - 1/2\" - 5x10 - Ultraboard",
   "cost": 148,
   "size": "120L x 60W x 0.5H in"
  },
  {
   "cat": "wood",
   "item": "Bender Board - 3/8\" - 4x8",
   "cost": 54.4,
   "size": "96L x 48W x 0.38H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 1/2\" - 4x10",
   "cost": 43.5,
   "size": "120L x 48W x 0.5H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 1/2\" - 4x8",
   "cost": 29,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 1/4\" - 4x10",
   "cost": 25.39,
   "size": "120L x 48W x 0.25H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 1/4\" - 4x12",
   "cost": 37.4,
   "size": "144L x 48W x 0.25H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 1/4\" - 4x8",
   "cost": 21.38,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 1-1/2\" - 4x10",
   "cost": 110.6,
   "size": "120L x 48W x 1.5H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 3/4\" - 4x8",
   "cost": 38.5,
   "size": "96L x 48W x 0.75H in"
  },
  {
   "cat": "wood",
   "item": "MDF - Fiberboard - 1/4\" - 4x12",
   "cost": 38.6,
   "size": "144L x 48W x 0.25H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Lauan - 1/4\" - 4x8",
   "cost": 35.6,
   "size": "96L x 48W x 0.25H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Russian Birch - 3/4\" - 5x10",
   "cost": 198.49,
   "size": "120L x 60W x 0.75H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Shop Maple - 1/2\" - 4x10",
   "cost": 126,
   "size": "120L x 48W x 0.5H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Shop Maple - 1/2\" - 4x8",
   "cost": 51.2,
   "size": "96L x 48W x 0.5H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Shop Maple - 3/4\" - 4x10",
   "cost": 135,
   "size": "120L x 48W x 0.75H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Shop Maple - 3/4\" - 4x8",
   "cost": 67.2,
   "size": "96L x 48W x 0.75H in"
  },
  {
   "cat": "wood",
   "item": "MDF - 3/4\" - 5x12",
   "cost": 112.6,
   "size": "144L x 60W x 0.75H in"
  },
  {
   "cat": "wood",
   "item": "Plywood - Shop Birch - 1\" - 4x10",
   "cost": 175,
   "size": "120L x 48W x 1H in"
  }
 ],
 "inventory": [
  {
   "sku": "#IK-A-GW-L-1949",
   "name": "Interactive Kiosk - Angled - Gloss White - Lit - 19 x 49",
   "cat": "A/V",
   "cost": 12.5,
   "retail": 125.0,
   "owned": 4,
   "hrs": 0.5
  },
  {
   "sku": "#IK-A-GW-WG-4243",
   "name": "Interactive Kiosk - Angled - Gloss White - Wood Grain - 42 x 43",
   "cat": "A/V",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 4,
   "hrs": 0.5
  },
  {
   "sku": "#IKFC-GW-163237",
   "name": "Interactive Kiosk Filler Cabinet - Gloss White - 16 x 32 x 37",
   "cat": "A/V",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 0.5
  },
  {
   "sku": "#testitemfordamages",
   "name": "TEST ITEM FOR DAMAGES",
   "cat": "A/V",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#MMI-MB-33x52",
   "name": "Monitor Mount Insert - Matte Black - 33 x 52",
   "cat": "A/V",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#MS-GW-32x17x33",
   "name": "Monitor Shroud - Gloss White - 32 x 17 x 33",
   "cat": "A/V",
   "cost": 45.0,
   "retail": 450.0,
   "owned": 2,
   "hrs": 0.5
  },
  {
   "sku": "#MS-GW-32x53x5",
   "name": "Monitor Shroud - Gloss White - 32 x 53 x 5",
   "cat": "A/V",
   "cost": 45.0,
   "retail": 450.0,
   "owned": null,
   "hrs": 0.5
  },
  {
   "sku": "#MS-GW-35x55",
   "name": "Monitor Shroud - Gloss White - 35 x 55",
   "cat": "A/V",
   "cost": 45.0,
   "retail": 450.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AVS-GW-6x17x34",
   "name": "AV Shelf - Gloss White - 6 x 17 x 34",
   "cat": "A/V",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#AVS-MB-6x17x34",
   "name": "AV Shelf - Matte Black - 6 x 17 x 34",
   "cat": "A/V",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#IPDS-P-B-151554",
   "name": "IPad Stand - Pro - Black - 15 x 15 x 54",
   "cat": "A/V",
   "cost": 12.5,
   "retail": 125.0,
   "owned": 4,
   "hrs": 0.5
  },
  {
   "sku": "#IP-TB-F-14x14x45-HB",
   "name": "iPad - Tablet Stand - Fixed W/ Home Button",
   "cat": "A/V",
   "cost": 12.5,
   "retail": 125.0,
   "owned": 6,
   "hrs": 0.5
  },
  {
   "sku": "#MS-SS-422790",
   "name": "Monitor Stand - Single Sided - 42 x 27 x 90",
   "cat": "A/V",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 6,
   "hrs": 0.5
  },
  {
   "sku": "#AS-A-168x59x196",
   "name": "Archway Structure - Anodized - 196 x 59 x 196",
   "cat": "Architecture",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#StargateLeg-U-19192",
   "name": "Stargate Leg - Unfinished - 19 x 19 x 2",
   "cat": "Architecture",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#EC-W-W-8x95.20",
   "name": "End Cap - Wood - White - 8 x 95.20",
   "cat": "BeMatrix",
   "cost": 3.0,
   "retail": 12.0,
   "owned": 23,
   "hrs": 0.0
  },
  {
   "sku": "#BM-BP-1939",
   "name": "BeMatrix - Base Plate - 19 x 39",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 31,
   "hrs": 0.833361714764633
  },
  {
   "sku": "#BM-BP-1939-F",
   "name": "BeMatrix - Base Plate - 19 x 39 - w/ Feet",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 12,
   "hrs": 0.833361714764633
  },
  {
   "sku": "#BMCC-95.20",
   "name": "BMCC - 95.20 - Curved Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 3,
   "hrs": 9.07382847693706e-08
  },
  {
   "sku": "#CB-9-8-10",
   "name": "Concrete Block",
   "cat": "BeMatrix",
   "cost": 2.0,
   "retail": 20.0,
   "owned": 34,
   "hrs": 9.07382847693706e-08
  },
  {
   "sku": "#DW-GB-28x14x2",
   "name": "Door Window - Gloss Black - 28 x 14 x 2",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DW-GW-28x62x2",
   "name": "Door Window - Gloss White - 28 x 62 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#LH-BM-1283",
   "name": "Light Header - Matte Black - 12 x 83 x 1",
   "cat": "BeMatrix",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Unit Finance-DW-SEG-28238",
   "name": "Unit Finance - Door Window - SEG - 28 x 2 x 38",
   "cat": "BeMatrix",
   "cost": 7.5,
   "retail": 75.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BM-AB-GA-19x19",
   "name": "BeMatrix - Arch Brace - Green Angled- 19 x 19",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 1,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WA-19x19",
   "name": "BeMatrix - Arch Brace - White Angled - 19 x 19",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 10,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WR-2R",
   "name": "BeMatrix - Arch Brace - White Radius - 2R",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 50,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-117",
   "name": "BeMatrix - Arch Brace - White Straight - 117",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 10,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-19",
   "name": "BeMatrix - Arch Brace - White Straight - 19",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 14,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-39",
   "name": "BeMatrix - Arch Brace - White Straight - 39",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 9,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-41.5",
   "name": "BeMatrix - Arch Brace - White Straight - 41.5",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 4,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-56",
   "name": "BeMatrix - Arch Brace - White Straight - 56",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 8,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-78",
   "name": "BeMatrix - Arch Brace - White Straight - 78",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 4,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-95",
   "name": "BeMatrix - Arch Brace - White Straight - 95",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 10,
   "hrs": 0.3
  },
  {
   "sku": "#BM-AB-WS-97.65",
   "name": "BeMatrix - Arch Brace - White Straight - 97.65",
   "cat": "BeMatrix",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 10,
   "hrs": 0.3
  },
  {
   "sku": "# BMC-39.06-2S",
   "name": "BMC - 39.06 - 2 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 45,
   "hrs": 0.2
  },
  {
   "sku": "# BMC-56.14-2S",
   "name": "BMC - 56.14 - 2 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "# BMC-66.50-2S",
   "name": "BMC - 66.50 - 2 Slot Corner",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 20.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "# BMC-95.20-2S",
   "name": "BMC - 95.20 - 2 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 51,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-102",
   "name": "BMC - SEG - 102 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-117.17",
   "name": "BMC - SEG - 117.17 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 66,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-17.09",
   "name": "BMC - SEG - 17.09 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 13,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-18.37",
   "name": "BMC - SEG - 18.37 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 3,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-19.17",
   "name": "BMC - SEG - 19.17 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 3,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-19.53",
   "name": "BMC - SEG - 19.53 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 60,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-21.97",
   "name": "BMC - SEG - 21.97- 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 38,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-24.41",
   "name": "BMC - SEG - 24.41 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 2,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-26.85",
   "name": "BMC - SEG - 26.85 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 6,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-28",
   "name": "BMC - SEG - 28 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-29.29",
   "name": "BMC - SEG - 29.29 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 5,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-34.17",
   "name": "BMC - SEG - 34.17 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 9,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-36.61",
   "name": "BMC - SEG - 36.61 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMC-39.06",
   "name": "BMC - SEG - 39.06 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 50,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-41.5",
   "name": "BMC - SEG - 41.5 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 6,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-4-THREAD-SEG-117.17",
   "name": "BMC - 4 THREAD - 117.17 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#BMC-54",
   "name": "BMC - SEG - 54 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-56.14",
   "name": "BMC - SEG - 56.14 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 58,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-58.59",
   "name": "BMC - SEG - 58.59 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMC-61.37",
   "name": "BMC - SEG - 61.37 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-73.23",
   "name": "BMC - SEG - 73.23 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 4,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-78.11",
   "name": "BMC - SEG - 78.11 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 39,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-85.45",
   "name": "BMC - SEG - 85.45 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMC-9.76",
   "name": "BMC - SEG - 9.76 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 2,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-95.20",
   "name": "BMC - SEG - 95.20 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 132,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-97.64",
   "name": "BMC - SEG - 97.64 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "#BMC-98",
   "name": "BMC - SEG - 98 - 4 Slot Corner",
   "cat": "BeMatrix",
   "cost": 4.0,
   "retail": 40.0,
   "owned": 4,
   "hrs": 0.2
  },
  {
   "sku": "#BMAF-14.64x35.70",
   "name": "BMAF - 14.64 x 35.70",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMAF-14.64x39.06",
   "name": "BMAF - 14.64 x 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-17.08x21.97",
   "name": "BMAF - 17.08 x 21.97",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMAF-21.97x46.38",
   "name": "BMAF - 21.97 x 46.38",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-26.76x117.18",
   "name": "BMAF - 26.76 x 117.18",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-28.75x58.56x51.06",
   "name": "BMAF - 28.75 x 58.56 x 51.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 8,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-35.02x95.20",
   "name": "BMAF - 35.02 x 95.20",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 64,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-39.06x39.06",
   "name": "BMAF - 39.06 x 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 19,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-39.06x46.38",
   "name": "BMAF - 39.06 x 46.38",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 50,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-39.06x53.71",
   "name": "BMAF - 39.06 x 53.71",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMAF-39.06x95.20",
   "name": "BMAF-39.06 x 95.20",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 10,
   "hrs": 1.0
  },
  {
   "sku": "#BMPF-16R-19",
   "name": "BMPF - 16R - 19 - Pie Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 10,
   "hrs": 1.0
  },
  {
   "sku": "#BMPF-16R-19-52mm",
   "name": "BMPF - 16R - 19 - Pie Frame - 52mm",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 14,
   "hrs": null
  },
  {
   "sku": "#BMPF-16R-39",
   "name": "BMPF - 16R - 39 - Pie Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": null,
   "hrs": 1.0
  },
  {
   "sku": "#PF-W-16R-19",
   "name": "Pie Frame - Wood - 16R - 19",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PF-W-16R-39",
   "name": "Pie Frame - Wood - 16R - 39",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#SEGWF-L-78x78",
   "name": "SEG Window Frame - Lit - 78 x 78",
   "cat": "BeMatrix",
   "cost": 125.0,
   "retail": 500.0,
   "owned": 2,
   "hrs": 9.07382847693706e-08
  },
  {
   "sku": "#ADF-39.06x95.20",
   "name": "Aluvision Door Frame - 39.06 x 95.20",
   "cat": "BeMatrix",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#BMDF-39.06x78.11",
   "name": "BM Door - 39.06 x 78.11 - Right Hinge",
   "cat": "BeMatrix",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": 1.5
  },
  {
   "sku": "#BMDF-39.06x95.20",
   "name": "BM Door Frame - 39.06 x 95.20",
   "cat": "BeMatrix",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 27,
   "hrs": 1.5
  },
  {
   "sku": "#BMDLC",
   "name": "BM Door Lock Conversion Stick",
   "cat": "BeMatrix",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 4,
   "hrs": 1.5
  },
  {
   "sku": "#BM-KPDF",
   "name": "BeMatrix - Key Pad Door Frame - 39 x 95",
   "cat": "BeMatrix",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 8,
   "hrs": 1.5
  },
  {
   "sku": "#BM-KPDS",
   "name": "BeMatrix - Key Pad Door Set - 39 x 95",
   "cat": "BeMatrix",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 8,
   "hrs": 1.5
  },
  {
   "sku": "#DF-GW-LHO-95394",
   "name": "Door Frame - Left - Gloss White - 39 x 95",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DW-CWG-41x6x95",
   "name": "Door Window - Camel Elm - 41 x 6 x 95",
   "cat": "BeMatrix",
   "cost": 45.0,
   "retail": 450.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "# BMRF-1R-117.17",
   "name": "BMRF - 1R - 117.17",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-1R-19.53",
   "name": "BMRF - 1R - 19.53",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-1R-39.06",
   "name": "BMRF - 1R - 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 12,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-1R-95.20",
   "name": "BMRF - 1R - 95.20",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 22,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-2R-19.53",
   "name": "BMRF - 2R - 19.53",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 10,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-2R-39.06",
   "name": "BMRF - 2R - 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 47,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-2R-95.20",
   "name": "BMRF - 2R - 95.20",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 36,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-3R-17.09",
   "name": "BMRF - 3R - 17.09",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 31,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-3R-39.09",
   "name": "BMRF - 3R - 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 57,
   "hrs": null
  },
  {
   "sku": "# BMRF-5R-117.17",
   "name": "BMRF - 5R - 117.17",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-5R-19.53",
   "name": "BMRF - 5R - 19.53",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 6,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-5R-39.06",
   "name": "BMRF - 5R - 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 10,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-5R-78.11",
   "name": "BMRF - 5R - 78.11",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "# BMRF-5R-95.20",
   "name": "BMRF - 5R - 95.20",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 10,
   "hrs": 1.0
  },
  {
   "sku": "#BMRF-10R-117.17",
   "name": "BMRF - 10R - 117.17",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 9,
   "hrs": 1.0
  },
  {
   "sku": "#BMRF-10R-39.06",
   "name": "BMRF - 10R - 39.06",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 16,
   "hrs": 1.0
  },
  {
   "sku": "#BMRF-10R-56.14",
   "name": "BMRF - 10R - 56.14",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 14,
   "hrs": 1.0
  },
  {
   "sku": "#BMRF-10R-95.20",
   "name": "BMRF - 10R - 95.20",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 21,
   "hrs": 1.0
  },
  {
   "sku": "#BMRF-WP-2R-95.20",
   "name": "BMRF - Wooden Panel - 2R - 95",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMRF-WP-5R-117.17",
   "name": "BMRF - Wooden Panel - 5R - 117.17",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMRF-WP-SC-95.20",
   "name": "BMRF - Wooden Panel - S Curve - 95",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WP-C-1R-101058",
   "name": "BMRF - Wooden Panel - 1R - 58",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WP-C-1R-101078",
   "name": "BMRF - Wooden Panel - 1R - 78",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WP-C-1R-101095",
   "name": "BMRF - Wooden Panel - 1R - 95",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMF-10x117",
   "name": "BMF - 10 X 117 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-11.21x29.29",
   "name": "BMF - 11.21 x 29.29 Frame",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMF-12.20x39.06",
   "name": "BMF - 12.20 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 16,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-12.20x95.20",
   "name": "BMF - 12.20 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 17,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-12.21x117.17",
   "name": "BMF - 12.21 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-12.21x12.21",
   "name": "BMF - 12.21 x 12.21",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-13.50x117.18",
   "name": "BMF - 13.50 x 117.18 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-14.04x73.50",
   "name": "BMF - 14.04 x 73.50 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-14.64x117.18",
   "name": "BMF - 14.64 x 117.18 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-14.64x61.02",
   "name": "BMF - 14.64 x 61.02 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-14.65x78.12",
   "name": "BMF - 14.65 x 78.12",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-14.65x95.20",
   "name": "BMF - 14.65 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x117.17",
   "name": "BMF - 17.09 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 92,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x19.53",
   "name": "BMF - 17.09 X 19.53",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 19,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x26.85",
   "name": "BMF - 17.09 x 26.85 Frame",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMF-17.09x29.29",
   "name": "BMF - 17.09 x 29.29 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x34.17",
   "name": "BMF - 17.09 x 34.17",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMF-17.09x36.62",
   "name": "BMF - 17.09 x 36.62",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x39.06",
   "name": "BMF - 17.09 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 54,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x41.50",
   "name": "BMF - 17.09 x 41.50 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x56.14",
   "name": "BMF - 17.09 X 56.14 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 34,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x78.11",
   "name": "BMF - 17.09 x 78.11 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 76,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-17.09x95.20",
   "name": "BMF - 17.09 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 139,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x112.29",
   "name": "BMF - 19.53 x 112.29 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x117.17",
   "name": "BMF - 19.53 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 115,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x19.53",
   "name": "BMF - 19.53 x 19.53 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 34,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x21.97",
   "name": "BMF - 19.53 x 21.97 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x29.29",
   "name": "BMF - 19.53 x 29.29 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x36.62",
   "name": "BMF - 19.53 x 36.62",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x39.06",
   "name": "BMF - 19.53 X 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 34,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x56.14",
   "name": "BMF - 19.53 x 56.14 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 22,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x58.59",
   "name": "BMF - 19.53 x 58.59 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x78.11",
   "name": "BMF - 19.53 x 78.11 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 80,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x95.20",
   "name": "BMF - 19.53 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 101,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-19.53x97.64",
   "name": "BMF - 19.53 x 97.64 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 10,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x117.17",
   "name": "BMF - 21.97 X 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 28,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x26.85",
   "name": "BMF - 21.97 X 26.85 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x39.06",
   "name": "BMF - 21.97 X 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 31,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x56.14",
   "name": "BMF - 21.97 x 56.14 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x78.11",
   "name": "BMF - 21.97 x 78.11 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 11,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x82.99",
   "name": "BMF -21.97 x 82.99 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-21.97x95.20",
   "name": "BMF - 21.97 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 42,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-23x95.20",
   "name": "BMF - 23 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-24.41x78.12",
   "name": "BMF - 24.41 x 78.12 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-24.41x95.20",
   "name": "BMF - 24.41 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-26.85x117.17",
   "name": "BMF - 26.85 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 13,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-26.85x29.29",
   "name": "BMF - 26.85 x 29.29 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-26.85x39.06",
   "name": "BMF - 26.85 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 12,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-26.85x56.14",
   "name": "BMF - 26.85 x 56.14 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-26.85x95.20",
   "name": "BMF - 26.85 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 55,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-29.29x117.17",
   "name": "BMF - 29.29 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 14,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-29.29x29.29",
   "name": "BMF - 29.29 x 29.29",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-29.29x39.06",
   "name": "BMF - 29.29 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 12,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-29.29x56.14",
   "name": "BMF - 29.29 x 56.14 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 19,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-29.29x78.11",
   "name": "BMF - 29.29 x 78.11 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": null,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-29.29x95.20",
   "name": "BMF - 29.29 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 71,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-31.74x73.50",
   "name": "BMF - 31.74 X 73.50 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-34.17x78.11",
   "name": "BMF - 34.17 x 78.11 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-34.17x95.20",
   "name": "BMF - 34.17 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 9,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-36.62x39.06",
   "name": "BMF - 36.62 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x117.17",
   "name": "BMF - 39.06 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 316,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x39.06",
   "name": "BMF - 39.06 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 76,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x46.38",
   "name": "BMF - 39.06 x 46.38 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 11,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x48.82",
   "name": "BMF - 39.06 x 48.82 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 16,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x56.14",
   "name": "BMF - 39.06 x 56.14 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 139,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x73.24",
   "name": "BMF - 39.06 x 73.24 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMF-39.06x78.11",
   "name": "BMF - 39.06 x 78.11 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 144,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x95.20",
   "name": "BMF - 39.06 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 771,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-39.06x97.64",
   "name": "BMF - 39.06 x 97.64 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-48.82x95.20",
   "name": "BMF - 48.82 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-56.14x95.20",
   "name": "BMF - 56.14 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-58.58x95.20",
   "name": "BMF - 58.58 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-7x95.20",
   "name": "BMF - 7 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMF-9.76x117.17",
   "name": "BMF - 9.76 x 117.17 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": null,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-9.76x26.85",
   "name": "BMF - 9.76 x 26.85 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-9.76x39.06",
   "name": "BMF - 9.76 x 39.06 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 8,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-9.76x53.71",
   "name": "BMF - 9.76 x 53.71 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMF-9.76x58.59",
   "name": "BMF - 9.76 x 58.59 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-9.76x78.12",
   "name": "BMF - 9.76 x 78.12 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#BMF-9.76x95.20",
   "name": "BMF - 9.76 x 95.20 Frame",
   "cat": "BeMatrix",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 18,
   "hrs": 1.0
  },
  {
   "sku": "#BMF-9.87x17.09",
   "name": "BMF - 9.87 x 17.09",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#6141101TG",
   "name": "End Piece Textile Square 62 RAL 9006 TEC",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 100,
   "hrs": 0.0
  },
  {
   "sku": "#AVLB-112",
   "name": "Aluvision Light Bolt",
   "cat": "BeMatrix",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 10,
   "hrs": 0.0
  },
  {
   "sku": "#BM-90D-JS",
   "name": "BM - 90D Joining Sets",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 155,
   "hrs": 0.0
  },
  {
   "sku": "#BM-CS-CM8",
   "name": "BeMatrix - Ceiling Span - Connector M8",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 28,
   "hrs": 0.0
  },
  {
   "sku": "#BM-CS-DMK-D30 P",
   "name": "BeMatrix - Ceiling Span - DMK D30 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 26,
   "hrs": 0.0
  },
  {
   "sku": "#BM-CS-M8-5",
   "name": "BeMatrix - Ceiling Span - M8 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 10,
   "hrs": 0.0
  },
  {
   "sku": "#BM-KLDH",
   "name": "BeMatrix - Keyless Door Handle Set",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": 0.0
  },
  {
   "sku": "#DCC",
   "name": "Double Clamp Connector",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2281,
   "hrs": 0.0
  },
  {
   "sku": "#DFC-90D-3P",
   "name": "Door Frame Connector - 90D - 3 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 243,
   "hrs": 0.0
  },
  {
   "sku": "#DFC-L",
   "name": "Door Frame Connector - Left",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": 0.0
  },
  {
   "sku": "#DFC-R",
   "name": "Door Frame Connector - Right",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": 0.0
  },
  {
   "sku": "#DHPC-180D-3P-L",
   "name": "Door Hinged Plate Connector - 180D - 3 Pin - Left",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": 0.0
  },
  {
   "sku": "#DHPC-180D-3P-R",
   "name": "Door Hinged Plate Connector - 180D - 3 Pin - Right",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": 0.0
  },
  {
   "sku": "#DHS",
   "name": "Door Handle Set",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 49,
   "hrs": 0.0
  },
  {
   "sku": "#DMK-LCC90D",
   "name": "DMK-LCorner Connection Base 90D",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 352,
   "hrs": 0.0
  },
  {
   "sku": "#DoorCC",
   "name": "Door Clamp Connector",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 124,
   "hrs": 0.0
  },
  {
   "sku": "#FC-90D-4P",
   "name": "Frame Connector D30 90D - 4 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 199,
   "hrs": 0.0
  },
  {
   "sku": "#FC-90D-6P",
   "name": "Frame Connector 90D - 6 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 63,
   "hrs": 0.0
  },
  {
   "sku": "#FC-CAB-3P",
   "name": "Frame Connector - Custom Angle Bottom - 3 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": 0.0
  },
  {
   "sku": "#FC-CAT-3P",
   "name": "Frame Connector - Custom Angle Top - 3 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": 0.0
  },
  {
   "sku": "#FC-TP-6P",
   "name": "Frame Connector - T Plate - 6 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 112,
   "hrs": 0.0
  },
  {
   "sku": "#FPC-S-4P",
   "name": "Frame Plate Connector - Straight - 4 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 203,
   "hrs": 0.0
  },
  {
   "sku": "#FSC-FC",
   "name": "Frame Slot Connector - Frame to Corner",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 591,
   "hrs": 0.0
  },
  {
   "sku": "#HPC-180D-4P",
   "name": "Hinged Plate Connector - 180D - 4 Pin",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 18,
   "hrs": 0.0
  },
  {
   "sku": "#LCC-90D",
   "name": "L-Corner Connection Base 90D",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 244,
   "hrs": 0.0
  },
  {
   "sku": "#M8PC",
   "name": "M8 Pin Connector",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2741,
   "hrs": 0.0
  },
  {
   "sku": "#M8PC-no Flange",
   "name": "M8 Pin Connector - w/o Flange",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 19,
   "hrs": 0.0
  },
  {
   "sku": "#M8PDC",
   "name": "M8 Pin Door Connector",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 613,
   "hrs": 0.0
  },
  {
   "sku": "#PSS-CLIP",
   "name": "Panel Support Set",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1697,
   "hrs": 0.0
  },
  {
   "sku": "#TC-DC",
   "name": "Toolless Connector - Door to Corner",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 77,
   "hrs": 0.0
  },
  {
   "sku": "#VLP-3P-L",
   "name": "Variable L-Plate, 3 Pins, D30 - Left",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 25,
   "hrs": 0.0
  },
  {
   "sku": "#VLP-3P-R",
   "name": "Variable L-Plate, 3 Pins, D30 - Right",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": 0.0
  },
  {
   "sku": "#BLS-AA-5759122-ML",
   "name": "BeMatrix L-Shelf - Aged Ash - 57 x 59 x 12 x 2 - Middle Left",
   "cat": "BeMatrix",
   "cost": 10.0,
   "retail": 40.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#BLS-AA-5759122-MR",
   "name": "BeMatrix L-Shelf - Aged Ash - 57 x 59 x 12 x 2 - Middle Right",
   "cat": "BeMatrix",
   "cost": 10.0,
   "retail": 40.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#BLS-AA-971237-LL",
   "name": "BeMatrix L-Shelf - Aged Ash - 97 x 12 x 37 - Lower Left",
   "cat": "BeMatrix",
   "cost": 15.0,
   "retail": 60.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#BLS-AA-971237-LR",
   "name": "BeMatrix L-Shelf - Aged Ash - 97 x 12 x 37 - Lower Right",
   "cat": "BeMatrix",
   "cost": 15.0,
   "retail": 60.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#BMS-A-GW-11776",
   "name": "BeMatrix Shelf - Angled - Gloss White - 117 x 7 x 6",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-229122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 229 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-24122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 24 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 34,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-39122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 39 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-4682",
   "name": "BeMatrix Shelf - Ash Wood Grain - 46 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-50122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 50 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-56122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 56 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-58122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 58 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-78122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 78 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#BMS-AWG-95122",
   "name": "BeMatrix Shelf - Ash Wood Grain - 95.20 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMS-BG-65122",
   "name": "BeMatrix Shelf - Black Gloss - 65 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#BMS-BG-74122",
   "name": "BeMatrix Shelf - Black Gloss - 74 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-BM-39122",
   "name": "BeMatrix Shelf - Black Matte - 39 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 9,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-BM-56122",
   "name": "BeMatrix Shelf - Black Matte - 56 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-BM-60122",
   "name": "BeMatrix Shelf - Black Matte - 60 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 6,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-BM-78122",
   "name": "BeMatrix Shelf - Black Matte - 78 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BMS-C-GW-1982",
   "name": "BeMatrix Shelf - Charging - Gloss White - 19 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-DWG-24122",
   "name": "BeMatrix Shelf - Dark Wood Grain - 24 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-18122",
   "name": "BeMatrix Shelf - Gloss White - 18 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-19122",
   "name": "BeMatrix Shelf - Gloss White - 19 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-1982",
   "name": "BeMatrix Shelf - Gloss White - 19 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 5,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-24122",
   "name": "BeMatrix Shelves - Gloss White - 24 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-30122",
   "name": "BeMatrix Shelf - Gloss White - 30 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 6,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-3082",
   "name": "BeMatrix Shelf - Gloss White - 30 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-3482",
   "name": "BeMatrix - Shelf - Gloss White - 34 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-39122",
   "name": "BeMatrix Shelf - Gloss White - 39 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 14,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-3952",
   "name": "BeMatrix - Shelf - Gloss White - 39 x 5 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 26,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-43122",
   "name": "Bematrix Shelf - Gloss White - 43 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-56122",
   "name": "BeMatrix Shelf - Gloss White - 56 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 17,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-5682",
   "name": "BeMatrix Shelf - Gloss White - 56 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMS-GW-78122",
   "name": "BeMatrix Shelf - Gloss White - 78 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 5,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-GW-UCB-56152",
   "name": "BeMatrix Shelf - Gloss White - Undermount Clothes Bar - 56 x 15 x 2",
   "cat": "BeMatrix",
   "cost": 13.75,
   "retail": 55.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMS-LS-GW-74122",
   "name": "BeMatrix Shelves - L-Shape - Gloss White - 74 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BMS-MB-95122",
   "name": "BeMatrix Shelf - Matte Black - 95.20 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#BMS-W-16102",
   "name": "BeMatrix Shelf - Designer White - 16 x 10 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 6,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-1882",
   "name": "BeMatrix Shelf - Designer White - 18 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 16,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-30122",
   "name": "BeMatrix Shelf - Designer White - 30 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-3082",
   "name": "BeMatrix Shelf - Designer White - 30 x 8 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 9,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-34182",
   "name": "BeMatrix Shelf - Designer White - 34 x 18 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 10,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-39122",
   "name": "BeMatrix Shelf - Designer White - 39 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-50122",
   "name": "BeMatrix Shelf - Designer White - 50 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-56122",
   "name": "BeMatrix Shelf - Designer White - 56 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 8,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-71132-LED",
   "name": "BeMatrix Shelf - Designer White - 71 x 13 x 2 - Underlit",
   "cat": "BeMatrix",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#BMS-W-78122",
   "name": "BeMatrix Shelf - Designer White - 78 x 12 x 2",
   "cat": "BeMatrix",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 13,
   "hrs": 2.0
  },
  {
   "sku": "#PS-GW-95x14x10",
   "name": "Product Shelf - Gloss White - 95 x 14 x 10",
   "cat": "BeMatrix",
   "cost": 30.0,
   "retail": 300.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CBT-GW-DWG-30x42-TOP",
   "name": "Charging Bistro Table - Top - Unfinished - 30 x 42",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#CTK-GW-102x13x4",
   "name": "Crate Toe Kick - Gloss White - 107 x 13 x 4",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#D-AWG-28x33",
   "name": "Door - Ash Wood Grain - 28 x 33",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#DCC-GB-254028-CABINET",
   "name": "Demo Counter w/ Cabinet - Gloss Black - 25 x 40 x 28 - Cabinet",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DCC-GB-254028-COUNTER",
   "name": "Demo Counter w/ Cabinet - Gloss Black - 25 x 40 x 28 - Counter",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DCC-GB-254028-DOOR",
   "name": "Demo Counter w/ Cabinet - Gloss Black - 25 x 40 x 28 - Door",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#D-DWG-28x33",
   "name": "Door - Dark Wood Grain - 28 x 33",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#D-GG-28x33",
   "name": "Door - Gloss Gray - 28 x 33",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#D-GW-18x12",
   "name": "Door - Gloss White - 18 x 12",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#D-GW-28x33",
   "name": "Door - Gloss White - 28 x 33",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#DP-GW-37621",
   "name": "Divider Panel - Gloss White - 37 x 62 x 1",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LCC-SP-GW-41525",
   "name": "Spacer - Gloss White - 4 x 14 x 25",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LH-GB-1029",
   "name": "Literature Holder - Gloss Black - 10 x 2 x 9",
   "cat": "Cabinets",
   "cost": 10.0,
   "retail": 40.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#RS-A-AWG",
   "name": "Reception Shroud - Angled - Ash Wood Grain",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RS-A-CWG",
   "name": "Reception Shroud - Angled - Camel Wood Grain",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RS-A-DWG",
   "name": "Reception Shroud - Angled - Dark Wood Grain",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RS-A-GB",
   "name": "Reception Shroud - Angled - Gloss Black",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RS-A-GW",
   "name": "Reception Shroud - Angled - Gloss White",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#RS-A-L-AWG",
   "name": "Reception Shroud - Angled - Large - Ash Wood Grain",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RS-A-L-DWG",
   "name": "Reception Shroud - Angled - Large - Dark Wood Grain",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SDD-43177",
   "name": "Demo Door - Gloss White - 43 x 17 x 7",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SDD-SF-441711",
   "name": "Demo Door - Gloss White - 44 x 17 x 11",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DC-30x19x39",
   "name": "Demo Cabinet - 30 x 19 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 18,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LSCS-W-505040",
   "name": "L-Shape Cabinet with Surround - White - 50 x 50 x 40",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RCL-GW-S-392645",
   "name": "Reception Cabinet w/ Light - Angled - Gloss White - Small - 39 x 26 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CNTR-66x20x39-GW",
   "name": "Counter - 66 x 20 x 39 - Gloss White",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 20,
   "hrs": 1.0
  },
  {
   "sku": "#CNTR-723042",
   "name": "Counter - 72 x 30 x 42",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#CNTR-CWG-662440",
   "name": "Counter - Camel Wood Grain - 66 x 24 x 40",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CNTR-CWG-782440",
   "name": "Counter - Camel Wood Grain - 78 x 24 x 40",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CNTR-EL-GW-CL-782430",
   "name": "Counter - Edge Lit - Gloss White - Cabinet Leg - 78 x 24 x 30",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#CNTR-EL-GW-CL-L-782440",
   "name": "Counter - Edge Lit - Gloss White - Cabinet Leg - Left - 78 x 24 x 40",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#CNTR-EL-GW-CL-R-782440",
   "name": "Counter - Edge Lit - Gloss White - Cabinet Leg - Right - 78 x 24 x 40",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 7,
   "hrs": 1.0
  },
  {
   "sku": "#CNTR-EL-GW-L-632440",
   "name": "Counter Edge Lit - Gloss White - Left - Cabinet Leg - 63 x 24 x 40",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 6,
   "hrs": 1.0
  },
  {
   "sku": "#CNTR-EL-GW-R-632440",
   "name": "Counter Edge Lit - Gloss White - Right - Cabinet Leg - 63 x 24 x 40",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#LCC-L-GW-WG -943041",
   "name": "Linear Charging Counter - Large - Gloss White - Wood Grain - 94 x 30 x 41",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 2,
   "hrs": 1.0
  },
  {
   "sku": "#LCC-M-GW-DWG-722639",
   "name": "Linear Charging Counter - Medium - Gloss White - Dark Wood Grain - 72 x 26 x 39",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#LCC-M-GW-WG-722639",
   "name": "Linear Charging Counter - Medium - Gloss White - Wood Grain - 72 x 26 x 39",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 7,
   "hrs": 1.0
  },
  {
   "sku": "#LCC-S-GW-WG-482639",
   "name": "Linear Charging Counter - Small - Gloss White - Wood Grain - 48 x 26 x 39",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 7,
   "hrs": 1.0
  },
  {
   "sku": "#LC-GW-WG-742630",
   "name": "Layered Counter - Gloss White - Wood Grain - 74 x 26 x 30",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 3,
   "hrs": 1.0
  },
  {
   "sku": "#LC-GW-WG-742640",
   "name": "Layered Counter - Gloss White - Wood Grain - 74 x 26 x 40",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 4,
   "hrs": 1.0
  },
  {
   "sku": "#LDT-114x47x39",
   "name": "Linear Demo Top - 114 x 47 x 39",
   "cat": "Cabinets",
   "cost": 70.0,
   "retail": 700.0,
   "owned": 1,
   "hrs": 1.0
  },
  {
   "sku": "#CCT-GB-111x20x4",
   "name": "Crate Counter Top - Gloss Black - 111 x 20 x 4",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CT-30x62",
   "name": "Counter Top - 30 x 62",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": 0.000254320208108893
  },
  {
   "sku": "#CT-GW-36921",
   "name": "Countertop - Gloss White - 36 x 92 x 1",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CT-GW-45x20",
   "name": "Counter Top - Gloss White - 45 x 20",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CT-GW-47x20",
   "name": "Counter Top - Gloss White - 47 x 20",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CT-GW-54x19",
   "name": "Counter Top - Gloss White - 54 x 19",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CT-GW-74x19",
   "name": "Counter Top - Gloss White - 74 x 19",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CT-GW-88x20",
   "name": "Counter Top - Gloss White - 88 x 20",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CT-WG-72x28x1.5",
   "name": "Countertop - Wood Grain - 72 x 28 x 1.5",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": 0.000254320208108893
  },
  {
   "sku": "#SC-GW-37161.5",
   "name": "Serving Counter Top - Gloss White - 37 x 16 x 1.15",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SC-GW-57161",
   "name": "Serving Counter Top - Gloss White - 57 x 16 x 1",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#SC-GW-57161.5",
   "name": "Serving Counter Top - Gloss White - 57 x 16 x 1.5",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#90DDC-30x30x37",
   "name": "90 Degree Corner Cabinet - 30 x 30 x 37",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#90DDC-32x32x39",
   "name": "90 Degree Corner Cabinet - Ash Wood Grain - 32 x 32 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#90DDC-GW-32x32x39",
   "name": "90 Degree Corner Cabinet - Gloss White - 32 x 32 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AC-L-39x20x38",
   "name": "Apron Cabinet - Left Door - 39 x 20 x 38",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": null,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#AC-R-39x20x38",
   "name": "Apron Cabinet - Right Door - 39 x 20 x 38",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": null,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#BC-GB-39x24x37",
   "name": "Beta Cabinet - Gloss Black - 39 x 24 x 37",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BC-GG-39x24x37",
   "name": "Beta Cabinet - Gloss Gray - 39 x 24 x 37",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 19,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#CSC-MB-951838",
   "name": "Demo Cabinet - Credenza - Matte Black - 95 x 18 x 38",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DC-14x20x37",
   "name": "Demo Cabinet - 14 x 20 x 37",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 18,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-A-L-78x22x39",
   "name": "Demo Cabinet - Angled - Large - 78 x 22 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 20,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-A-M-56x22x39",
   "name": "Demo Cabinet - Angled - Medium - 56 x 22 x 39",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 56,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-A-M-56x22x39-PDC",
   "name": "Demo Cabinet - Angled - Medium - 56 x 22 x 39 - Product Display Case",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DC-A-S-39x22x39",
   "name": "Demo Cabinet - Angled - Small - 39 x 22 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 33,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-A-S-39x22x39-PDC",
   "name": "Demo Cabinet - Angled - Small - 39 x 22 x 39 - Product Display Case",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#DC-A-S-WG-39x22x39",
   "name": "Demo Cabinet - Angled - Small - Wood Grain - 39 x 22 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-AWG-30x19x39",
   "name": "Demo Cabinet - Ash Wood Grain - 30 x 19 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#DC-A-XL-117x22x39",
   "name": "Demo Cabinet - Angled - Extra Large - 117 x 22 x 39",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-A-GW-572840",
   "name": "Demo Counter w/ Cabinet - Angled - Gloss White - 57 x 28 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 7,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-A-GW-632830",
   "name": "Demo Counter w/ Cabinet - Angled - Gloss White - 63 x 28 x 30",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 6,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-A-GW-632840",
   "name": "Demo Counter w/ Cabinet - Angled - Gloss White - 63 x 28 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 5,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-A-GW-802840",
   "name": "Demo Counter w/ Cabinet - Angled - Gloss White - 80 x 28 x 40",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-GB-254028",
   "name": "Demo Counter w/ Cabinet - Gloss Black - 25 x 40 x 28",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#DCC-GW-254028",
   "name": "Demo Counter w/ Cabinet - Gloss White - 25 x 40 x 28",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 26,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-C-GW-552023",
   "name": "Demo Cabinet - Credenza - Gloss White - 55 x 20 x 23",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DCC-GW-592840",
   "name": "Demo Counter w/ Cabinet - Gloss White - 59 x 28 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 146,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-GW-65x34x30",
   "name": "Demo Counter w/ Cabinet - Gloss White - 65 x 34 x 30",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 6,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCC-HM-GW-56x34x40",
   "name": "Demo Counter w/ Cabinet - Half Moon - Gloss White - 56 x 34 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 0,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-C-WG-GW-552023",
   "name": "Demo Cabinet - Credenza - Wood Grain - Gloss White - 55 x 20 x 23",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DCD-GW-702839",
   "name": "Demo Cabinet w/ Drawers - Gloss White - 70 x 28 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 7,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-DWG-30x19x39",
   "name": "Demo Cabinet - Dark Wood Grain - 30 x 19 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#DC-GB-92x17x40",
   "name": "Demo Cabinet - Gloss Black - 92 x 17 x 40",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-GG-30x19x39",
   "name": "Demo Cabinet - Gloss Gray - 30 x 19 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#DC-GW-30x19x39",
   "name": "Demo Cabinet - Gloss White - 30 x 19 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#DC-GW-CWG-431623",
   "name": "Demo Cabinet - Gloss White - Camel Wood Grain - 43 x 16 x 23",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#DC-GW-WG-431623",
   "name": "Demo Cabinet - Gloss White - Ash Wood Grain - 43 x 16 x 23",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#DC-MB-46x15x37",
   "name": "Demo Cabinet - Matte Black - 46 x 15 x 37",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DCMF-36x23x34",
   "name": "Demo Cabinet w/ Metal Feet",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-N-L-56x20x39",
   "name": "Demo Cabinet - Niagra - Left - 56 x 20 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 3,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-N-R-56x20x39",
   "name": "Demo Cabinet - Niagra - Right - 56 x 20 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 3,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-P-GW-342239",
   "name": "Demo Cabinet - Pill - Gloss White - 34 x 22 x 39",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-T-M-56x22x39",
   "name": "Demo Cabinet - Trapezoid - Medium - 56 x 22 x 39",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 12,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-T-S-37x22x39",
   "name": "Demo Cabinet - Trapezoid - Small - 37 x 22 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#DC-V-GW-48x48x39",
   "name": "Demo Cabinet - V-Shaped - Gloss White - 48 x 48 x 39",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#DC-WM-GW-241328",
   "name": "Demo Cabinet - Wall Mount - Gloss White - 24 x 13 x 28",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#HC-A-GW-272935",
   "name": "Hospitality Cabinet - Angled - Gloss White - 27 x 29 x 35",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LDC-168x29x39",
   "name": "Large Demo Cabinet - 168 x 29 x 39",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LDC-44x19x37",
   "name": "Large Demo Cabinet",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 13,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LDC-79x23x35",
   "name": "Linear Demo Cabinet",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 3,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LDC-84x29x39",
   "name": "Large Demo Cabinet - 84 x 29 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": null,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LDC-A-102x19x39",
   "name": "Large Demo Cabinet - Angled - 102 x 19 x 39",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#LHC-A-GW-1152935",
   "name": "Large Hospitality Cabinet - Angled - Gloss White - 115 x 29 x 35",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#RDC-51x28x40",
   "name": "Reflection Demo Cabinet - 51 x 28 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#RDC-64x28x40",
   "name": "Reflection Demo Cabinet - 64 x 28 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 5,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#RDCC-GW-695040",
   "name": "Round Demo Counter w/ Cabinet - Gloss White - 69 x 50 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 10,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#SC-44x25x37",
   "name": "Sink Cabinet - 44 x 25 x 37",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 2,
   "hrs": 3.0008111858845
  },
  {
   "sku": "#WSC-MB-742839",
   "name": "Demo Cabinet - Matte Black - 74 x 28 x 39",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BC-2P-GW-64x64x42",
   "name": "Bar Counter - 2 Piece - Gloss White - 64 x 64 x 42",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 300.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#BC-3P-GW-64x64x42",
   "name": "Bar Counter - 3 Piece - Gloss White - 64 x 64 x 42",
   "cat": "Cabinets",
   "cost": 90.0,
   "retail": 300.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#BC-C-GW-64x64x42",
   "name": "Bar Counter - Center - Gloss White - 64 x 64 x 42",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#BC-GW-64x64x42",
   "name": "Bar Counter - Gloss White - 64 x 64 x 42",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BC-L-GW-64x64x42",
   "name": "Bar Counter - Left - Gloss White - 64 x 64 x 42",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#BC-R-GW-64x64x42",
   "name": "Bar Counter - Right - Gloss White - 64 x 64 x 42",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CC-GW-GB-111x83x40",
   "name": "Crate Counter - Gloss White - Gloss Black - 111 x 83 x 40",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HC-DWG-561843",
   "name": "Hospitality Cabinet - Dark Wood Grain - 56 x 18 x 43",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#HC-FS-GW-662239",
   "name": "Hospitality Cabinet - Freezer Shroud - Gloss White - 66 x 22 x 39",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#HC-FS-GW-66x22x39",
   "name": "Hospitality w/ Fridge Shroud and Shield - Gloss White - 66 x 22 x 39",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HC-FS-GW-722640",
   "name": "Hospitality Cabinet with Fridge Shroud - Gloss White - 72 x 26 x 40",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HC-FT-GW-215039",
   "name": "Hospitality Cabinet - Flat Top - Gloss White - 21 x 50 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#HC-GW-126x24x41",
   "name": "Hospitality Cabinet - Gloss White - 126 x 24 x 41",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#HC-GW-215039",
   "name": "Hospitality Cabinet - Gloss White - 21 x 50 x 39",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#HC-GW-582040",
   "name": "Hospitality Cabinet - Gloss White - 58 x 20 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#HC-GW-722640",
   "name": "Hospitality Cabinet - Gloss White - 72 x 26 x 40",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#HC-GW-CWG-217139",
   "name": "Hospitality Cabinet - Gloss White - Camel Elm - 21 x 71 x 39",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HC-GW-DWG-215039",
   "name": "Hospitality Cabinet - Gloss White - Dark Woodgrain - 21 x 50 x 39",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 7,
   "hrs": 2.0
  },
  {
   "sku": "#HC-GW-LED-662039",
   "name": "Hospitality Cabinet - Gloss White - LED - 66 x 20 x 39",
   "cat": "Cabinets",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#HC-L-GW-672336",
   "name": "Hospitality Cabinet - Left - Gloss Black - 67 x 23 x 36",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HC-PT-GW-AWG-207239",
   "name": "Hospitality Cabinet - Pass Through w/ Fridge Shroud - Gloss White - Ash Wood Grain - 20 x 72 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#HC-PT-GW-DWG-207239",
   "name": "Hospitality Cabinet - Pass Through w/ Fridge Shroud - Gloss White - Dark Wood Grain - 20 x 72 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#HC-R-GW-672336",
   "name": "Hospitality Cabinet - Right - Gloss Black - 67 x 23 x 36",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HC-WG-267139",
   "name": "Hospitality Cabinet - Wood Grain - 26 x 71 x 39",
   "cat": "Cabinets",
   "cost": 85.0,
   "retail": 340.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#HC-WG-561843",
   "name": "Hospitality Cabinet - Wood Grain - 56 x 18 x 43",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#HC-WG-582040",
   "name": "Hospitality Cabinet - Wood Grain - 58 x 20 x 40",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#LSC-L-GW-924739",
   "name": "L-Shape Hospitality Reception Counter - Gloss White - Left - 92 x 47 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LSC-R-GW-924739",
   "name": "L-Shape Hospitality Reception Counter - Gloss White - Right - 92 x 47 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LSHRD-GW-WG-1106841",
   "name": "L-Shape Hospitality Reception Desk - Gloss White - Wood Grain - 110 x 68 x 41",
   "cat": "Cabinets",
   "cost": 90.0,
   "retail": 900.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#MFC-GW-202670",
   "name": "Mini-Fridge Cabinet - Gloss White - 20 x 26 x 70",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#MFC-GW-211943",
   "name": "Mini-Fridge Cabinet - Gloss White - 21 x 19 x 43",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 10,
   "hrs": 2.0
  },
  {
   "sku": "#MFC-GW-212139",
   "name": "Mini-Fridge Cabinet - Gloss White - 21 x 21 x 39",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#MFC-NTK-GW-211943",
   "name": "Mini-Fridge Cabinet - No Toekick - Gloss White - 21 x 19 x 43",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#RC-661939",
   "name": "Reception Counter - 66 x 19 x 39",
   "cat": "Cabinets",
   "cost": 35.0,
   "retail": 140.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#SC-GW-703921",
   "name": "Storage Cabinet - Gloss White - 70 x 39 x 21",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#SC-GW-DWG-703921",
   "name": "Storage Cabinet - Gloss White - Dark Wood Grain - 70 x 39 x 21",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 15,
   "hrs": 2.0
  },
  {
   "sku": "#SC-GWWG-703921",
   "name": "Storage Cabinet - Gloss White - Wood Grain - 70 x 39 x 21",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 6,
   "hrs": 2.0
  },
  {
   "sku": "#WCC-GWDWG-181843",
   "name": "Water Cooler Cabinet - Gloss White Dark Wood Grain - 18 x 14 x 43",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#WCC-GWWG-181843",
   "name": "Water Cooler Cabinet - Gloss White Wood Grain - 18 x 14 x 43",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 9,
   "hrs": 2.0
  },
  {
   "sku": "#CCP-GW-452620",
   "name": "Chipper Champ Pedestal - Gloss White - 45 x 26 x 20",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#P-AWG-967236",
   "name": "Pedestal - Ash Wood Grain - 96 x 72 x 36",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PDM-19x19x40",
   "name": "Podium - Underlit - 19 x 19 x 40",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PDM-20x20x39",
   "name": "Podium - Lit Conversation Station",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 7,
   "hrs": 0.5
  },
  {
   "sku": "#PDM-24x24x45",
   "name": "Podium Lectern",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 5,
   "hrs": 0.5
  },
  {
   "sku": "#PDM-GW-241542",
   "name": "Podium Lectern - Gloss White - 24 x 15 x 42",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 0.5
  },
  {
   "sku": "#PDM-WG-52",
   "name": "Podium - Round - Wood Grain - 52",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 0.5
  },
  {
   "sku": "#PDSL-R-MB-2318",
   "name": "Pedestal - Round - Matte Black - 23 x 18",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PDSL-W-16x16x36",
   "name": "Podium - Medium - White - 16 x 16 x 36",
   "cat": "Cabinets",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": 0.5
  },
  {
   "sku": "#PED-MB-1748",
   "name": "Pedestal - Matte Black - 17 x 48",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#P-GW-191539",
   "name": "Pedestals - Gloss White - 19 x 15 x 39",
   "cat": "Cabinets",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": 0.5
  },
  {
   "sku": "#P-GW-24x24x36",
   "name": "Pedestal - Gloss White - 24 x 24 x 36",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#P-GW-462614",
   "name": "Pedestal - Gloss White - 46 x 26 x 14",
   "cat": "Cabinets",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 1,
   "hrs": 0.5
  },
  {
   "sku": "#P-ID-GW-131240",
   "name": "Pedestals - iPhone Displays - Gloss White - 13 x 12 x 40",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": 0.5
  },
  {
   "sku": "#P-IP-GW-271241",
   "name": "Pedestal - Inset Plexi - Gloss White - 27 x 12 x 41",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 0.5
  },
  {
   "sku": "#AP-GW-AA-221242",
   "name": "Angled Placard - Gloss White - Aged Ash - 22 x 12 x 42",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#AP-GW-AA-432243",
   "name": "Angled Placard - Gloss White - Aged Ash - 43 x 22 x 43",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#AP-WG-42.18x22x9.5",
   "name": "Angled Placardwood - Wood Grain - 42.18 x 22 x 9.5",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 6,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#CWF-93x120x2",
   "name": "Custom Wood Frame - Gloss Black - 93 x 120 x 2",
   "cat": "Cabinets",
   "cost": 85.0,
   "retail": 850.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#DC-GH-39x22x44",
   "name": "Display Cabinet - Glass Horizontal - 39 x 22 x 44",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#DC-GH-72x22x44",
   "name": "Display Cabinet - Glass Horizontal - 72 x 22 x 44",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 8,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#DC-GV-B-12x12x51",
   "name": "Display Case - Glass Vertical - Bolts - 12 x 12 x 51",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#DC-GV-S-12x12x51",
   "name": "Display Case - Glass Vertical - Shelves - 12 x 12 x 51",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 5,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#DC-GW-39x56x14",
   "name": "Display Case - Gloss White - 39 x 56 x 14",
   "cat": "Cabinets",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#ID-L-GW-5818101",
   "name": "Inset Display - Left - Gloss White - 58 x 18 x 101",
   "cat": "Cabinets",
   "cost": 45.0,
   "retail": 180.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#ID-R-GW-5818101",
   "name": "Inset Display - Right - Gloss White - 58 x 18 x 101",
   "cat": "Cabinets",
   "cost": 45.0,
   "retail": 180.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PC-GW-WG-531945",
   "name": "Product Cart - Gloss White - Wood Grain - 53 x 19 x 45",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#PD-B-48x36x18",
   "name": "Frameless Product Display Case - Black - 48 x 36 x 18",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#PD-DS-AV-55x16x108",
   "name": "Product Display - Double Sided AV - 55 x 16 x 108",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#PDP-GW-34x42",
   "name": "Product Display Prodium - GW - 34x42",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#PP-GW-3820",
   "name": "Product Pedestal - Gloss White - 38 x 20",
   "cat": "Cabinets",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": 0.514430050791834
  },
  {
   "sku": "#SEG-P-32x73.5",
   "name": "SEG Panels - 32 x 73.5",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#BRCL-GW-391839",
   "name": "Beta Reception Cabinet w/ Light - Gloss White - 39 x 18 x 39",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#LSHED-GW-DWG-134x94x45",
   "name": "L-Shaped Hospitality Reception Desk - Gloss White - Dark Wood Grain - 134 x 94 x 45",
   "cat": "Cabinets",
   "cost": 120.0,
   "retail": 1200.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#PLRD-GW-CWG-782444",
   "name": "Planter Reception Desk - Gloss White - Camel Elm Wood Grain - 78 x 24 x 44",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RC-BL-C-GW-391940",
   "name": "Reception Cabinet - Backlit - Concave - Gloss White - 39 x 19 x 40",
   "cat": "Cabinets",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RC-GW-722643",
   "name": "Reception Cabinet - Gloss White - 72 x 26 x 43",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-AWG-EL-1442545",
   "name": "Reception Cabinet w/ Light - Angled - Ash Wood Grain - Large - 144 x 25 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 1200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RCL-A-CWG-S-392645",
   "name": "Reception Cabinet Shroud - Angled - Camel Wood Grain - Small - 39 x 26 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RCL-A-DWG-EL-1442545",
   "name": "Reception Cabinet w/ Light - Angled - Dark Wood Grain - Large - 144 x 25 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RCL-A-DWG-M-782545",
   "name": "Reception Cabinet w Light - Angled - Dark Wood Grain - Medium - 78 x 25 x 45",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": null,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-DWG-S-392645",
   "name": "Reception Cabinet Shroud - Angled - Dark Wood Grain - Small - 39 x 26 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-GB-L-952545",
   "name": "Reception Cabinet w/ Light - Angled - Gloss Black - Large - 95 x 25 x 45",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-GB-M-782545",
   "name": "Reception Cabinet w/ Light - Angled - Gloss Black - Medium - 78 x 25 x 45",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-GB-S-392645",
   "name": "Reception Cabinet Shroud - Angled - Gloss Black - Small - 39 x 26 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-GW-L-952545",
   "name": "Reception Cabinet w/ Light - Angled - Gloss White - Large - 95 x 25 x 45",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-GW-M-782545",
   "name": "Reception Cabinet w/ Light - Angled - Gloss White - Medium - 78 x 25 x 45",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-GW-S-392645",
   "name": "Reception Cabinet Shroud - Angled - Gloss White - Small - 39 x 26 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-WG-L-952545",
   "name": "Reception Cabinet w/ Light - Angled - Wood Grain - Large - 95 x 25 x 45",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-WG-M-782545",
   "name": "Reception Cabinet w/ Light - Angled - Wood Grain - Medium - 78 x 25 x 45",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-A-WG-S-392645",
   "name": "Reception Cabinet Shroud - Angled - Ash Wood Grain - Small - 39 x 26 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RC-L-GW-922845",
   "name": "Reception Cabinet - Lit - Gloss White - 92 x 28 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#RC-L-GW-DWG-78x45x22",
   "name": "Reception Cabinet - Left Facing Logo - Gloss White - Dark Wood Grain - 78 x 45 x 22",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RC-L-GW-DWG-96x45x29",
   "name": "Reception Cabinet - Left Facing Logo - Gloss White - Dark Wood Grain - 96 x 45 x 29",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-GW-EL-1442545",
   "name": "Reception Cabinet w/ Light - Angled - Gloss White - Large - 144 x 25 x 45",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#RCL-L-S-EL-GW-662446",
   "name": "Reception Cabinet w/ Light - Left - Straight - Edge Lit - Gloss White - 66 x 24 x 46",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RCL-R-S-EL-GW-662446",
   "name": "Reception Cabinet w/ Light - Right - Straight - Edge Lit - Gloss White - 66 x 24 x 46",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 2,
   "hrs": 3.0
  },
  {
   "sku": "#RC-R-GW-56x45x29",
   "name": "Reception Cabinet - Right Facing Logo - Gloss White - 56 x 45 x 29",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": null,
   "hrs": 3.0
  },
  {
   "sku": "#RC-R-GW-DWG-56x45x29",
   "name": "Reception Cabinet - Right Facing Logo - Gloss White - Dark Wood Grain - 56 x 45 x 29",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 2,
   "hrs": 3.0
  },
  {
   "sku": "#RC-R-GW-DWG-78x45x22",
   "name": "Reception Cabinet - Right Facing Logo - Gloss White - Dark Wood Grain - 78 x 45 x 22",
   "cat": "Cabinets",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RC-R-GW-DWG-96x45x29",
   "name": "Reception Cabinet - Right Facing Logo - Gloss White - Dark Wood Grain - 96 x 45 x 29",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RC-V-GW-787839",
   "name": "Reception Cabinet - V-Shape - Gloss White - 78 x 78 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 2,
   "hrs": 3.0
  },
  {
   "sku": "#RC-V-GWBG-787839",
   "name": "Reception Cabinet - V-Shape - Gloss White/Black/Gray - 78 x 78 x 39",
   "cat": "Cabinets",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#RC-WG-502043",
   "name": "Reception Cabinet - Wood Grain - 50 x 20 x 43",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RFC-972444",
   "name": "Reception Cabinet - Matte Black - 97 x 24 x 44",
   "cat": "Cabinets",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RRC-592337",
   "name": "Radius Reception Cabinet - Tear Drop",
   "cat": "Cabinets",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": 3.0
  },
  {
   "sku": "#RRCL-L-982446",
   "name": "Radius Reception Cabinet w/ Light - Left - Gloss White - 98 x 24 x 46",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 2,
   "hrs": 3.0
  },
  {
   "sku": "#RRCL-R-982446",
   "name": "Radius Reception Cabinet w/ Light - Right - Gloss White - 98 x 24 x 46",
   "cat": "Cabinets",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 0,
   "hrs": 3.0
  },
  {
   "sku": "#Antuit-CSP-BS-17",
   "name": "Antuit - Canopy Support Pole - Bengal Silver - 17",
   "cat": "Canopy",
   "cost": 6.0,
   "retail": 24.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#CovaSoftware-HWSC-W-5858",
   "name": "Cova Software - Hanging Wood Slat Canopy - Walnut - 58 x 58",
   "cat": "Canopy",
   "cost": 40.0,
   "retail": 160.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Eightfold-AC-GW-29514",
   "name": "Eightfold - Angled Canopy - Gloss White - 29 x 51 x 4",
   "cat": "Canopy",
   "cost": 55.0,
   "retail": 220.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Everlaw-CSP-21.25",
   "name": "Cox Business - Canopy Support Pole - Bengal Silver - 21.25",
   "cat": "Canopy",
   "cost": 10.0,
   "retail": 40.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Veritran - CLF-117x60",
   "name": "Veritran - Canopy Leg Frame - 117 x 60",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Veritran-CBLF-117x114",
   "name": "Veritran - Canopy Back Leg Frame - 117 x 114",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Vyond-IT-GW-8320",
   "name": "Vyond - Indented Trapezoid - Gloss White - 83 x 20",
   "cat": "Canopy",
   "cost": 55.0,
   "retail": 220.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Vyond-CE-W-864",
   "name": "Vyond - Canopy Endcap - White - 86 x 4",
   "cat": "Canopy",
   "cost": 8.0,
   "retail": 32.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Vyond-CE-W-954",
   "name": "Vyond - Canopy Endcap - White - 95 x 4",
   "cat": "Canopy",
   "cost": 8.0,
   "retail": 32.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Vyond-CLE-W-11726",
   "name": "Vyond - Canopy Leg Endcap - White - 117 x 26",
   "cat": "Canopy",
   "cost": 15.0,
   "retail": 60.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CFF-GB-95x7",
   "name": "Affinitiv - Canopy Filler Frame - GB - 95 x 7",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CFF-GW-39x14",
   "name": "Affinitiv - Canopy Filler Frame - Gloss White - 39 x 14",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CFF-GW-39x26",
   "name": "Affinitiv - Canopy Filler Frame - Gloss White - 39 x 26",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CFF-GW-83x38",
   "name": "Affinitiv - Canopy Filler Frame - Gloss White - 83 x 38",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#All Clear-CFF-U-90152",
   "name": "All Clear - Canopy Filler Frame - Unfinished - 90 x 15 x 2",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#All Clear-CFF-U-9532",
   "name": "All Clear - Canopy Filler Frame - Unfinished - 95 x 3 x 2",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#All Clear-CFF-U-9542",
   "name": "All Clear - Canopy Filler Frame - Unfinished - 95 x 4 x 2",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#AllClear-CFF-9532",
   "name": "All Clear - Canopy Frame Filler - 95 x 3 x 2",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CFF-952",
   "name": "Cox Business - Canopy Frame Filler - 952",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Inari-CFS-GY-39x120",
   "name": "Inari - Canopy Filler Structure - Gloss Yellow - 39 x 120",
   "cat": "Canopy",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Veritran-CFF-75x34",
   "name": "Veritran - Canopy Filler Frame - 75 x 34",
   "cat": "Canopy",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-A1-10.97-45H-90",
   "name": "Constru Profile - V2 - A1 - 10.97 - 45H-90",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#CP-A1-10.97-90-45H",
   "name": "Constru Profile - V2 - A1 - 10.97 - 90-45H",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#CP-A1-10.98-45V-90",
   "name": "Constru Profile - V2 - A1 - 10.98 - 45V-90",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-108.62",
   "name": "Constru Profile - V2 - A1 - 108.62",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-111.38",
   "name": "Constru Profile - V2 - A1 - 111.38",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-112.28",
   "name": "Constru Profile - V2 - A1 - 112.28",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 62,
   "hrs": null
  },
  {
   "sku": "#CP-A1-12.81",
   "name": "Constru Profile - V2 - A1 - 12.81",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#CP-A1-17.09",
   "name": "Constru Profile - V2 - A1 - 17.09",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-A1-18.31",
   "name": "Constru Profile - V2 - A1 - 18.31",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 32,
   "hrs": null
  },
  {
   "sku": "#CP-A1-26.22",
   "name": "Constru Profile - V2 - A1 - 26.22",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A1-3.66",
   "name": "Constru Profile - V2 - A1 - 3.66",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-A1-32.05",
   "name": "Constru Profile - V2 - A1 - 32.05",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A1-4.88",
   "name": "Constru Profile - V2 - A1 - 4.88",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-A1-40.28",
   "name": "Constru Profile - V2 - A1 - 40.28",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A1-41.18",
   "name": "Constru Profile - V2 - A1 - 41.18",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A1-48.82",
   "name": "Constru Profile - V2 - A1 - 48.82",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CP-A1-59.80",
   "name": "Constru Profile - V2 - A1 - 59.80",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-A1-7.32",
   "name": "Constru Profile - V2 - A1 - 7.32",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CP-A1-75.67",
   "name": "Constru Profile - V2 - A1 - 75.67",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A1-8.23",
   "name": "Constru Profile - V2 - A1 - 8.23",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-81.79",
   "name": "Constru Profile - V2 - A1 - 81.79",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-98.25",
   "name": "Constru Profile - V2 - A1 - 98.25",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-99.13",
   "name": "Constru Profile - V2 - A1 - 99.13",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1-99.49",
   "name": "Constru Profile - V2 - A1 - 99.49",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/4-10.07-45H-90",
   "name": "Constru LED Cover - V2 - A1/4 - 10.07 - 45H-90",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/4-10.07-90-45H",
   "name": "Constru LED Cover - V2 - A1/4 - 10.07 - 90-45H",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/4-4.88",
   "name": "Constru LED Cover - V2 - A1/4 - 4.88",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/6-101.3",
   "name": "Constru LED Cover - V2 - A1/6 - 101.3",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/6-102.52",
   "name": "Constru LED Cover - V2 - A1/6 - 102.52",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/6-104.96",
   "name": "Constru LED Cover - V2 - A1/6 - 104.96",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CLEDC-A1/6-112.28",
   "name": "Constru LED Cover - V2 - A1/6 - 112.28",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 25,
   "hrs": null
  },
  {
   "sku": "#CP-A1/6-106.18",
   "name": "Constru Profile - V2 - A1/6 - 106.18",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A1/6-35.39",
   "name": "Constru Profile - V2 - A1/6 - 35.39",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 16,
   "hrs": null
  },
  {
   "sku": "#CP-A1/6-54.92",
   "name": "Constru Profile - V2 - A1/6 - 54.92",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-A1/6-7.93",
   "name": "Constru Profile - V2 - A1/6 - 7.93",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-A1/6-93.37",
   "name": "Constru Profile - V2 - A1/6 - 93.37",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-100.08",
   "name": "Constru Profile - V2 - A3/6 - 100.08",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-112.28",
   "name": "Constru Profile - V2 - A3/6 - 112.28",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-114.72",
   "name": "Constru Profile - V2 - A3/6 - 114.72",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 19,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-12.20",
   "name": "Constru Profile - V2 - A3/6 - 12.20",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-131.81",
   "name": "Constru Profile - V2 - A3/6 - 131.81",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-29.29",
   "name": "Constru Profile - V2 - A3/6 - 29.29",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-34.17",
   "name": "Constru Profile - V2 - A3/6 - 34.17",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-51.26",
   "name": "Constru Profile - V2 - A3/6 - 51.26",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-7.32",
   "name": "Constru Profile - V2 - A3/6 - 7.32",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CP-A3/6-70.79",
   "name": "Constru Profile - V2 - A3/6 - 70.79",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#C-A3-JS-180",
   "name": "Constru A3 - Joining Set - 180",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 21,
   "hrs": null
  },
  {
   "sku": "#C-A3-JS-3D",
   "name": "Constru A3 - Joining Set - 3D",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#C-A3-JS-3W",
   "name": "Constru A3 - Joining Set - 3 Way",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#C-A3-JS-4W",
   "name": "Constru A3 - Joining Set - 4 Way",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#C-A3-JS-90",
   "name": "Constru A3 - Joining Set - 90",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#QT-M6/D1.18x3.14",
   "name": "Quick Tightener - M6/D1.18 x 3.14",
   "cat": "Constru",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 160,
   "hrs": null
  },
  {
   "sku": "#OSD",
   "name": "Old Silver Deck",
   "cat": "Double",
   "cost": 2000.0,
   "retail": 20000.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#BDeck-5832",
   "name": "Bridge Deck - 58 x 32",
   "cat": "Double",
   "cost": 3500.0,
   "retail": 35000.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DD-12x12x8H-G",
   "name": "Double Deck - 12 x 12 x 8H - Gray",
   "cat": "Double",
   "cost": 1000.0,
   "retail": 10000.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#DD-12x16",
   "name": "Double Deck - 12 x 16",
   "cat": "Double",
   "cost": 1250.0,
   "retail": 12500.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#DD-12x20x8H-G",
   "name": "Double Deck - 12 x 20 x 8H - Gray",
   "cat": "Double",
   "cost": 1500.0,
   "retail": 15000.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#DD-28x12",
   "name": "Double Deck - 28 x 12",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#DD-28x22",
   "name": "Double Deck - 28 x 22",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-DD",
   "name": "Affinitiv - Double Deck",
   "cat": "Double",
   "cost": 50.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MMDMineralSizing-DD",
   "name": "MMD Mineral Sizing - Double Deck",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Seyond-DD",
   "name": "Seyond - Double Deck",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BTB-112.75-2P",
   "name": "Beam to Beam- 112.75 - 2 Plates",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BTB-138.5-NH",
   "name": "Beam to Beam - 138.5 - No Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#BTB-186-H90",
   "name": "Beam to Beam - 186 - Holes 90",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BTB-209.750-2ABB",
   "name": "Beam to Beam - 209.750 - 2 ABBs",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BTB-233.5-NH",
   "name": "Beam to Beam - 233.5 - No Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#BTB-43.5-NH",
   "name": "Beam to Beam - 43.5 - No Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#BTB-43.5-SH",
   "name": "Beam to Beam - 43.5 - Slot Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#BTP-208.5-NH",
   "name": "Beam to Post - 208.5 - No Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BTP-42.5-NH",
   "name": "Beam to Post - 42.5 - No Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BTP-42.5-SS",
   "name": "Beam to Post - 42.5 - Stairway Slots",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PTB-44",
   "name": "Post To Beam 44\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PTP-136.5-H34",
   "name": "Post to Post - 136.5 - Holes 34",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PTP-136.5-H42.5",
   "name": "Post to Post - 136.5 - Holes 42.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PTP-184-H90",
   "name": "Post to Post - 184 - Holes 90",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#PTP-184-H90/42.5",
   "name": "Post to Post - 184 - Holes 90 / 42.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PTP-209.750-2ABB",
   "name": "Post to Post - 209.750 - 2 ABBs",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PTP-231.5-H90",
   "name": "Post to Post - 231.5 - Holes 90",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PTP-231.5-H90/42.5",
   "name": "Post to Post - 231.5 - Holes 90 / 42.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PTP-231.5-NH",
   "name": "Post to Post - 231.5 - No Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PTP-40-A-1P",
   "name": "Post to Post - 40 - Angled - 1 Plate",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PTP-42.5-A-SS",
   "name": "Post to Post - 42.5 - Angled - Stairway Slots",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PTP-62.25-2P",
   "name": "Post to Post - 62.25 - 2 Plates",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PTP-77.125-2P",
   "name": "Post to Post - 77.125 - 2 Holes",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CBP-136",
   "name": "Ceiling Beam Pairs - 136",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CBP-183",
   "name": "Ceiling Beam Pairs - 183",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#CBP-185",
   "name": "Ceiling Beam Pairs - 185",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CBP-42",
   "name": "Ceiling Beam Pairs - 42",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CBP-43",
   "name": "Ceiling Beam Pairs - 43",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#CBP-47",
   "name": "Ceiling Beam Pairs - 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CBP-48",
   "name": "Ceiling Beam Pairs - 48",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CBP-90",
   "name": "Ceiling Beam Pairs - 90",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#CS-46",
   "name": "Ceiling Spacers - 46",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CS-94",
   "name": "Ceiling Spacers - 94",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 16,
   "hrs": null
  },
  {
   "sku": "#CP-10.375x93.25",
   "name": "Ceiling panel- No Notch 10 3/8\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-10x87",
   "name": "Ceiling panel- No Notch 10 1/2\" x 87 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-10x93",
   "name": "Ceiling panel- No Notch 10 1/2\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-19x38",
   "name": "Ceiling panel- No Notch 19 1/2\" x 38 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-20x43",
   "name": "Ceiling panel- No Notch 20 3/4\" x 43 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-20x45",
   "name": "Ceiling panel- No Notch 20 5/8\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-20x47",
   "name": "Ceiling panel- No Notch 20 3/4\" x 47 1/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-22x38",
   "name": "Ceiling panel- No Notch 22 3/4\" x 38 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-22x42",
   "name": "Ceiling panel- No Notch 22 1/2\" x 42 3/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-22x46",
   "name": "Ceiling panel- No Notch 22 3/4\" x 46 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-41x87",
   "name": "Ceiling Panel - No Notch 41 1/2\" x 87 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-41x93",
   "name": "Ceiling Panels - No Notch 41 1/2\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-42x93",
   "name": "Ceiling Panel - No Notch 42\" x 93\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-46x87",
   "name": "Ceiling Panel - No Notch 46 3/4\" x 87 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-46x93",
   "name": "Ceiling panel- No Notch - 46 3/4\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-48x96",
   "name": "Ceiling Panel - No Notch 48 1/4\" x 96\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-75x48",
   "name": "Ceiling Panel - No Notch 75 1/4\" x 48 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-117x46.75",
   "name": "Ceiling Panel - Double Notch - 117 x 46.75",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-DN-19x45",
   "name": "Ceiling panel- Double Notch 19 3/4\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-42x93",
   "name": "Ceiling Panel - Double Notch 42\" x 93\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-45x45",
   "name": "Ceiling Panel - Double Notch - 45 x 45",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-DN-45x93",
   "name": "Ceiling panel - Double Notch 45 3/4\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-46x81",
   "name": "Ceiling panel - Double Notch 46 3/4\" x 81 3/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-46x87",
   "name": "Ceiling Panel - Double Notch 46 3/4\" x 87 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-46x93",
   "name": "Ceiling panel- Double Notch - 46 3/4\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-DN-93x42",
   "name": "Ceiling Panel - Double Notch - 93 x 42",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-DN-93x45",
   "name": "Ceiling Panel - Double Notch - 93 x 45",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-LN-93x46",
   "name": "Ceiling Panel - Left Notch - 93 x 46",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#CP-MN-117x46.75",
   "name": "Ceiling Panel - Middle Notch - 117 x 46.75",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-NN-11.62x93.25",
   "name": "Ceiling Panel- No Notch - 11.62 x 93.25",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-NN-117x46.75",
   "name": "Ceiling Panel - No Notch - 117 x 46.75",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CP-NN-93x42",
   "name": "Ceiling Panel - No Notch - 93 x 42",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#CP-NN-93x46",
   "name": "Ceiling Panel - No Notch - 93 x 46",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 18,
   "hrs": null
  },
  {
   "sku": "#CP-RN-93x45",
   "name": "Ceiling Panel - Right Notch - 93 x 45",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#CP-SN-22x46",
   "name": "Ceiling panel- Single Notch 22 3/4\" x 46 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-22x93",
   "name": "Ceiling panel - Single Notch 22 3/8\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-SN-41x42",
   "name": "Ceiling panel- Single Notch - 41 3/8\" x 42 1/8\" Angled",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-42.25x45.75",
   "name": "Ceiling Panel - Single Notch 42 1/4\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-42x45",
   "name": "Ceiling Panel - Single Notch 42 1/8\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-42x93",
   "name": "Ceiling Notch - Single 42\" x 93\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-45x45",
   "name": "Ceiling Panel - Single Notch - 45 x 45",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CP-SN-45x93",
   "name": "Ceiling Panel - Single Notch 45 3/4\" x 93 1/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-46.25x45.75",
   "name": "Ceiling Panel - Single Notch 46 1/4\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-46x45",
   "name": "Ceiling panel- Single Notch - 46 1/4\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-46x87",
   "name": "Ceiling Panel - Single 46 3/4\" x 87 3/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-46x93",
   "name": "Ceiling panel- Single Notch - 46 3/4\" x 93 1/4\" Qty - 19",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SN-93x46",
   "name": "Ceiling panel - single notch 93 1/4\" x 46\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-SS-46x66",
   "name": "Ceiling Panel - Single Side 46 3/4\" x 66 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-TN-45x45",
   "name": "Ceiling Panel - Triple Notch - 45 x 45",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-TN-45x46",
   "name": "Ceiling Panel - Triple Notch 45 3/4\" x 46 1/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CP-TN-46x45",
   "name": "Ceiling Panel - Triple Notch 46 1/4\" x 45 3/4\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-DF-MB-611518",
   "name": "Affinitiv - Deck Facia - Matte Black - 61 x 1.5 x 18",
   "cat": "Double",
   "cost": 15.0,
   "retail": 60.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-DF-MB-661518",
   "name": "Affinitiv - Deck Facia - Matte Black - 66 x 1.5 x 18",
   "cat": "Double",
   "cost": 15.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-DF-MB-731518",
   "name": "Affinitiv - Deck Facia - Matte Black - 73 x 1.5 x 18",
   "cat": "Double",
   "cost": 15.0,
   "retail": 60.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-DF-MB-821518",
   "name": "Affinitiv - Deck Facia - Matte Black - 82 x 1.5 x 18",
   "cat": "Double",
   "cost": 15.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-UD-LFF-GB-112x26",
   "name": "Affinitiv - Upper Deck - L-Filler Frame - Gloss Black - 112 x 26",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#General Atomics-CP-1A-70x33",
   "name": "General Atomics - Ceiling Panel - 1A - 70 x 33",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#General Atomics-CP-1B-70x34",
   "name": "General Atomics - Ceiling Panel - 1B - 70 x 34",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#General Atomics-CP-1C-70x36",
   "name": "General Atomics - Ceiling Panel - 1C - 70 x 36",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#GeneralAtomics-ASW-GW-SEG-657348",
   "name": "General Atomics - Angled Stair Wall - Gloss White - SEG - 65 x 73 x 48",
   "cat": "Double",
   "cost": 30.0,
   "retail": 120.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#GeneralAtomics-ASW-GW-SEG-677348",
   "name": "General Atomics - Angled Stair Wall - Gloss White - SEG - 67 x 73 x 48",
   "cat": "Double",
   "cost": 30.0,
   "retail": 120.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#BMSF-39101",
   "name": "BMSF - 39 x 101 - Stair Frame",
   "cat": "Double",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMSF-3951",
   "name": "BMSF - 39 x 51 - Stair Frame",
   "cat": "Double",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMSF-3976",
   "name": "BMSF - 39 x 76 - Stair Frame",
   "cat": "Double",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#BMSF-4226",
   "name": "BMSF - 42 x 26 - Stair Frame",
   "cat": "Double",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#CC-10x10x95",
   "name": "Column Covers - 10 x 10 x 95",
   "cat": "Double",
   "cost": 12.5,
   "retail": 50.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CW-94x47",
   "name": "Closet Wall - 94 7/8\" x 47 3/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-95x39",
   "name": "Closet Wall - 95 1/8\" x 39\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-95x47",
   "name": "Closet Wall - 95\" x 47 5/8\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-95x47x3",
   "name": "Closet Wall - 95\" x 47 1/2 x 3\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-95x47x7",
   "name": "Closet Walls - 95\" x 47 1/2\" x 7\"",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-A-101x46",
   "name": "Closet Wall - 101 3/4\" x 46 5/6\" - Angled",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CW-A-70x44",
   "name": "Closet Walls - 70\" x 44 1/2\" - Angled",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CW-A-72x46",
   "name": "Closet Walls - 72 5/8\" x 46 - Angled",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-BLK-95x47",
   "name": "Closet Wall - 95\" x 47 1/2\" - BLK",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-CD-R-95x42x3",
   "name": "Closet Wall - 95\" x 42\" x 3\" - Closet Door - Right",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-DT-94x42",
   "name": "Closet Wall - 94 7/8\" x 42\" - Door Trim - BLK",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CW-LD-40x95",
   "name": "Closet Wall - 40\" x 95\" - Door - Left",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#C-4S-52-TS",
   "name": "Column - 4 Sided - 52 -T Slot",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#C-4S-95-TS",
   "name": "Column - 4 Sided - 95 -T Slot",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#P-4S-106-DG",
   "name": "Portal Column 6 X 106",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#P-4S-106-LG",
   "name": "Post - 4 Slot - 106 - Light Gray",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#D-23.75x118.75",
   "name": "Decking - 23.75 x 118.75",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#D-47.5x83.125",
   "name": "Decking - 47.5 x 83.125",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#DA-95x47.5",
   "name": "Decking A - 95 x 47.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 19,
   "hrs": null
  },
  {
   "sku": "#DB-47.5x47.5",
   "name": "Decking B - 47.5 x 47.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DC-119x47.5",
   "name": "Decking C - 119 x 47.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 13,
   "hrs": null
  },
  {
   "sku": "#DD-95x23.75",
   "name": "Decking D - 95 x 23.75.x",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DE-119x27.5",
   "name": "Decking E - 119 x 27.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DF-95x19.75",
   "name": "Decking F - 95 x 19.75",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DF-CL-B-GW-74x17",
   "name": "Decking Fascia - Column Left - B - Gloss White - 74 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DF-CL-E-GW-71x17",
   "name": "Decking Fascia - Column Left - E - Gloss White - 71 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#DF-CL-F3-GW-71.25x17.50",
   "name": "Decking Fascia - Column Left - F3 - Gloss White - 71.25 x 17.50",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#DF-CR-A-GW-50x17",
   "name": "Decking Fascia - Column Right - A - Gloss White - 50 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DF-CR-D-GW-74x17",
   "name": "Decking Fascia - Column Right - D - Gloss White - 74 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DF-CR-F4-GW-71.25x17.50",
   "name": "Decking Fascia - Column Right - F4 - Gloss White - 71.25 x 17.50",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#DF-CR-G-GW-71x17",
   "name": "Decking Fascia - Column Right - G - Gloss White - 71 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#DF-CS-C-GW-47x17",
   "name": "Decking Fascia - Column Straight - C - Gloss White - 47 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#DF-CS-F-GW-95x17",
   "name": "Decking Fascia - Column Straight - F - Gloss White - 95 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DF-CS-H-GW-21x17",
   "name": "Decking Fascia - Column Straight - H - Gloss White - 21 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DF-RSRA-GW-79x17",
   "name": "Decking Fascia - Right Side Riser Angle - Gloss White - 79 x 17",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DF-S-F1-GW-47.50x17.50x1.66",
   "name": "Decking Fascia - Straight - F1 - Gloss White - 47.50 x 17.50 x 1.66",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#DF-S-F2-GW-69.125x17.50x1.66",
   "name": "Decking Fascia - Straight - F2 - Gloss White - 69.125 x 17.50 x 1.66",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DF-SS-GW-50x9",
   "name": "Decking Fascia - Support Spacer - Gloss White - 50 x 9",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#DG-T-39x42x62",
   "name": "Decking G - Triangle - 39 x 42 x 62",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#HS-115x2x47",
   "name": "Handrail Straight - 115 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HS-42.3x2x47",
   "name": "Handrail Straight - 47.3 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#HS-45.5x2x47",
   "name": "Handrail Straight - 45.5 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HS-47.5x2x47",
   "name": "Handrail Straight - 47.5 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#HS-49.5x2x47",
   "name": "Handrail Straight - 49.5 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#HS-6725x2x47",
   "name": "Handrail Straight - 67.25 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HS-71.5x2x47",
   "name": "Handrail Straight - 71.5 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HS-87x3.5x47-N",
   "name": "Handrail Straight w/ Nipples - 87 x 3.5 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#HS-95x2x47",
   "name": "Handrail Straight - 95 x 2 x 47",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#HSL-113x2x48",
   "name": "Handrail Stair Lower - 113 x 2 x 48",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#HSU-125x2x48",
   "name": "Handrail Stair Upper - 125 x 2 x 48",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CH-6.5x6.5x2.5",
   "name": "Column Head - 6.5 x 6.5 x 2.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HCR-3.75x3.75x2",
   "name": "Handrail Corners Round - 3.75 x 3.75 x 2",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#HCS-2x2x4.5",
   "name": "Handrail Corners Square - 2 x 2 x 4.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#HKP-14",
   "name": "Handrail Kick Plate - 14",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 20,
   "hrs": null
  },
  {
   "sku": "#HKP-28",
   "name": "Handrail Kick Plate - 28",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 73,
   "hrs": null
  },
  {
   "sku": "#PF-4x4x5.5",
   "name": "Post Foot - 4 x 4 x 5.5",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 17,
   "hrs": null
  },
  {
   "sku": "#PM-4.25",
   "name": "Post Magnet - 4.25",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 14,
   "hrs": null
  },
  {
   "sku": "#SLS-10x45.5x98-DG",
   "name": "Stair Lower Section - 10 x 45.5 x 98 - Dark Gray",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SLS-10x45.5x98-LG",
   "name": "Stair Lower Section - 10 x 45.5 x 98 - Light Gray",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SUS-10x45.5x110-DG",
   "name": "Stair Upper Section - 10 x 45.5 x 110 - Dark Gray",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SUS-10x45.5x98-LG",
   "name": "Stair Upper Section - 10 x 45.5 x 98 - Light Gray",
   "cat": "Double",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#C-S-175x195",
   "name": "Ceiling - Soffit - 175 x 195",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#C-S-LS-GG-205x217",
   "name": "Ceiling - Soffit - L-Shape - Gloss Gray - 205 x 217",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PCC-GW-39x17x97",
   "name": "Prize Cubby Cabinet - Gloss White - 39 x 17 x 97",
   "cat": "Exhibit",
   "cost": 60.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LW-GW-SEG-5761",
   "name": "Logo Wall - Gloss White - SEG - 57 x 61",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WF-R-SEG-GW-56x56x2",
   "name": "Window Frame - Round - SEG - Gloss White - 56 x 56 x 2",
   "cat": "Exhibit",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#H-L-MB-100",
   "name": "Header - Lit - Matte Black - 100",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#H-L-MB-117",
   "name": "Header - Lit - Matte Black - 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#H-L-MB-15",
   "name": "Header - Lit - Matte Black - 15",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#H-L-MB-16",
   "name": "Header - Lit - Matte Black - 16",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#H-L-MB-81",
   "name": "Header - Lit - Matte Black - 81",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HP-U-117x39x2",
   "name": "Header Panel - Unfinished - 117 x 39 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LP-AA-37192",
   "name": "Logo Panel - Ash Wood Grain - 37 x 19 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PL-G-48x3x3",
   "name": "Plinth - Gold - 48 x 3 x 3",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PL-G-94.x21x5",
   "name": "Plinth - Lit - Gold - Gloss White - 94 x 21 x 5",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CF-GW-403412",
   "name": "Cubby Frame - Gloss White - 40 x 34 x 12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LP-MB-40101",
   "name": "Light Pole - Matte Black - 40 x 101",
   "cat": "Exhibit",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#MB-36x2x17",
   "name": "Mount Box - 36 x 2 x 17",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MPB-GB-86",
   "name": "Merch Panel with Brackets - Gloss Black - 86",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TW-L-GW-120448",
   "name": "Tube Wall - Large - Gloss White - 120 x 4 x 48",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#TW-S-GW-80448",
   "name": "Tube Wall - Small - Gloss White - 80 x 4 x 48",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#SEC-L-MB-4x94",
   "name": "Shroud End Cap - Lit - Matte Black - 4 x 94",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#MT-DWG-46x117",
   "name": "Monument Tower - Dark Wood Grain - 46 x 117",
   "cat": "Exhibit",
   "cost": 75.0,
   "retail": 750.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-AUC-6x24",
   "name": "Affinitiv - Aluminum U Chanel - 6 x 24",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#GS-MB-27337",
   "name": "Gap Spacer - Matte Black - 27 x 3 x 37",
   "cat": "Exhibit",
   "cost": 11.25,
   "retail": 45.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#WBO-117x17x134",
   "name": "Wall Bump-Out - 117 x 17 x 134",
   "cat": "Exhibit",
   "cost": 55.0,
   "retail": 220.0,
   "owned": 1,
   "hrs": 0.833361714764633
  },
  {
   "sku": "#AP-WFC-117x19",
   "name": "Acoustic Panels - Wood Frame Cladding - 117 x 19",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AP-WFC-117x30",
   "name": "Acoustic Panels - Wood Frame Cladding - 117 x 30",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AP-WFC-117x47",
   "name": "Acoustic Panels - Wood Frame Cladding - 117 x 47",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AP-WFC-19x59",
   "name": "Acoustic Panels - Wood Frame Cladding - 19 x 59",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AP-WFC-23x19",
   "name": "Acoustic Panels - Wood Frame Cladding - 23 x 19",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#AP-WFC-39x61",
   "name": "Acoustic Panels - Wood Frame Cladding - 39 x 61",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#AP-WFC-39x78",
   "name": "Acoustic Panels - Wood Frame Cladding - 39 x 78",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SAP-BS-F-812210",
   "name": "Suspended Acoustic Panels - Bengal Silver - Fabric - 81 x 22 x 10",
   "cat": "Exhibit",
   "cost": 65.0,
   "retail": 260.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#B-U-19x36",
   "name": "Backer - Unfinished - 19 x 36",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#B-U-19x56",
   "name": "Backer - Unfinished - 19 x 56",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#B-U-19x78",
   "name": "Backer - Unfinished - 19 x 78",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#B-U-39x95",
   "name": "Backer - Unfinished - 39 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Nielsen-BD-WG-9860",
   "name": "Nielsen - Barn Door - Wood Grain - 98 x 60",
   "cat": "Exhibit",
   "cost": 150.0,
   "retail": 600.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Toyota-BD-L-MBS-3089",
   "name": "Toyota - Barn Door - Left - Matte Black Sintra - 30 x 89",
   "cat": "Exhibit",
   "cost": 30.0,
   "retail": 120.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Toyota-BD-L-SEG-3789",
   "name": "Toyota - Barn Door - Left - SEG - 37 x 89",
   "cat": "Exhibit",
   "cost": 35.0,
   "retail": 140.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Toyota-BD-R-MBS-3089",
   "name": "Toyota - Barn Door - Right - Matte Black Sintra - 30 x 89",
   "cat": "Exhibit",
   "cost": 30.0,
   "retail": 120.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Toyota-BD-R-SEG-3789",
   "name": "Toyota - Barn Door - Right - SEG - 37 x 89",
   "cat": "Exhibit",
   "cost": 35.0,
   "retail": 140.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-PD-60x36",
   "name": "Affinitiv - Plexi Divider - 60 x 36",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LC-GW-78x7x6",
   "name": "Light Bar Channel - Gloss White - 78 x 7 x 6",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CRC-117x114",
   "name": "Conference Room Ceiling - 117 x 114",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CRC-151x104",
   "name": "Conference Room Ceiling - 151 x 104",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Absolute-CS-1.46",
   "name": "Absolute - Corner Spacer - 1.46",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CCW-C1-GG-95",
   "name": "Affinitiv - Custom Corner Wedge - C1 - Gloss Gray - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CCW-C2-GG-95",
   "name": "Affinitiv - Custom Corner Wedge - C2 - Gloss Gray - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-1-SEG-39",
   "name": "Alarm.com - Custom Corner Wedge - 1 - SEG - 39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-1-SEG-95",
   "name": "Alarm.com - Custom Corner Wedge - 1 - SEG - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-2-SEG-39",
   "name": "Alarm.com - Custom Corner Wedge - 2 - SEG - 39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-2-SEG-95",
   "name": "Alarm.com - Custom Corner Wedge - 2 - SEG - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-3-SEG-39",
   "name": "Alarm.com - Custom Corner Wedge - 3 - SEG - 39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-3-SEG-95",
   "name": "Alarm.com - Custom Corner Wedge - 3 - SEG - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-4-SEG-39",
   "name": "Alarm.com - Custom Corner Wedge - 4 - SEG - 39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm.com-CCW-4-SEG-95",
   "name": "Alarm.com - Custom Corner Wedge - 4 - SEG - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alarm-CWC-SEG-MW-43117",
   "name": "Alarm - Custom Wedge Corner - SEG - Matte White - 4 x 3 x 117",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#APG-CCW-SEG-U-95",
   "name": "APG - Custom Corner Wedge - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#AutomotiveMastermind-CCW-B-SEG-U-95",
   "name": "Automotive Mastermind - Custom Corner Wedge - Bottom - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#AutomotiveMastermind-CCW-LT-SEG-U-95",
   "name": "Automotive Mastermind - Custom Corner Wedge - Top Left - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-3-PCC-SEG-33212",
   "name": "Carfax - 3-Piece Custom Corner - SEG - 3 x 3 x 212",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-3-PCC-SEG-46212",
   "name": "Carfax - 3-Piece Custom Corner - SEG - 4 x 6 x 212",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-CCW-LB-SEG-78",
   "name": "Carfax - Custom Corner Wedge - Left Bottom - SEG - 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-CCW-LT-SEG-78",
   "name": "Carfax - Custom Corner Wedge - Left Top - SEG - 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-CCW-RB-SEG-78",
   "name": "Carfax - Custom Corner Wedge - Right Bottom - SEG - 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-CCW-RT-SEG-78",
   "name": "Carfax - Custom Corner Wedge - Right Top - SEG - 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CCW-45SEG-LB-78.12",
   "name": "Helixes - Custom Corner Wedge - 45 - SEG - Left Bottom - 78.12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CCW-45SEG-LT-78.12",
   "name": "Helixes - Custom Corner Wedge - 45 - SEG - Left Top - 78.12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CCW-45SEG-RB-78.12",
   "name": "Helixes - Custom Corner Wedge - 45 - SEG - Right Bottom - 78.12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CCW-45SEG-RT-78.12",
   "name": "Helixes - Custom Corner Wedge - 45 - SEG - Right Top - 78.12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CCW-Video-L-78.12",
   "name": "Helix - Custom Corner Wedge - Video - L - 78.12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CCW-Video-R-78.12",
   "name": "Helix - Custom Corner Wedge - Video - R - 78.12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Auto-CCW-1-DWG-5x4x95",
   "name": "Cox Auto - Custom Corner Wedge - 1 - Dark Wood Grain - 5 x 4 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Auto-CCW-2-DWG-5x4x95",
   "name": "Cox Auto - Custom Corner Wedge - 2 - Dark Wood Grain - 5 x 4 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-CR-F-B-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Conference Room - Front - Bottom - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-CR-F-T-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Conference Room - Front - Top - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-CR-I-SEG-U-95",
   "name": "Cox Business - Custom Corner Wedge - Conference Room - Interior - SEG - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-CR-R-B-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Conference Room - Rear - Bottom - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-CR-R-T-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Conference Room - Rear - Top - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-FS-SEG-117",
   "name": "Cox Business - Custom Corner Wedge - Front Structure - SEG - 117",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-LB-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Left Bottom - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-LED-B-SEG-77",
   "name": "Cox Business - Custom Corner Wedge - LED Structure - Bottom - 77",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-LED-T-SEG-77",
   "name": "Cox Business - Custom Corner Wedge - LED Structure - Top - 77",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-LT-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Left Top - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-RB-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Right Bottom - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-RS-U-SEG-117",
   "name": "Cox Business - Custom Corner Wedge - Rear Structure - SEG - 117",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CCW-RT-SEG-67",
   "name": "Cox Business - Custom Corner Wedge - Right Top - SEG - 67",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CWC-SEG-U-4178",
   "name": "Cox Business - Custom Wedge Corner - SEG - Unfinished - 4 x 1 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CWC-SEG-U-4195",
   "name": "CoxBusiness - Custom Wedge Corner - SEG - Unfinished - 4 x 1 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-CW-SEG-U-95",
   "name": "Cox Business - Corner Wedge - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-L-CW-SEG-U-134",
   "name": "Cox Business - Left - Corner Wedge - SEG - Unfinished - 134",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Business-R-CW-SEG-U-134",
   "name": "Cox Business - Right - Corner Wedge - SEG - Unfinished - 134",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CoxAuto-CCW-SEG-U-117",
   "name": "Cox Auto - Custom Corner Wedge - SEG - Unfinished - 117",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CW-HU-S-U-4439",
   "name": "Custom Wedge - House Unit - Sides - Unfinished - 4 x 4 x 39",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CW-HU-T-U-6539",
   "name": "Custom Wedge - House Unit - Top - Unfinished - 6 x 5 x 39",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#CW-TD-MB-4x95",
   "name": "Corner Wedge - Triangle Display - Matte Black - 4 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#Delinea-CCW-95",
   "name": "Delinea - Custom Corner Wedge - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Eightfold-CCW-SEG-LB-78.12",
   "name": "Eightfold - Custom Corner Wedge - SEG - Left Bottom - 78.12",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Eightfold-CCW-SEG-LT-78.12",
   "name": "Eightfold - Custom Corner Wedge - SEG - Left Top - 78.12",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Eightfold-CCW-SEG-RB-78.12",
   "name": "Eightfold - Custom Corner Wedge - SEG - Right Bottom - 78.12",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Eightfold-CCW-SEG-RT-78.12",
   "name": "Eightfold - Custom Corner Wedge - SEG - Right Top - 78.12",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Extrahop-CCW-26.5D-B-95",
   "name": "Extrahop - Custom Corner 25.6 Degree Wedge - Bottom - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Extrahop-CCW-26.5D-T-61",
   "name": "Extrahop - Custom Corner 25.6 Degree Wedge - Top - 61",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Extrahop-CCW-64.4D-B-61",
   "name": "Extrahop - Custom Corner 64.4 Degree Wedge - Bottom - 61",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Extrahop-CCW-64.4D-T-61",
   "name": "Extrahop - Custom Corner 64.4 Degree Wedge - Top - 61",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Extrahop-CCW-L-95",
   "name": "Extrahop - Custom Corner Wedge - Left - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Extrahop-CCW-R-95",
   "name": "Extrahop - Custom Corner Wedge - Right - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FreshLock-CWC-GW-SEG-12117",
   "name": "FreshLock - Custom Wedge Corner - Gloss White - SEG - 1 x 2 x 117",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#IHSMarkit-CWC-L-DW-95",
   "name": "IHSMarkit - Custom Wedge Corner - Left - Designer White - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#IHSMarkit-CWC-R-DW-95",
   "name": "IHSMarkit - Custom Wedge Corner - Right - Designer White - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Inari-CCW-LB-SEG-U-95",
   "name": "Inari - Custom Corner Wedge - Left Bottom - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Inari-CCW-LT-SEG-U-95",
   "name": "Inari - Custom Corner Wedge - Left Top - SEG - U - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Inari-CCW-RB-SEG-U-95",
   "name": "Inari - Custom Corner Wedge - Right Bottom - SEG - U - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Inari-CCW-RT-SEG-U-95",
   "name": "Inari - Custom Corner Wedge - Right Top - SEG - U - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Innovusion-CWC-SEG-U-295",
   "name": "Innovusion - Custom Wedge Corner - SEG - Unfinished - 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Innovusion-CWC-SEG-U-395",
   "name": "Innovusion - Custom Wedge Corner - SEG - Unfinished - 3 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Kalibrate-CWC-GW-1295",
   "name": "Kalibrate - Custom Wedge Corner - Gloss White - 1 x 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Kalibrate-CWC-SEG-1295",
   "name": "Kalibrate - Custom Wedge Corner - SEG - 1 x 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LF-B-CW-58.59",
   "name": "Salto - Custom Corner Wedge - Left Front Top - 58.59",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LF-T-CW-95.20",
   "name": "Salto - Custom Corner Wedge - Left Front Bottom - 95.20",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Mentor-CWC-SEG-W-C1-95",
   "name": "Mentor - Custom Wedge Corner - SEG - White - C1 - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Mentor-CWC-W-95",
   "name": "Mentor - Custom Wedge Corner - White - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Mentor-CWC-W-C2-95",
   "name": "Mentor - Custom Wedge Corner - White - C2 - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MMD-CWC-SEG-295",
   "name": "MMD - Custom Wedge Corner - SEG - 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Nielsen-CC-SEG-U-95",
   "name": "Nielsen - Custom Corner - SEG - U - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Nosler-CC-WG-295",
   "name": "Nosler - Custom Corner - Wood Grain - 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Nosler-CWC-SEG-U-95",
   "name": "Nosler - Custom Wedge Corner - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#Nosler-CWC-U-95",
   "name": "Nosler - Custom Wedge Corner - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Ocrolus-CCW-SEG-U-2686",
   "name": "Ocrolus - Custom Corner Wedge - SEG - Unfinished - 2 x 6 x 86",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-U-278",
   "name": "Paragon28 - Custom Wedge Corner - SEG - Unfinished - 2 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-W-378",
   "name": "Paragon28 - Custom Wedge Corner - SEG - White - 3 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-W-395",
   "name": "Paragon28 - Custom Wedge Corner - SEG - White - 3 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-W-L-339",
   "name": "Paragon28 - Custom Wedge Corner - SEG - White - Left - 3 x 39",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-W-L-378",
   "name": "Paragon28 - Custom Wedge Corner - SEG - White - Left - 3 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-W-R-339",
   "name": "Paragon28 - Custom Wedge Corner - SEG - White - Right - 3 x 39",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Paragon28-CWC-SEG-W-R-378",
   "name": "Paragon28 - Custom Wedge Corner - SEG - White - Right - 3 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PavilionPayments-CCW-SEG-LB-86",
   "name": "Pavilion Payments - Custom Corner Wedge - SEG - Left Bottom - 86",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PavilionPayments-CCW-SEG-LT-86",
   "name": "Pavilion Payments - Custom Corner Wedge - SEG - Left Top - 86",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PavilionPayments-CCW-SEG-RB-86",
   "name": "Pavilion Payments - Custom Corner Wedge - SEG - Right Bottom - 86",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PavilionPayments-CCW-SEG-RT-86",
   "name": "Pavilion Payments - Custom Corner Wedge - SEG - Right Top - 86",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Rapidscale-CC-65-SEG-97",
   "name": "Rapidscale - Custom Corner Post - 65 Degree - SEG - 97",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RC-FW-58.59",
   "name": "Salto - Custom Corner Filler - Top - 58.59",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#RC-FW-95.20",
   "name": "Salto - Custom Corner Filler - Bottom - 95.20",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#RF-B-CW-95.20",
   "name": "Salto - Custom Corner Wedge - Right Front Bottom - 95.20",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#RF-T-CW-58.59",
   "name": "Salto - Custom Corner Wedge - Right Front Top - 58.59",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SecurityScorecard-CWC-SEG-GW-2295",
   "name": "Security Scorecard - Custom Wedge Corner - SEG - Gloss White - 2 x 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#SecurityScorecard-CWC-SEG-GW-4195",
   "name": "Security Scorecard - Custom Wedge Corner - SEG - Gloss White - 4 x 1 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-1-SEG-U-2278",
   "name": "Securonix - Custom Wedge Corner - 1 - SEG - Unfinished - 2 x 2 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-1-SEG-U-2295",
   "name": "Securonix - Custom Wedge Corner - 1 - SEG - Unfinished - 2 x 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-2-SEG-U-2278",
   "name": "Securonix - Custom Wedge Corner - 2 - SEG - Unfinished - 2 x 2 x 78",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-2-SEG-U-2295",
   "name": "Securonix - Custom Wedge Corner - 2 - SEG - Unfinished - 2 x 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-SEG-GW-62156",
   "name": "Securonix - Custom Wedge Corner - SEG - Gloss White - 6 x 2 x 156",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-SEG-U-2258",
   "name": "Securonix - Custom Wedge Corner - SEG - Unfinished - 2 x 2 x 58",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Securonix-CWC-SEG-U-295",
   "name": "Securonix - Custom Wedge Corner - SEG - Unfinished - 2 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Siemens-CWC-SEG-U-39",
   "name": "Siemens - Custom Wedge Corner - SEG - Unfinished - 39",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Siemens-CWC-SEG-U-95",
   "name": "Siemens - Custom Wedge Corner - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TCSJohnH-CC-E-SEG-U-95",
   "name": "TCSJohnH - Custom Corner - End - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TCSJohnH-CC-M-SEG-U-95",
   "name": "TCSJohnH - Custom Corner - Middle - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TCSJohnHuxley-CCW-U-95",
   "name": "TCSJohnHuxley - Custom Corner Wedge - Unfinished - 95.20",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-97x3x2",
   "name": "TomTom - Custom Wedge Corner - SEG - 97 x 3 x",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-97x8x4",
   "name": "TomTom - Custom Wedge Corner - SEG - 97 x 8 x 4",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W10-9543",
   "name": "TomTom - Custom Wedge Corner - SEG - W10 - 95 x 4 x 3",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W11-9533",
   "name": "TomTom - Custom Wedge Corner - SEG - W11 - 95 x 3 x 3",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W12-9522",
   "name": "TomTom - Custom Wedge Corner - SEG - W12 - 95 x 2 x 2",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W1-9542",
   "name": "TomTom - Custom Wedge Corner - SEG - W1 - 95 x 4 x 2",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W2-9521",
   "name": "TomTom - Custom Wedge Corner - SEG - W2 - 95 x 2 x 1",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W3-17321",
   "name": "TomTom - Custom Wedge Corner - SEG - 2 Pieces - W3 - 173 x 2 x 1",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W4-9542",
   "name": "TomTom - Custom Wedge Corner - SEG - W4 - 95 x 4 x 2",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W5-9583",
   "name": "TomTom - Custom Wedge Corner - SEG - W5 - 95 x 8 x 3",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W6-9544",
   "name": "TomTom - Custom Wedge Corner - SEG - W6 - 95 x 4 x 4",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W7-9521",
   "name": "TomTom - Custom Wedge Corner - SEG - W7 - 95 x 2 x 1",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W8-15121",
   "name": "TomTom - Custom Wedge Corner - SEG - 2 Pieces - W8 - 151 x 2 x 1",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TomTom-CWC-W9-9522",
   "name": "TomTom - Custom Wedge Corner - SEG - W9 - 95 x 2 x 2",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Toyota-CWC-MBS-95",
   "name": "Toyota - Custom Wedge Corner - Matte Black Sintra - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Toyota-CWC-SEG-U-134",
   "name": "Toyota - Custom Wedge Corner - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-Left-117.18",
   "name": "Veritran - Custom Corner Wedge - Left - 117.18",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-RB-58.59",
   "name": "Veritran - Custom Corner Wedge - Right Bottom - 58.59",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-RT-58.59",
   "name": "Veritran - Custom Corner Wedge - Right Top - 58.59",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-U-115B-95",
   "name": "Veritran - Custom Corner Wedge - Unfinished - 115 Degree Bottom - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-U-115T-56",
   "name": "Veritran - Custom Corner Wedge - Unfinished - 115 Degree Top - 56",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-U-65B-95",
   "name": "Veritran - Custom Corner Wedge - Unfinished - 65 Degree Bottom - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Veritran-CCW-U-65T-56",
   "name": "Veritran - Custom Corner Wedge - Unfinished - 65 Degree Top - 56",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Waystar-CAWC-GW-495",
   "name": "Waystar - Custom Angled Wedge Corner - Gloss White - 4 x 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#Waystar-CCW-LEDW-B-58",
   "name": "Waystar - Custom Corner Wedge - LED Wall - Bottom - 58",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Waystar-CCW-LEDW-T-58",
   "name": "Waystar - Custom Corner Wedge - LED Wall - Top - 58",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Waystar-CSEG-U-2674",
   "name": "Waystar - Custom SEG Corner - 26 x 7 x 4",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-SEG-U-95",
   "name": "Wedge Corner - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 1,
   "hrs": 9.07382847693706e-08
  },
  {
   "sku": "#WE-SEG-U-95",
   "name": "Wedge Endcap - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 8.0,
   "retail": 80.0,
   "owned": 2,
   "hrs": 9.07382847693706e-08
  },
  {
   "sku": "#DB-EG-GB-43x32x17",
   "name": "Demo Base - Edge Glow - Gloss Black - 43 x 32 x 17",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#DB-EG-GB-78x40x17",
   "name": "Demo Base - Edge Glow - Gloss Black - 78 x 40 x 17",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#DS-O-GW-98202",
   "name": "Demo Structure - Oval - Gloss White - 98 x 20 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": 0.3
  },
  {
   "sku": "#RBW-1182595",
   "name": "Reception Back Wall - 118 x 2.5 x 95",
   "cat": "Exhibit",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 4,
   "hrs": 0.3
  },
  {
   "sku": "#RBW-N-WG-SEG-781395",
   "name": "Reception Back Wall - Nevada - Wood Grain - SEG - 78 x 13 x 95",
   "cat": "Exhibit",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 2,
   "hrs": 0.3
  },
  {
   "sku": "#RWP-CWG-35695",
   "name": "Radius Wall Panel - Camel Elm Wood Grain - 3 x 56 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#F-1-GW-90x12x14",
   "name": "Fascia - 1 - Gloss White - 90 x 12 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#F-2-GW-66x12x14",
   "name": "Fascia - 2 - Gloss White - 66 x 12 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#F-3-GW-66x12x14",
   "name": "Fascia - 3 - Gloss White - 66 x 12 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#F-4-GW-109x12x14",
   "name": "Fascia - 4 - Gloss White - 109 x 12 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#F-5-GW-52x12x14",
   "name": "Fascia - 5 - Gloss White - 52 x 12 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#F-6-GW-52x12x14",
   "name": "Fascia - 6 - Gloss White - 52 x 12 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#F-C-GW-31x28x14",
   "name": "Fascia - Corner - Gloss White - 31 x 28 x 14",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BeyondMeat-GF-GW-23x4x4",
   "name": "BeyondMeat - Gap Filler - Gloss White - 23 x 4 x 4",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-FCF-SEG-GW-29x9",
   "name": "Carfax - Fridge Cover Frame - SEG - Gloss White - 29 x 9",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Cox Auto-SEG-FF-95",
   "name": "Cox Auto - SEG - Filler Frame - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Cox Business-FF-U-2495",
   "name": "Cox Business - Filler Frame - Unfinished - 2 x 4 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FP-6x2.44x17",
   "name": "Filler Panel - 6 x 2 x 17",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#FPB-50172",
   "name": "Feature Panel - B - Gloss White - 50 x 17 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#FPB-95172",
   "name": "Feature Panel - A - Gloss White - 95 x 17 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#General Atomics-SEG-3P-209",
   "name": "General Atomics - SEG - 3 Parts - 209",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#General Atomics-SEG-FF-95x1",
   "name": "General Atomics - SEG - Filler Frame - 95 x 1",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#General Atomics-SEG-FF-E-95",
   "name": "General Atomics - SEG - Filler Frame - End - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#GeneralAtomics-SEG-FF-LD-17x9x2",
   "name": "General Atomics - SEG - Filler Frame - Lower Deck - 17 x 9 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#GeneralAtomics-SEG-FF-LD-34x17x2",
   "name": "General Atomics - SEG - Filler Frame - Lower Deck - 34 x 17 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#GeneralAtomics-SEG-FF-UD-95x7x2",
   "name": "General Atomics - SEG - Filler Frame - Upper Deck - 95 x 7 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Paragon28-SEGFB-BHL-U-12295",
   "name": "Paragon28 - SEG Frame Build - Bottom Half Left - Unfinished - 12 x 2 x 95",
   "cat": "Exhibit",
   "cost": 40.0,
   "retail": 160.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Paragon28-SEGFB-THL-U-12295",
   "name": "Paragon28 - SEG Frame Build - Top Half Left - Unfinished - 12 x 2 x 95",
   "cat": "Exhibit",
   "cost": 40.0,
   "retail": 160.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SF-GW-3511",
   "name": "Stair Filler - Gloss White - 3 x 5 x 11",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TCSJohnHuxley-AFF-13217",
   "name": "TCSJohnHuxley - Angled Filler Frame - Gloss White - 13 x 2 x 17",
   "cat": "Exhibit",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TCSJohnHuxley-S-SEG-U-95",
   "name": "TCSJohnHuxley - Spacer - SEG - Unfinished - 95",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#ACM-184952",
   "name": "Arch Chandelier Mount - 184 x 95 x 2",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLCB-11422",
   "name": "Conference Room Light Crossbar - 114 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CRLCB-153.46x2x2",
   "name": "Conference Room Light Crossbar - 156.46 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLCB-15622",
   "name": "Conference Room Light Crossbar - 156 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-117x2x2",
   "name": "Conference Room Light Support Beam - 117 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-117x5x6",
   "name": "Conference Room Light Support - 117 x 5 x 6",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-119x2x2",
   "name": "Conference Room Light Support Beam - 119 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CRLSB-119x2x3",
   "name": "Conference Room Light Support Beam - 119 x 2 x 3",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CRLSB-120x5x4",
   "name": "Conference Room Light Support - 120 x 5 x 4",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRLSB-122x2x2",
   "name": "Conference Room Light Support Beam - 122 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-122x2x3",
   "name": "Conference Room Light Support - 122 x 3 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CRLSB-122x5x6",
   "name": "Conference Room Light Support - 122 x 5 x 6",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-126x2x2",
   "name": "Conference Room Light Support Beam - 126 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRLSB-156x2x2",
   "name": "Conference Room Light Support - 156 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-197x2x2",
   "name": "Conference Room Light Support Beam - 197 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-217x2x2",
   "name": "Conference Room Light Support Beam - 217 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRLSB-70x2x2",
   "name": "Conference Room Light Support Beam - 70 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CRLSB-95x2x2",
   "name": "Conference Room Light Support - 95 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRLSB-95x2x4",
   "name": "Conference Room Light Support - 95 x 2 x 4",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRLSB-96x2x2",
   "name": "Conference Room Light Support Beam - 96 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRLSB-W-156x2x2",
   "name": "Conference Room Light Support Beam - W - 156 x 2 x 2",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#LSB-2236",
   "name": "Light Support Bar - 2 x 2 x 36",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LSB-2238",
   "name": "Light Support Bar - 2 x 2 x 38",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LT-GW-134x17",
   "name": "Lighting Tray - Gloss White - 134 x 17",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LT-GW-83x14",
   "name": "Lighting Tray - Gloss White - 83 x 14",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LT-GW-95x17",
   "name": "Lighting Tray - Gloss White - 95 x 17",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 60.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#LB-BP-117x95",
   "name": "Lightbox - Blocker Panel - 117 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#LB-BP-39x95",
   "name": "Lightbox - Blocker Panel - 39 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#LB-BP-58x190",
   "name": "Lightbox - Blocker Panel - 58 x 190",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#LB-BP-95x141",
   "name": "Lightbox - Blocker Panel - 95 x 141",
   "cat": "Exhibit",
   "cost": 40.0,
   "retail": 160.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CS-GB-48146",
   "name": "Cabinet Spacer - Gloss Black - 48 x 14 x 6",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LEDC-GW-581940",
   "name": "LED Cabinet - Gloss White - 58 x 19 x 40",
   "cat": "Exhibit",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#SB-D-8439",
   "name": "Spine Base - Double - 8 x 4 x 39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#SH-D-LED-3945",
   "name": "Spine Header - Double - LED - 39 x 4 x 5",
   "cat": "Exhibit",
   "cost": 35.0,
   "retail": 140.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SS-D-495",
   "name": "Spine Side - Double - 4 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#Carfax-WP-GW-195x21",
   "name": "Carfax - Wood Panel - Gloss White - 195 x 21",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#HP-C-L-87x34",
   "name": "Halo Panel - Curved - Lit - 87 x 34",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#HP-F-L-35x78",
   "name": "Halo Panel - Flat - Lit - 78 x 35",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PVCase-CP-44x12x2",
   "name": "PVCase - Connecting Panel - 44 x 12 x 2.44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SMA-EP-A-GP-117",
   "name": "SMA - End Panel - A - Grey Paint - 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#SMA-EP-B-GP-117",
   "name": "SMA - End Panel - B - Grey Paint - 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SMA-EP-B-GP-LH-117",
   "name": "SMA - End Panel - C - Grey Paint - Literature Holder - 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MG-14448",
   "name": "Magnet Slatwall - Gloss Black - Matte Black - 144 x 48",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-3B-DWG-78",
   "name": "Slat Wall - 3 Bar - Dark Wood Grain - 78",
   "cat": "Exhibit",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#SW-4B-DWG-78",
   "name": "Slat Wall - 4 Bar - Dark Wood Grain - 78",
   "cat": "Exhibit",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#SW-AA-86336",
   "name": "Slat Wall - Aged Ash - 86 x 3 x 36",
   "cat": "Exhibit",
   "cost": 80.0,
   "retail": 320.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#SW-AWG-78x40x5",
   "name": "Slat Wall - Ash Wood Grain - 78 x 40 x 5",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#SW-AWG-95x40x5",
   "name": "Slat Wall - Ash Wood Grain - 95 x 40 x 5",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-C-64095",
   "name": "Slat Wall - Corner - Ash Wood Grain - 6 x 40 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-C-68295",
   "name": "Slat Wall - Corner - Ash Wood Grain - 6 x 82 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-CE-17x92",
   "name": "Slat Wall - Camel Elm - 17 x 92",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-CE-45x95",
   "name": "Slat Wall - Camel Elm - 45 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-CE-45x95-N",
   "name": "Slat Wall - Camel Elm - 45 x 95 - Notched",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SW-E-DWG-83x95",
   "name": "Slat Wall - Entry - Dark Wood Grain - 83 x 95",
   "cat": "Exhibit",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#WSB-S-CWG-10x106",
   "name": "Wood Soffit Blocking - Straight - Camel Elm - 10 x 106",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WS-S-CWG-19x114",
   "name": "Wood Soffit - Straight - Camel Elm - 19 x 114",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#SDW-D-117478",
   "name": "Spine Demo Wall - Double - 117 x 4 x 78",
   "cat": "Exhibit",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 0,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-39470",
   "name": "Spine Demo Wall - Double - 39 x 4 x 70",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-39478",
   "name": "Spine Demo Wall - Double - 39 x 4 x 78",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 3,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-39495",
   "name": "Spine Demo Wall - Double - 39 x 4 x 95",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 5,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-56478",
   "name": "Spine Demo Wall - Double - 56 x 4 x 78",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 8,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-78478",
   "name": "Spine Demo Wall - Double - 78 x 4 x 78",
   "cat": "Exhibit",
   "cost": 35.0,
   "retail": 350.0,
   "owned": 0,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-78495",
   "name": "Spine Demo Wall - Double - 78 x 4 x 95",
   "cat": "Exhibit",
   "cost": 35.0,
   "retail": 350.0,
   "owned": 4,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-CWG-39478",
   "name": "Spine Demo Wall - Double - Camel Wood Grain - 39 x 4 x 78",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#SDW-D-DWG-39478",
   "name": "Spine Demo Wall - Double - Dark Wood Grain - 39 x 4 x 78",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 89,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-D-DWG-56478",
   "name": "Spine Demo Wall - Double - Dark Wood Grain - 56 x 4 x 78",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#SDW-D-GW-39478",
   "name": "Spine Demo Wall - Double - Gloss White - 39 x 4 x 78",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 4,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-DWG-117478",
   "name": "Spine Demo Wall - Double - Dark Wood Grain - 117 x 4 x 78",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SDW-S-39295",
   "name": "Spine Demo Wall - Single - 39 x 2 x 95",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 2,
   "hrs": 0.25
  },
  {
   "sku": "#SDW-S-56295",
   "name": "Spine Demo Wall - Single - 56 x 2 x 95",
   "cat": "Exhibit",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 4,
   "hrs": 0.25
  },
  {
   "sku": "#Eagleview-SP-239",
   "name": "Eagleview - Support Post - 2 x 39",
   "cat": "Exhibit",
   "cost": 6.25,
   "retail": 25.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#RP-LSP-923",
   "name": "Raised Panel - Lower Support Pole - 9 x 23",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CWB-GW-831312",
   "name": "Counter Weight Box - Gloss White - 83 x 13 x 12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#CWB-MB-831312",
   "name": "Counter Weight Box - Matte Black - 83 x 13 x 12",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#SP-1-GB-42x16x42",
   "name": "Support Panel - 1 - Gloss Black - 42 x 16 x 42",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-2-GB-41x3x37",
   "name": "Support Panel - 2 - Gloss Black - 41 x 3 x 37",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-3-GB-42x3x37",
   "name": "Support Panel - 3 - Gloss Black - 42 x 3 x 37",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-4-GB-42x3x30",
   "name": "Support Panel - 4 - Gloss Black - 42 x 3 x 30",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-5-GB-42x3x38",
   "name": "Support Panel - 5 - Gloss Black - 42 x 3 x 38",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-6-GB-42x3x72",
   "name": "Support Panel - 6 - Gloss Black - 42 x 3 x 72",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-7-GB-37x19x72",
   "name": "Support Panel - 7 - Gloss Black - 37 x 19 x 72",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-A-GW-41x16x44",
   "name": "Support Panel - A - Gloss White - 41 x 16 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-B-GW-42x3x44",
   "name": "Support Panel - B - Gloss White - 42 x 3 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-C-GW-42x3x44",
   "name": "Support Panel - C - Gloss White - 42 x 3 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-D-GW-42x3x44",
   "name": "Support Panel - D - Gloss White - 42 x 3 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-E-GW-42x3x44",
   "name": "Support Panel - E - Gloss White - 42 x 3 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SP-F-GW-42x16x44",
   "name": "Support Panel - F - Gloss White - 42 x 16 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-1595",
   "name": "Wood Cladding - Ash Wood - 15 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-19111",
   "name": "Wood Cladding - Ash Wood - 19 x 111",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-AW-24111",
   "name": "Wood Cladding - Ash Wood - 24 x 111",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-AW-2495",
   "name": "Wood Cladding - Ash Wood - 24 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-AW-3930",
   "name": "Wood Cladding - Ash Wood - 39 x 30",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-4130",
   "name": "Wood Cladding - Ash Wood - 41 x 30",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-4395",
   "name": "Wood Cladding - Ash Wood - 43 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-AW-46111",
   "name": "Wood Cladding - Ash Wood - 46 x 111",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WC-AW-4795",
   "name": "Wood Cladding - Ash Wood - 47 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9516",
   "name": "Wood Cladding - Ash Wood - 95 x 16",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9517",
   "name": "Wood Cladding - Ash Wood - 95 x 17",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9520",
   "name": "Wood Cladding - Ash Wood - 95 x 20",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9528",
   "name": "Wood Cladding - Ash Wood - 95 x 28",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9531",
   "name": "Wood Cladding - Ash Wood - 95 x 31",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9533",
   "name": "Wood Cladding - Ash Wood - 95 x 33",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9534",
   "name": "Wood Cladding - Ash Wood - 95 x 34",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9536",
   "name": "Wood Cladding - Ash Wood - 95 x 36",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9540",
   "name": "Wood Cladding - Ash Wood - 95 x 40",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9547",
   "name": "Wood Cladding - Ash Wood - 95 x 47",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-AW-9548",
   "name": "Wood Cladding - Ash Wood - 95 x 48",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#WC-AW-95x37.031",
   "name": "Wood Cladding - Ash Wood - 95 x 37.031",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-95x37.037",
   "name": "Wood Cladding - Ash Wood - 95 x 37.037",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AW-95x37.125",
   "name": "Wood Cladding - Ash Wood - 95 x 37.125",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#WC-AWG-120x49x95",
   "name": "Wood Cladding - Ash Wood Grain - 120 x 49 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AWG-45x95",
   "name": "Wood Cladding - Ash Wood Grain - 45 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-AWG-47x95",
   "name": "Wood Cladding - Ash Wood Grain - 47 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-24x117",
   "name": "Wood Cladding - Dark Wood Grain - 24 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-24x36",
   "name": "Wood Cladding - Dark Wood Grain - 24 x 36",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-26x117",
   "name": "Wood Cladding - Dark Wood Grain - 26 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-26x36",
   "name": "Wood Cladding - Dark Wood Grain - 26 x 36",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-37x117",
   "name": "Wood Cladding - Dark Wood Grain - 37 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-38x117",
   "name": "Wood Cladding - Dark Wood Grain - 38 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-38x134",
   "name": "Wood Cladding - Arched - Dark Wood Grain - 38 x 134",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-39x134",
   "name": "Wood Cladding - Arched - Dark Wood Grain - 39 x 134",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-40x117",
   "name": "Wood Cladding - Dark Wood Grain - 40 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-45x117",
   "name": "Wood Cladding - Dark Wood Grain - 45 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WC-DWG-45x36",
   "name": "Wood Cladding - Dark Wood Grain - 45 x 36",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WC-GW-40x117",
   "name": "Wood Cladding - Gloss White - 40 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WCP-AA-42x78x3",
   "name": "Wood Cladding Shroud Panel - Aged Ash - 42 x 78 x 3",
   "cat": "Exhibit",
   "cost": 341.25,
   "retail": 682.5,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#WC-R-AWG-30x31x95",
   "name": "Wood Cladding - Radius - Ash Wood Grain - 30 x 31 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WW-DWG-117x78",
   "name": "Wood Wall - Dark Wood Grain - 117 x 78",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-BEC-45117",
   "name": "Affinitiv - Backlit Endcaps - 4 x 5 x 117",
   "cat": "Exhibit",
   "cost": 25.0,
   "retail": 100.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Affinitiv-CEC-MB-895",
   "name": "Affinitiv - Custom Endcap - Matte Black - 8 x 95",
   "cat": "Exhibit",
   "cost": 3.0,
   "retail": 12.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Alpha-Stargate-EC-GW-644",
   "name": "Alpha - Stargate - End Cap - Gloss White - 6 x 44",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#Alpha-Stargate-EC-GW-8119",
   "name": "Alpha - Stargate - End Cap - Gloss White - 81 x 19",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-394",
   "name": "Carfax - End Cap - Wood - Aged Ash - 39 x 4",
   "cat": "Exhibit",
   "cost": 4.0,
   "retail": 16.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-44",
   "name": "Carfax - End Cap - Wood - Aged Ash - 4 x 4",
   "cat": "Exhibit",
   "cost": 2.0,
   "retail": 8.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-490",
   "name": "Carfax - End Cap - Wood - Aged Ash - 4 x 90",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 24.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-492",
   "name": "Carfax - End Cap - Wood - Aged Ash - 4 x 92",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 24.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-634",
   "name": "Carfax - End Cap - Wood - Aged Ash - 63 x 4",
   "cat": "Exhibit",
   "cost": 5.0,
   "retail": 20.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-644",
   "name": "Carfax - End Cap - Wood - Aged Ash - 64 x 4",
   "cat": "Exhibit",
   "cost": 5.0,
   "retail": 20.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Carfax-EC-W-AA-954",
   "name": "Carfax - End Cap - Wood - Aged Ash - 95 x 4",
   "cat": "Exhibit",
   "cost": 6.0,
   "retail": 24.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CoxHospitality2-WEC-WG-10117",
   "name": "Cox Hospitality 2 - Wood Endcap - Wood Grain - 10 x 117",
   "cat": "Exhibit",
   "cost": 5.0,
   "retail": 20.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#EC-GW-19x117",
   "name": "End Cap - Gloss White - 19 x 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#EC-GW-19x21",
   "name": "End Cap - Gloss White - 19 x 21",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#MKW-AEC-B-SEG-DW-249",
   "name": "MKW - Angled End Cap - Bottom - SEG - Designer White - 2 x 49",
   "cat": "Exhibit",
   "cost": 2.25,
   "retail": 9.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#MKW-AEC-T-SEG-DW-249",
   "name": "MKW - Angled End Cap - Top - SEG - Designer White - 2 x 49",
   "cat": "Exhibit",
   "cost": 2.25,
   "retail": 9.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Nosler-EC-MB-758",
   "name": "Nosler - Endcap - Matte Black - 7 x 58",
   "cat": "Exhibit",
   "cost": 5.0,
   "retail": 20.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Nosler-EC-MB-778",
   "name": "Nosler - Endcap - Matte Black - 7 x 78",
   "cat": "Exhibit",
   "cost": 5.0,
   "retail": 20.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Siemens-PF-GW-4816",
   "name": "Siemens - Platform Facia - Gloss White - 48 x 16",
   "cat": "Exhibit",
   "cost": 12.0,
   "retail": 48.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TEC-GW-117",
   "name": "Tower End Caps - Gloss White - 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#TEC-GW-46",
   "name": "Tower End Caps - Gloss White - 46",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#WE-SEG-U-67x39",
   "name": "Wood Endcaps - SEG Unfinished - 67x39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#WEC-C-GW-19",
   "name": "Wooden End Cap - Corner - Gloss White - 19",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 13,
   "hrs": null
  },
  {
   "sku": "#WEC-GW-117",
   "name": "Wooden End Cap - Gloss White - 117",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 33,
   "hrs": null
  },
  {
   "sku": "#WEC-GW-39",
   "name": "Wooden End Cap - Gloss White - 39",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 64,
   "hrs": null
  },
  {
   "sku": "#WEC-GW-56",
   "name": "Wooden End Cap - Gloss White - 56",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#WEC-GW-78",
   "name": "Wooden End Cap - Gloss White - 78",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 42,
   "hrs": null
  },
  {
   "sku": "#WEC-GW-95",
   "name": "Wooden End Cap - Gloss White - 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 39,
   "hrs": null
  },
  {
   "sku": "#WE-MBS-995",
   "name": "Wall Extension - Matte Black Sintra - 9 x 95",
   "cat": "Exhibit",
   "cost": 18.75,
   "retail": 75.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#WP-CP-AWG-39x61",
   "name": "Wood Panel - Center Panel - Ash Wood Grain - 39 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#WP-LC-AWG-39x95",
   "name": "Wood Panel - Left Curve - Ash Wood Grain - 39 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WP-LP-AWG-39x61",
   "name": "Wood Panel - Lower Panel - Ash Wood Grain - 39 x 61",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WP-RC-AWG-39x95",
   "name": "Wood Panel - Right Curve - Ash Wood Grain - 39 x 95",
   "cat": "Exhibit",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#AF-SEG-41202",
   "name": "Arch Frame - SEG - 41 x 20 x 2",
   "cat": "Exhibit",
   "cost": 11.0,
   "retail": 110.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-FC-116x95",
   "name": "Flat Canopy Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FC-126",
   "name": "Flat Canopy Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FC-180",
   "name": "Flat Canopy Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FC-48x48",
   "name": "Flat Canopy Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#KF-U-56x95x2",
   "name": "Klik Frame - Unfinished - 56 x 95 x 2",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#KF-U-95x95x2",
   "name": "Klik Frame - Unfinished - 95 x 95 x 2",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FF-F-168x42",
   "name": "Flat Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-F-228x48",
   "name": "Flat Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-F-360x60",
   "name": "Flat Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-F-360x96-A",
   "name": "Flat Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-F-360x96-B",
   "name": "Flat Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-F-468x60",
   "name": "Flat Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FR-201x48",
   "name": "Flat Radius Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FR-332x78",
   "name": "Flat Radius Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-FR-341x48",
   "name": "Flat Radius Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FR-510x36",
   "name": "Flat Radius Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-FR-780x36",
   "name": "Flat Radius Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-W-GW-73x187",
   "name": "Fabric Frame - Wood - Gloss White - 73 x 187",
   "cat": "Fabric",
   "cost": 100.0,
   "retail": 400.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#MFF-GB-15180",
   "name": "Metal Fabric Frame - Gloss Black - 151 x 80",
   "cat": "Fabric",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MFF-GW-17380",
   "name": "Metal Fabric Frame - Gloss White - 173 x 80",
   "cat": "Fabric",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HU-118x12x89",
   "name": "Hop Up - 118 x 12 x 89",
   "cat": "Fabric",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FF-LFR-234x78x60-SE",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-LFR-234x78x60-TE",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-LS-347x228x60 - A",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-LS-347x228x60 - B",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-TDP-11.5x17.5x6.25",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-TUP-11.5x17.5x6.25",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-V-228x228x48",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-V-228x228x48-RE",
   "name": "Other Shape Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-R-168x120x48 - A",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-R-300x120",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-R-348x123x54-SC",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-R-348x228x48-RC",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-R-348x228x48-SC",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-R-460x102x42",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-R-519x162x42",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-R-576x228x42 - A",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-R-576x228x42 - B",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-R-U-198x76x48x6",
   "name": "Rectangle Frame",
   "cat": "Fabric",
   "cost": 1000.0,
   "retail": 3000.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-R-U-348x228x48-RC",
   "name": "Rectangular Frame",
   "cat": "Fabric",
   "cost": 1000.0,
   "retail": 3000.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-R-168x42",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-RC-120x42",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-RC-120x48",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-RC-216x48",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-RC-336x48",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-RC-456x12x48",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 300.0,
   "retail": 3000.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-RC-456x48",
   "name": "Round/Circle Frame",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-SEG-B-472",
   "name": "SEG Frame - Blade - 472",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 8.0
  },
  {
   "sku": "#FF-SEG-B-590",
   "name": "SEG Frame - Blade - 590",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": 8.0
  },
  {
   "sku": "#FF-SEG-C-1831",
   "name": "SEG Frame - Corner - 1831",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FF-SEG-C-645",
   "name": "SEG Frame - Corner - 645",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FF-SEG-C-763",
   "name": "SEG Frame - Corner - 763",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#FF-SEG-C-884",
   "name": "SEG Frame - Corner - 884",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#FF-SQ-144x144x48",
   "name": "Square Frame w/ Rounded Corners",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-SQ-228x228x48-RC",
   "name": "Square Frame w/ Rounded Corners",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#FF-SQ-228X228X48-SC",
   "name": "Square Frame w/ Straight Corners",
   "cat": "Fabric",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": 8.0
  },
  {
   "sku": "#BP-FA-1936",
   "name": "Base Plate - Furnishings Accessories - 19 x 36",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CP-WH-01",
   "name": "White Ceramic Wall Planter",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#CP-WH-02",
   "name": "White Ceramic Wall Planter",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 13,
   "hrs": null
  },
  {
   "sku": "#ENCE-WG-631620",
   "name": "Entertainment Center - Wood Grain - 63 x 16 x 20",
   "cat": "Furnishings",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#G-FLM-7132",
   "name": "Glassless Full Length Mirror - 71 x 32",
   "cat": "Furnishings",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HSD-FS-1359",
   "name": "Hand Sanitizer Dispenser - Floor Stand - 13 x 59",
   "cat": "Furnishings",
   "cost": 5.5,
   "retail": 55.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#PV-GW-121222",
   "name": "Planter Vase - Gloss White - 12 x 12 x 22",
   "cat": "Furnishings",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 9,
   "hrs": null
  },
  {
   "sku": "#PV-WS-1421",
   "name": "Planter Vase - White Stone - 14 x 21",
   "cat": "Furnishings",
   "cost": 10.0,
   "retail": 100.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PV-WS-887",
   "name": "Planter Vase - White Stone - 8 x 6.7",
   "cat": "Furnishings",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PW-CP",
   "name": "Privacy Wall - Corner Post",
   "cat": "Furnishings",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PW-P-95",
   "name": "Privacy Wall - Plexi - 95",
   "cat": "Furnishings",
   "cost": 9.5,
   "retail": 38.0,
   "owned": 13,
   "hrs": null
  },
  {
   "sku": "#TC-W-20x20x33",
   "name": "Trash Can - White - 20 x 20 x 33",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#TR-OT-W-30G-1629",
   "name": "Trash Receptacle - Open Top - White - 30 Gallon - 16 x 29",
   "cat": "Furnishings",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#WBC-212039",
   "name": "Waste Basket Cabinet - 21 x 20 x 39H",
   "cat": "Furnishings",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#AC-H-261211",
   "name": "Air Conditioner - Haier - 26 x 12 x 11",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 24,
   "hrs": null
  },
  {
   "sku": "#AC-H-271213",
   "name": "Air Conditioner - Homcom - 27 x 12 x 13",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#AC-TL-321219",
   "name": "Air Conditioner - Tripp Lite - 32 x 12 x 19",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#AF-W-262663",
   "name": "Apartment Fridge White - 26 x 26 x 63",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BC-191733",
   "name": "Beverage Center - 19 x 17 x 32",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 14,
   "hrs": 0.2
  },
  {
   "sku": "#MF-181732",
   "name": "Mini Fridge - 18 x 18 x 32",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#MF-191733",
   "name": "Mini Fridge - 19 x 17 x 33",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#MF-221932",
   "name": "Mini Fridge - 22 x 19 x 32",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#WC-BF-121440",
   "name": "Water Cooler - Bottom Fill - 12\" x 14\" x 40\"H",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#P-A-13",
   "name": "Plant - Agave - 13",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 24,
   "hrs": null
  },
  {
   "sku": "#PF-11x11x32",
   "name": "Plant - Boston Fern - 11 x 11 x 32",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 34,
   "hrs": null
  },
  {
   "sku": "#PF-38x38x72",
   "name": "Plant - Ficus Tree - 38 x 38 x 72",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PG-10x6x30",
   "name": "Plant - Palm Tree - 10 x 6 x 30",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PG-38x2x16",
   "name": "Plants - Grass - 38 x 2 x 16",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 24,
   "hrs": null
  },
  {
   "sku": "#PG-38x38x42",
   "name": "Plant - Goplus Tree - 38 x 38 x 42",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PG-9x18x31",
   "name": "Plant - Beebel - 9 x 18 x 31",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PM-12x5x4",
   "name": "Plant - Monstera - 12 x 5 x 4",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PM-50x30x7",
   "name": "Plants - Monstera - 50 x 30 x 7",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#PS-2x1x1",
   "name": "Plant - String of Pearls - 2 x 1 x 1",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 11,
   "hrs": null
  },
  {
   "sku": "#PZ-14x28x48",
   "name": "Plant - Zamioculcas - 14 x 28 x 48",
   "cat": "Furnishings",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Tree-Olive-120",
   "name": "Tree - Olive - 120",
   "cat": "Furnishings",
   "cost": 250.0,
   "retail": 2500.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Tree-Olive-96",
   "name": "Tree - Olive - 96",
   "cat": "Furnishings",
   "cost": 180.0,
   "retail": 1800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#B-GW-OT",
   "name": "Bench - Gloss White - Olive Tree",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": 0.3
  },
  {
   "sku": "#PL-GW-OT",
   "name": "Planter - Gloss White - Olive Tree",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#B-BR-GW-4214",
   "name": "Bench - Back Rest - Gloss White - 42 x 14",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#B-GW-GF-8830",
   "name": "Bench - Gloss White - Grey Fabric - 88 x 30",
   "cat": "Furnishings",
   "cost": 150.0,
   "retail": 1500.0,
   "owned": 1,
   "hrs": 0.3
  },
  {
   "sku": "#BPF-GW-37",
   "name": "Bench Planter Filler - Gloss White - 37",
   "cat": "Furnishings",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#BS-W-16x44",
   "name": "Bar Stool - White - 16 x 44",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 27,
   "hrs": 0.3
  },
  {
   "sku": "#BS-W-M-16x16x30",
   "name": "Bar Stool - White - Metal - 16 x 16 x 30",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 59,
   "hrs": null
  },
  {
   "sku": "#PGB-502028",
   "name": "Patio Garden Bench - 50 x 20 x 28",
   "cat": "Furnishings",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 0.3
  },
  {
   "sku": "#BT-GW-28x28x42",
   "name": "Bistro Table - Gloss White - 28 x 28 x 42",
   "cat": "Furnishings",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 13,
   "hrs": 0.2
  },
  {
   "sku": "#CBT-GW-CWG-30x42",
   "name": "CBT-GW-CWG-30x42",
   "cat": "Furnishings",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#CBT-GW-DWG-30x42",
   "name": "Charging Bistro Table - Gloss White - Dark Wood Grain - 30 x 42",
   "cat": "Furnishings",
   "cost": 40.0,
   "retail": 400.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CBT-GW-WG-30x42",
   "name": "Charging Bistro Table - Gloss White - Ash Wood Grain - 30 x 42",
   "cat": "Furnishings",
   "cost": 40.0,
   "retail": 400.0,
   "owned": null,
   "hrs": 0.2
  },
  {
   "sku": "#CHRGS-3418-DWG",
   "name": "Charging Station - Dark Wood Grain",
   "cat": "Furnishings",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CHRGS-3418-GR",
   "name": "Charging Station - Gray Gloss",
   "cat": "Furnishings",
   "cost": 40.0,
   "retail": 400.0,
   "owned": 17,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-108x40x29",
   "name": "Conference Room Table - 108 x 40 x 29",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 10,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-160x40x30",
   "name": "Conference Room Table - 160 x 40 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CRT-84x40x29",
   "name": "Conference Room Table - 84 x 40 x 29",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 27,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-108x29x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 108 x 29 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 10,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-108x44x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 108 x 44 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-112x54x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 112 x 54 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-130x47x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 130 x 47 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 5,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-138x54x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 138 x 54 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#CRT-CP-SC-228x54x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 228 x 54 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CRT-CP-SC-54x44x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 54 x 44 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-54x46x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 54 x 46 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-60x29x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 60 x 29 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 2,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-70x29x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 70 x 29 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-CP-SC-84x44x30",
   "name": "Conference Room Table - Charging Ports - Square Corners - 84 x 44 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-SC-120x29x30",
   "name": "Conference Room Table - Square Corners - 120 x 29 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 9,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-SC-47x29x30",
   "name": "Conference Room Table - Square Corners - 47 x 29 x 30",
   "cat": "Furnishings",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 4,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-SC-84x29x30",
   "name": "Conference Room Table - Square Corners - 84 x 29 x 30",
   "cat": "Furnishings",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 29,
   "hrs": 0.2
  },
  {
   "sku": "#CRT-SC-89x29x30",
   "name": "Conference Room Table - Square Corners - 89 x 29 x 30",
   "cat": "Furnishings",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 6,
   "hrs": 0.2
  },
  {
   "sku": "#CT-1640",
   "name": "Conference Table - 160 x 140",
   "cat": "Furnishings",
   "cost": 150.0,
   "retail": 600.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#CT-38x38x29",
   "name": "Cafe Table - 38 x 38 x 29",
   "cat": "Furnishings",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 10,
   "hrs": 0.2
  },
  {
   "sku": "#LTT-23x23x41",
   "name": "Laptop Table Top - 23 x 23 x 41",
   "cat": "Furnishings",
   "cost": 5.0,
   "retail": 50.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LBBP",
   "name": "Light Box - Base Plate",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#LB-C",
   "name": "Light Box - Corner",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 88,
   "hrs": null
  },
  {
   "sku": "#LB-C-QFS",
   "name": "Light Box - Connector - Quick Fix Set",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 78,
   "hrs": null
  },
  {
   "sku": "#LB-L-C",
   "name": "Light Box - L - Corner",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-LS-B-38",
   "name": "Light Box - L-Shaped - Blade - 38.34",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-MH",
   "name": "Light Box - Mounting Hardware",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 27,
   "hrs": null
  },
  {
   "sku": "#LB-MM-17",
   "name": "Light Box - Monitor Mount - 17",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#LB-MM-33",
   "name": "Light Box - Monitor Mount - 33",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-MT-I",
   "name": "Light Box - Mounting Tube - Insert",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 25,
   "hrs": null
  },
  {
   "sku": "#LBP-112.28",
   "name": "Light Box - Profile - 112.28",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 20,
   "hrs": null
  },
  {
   "sku": "#LBP-24.44",
   "name": "Light Box - Profile - 24.44",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LBP-34.17",
   "name": "Light Box - Profile - 34.17",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 14,
   "hrs": null
  },
  {
   "sku": "#LBP-51.26",
   "name": "Light Box - Profile - 51.26",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 21,
   "hrs": null
  },
  {
   "sku": "#LBP-73.22",
   "name": "Light Box - Profile - 73.22",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#LBP-90.31",
   "name": "Light Box - Profile - 90.31",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 47,
   "hrs": null
  },
  {
   "sku": "#LBP-95.19",
   "name": "Light Box - Profile - 95.19",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 16,
   "hrs": null
  },
  {
   "sku": "#LB-PC-10",
   "name": "Light Box - Power Cord - 10",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 30,
   "hrs": null
  },
  {
   "sku": "#LB-PD-48V",
   "name": "Light Box - Power Driver - 48V",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 161,
   "hrs": null
  },
  {
   "sku": "#LB-QT",
   "name": "Light Box - Quick Tightener",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 50,
   "hrs": null
  },
  {
   "sku": "#LB-SBC",
   "name": "Light Box - Spreader Bar Connector",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 66,
   "hrs": null
  },
  {
   "sku": "#LIGHTBOXPRICING",
   "name": "Light Box Pricing",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 100,
   "hrs": null
  },
  {
   "sku": "#ST-52.36",
   "name": "Spreader Tube - 52.36",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#ST-74.33",
   "name": "Spreader Tube - 74.33",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#LBEC-GW-117x7",
   "name": "Lightbox Endcap - Gloss White - 117 x 7",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LBEC-GW-73x7",
   "name": "Lightbox Endcap - Gloss White - 73 x 7",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LBEC-GW-78x7",
   "name": "Lightbox Endcap - Gloss White - 78 x 7",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#LBEC-GW-95x7",
   "name": "Lightbox Endcap - Gloss White - 95 x 7",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-HS-174x123x39",
   "name": "Lightbox - L Shaped - Hanging - 174 x 123 x 39",
   "cat": "Light",
   "cost": 0.0,
   "retail": 1600.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-HS-174x174x39",
   "name": "Lightbox - L Shaped - Hanging - 174 x 174 x 39",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-HS-236x107x39",
   "name": "Light Box - L Shaped - Hanging - 236 x 107 x 39",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#LB-HS-236x107x56",
   "name": "Light Box - L Shaped - Hanging - 236 x 107 x 56",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#LB-HS-236x236x39",
   "name": "Light Box - L Shaped - Hanging - 236 x 236 x 39",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-HS-236x236x56",
   "name": "Light Box - L Shaped - Hanging - 236 x 236 x 56",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-HS-398x544x39",
   "name": "Light Box - L Shaped - Hanging - 398 x 544 x 39",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-HS-658x432x39",
   "name": "Light Box - L Shaped - Hanging - 658 x 432 x 39",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-132x132x39",
   "name": "Light Box - Square - Hanging - 132 x 132 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-132x132x56",
   "name": "Light Box - Square - Hanging - 132 x 132 x 56",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-132x132x78",
   "name": "Light Box - Square - Hanging - 132 x 132 x 78",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-166x166x39",
   "name": "Light Box - Square - Hanging - 166 x 166 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-166x166x56",
   "name": "Light Box - Square - Hanging - 166 x 166 x 56",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-227x227x39",
   "name": "Light Box - Square - Hanging - 227 x 227 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-227x227x56",
   "name": "Light Box - Square - Hanging - 227 x 227 x 56",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-339x227x39",
   "name": "Light Box - Square - Hanging - 339 x 227 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-339x227x56",
   "name": "Light Box - Square - Hanging - 339 x 227 x 56",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-339x339x39",
   "name": "Light Box - Square - Hanging - 339 x 339 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-339x339x56",
   "name": "Light Box - Square - Hanging - 339 x 339 x 56",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-452x452x39",
   "name": "Light Box - Square - Hanging - 452 x 452 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-452x452x56",
   "name": "Light Box - Square - Hanging - 452 x 452 x 56",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#LB-SQ-HS-51.17x90.22x39",
   "name": "Light Box - Square - Hanging - 51.17 x 90.22 x 39",
   "cat": "Light",
   "cost": 320.0,
   "retail": 3200.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#D1.18 Connector",
   "name": "Spreader Bar Connector",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 20,
   "hrs": null
  },
  {
   "sku": "#Fab-186 - Profile 1 - 34.17",
   "name": "Fab-186 - Profile 1 - 34.17",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Fab-186 - Profile 2 - 51.26",
   "name": "Fab-186 - Profile 2 - 51.26",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Fab-186 - Profile 7 - 112.28",
   "name": "Fab-186 - Profile 7 - 112.28",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#Fab-186 Corner",
   "name": "Fab-186 - 90 Degree Corner",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#HS-LB-EC-GW-28",
   "name": "Hanging Sign - Light Box - End Cap - Gloss White - 28",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#HS-LB-EC-GW-39",
   "name": "Hanging Sign - Light Box - End Cap - Gloss White - 39",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#HS-LB-EC-GW-62",
   "name": "Hanging Sign - Light Box - End Cap - Gloss White - 62",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#HS-LB-EC-GW-84",
   "name": "Hanging Sign - Light Box - End Cap - Gloss White - 84",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#HS-LB-EC-GW-95",
   "name": "Hanging Sign - Light Box - End Cap - Gloss White - 95",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Poly-124 - EyeNut",
   "name": "Eye Nut",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 20,
   "hrs": null
  },
  {
   "sku": "#Poly-124 Corner",
   "name": "Poly-124 - 90 Degree Corner",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Quickfix Set",
   "name": "Connector",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#Spreader Tube - 11 431",
   "name": "Spreader Tube",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#LB-H-117x78",
   "name": "Light Box - Horizontal - 117 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-H-117x95",
   "name": "Light Box - Horizontal - 117 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#LB-H-134x117",
   "name": "Light Box - Horizontal - 134 x 117",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-H-134x78",
   "name": "Light Box - Horizontal - 134 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#LB-H-134x95",
   "name": "Light Box - Horizontal - 134 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-H-190x117",
   "name": "Light Box - Horizontal - 190 x 117",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#LB-H-190x78",
   "name": "Light Box - Horizontal - 190 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-H-190x95",
   "name": "Light Box - Horizontal - 190 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#LB-H-95x151",
   "name": "Light Box - Horizontal - 95 x 151",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#LB-H-95x78",
   "name": "Light Box - Horizontal - 95 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-L-102x95",
   "name": "Light Box - L Shaped - 102 x 95",
   "cat": "Light",
   "cost": 160.0,
   "retail": 1600.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-39x95x2",
   "name": "Light Box - 39 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-117x146",
   "name": "Single Sided Lightbox with Light Sheet - 117 x 146",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-117x21",
   "name": "Single Sided Lightbox with Light Sheet - 117 x 21",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-117x39",
   "name": "Single Sided Lightbox with Light Sheet - 117 x 39",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-12x95",
   "name": "Single Sided Lightbox with Light Sheet - 12 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-39x56",
   "name": "Single Sided Lightbox with Light Sheet - 39 x 56",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-58x78",
   "name": "Single Sided Lightbox with Light Sheet - 58 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-68x95",
   "name": "Single Sided Lightbox with Light Sheet - 68 x 95",
   "cat": "Light",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-78x156",
   "name": "Single Sided Lightbox with Light Sheet - 78 x 156",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#SS-LB-LS-95x39",
   "name": "Single Sided Lightbox with Light Sheet - 95 x 39",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#LB-V-117x117",
   "name": "Light Box - Vertical - 117 x 117",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#LB-V-117x134",
   "name": "Light Box - Vertical - 117 x 134",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-117x151",
   "name": "Light Box - Vertical - 117 x 151",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#LB-V-117x190",
   "name": "Light Box - Vertical - 117 x 190",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#LB-V-134x134",
   "name": "Light Box - Vertical - 134 x 134",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#LB-V-134x190",
   "name": "Light Box - Vertical - 134 x 190",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x117",
   "name": "Light Box - Vertical - 39 x 117",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x134",
   "name": "Light Box - Vertical - 39 x 134",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x151",
   "name": "Light Box - Vertical - 39 x 151",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x190",
   "name": "Light Box - Vertical - 39 x 190",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x56",
   "name": "Light Box - Vertical - 39 x 56",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x78",
   "name": "Light Box - Vertical - 39 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-39x95",
   "name": "Light Box - Vertical - 39 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x117",
   "name": "Light Box - Vertical - 56 x 117",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x129",
   "name": "Light Box - Vertical - 56 x 129",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x134",
   "name": "Light Box - Vertical - 56 x 134",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x168",
   "name": "Light Box - Vertical - 56 x 168",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x190",
   "name": "Light Box - Vertical - 56.14 x 190.39",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x78",
   "name": "Light Box - Vertical - 56 x 78",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-56x95",
   "name": "Light Box - Vertical - 56 x 95",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#LB-V-78x117",
   "name": "Light Box - Vertical - 78 x 117",
   "cat": "Light",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-78x129",
   "name": "Light Box - Vertical - 78 x 129",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-78x134",
   "name": "Light Box - Vertical - 78 x 134",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-78x190",
   "name": "Light Box - Vertical - 78 x 190",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-78x78",
   "name": "Light Box - Vertical - 78 x 78",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#LB-V-78x95",
   "name": "Light Box - Vertical - 78 x 95",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LB-V-95x117",
   "name": "Light Box - Vertical - 95 x 117",
   "cat": "Light",
   "cost": 800.0,
   "retail": 800.0,
   "owned": 10,
   "hrs": null
  },
  {
   "sku": "#C-GW-L-144D",
   "name": "Chandelier - Gloss White - Large - 144D",
   "cat": "Lighting",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 0,
   "hrs": 2.0
  },
  {
   "sku": "#GLS-S-12x12x12",
   "name": "Globe Lamp Shade - Silver - 12 x 12 x 12",
   "cat": "Lighting",
   "cost": 15.0,
   "retail": 150.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#GLS-S-14x14x14",
   "name": "Globe Lamp Shade - Silver - 14 x 14 x 14",
   "cat": "Lighting",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#GL-W-MB-101011",
   "name": "Globe Light - White - Matte Black - 10\" x 10\" x 11\"",
   "cat": "Lighting",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 8,
   "hrs": 2.0
  },
  {
   "sku": "#LP-BA-LED-543",
   "name": "Linear Pendant - Brushed Aluminum - LED - 54 x 3",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 10,
   "hrs": 2.0
  },
  {
   "sku": "#NELA-3614",
   "name": "Nelson Lamp",
   "cat": "Lighting",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-BN-C-6610",
   "name": "Pendant Lamp - Brushed Nickle - Clear - 6 x 6 x 10",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-G-68x23x2",
   "name": "Pendant Lamp - Gold - 68 x 23 x 2",
   "cat": "Lighting",
   "cost": 30.0,
   "retail": 300.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PL-G-C/B-1313",
   "name": "Pendant Light - Globe - Clear/Brass - 13 x 13",
   "cat": "Lighting",
   "cost": 15.0,
   "retail": 150.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PL-G-G-202022",
   "name": "Pendant Lamp - Geometric - Gold - 20 x 20 x 22",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-H-15",
   "name": "Pendant Lamp- White",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-H-20",
   "name": "Pendant Lamp - Stainless Steel",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-H-21",
   "name": "Pendant Lamp- Frosted",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#PL-H-DG-15",
   "name": "Pendant Lamp - Hektar - 15",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 4,
   "hrs": 2.0
  },
  {
   "sku": "#PL-H-DG-19",
   "name": "Pendant Lamp - Hektar - Dark Grey - 19",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-LM-GS-3999",
   "name": "Pendant Light - Linear Marquise - Gray Shade - 39 x 9 x 9",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#PL-MSB-GS-36",
   "name": "Pendant Lamp - Multi-Strand Bulb - Gloss White - 36 Diameter",
   "cat": "Lighting",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#PL-N-WT-9x10",
   "name": "Pendant Lamp - Nordic - Wooden Top - 9 x 10",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 7,
   "hrs": 2.0
  },
  {
   "sku": "#PL-OG-C-10x9x10",
   "name": "Pendant Lamp - Ombre Glass - Chrome - 10 x 9 x 10",
   "cat": "Lighting",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 4,
   "hrs": 2.0
  },
  {
   "sku": "#PL-S-64",
   "name": "Pendant Lamp - Sydney - 64",
   "cat": "Lighting",
   "cost": 12.5,
   "retail": 50.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#PL-T-BA-912",
   "name": "Pendant Light - Teardrop - Brushed Aluminum - 9 x 12",
   "cat": "Lighting",
   "cost": 15.0,
   "retail": 150.0,
   "owned": 44,
   "hrs": 2.0
  },
  {
   "sku": "#PL-V-MB-A-180",
   "name": "Pendant Lamp - Vintage - Matte Black - Adjustable - 180\"",
   "cat": "Lighting",
   "cost": 7.5,
   "retail": 75.0,
   "owned": 8,
   "hrs": 2.0
  },
  {
   "sku": "#PL-W-16",
   "name": "Pendant Light - White - 16",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 5,
   "hrs": 2.0
  },
  {
   "sku": "#ADJMB-2032",
   "name": "American DJ Mega Bar",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#LEDAPT-RGB-401",
   "name": "Mounted LED Astera Pixel Tube",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 5,
   "hrs": 2.0
  },
  {
   "sku": "#LEDCWLB-RGB-3922",
   "name": "LED Color Wash Light Bar - RGB - 39 x 2 x 2",
   "cat": "Lighting",
   "cost": 37.5,
   "retail": 150.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#RGBLEDFSP-12",
   "name": "RGB LED Frosted Sphere Pendant - 12",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#RGBLEDFSP-16",
   "name": "RGB LED Frosted Sphere Pendant - 16",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#RGBLEDFSP-20",
   "name": "RGB LED Frosted Sphere Pendant - 20",
   "cat": "Lighting",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#AVL-2203",
   "name": "Aluvision Flex Light",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 9,
   "hrs": 2.0
  },
  {
   "sku": "#NLEDWS-G-223",
   "name": "Needle LED Wall Sconce - Gold - 2 x 23",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 25,
   "hrs": 2.0
  },
  {
   "sku": "#NLEDWS-G-V2-223",
   "name": "Needle LED Wall Sconce - Gold - 2 x 23 - Version 2.0",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 5,
   "hrs": 2.0
  },
  {
   "sku": "#SL-B-5x3x6",
   "name": "Spot Light - Black - 5 x 3 x 6",
   "cat": "Lighting",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 20,
   "hrs": null
  },
  {
   "sku": "#VL-B-40x8x4",
   "name": "Vanity Light - Black - 40 x 8 x 4",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 6,
   "hrs": 2.0
  },
  {
   "sku": "#WS-MG-6X12",
   "name": "Wall Sconce Metallic Gray - 12 x 16",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#WS-W-5510",
   "name": "Wall Sconce - White - Battery Powered - 5 x 5 x 10",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 3,
   "hrs": 2.0
  },
  {
   "sku": "#WS-W-6x6",
   "name": "Wall Sconce - White - 6 x 6 x 6",
   "cat": "Lighting",
   "cost": 10.0,
   "retail": 100.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#MWAF-R-3995",
   "name": "Metal Wall Angled Frame - Right - 39 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 6,
   "hrs": 1.4
  },
  {
   "sku": "#MW-SEG-A-L-10496",
   "name": "Metal Wall - SEG - Angled - Left - 104 x 96",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": 1.4
  },
  {
   "sku": "#MW-SEG-A-R-10496",
   "name": "Metal Wall - SEG - Angled - Right - 104 x 96",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": 1.4
  },
  {
   "sku": "#MWC-22",
   "name": "Metal Wall Corner - 22",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MWC-95",
   "name": "Metal Wall Corner - 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MW-OP-1995",
   "name": "Metal Wall - Overlay Plexi 19x95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 6,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-3995",
   "name": "Metal Wall - Overlay Plexi 39x95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 22,
   "hrs": 1.4
  },
  {
   "sku": "#MWH-3912",
   "name": "Metal Wall Header 39 x 11.75",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 5,
   "hrs": 1.4
  },
  {
   "sku": "#MWH-7811",
   "name": "Metal Wall Header - 78 x 11",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MWH-SS-3912",
   "name": "Metal Wall Header - Single Sided - 39 x 11.75",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 45,
   "hrs": 1.4
  },
  {
   "sku": "#CRH",
   "name": "Conference Room Hinge",
   "cat": "Metal",
   "cost": 2.0,
   "retail": 20.0,
   "owned": 148,
   "hrs": null
  },
  {
   "sku": "#CRH-2x2x24",
   "name": "Conference Room Handle",
   "cat": "Metal",
   "cost": 2.0,
   "retail": 20.0,
   "owned": 94,
   "hrs": null
  },
  {
   "sku": "#PD-L-MW-SS-3995",
   "name": "Plexi Door - Left - Metal Wall - Overlay Plexi - Single Sided - 39 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 49,
   "hrs": null
  },
  {
   "sku": "#PD-R-MW-SS-3995",
   "name": "Plexi Door - Right - Metal Wall - Overlay Plexi - Single Sided - 39 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 49,
   "hrs": null
  },
  {
   "sku": "#MW-OP-14639",
   "name": "Metal Wall - Overlay Plexi 146 x 39",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#MW-OP-SS-1995",
   "name": "Metal Wall - Overlay Plexi - Single Sided - 19 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 14,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-2695",
   "name": "Metal Wall - Overlay Plexi - Single Sided - 26 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-3795",
   "name": "Metal Wall - Overlay Plexi - Single Sided - 37 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 0,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-39102",
   "name": "Metal Wall Overlay Plexi - Single Sided - 39 x 102",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 2,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-39110",
   "name": "Metal Wall Overlay Plexi - Single Sided - 39 x 110",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 2,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-3956",
   "name": "Metal Wall - Overlay Plexi - Single Sided - 39 x 56",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 4,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-3978",
   "name": "Metal Wall - Overlay Plexi - Single Sided - 39 x 78",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 4,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-3979",
   "name": "Metal Wall Overlay Plexi - Single Sided - 39 x 79",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 1,
   "hrs": 1.4
  },
  {
   "sku": "#MW-OP-SS-3995",
   "name": "Metal Wall - Overlay Plexi - Single Sided - 39 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 113,
   "hrs": 1.4
  },
  {
   "sku": "#PMW-OP-SS-3995",
   "name": "Pony Metal Wall - Overlay Plexi - Single Sided - 39 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#VMW-OP-SS-3995",
   "name": "Vertical Metal Wall - Overlay Plexi - Single Sided - 39 x 95",
   "cat": "Metal",
   "cost": 22.5,
   "retail": 225.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Pergola-AB-2x2x29",
   "name": "Pergola - Aluminum Bar - Ash Wood Grain - 2 x 2 x 29",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Pergola-AL-1x5",
   "name": "Pergola - Aluminum L-Bracket - 1 x 5",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Pergola-AT-P1-AWG-2x6x176",
   "name": "Pergola - Aluminum Tubing - P1 - Ash Wood Grain - 2 x 6 x 176",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#Pergola-AT-P2-AWG-2x6x184",
   "name": "Pergola - Aluminum Tubing - P2 - Ash Wood Grain - 2 x 6 x 184",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#PB-WG-DC -17117",
   "name": "Pergola Beam - Wood Grain - Double Connector - 17\" x 117\"",
   "cat": "Pergola",
   "cost": 17.5,
   "retail": 70.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#PB-WG-DC -1739",
   "name": "Pergola Beam - Wood Grain - Double Connector - 17\" x 39\"",
   "cat": "Pergola",
   "cost": 6.5,
   "retail": 26.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PB-WG-DC -1795",
   "name": "Pergola Beam - Wood Grain - Double Connector - 17\" x 95\"",
   "cat": "Pergola",
   "cost": 14.5,
   "retail": 58.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PB-WG-SC- F -1777",
   "name": "Pergola Beam - Wood Grain - Single Connector - F - 17\" x 77\"",
   "cat": "Pergola",
   "cost": 17.5,
   "retail": 70.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PB-WG-SC-F-17117",
   "name": "Pergola Beam - Wood Grain - Single Connector - F - 17\" x 117\"",
   "cat": "Pergola",
   "cost": 17.5,
   "retail": 70.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#Pergola-CanopyLeg-Left-DWG",
   "name": "Pergola - Canopy Leg - Left - Dark Wood Grain",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#Pergola-CanopyLeg-Right-DWG",
   "name": "Pergola - Canopy Leg - Right - Dark Wood Grain",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#Pergola-CanopyProfile-DWG-117",
   "name": "Pergola - Canopy Profile - Dark Wood Grain - 117",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Pergola-CanopyProfile-DWG-234",
   "name": "Pergola - Canopy Profile - Dark Wood Grain - 234",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 16,
   "hrs": null
  },
  {
   "sku": "#Pergola-DWG-356x117x156",
   "name": "Pergola - Dark Wood Grain - 256 x 117 x 156",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Pergola-DWG-430x117x156",
   "name": "Pergola - Dark Wood Grain - 430 x 117 x 156",
   "cat": "Pergola",
   "cost": 600.0,
   "retail": 6000.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#Pergola-DWG-473x57x156",
   "name": "Pergola - Dark Wood Grain - 473 x 57 x 156 - Wood Grain",
   "cat": "Pergola",
   "cost": 400.0,
   "retail": 4000.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#Pergola-DWG-590x57x156",
   "name": "Pergola - Dark Wood Grain - 590 x 57 x 156",
   "cat": "Pergola",
   "cost": 500.0,
   "retail": 5000.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#PW-C-AA-72695",
   "name": "Pergola Walls - Canopy - Open Slat - Aged Ash - 72 x 6 x 95",
   "cat": "Pergola",
   "cost": 100.0,
   "retail": 1000.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PCB-2-66",
   "name": "Pergola Crossbar - 2 Holes - 66\"",
   "cat": "Pergola",
   "cost": 11.0,
   "retail": 44.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PCB-4-145",
   "name": "Pergola Crossbar - 4 Holes - 145\"",
   "cat": "Pergola",
   "cost": 16.0,
   "retail": 64.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PCB-4-160",
   "name": "Pergola Crossbar - 4 Holes - 160\"",
   "cat": "Pergola",
   "cost": 17.5,
   "retail": 70.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PCB-4-66",
   "name": "Pergola Crossbar - 4 Holes - 66\"",
   "cat": "Pergola",
   "cost": 11.0,
   "retail": 44.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PCB-6-164",
   "name": "Pergola Crossbar - 6 Holes - 164\"",
   "cat": "Pergola",
   "cost": 17.5,
   "retail": 70.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PCBC-1",
   "name": "Pergola Crossbar Connector",
   "cat": "Pergola",
   "cost": 10.5,
   "retail": 42.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PCBH-1175",
   "name": "Pergola Crossbar Hanger - 11\" x 7.5\"",
   "cat": "Pergola",
   "cost": 9.5,
   "retail": 38.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#Pergola-20ft",
   "name": "Pergola Package - 20ft",
   "cat": "Pergola",
   "cost": 250.0,
   "retail": 2500.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PP-176x95x190",
   "name": "Pergola Package - 176 x 95 x 190",
   "cat": "Pergola",
   "cost": 180.0,
   "retail": 1800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PP-2030",
   "name": "Pergola Package - 20 x 30 Booth",
   "cat": "Pergola",
   "cost": 260.0,
   "retail": 2600.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PP-AWG-95x17",
   "name": "Pergola Panels - Ash Wood Grain - 95 x 17",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#PP-DWG-SEG-26x3x76",
   "name": "Pergola Panels - Dark Wood Grain - SEG - 26 x 3 x 76",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#POSW-3095",
   "name": "Pergola Open Slat Wall - Aged Ash - 30\" x 95\"",
   "cat": "Pergola",
   "cost": 150.0,
   "retail": 600.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PW-LS-AA-72653",
   "name": "Pergola Walls - L- Shape - Slat - Aged Ash - 72 x 6 x 53",
   "cat": "Pergola",
   "cost": 150.0,
   "retail": 600.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PW-OP-AA-72695",
   "name": "Pergola Walls - Open Slat - Aged Ash - 72 x 6 x 95",
   "cat": "Pergola",
   "cost": 80.0,
   "retail": 800.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#Pergola-WS-AWG-S1-5x1x73",
   "name": "Pergola - Wood Sleeve - Ash Wood Grain - S1 - 5 x 1 x 73",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#Pergola-WS-AWG-S2-5x10x73",
   "name": "Pergola - Wood Sleeve - Ash Wood Grain - S2 - 5 x 10 x 73",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Pergola-WS-AWG-S3-5x10x73",
   "name": "Pergola - Wood Sleeve - Ash Wood Grain - S3 - 5 x 10 x 73",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#Pergola-WS-AWG-S4-1x10x73",
   "name": "Pergola - Wood Sleeve - Ash Wood Grain - S4 - 1 x 10 x 73",
   "cat": "Pergola",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PBC-GW-AWG-951039",
   "name": "Planter Box Cabinet - Gloss White - A Wood Grain - 95 x 10 x 39",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PBC-WG-72x20x44",
   "name": "Planter Box Cart - Wood Grain - 72 x 20 x 44",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 1,
   "hrs": 2.0
  },
  {
   "sku": "#PBLPT-A-75428",
   "name": "Planter Box Lit Plex Topper - Accessory - 75 x 4 x 28",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 0,
   "hrs": 2.0
  },
  {
   "sku": "#PBS-AA-661239",
   "name": "Planter Box Shroud - Aged Ash - 66 x 12 x 39",
   "cat": "Planters",
   "cost": 31.25,
   "retail": 125.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PS-6x6x25",
   "name": "Plants - Snake - 6 x 6 x 25",
   "cat": "Planters",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 66,
   "hrs": null
  },
  {
   "sku": "#PS-8x8x34",
   "name": "Plants - Snake - 8 x 8 x 34",
   "cat": "Planters",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 112,
   "hrs": null
  },
  {
   "sku": "#PB-RT-GW-1421391766",
   "name": "Planter Box - Rounded Triangle - Gloss White - 142 x 139 x 176 x 6",
   "cat": "Planters",
   "cost": 65.0,
   "retail": 260.0,
   "owned": 2,
   "hrs": 2.0
  },
  {
   "sku": "#PB-T-GW-74526",
   "name": "Planter Box - Triangle - Gloss White - 74 x 52 x 6",
   "cat": "Planters",
   "cost": 25.0,
   "retail": 250.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#P-GW-3921",
   "name": "Planter - Gloss White - 39 x 21",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#P-MB-27x119x39",
   "name": "Planter - Matte Black - 27 x 119 x 39",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PB-DWG-35x12x19",
   "name": "Planter Box - Dark Wood Grain - 35 x 12 x 19",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-DWG-68x11x14",
   "name": "Planter Box - Dark Wood Grain - 68 x 11 x 14",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-DWG-92x12x19",
   "name": "Planter Box - Dark Wood Grain - 92 x 12 x 19",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GB-48x11x12",
   "name": "Planter Box - Gloss Black - 48 x 11 x 12",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GB-68x11x14",
   "name": "Planter Box - Gloss Black - 68 x 11 x 14",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-19x12x19",
   "name": "Planter Box - Gloss White - 19 x 12 x 19",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-35x11x12",
   "name": "Planter Box - Gloss White - 35 x 11 x 12",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-35x12x19",
   "name": "Planter Box - Gloss White - 35 x 12 x 19",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-GW-39x27x13",
   "name": "Planter Box - Gloss White - 39 x 27 x 13",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-GW-48x11x12",
   "name": "Planter Box - Gloss White - 48 x 11 x 12",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-48x11x14",
   "name": "Planter Box - Gloss White - 48 x 11 x 14",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-51x36x6",
   "name": "Planter Box - Gloss White - 51 x 36 x 6",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-GW-68x11x14",
   "name": "Planter Box - Gloss White - 68 x 11 x 14",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-77x12x36",
   "name": "Planter Box - Gloss White - 77 x 12 x 36",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-GW-77x6x36",
   "name": "Planter Box - Gloss White - 77 x 6 x 36",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-GW-92x12x19",
   "name": "Planter Box - Gloss White - 92 x 12 x 19",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-W-38x11x12",
   "name": "Planter Box - White - 38 x 11 x 12",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-WG-48x11x12",
   "name": "Planter Box - Wood Grain - 48 x 11 x 12",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-WG-68x11x12",
   "name": "Planter Box - Wood Grain - 68 x 11 x 12",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-WG-68x11x14",
   "name": "Planter Box - Wood Grain - 68 x 11 x 14",
   "cat": "Planters",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PB-WG-77x6x36",
   "name": "Planter Box - Wood Grain - 77 x 6 x 36",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#PB-WG-92x12x19",
   "name": "Planter Box - Wood Grain - 92 x 12 x 19",
   "cat": "Planters",
   "cost": 20.0,
   "retail": 200.0,
   "owned": null,
   "hrs": 2.0
  },
  {
   "sku": "#Breg-PGP-GW-95904",
   "name": "Breg - Putting Green Platform - Gloss White - 95 x 90 x 4",
   "cat": "Staging",
   "cost": 200.0,
   "retail": 800.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#CPG-GW-454511",
   "name": "Camera Platform W/ Guard - Gloss White - 45 x 45 x 11",
   "cat": "Staging",
   "cost": 75.0,
   "retail": 300.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#OLP-39x95x2.5",
   "name": "Open Lounge Platform - 39 x 95 x 2.5",
   "cat": "Staging",
   "cost": 25.0,
   "retail": 250.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#P-GW-60x60x4",
   "name": "Platform - Gloss White - 60 x 60 x 4",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-100446",
   "name": "Platform - Gloss White - 100 x 44 x 6",
   "cat": "Staging",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-1-115x43x14",
   "name": "Platform - 1 - 115 x 43 x 14",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PLTF-2-115x43x14",
   "name": "Platform - 2 - 115 x 43 x 14",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PLTF-3-84x28x14",
   "name": "Platform - 3 - 84.79 x 28 x 14",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-3872",
   "name": "Platform - 38 x 72",
   "cat": "Staging",
   "cost": 19.5,
   "retail": 195.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PLTF-46366",
   "name": "Platform - Gloss White - 46 x 36 x 6",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PLTFF- 1 to 12",
   "name": "Platform W/ Fascia",
   "cat": "Staging",
   "cost": 256.0,
   "retail": 2560.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#PLTF-GB-404020",
   "name": "Platform - Gloss Black - 40 x 40 x 20",
   "cat": "Staging",
   "cost": 11.0,
   "retail": 110.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-117x40x2",
   "name": "Platform - Gloss White - 117 x 40 x 2",
   "cat": "Staging",
   "cost": 30.0,
   "retail": 300.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-133x133x90",
   "name": "Platform - Gloss White - 133 x 133 x 14",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-29194",
   "name": "Platform - Gloss White - 29 x 19 x 4",
   "cat": "Staging",
   "cost": 10.0,
   "retail": 40.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-35x17x8",
   "name": "Platform - Gloss White - 35 x 17 x 8",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-373918",
   "name": "Platform - Gloss White - 37 x 39 x 18",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-42426",
   "name": "Platform - Gloss White - 42 x 42 x 6",
   "cat": "Staging",
   "cost": 12.25,
   "retail": 122.5,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-56192",
   "name": "Platform - Gloss White - 56 x 19 x 2",
   "cat": "Staging",
   "cost": 20.0,
   "retail": 200.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-60x30x8",
   "name": "Platform - Gloss White - 60 x 30 x 8",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-GW-683918",
   "name": "Platform - Gloss White - 68 x 39 x 18",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#PLTF-MB-30114",
   "name": "Platform - Matte Black - 30 x 11 x 4",
   "cat": "Staging",
   "cost": 3.0,
   "retail": 30.0,
   "owned": 0,
   "hrs": null
  },
  {
   "sku": "#PLTF-MB-MW-46137",
   "name": "Platform - Matte Black - Matte White - 46 x 13 x 7",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#PP-48955",
   "name": "Platform - Gloss White - 48 x 95 x 5",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#2PIST-73956",
   "name": "2 Piece Stage - 73 x 95 x 6",
   "cat": "Staging",
   "cost": 48.0,
   "retail": 480.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TPS-GW-239x289x6",
   "name": "Triangle Platform Stage - Gloss White - 239 x 289 x 6",
   "cat": "Staging",
   "cost": 325.5,
   "retail": 3255.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TPS-GW-EL-234966",
   "name": "Trapezoid Platform Stage - Gloss White - Edge Lit - 234 x 96 x 6",
   "cat": "Staging",
   "cost": 157.5,
   "retail": 1575.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#A-F-18x8",
   "name": "A-Frame - 18 x 8",
   "cat": "Staging",
   "cost": 300.0,
   "retail": 3000.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#AT-4x4",
   "name": "Aluminum Tube - 4 x 4",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#CU-CB-MB-GW-78x22",
   "name": "Corner Unit - Center Base - Matte Black - Gloss White - 78 x 22",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CU-CP-MB-39x107",
   "name": "Corner Unit - Center Panel - Matte Black - 39 x 107",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#CU-EB-MB-GW-69x22",
   "name": "Corner Unit - End Base - Matte Black - Gloss White - 69 x 22",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#CU-EP-MB-GW-22x107",
   "name": "Corner Unit - End Panel - Matte Black - Gloss White - 22 x 107",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#CU-PP-GW-40x107",
   "name": "Corner Unit - Product Panel - Gloss White - 40 x 107",
   "cat": "Staging",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#DT-GB-48x155",
   "name": "Demo Tower - Gloss Black - 48 x 155",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#HTEC-GW-117x7",
   "name": "Halo Tower End Caps - Gloss White - 117 x 7",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#HTEC-GW-20x7",
   "name": "Halo Tower End Caps - Gloss White - 20 x 7",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#BYD-FF-GW-73x6x187",
   "name": "BYD - Fabric Frame - Gloss White - 73 x 6 x 187",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#TE-G-U-28639",
   "name": "Tower Ends - Graphic Panels - Unfished - 28 x 6 x 39",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#TE-G-U-28695",
   "name": "Tower Ends - Graphic Panels - Unfished - 28 x 6 x 95",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 8,
   "hrs": null
  },
  {
   "sku": "#HT-BB-624",
   "name": "Halo Tower - Circle Base - 62 x 4",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#HT-CB-56190",
   "name": "Halo Tower - Circle Base - 56 x 190",
   "cat": "Towers",
   "cost": 150.0,
   "retail": 1500.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#HT-RB-56190",
   "name": "Halo Tower - Rectangle Base - 56 x 190",
   "cat": "Towers",
   "cost": 150.0,
   "retail": 1500.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#HT-RB-58474",
   "name": "Halo Tower - Rectangle Base - 58 x 47 x 4",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 5,
   "hrs": null
  },
  {
   "sku": "#HT-TC-624",
   "name": "Halo Tower - Top Canopy - 62 x 4",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#TWB-F-GW-97x20x2",
   "name": "Tower Base - Full - Gloss White - 97 x 20 x 2",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#TWB-L-GW-20x20x2",
   "name": "Tower Base - Left - Gloss White - 20 x 20 x 2",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#TWB-R-GW-20x20x2",
   "name": "Tower Base - Right - Gloss White - 20 x 20 x 2",
   "cat": "Towers",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 7,
   "hrs": null
  },
  {
   "sku": "#ST-6WC",
   "name": "Square Truss - 6 Way Corner Block",
   "cat": "Truss",
   "cost": 3.0,
   "retail": 30.0,
   "owned": 36,
   "hrs": null
  },
  {
   "sku": "#ST-B-30",
   "name": "Square Truss - Base - 30",
   "cat": "Truss",
   "cost": 2.5,
   "retail": 25.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#ST-SS-120",
   "name": "Square Truss - Straight Segments - 120",
   "cat": "Truss",
   "cost": 30.0,
   "retail": 300.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#ST-SS-24",
   "name": "Square Truss - Straight Segments - 24",
   "cat": "Truss",
   "cost": 6.0,
   "retail": 60.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#ST-SS-60",
   "name": "Square Truss - Straight Segments - 60",
   "cat": "Truss",
   "cost": 15.0,
   "retail": 150.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#ST-SS-72",
   "name": "Square Truss - Straight Segments - 72",
   "cat": "Truss",
   "cost": 18.0,
   "retail": 180.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#ST-SS-96",
   "name": "Square Truss - Straight Segments - 96",
   "cat": "Truss",
   "cost": 24.0,
   "retail": 240.0,
   "owned": null,
   "hrs": null
  },
  {
   "sku": "#TP-AW-103x18x136",
   "name": "Truss Package - Arch Way - 103 x 18 x 136",
   "cat": "Truss",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#TC-103",
   "name": "Truss Cover - 103",
   "cat": "Truss",
   "cost": 50.0,
   "retail": 500.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#TC-117",
   "name": "Truss Cover - 117",
   "cat": "Truss",
   "cost": 25.0,
   "retail": 250.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#TC-A-GW-G-93x18x18",
   "name": "Truss Cover - A - Gloss White - Grey - 93 x 18 x 18",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 12,
   "hrs": null
  },
  {
   "sku": "#TC-B-GW-G-86x18x18",
   "name": "Truss Cover - B - Gloss White - Grey - 86 x 18 x 18",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#TC-C-GW-G-86x18x18",
   "name": "Truss Cover - C - Gloss White - Grey - 88 x 18 x 18",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#TC-D-GW-G-87x18x18",
   "name": "Truss Cover - D - Gloss White - Grey - 87 x 18 x 18",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TC-GW-12x34x84",
   "name": "Truss Cover - Gloss White - 12 x 34 x 84",
   "cat": "Truss",
   "cost": 0.0,
   "retail": 0.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-B-L-E-117",
   "name": "Truss Cover - Matte Black - Back - Left - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-B-R-E-117",
   "name": "Truss Cover - Matte Black - Back - Right - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-F-L-E-117",
   "name": "Truss Cover - Matte Black - Front - Left - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-F-R-E-117",
   "name": "Truss Cover - Matte Black - Front - Right - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-B-E-117",
   "name": "Truss Cover - Matte Black - Left - Back - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-B-I-102",
   "name": "Truss Cover - Matte Black - Left - Back - Interior - 102",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-B-I-99",
   "name": "Truss Cover - Matte Black - Left - Back - Interior - 99",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-C-99",
   "name": "Truss Cover - Matte Black - Left - Center - 99",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-F-E-117",
   "name": "Truss Cover - Matte Black - Left - Front - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-F-I-102",
   "name": "Truss Cover - Matte Black - Left - Front - Interior - 102",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-L-F-I-99",
   "name": "Truss Cover - Matte Black - Left - Front - Interior - 99",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-B-E-117",
   "name": "Truss Cover - Matte Black - Right - Back - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-B-I-102",
   "name": "Truss Cover - Matte Black - Right - Back - Interior - 102",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-B-I-99",
   "name": "Truss Cover - Matte Black - Right - Back - Interior - 99",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-C-99",
   "name": "Truss Cover - Matte Black - Right - Center - 99",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-F-E-117",
   "name": "Truss Cover - Matte Black - Right - Front - Exterior - 117",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-F-I-102",
   "name": "Truss Cover - Matte Black - Right - Front - Interior - 102",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-MB-R-F-I-99",
   "name": "Truss Cover - Matte Black - Right - Front - Interior - 99",
   "cat": "Truss",
   "cost": 43.75,
   "retail": 175.0,
   "owned": 1,
   "hrs": null
  },
  {
   "sku": "#TC-O-GW-G-18x9x117",
   "name": "Truss Cover - O - Gloss White - Grey - 18 x 9 x 117",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#TC-P-GW-G-18x9x117",
   "name": "Truss Cover - P - Gloss White - Grey - 18 x 9 x 117",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 4,
   "hrs": null
  },
  {
   "sku": "#TC-Q-L-GW-G-18x9x117",
   "name": "Truss Cover - Q - Left - Gloss White - Grey - 18 x 9 x 117",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TC-Q-R-GW-G-18x9x117",
   "name": "Truss Cover - Q - Right - Gloss White - Grey - 18 x 9 x 117",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TC-R-L-GW-G-18x9x114",
   "name": "Truss Cover - R - Left - Gloss White - Grey - 18 x 9 x 114",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TC-R-R-GW-G-18x9x114",
   "name": "Truss Cover - R - Right - Gloss White - Grey - 18 x 9 x 114",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 2,
   "hrs": null
  },
  {
   "sku": "#TC-S-GW-G-103x9x18",
   "name": "Truss Cover - S - Gloss White - Grey - 103 x 9 x 18",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#TC-T-GW-G-103x9x18",
   "name": "Truss Cover - T - Gloss White - Grey - 103 x 9 x 18",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 3,
   "hrs": null
  },
  {
   "sku": "#TC-U-GW-G-18x9x117",
   "name": "Truss Cover - U - Gloss White - Grey - 18 x 9 x 117",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 6,
   "hrs": null
  },
  {
   "sku": "#TC-V-GW-G-18x9x117",
   "name": "Truss Cover - V - Gloss White - Grey - 18 x 9 x 117",
   "cat": "Truss",
   "cost": 31.25,
   "retail": 125.0,
   "owned": 6,
   "hrs": null
  }
 ],
 "det_draw": [
  {
   "item": "Shelves (unique sizes)",
   "mins": 120.0
  },
  {
   "item": "Cabinet (S)",
   "mins": 360.0
  },
  {
   "item": "Cabinet (M)",
   "mins": 480.0
  },
  {
   "item": "Cabinet (L)",
   "mins": 600.0
  },
  {
   "item": "Reception (S)",
   "mins": 960.0
  },
  {
   "item": "Reception (M)",
   "mins": 1200.0
  },
  {
   "item": "Reception (L)",
   "mins": 1440.0
  },
  {
   "item": "Reception (Curved)",
   "mins": 1920.0
  },
  {
   "item": "Countertop/shroud",
   "mins": 120.0
  },
  {
   "item": "Lightbox",
   "mins": 240.0
  },
  {
   "item": "3D Logo (Non-Lit)",
   "mins": 240.0
  },
  {
   "item": "3D Logo (Lit)",
   "mins": 360.0
  },
  {
   "item": "3D Logo (Complex)",
   "mins": 480.0
  },
  {
   "item": "SEG Corner / SEG Wall",
   "mins": 240.0
  },
  {
   "item": "Wedges",
   "mins": 120.0
  },
  {
   "item": "Soffits",
   "mins": 240.0
  },
  {
   "item": "Filler Panels",
   "mins": 360.0
  },
  {
   "item": "Wood Cladding/Slat Wall",
   "mins": 240.0
  },
  {
   "item": "Ceilings Partial",
   "mins": 360.0
  },
  {
   "item": "Ceilings Full",
   "mins": 480.0
  },
  {
   "item": "Radius Panels",
   "mins": 240.0
  },
  {
   "item": "Metal Wall Panels",
   "mins": 0
  },
  {
   "item": "Pedestal (Basic - Non-Lit)",
   "mins": 240.0
  },
  {
   "item": "Basic Item (Not Categorized)",
   "mins": 120.0
  }
 ],
 "det_tasks": [
  "Flight Plan-Preflight-Launch",
  "Drawings",
  "Graphic Elevations",
  "Flooring",
  "Rigging",
  "Electrical",
  "Internet",
  "HDMI",
  "Cabling/Misc.",
  "Endcaps",
  "Setup",
  "Revisions / Client Changes"
 ]
}$rc_seed$::json);
