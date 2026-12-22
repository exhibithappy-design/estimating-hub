create or replace function public.is_name_reviewer()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.is_admin() or (public.is_staff() and public.current_profile_name() = 'Naomi Maggio')
$$;
revoke all on function public.is_name_reviewer() from public, anon;
grant execute on function public.is_name_reviewer() to authenticated, service_role;

create table public.proposal_names (
  id text primary key,
  doc json not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
comment on table public.proposal_names is 'Proposal names reviewed in the Hub, one per inventory item number (id is the item number in the Hub''s form, upper case with #). doc: name, ef_name, by, at. Never written by the ExhibitForce sync.';
grant select, insert, update on public.proposal_names to authenticated;
grant all on public.proposal_names to service_role;
alter table public.proposal_names enable row level security;
create policy "Staff read proposal names" on public.proposal_names
  for select to authenticated using ((select public.is_staff()));
create policy "Reviewers add proposal names" on public.proposal_names
  for insert to authenticated with check ((select public.is_name_reviewer()));
create policy "Reviewers change proposal names" on public.proposal_names
  for update to authenticated using ((select public.is_name_reviewer())) with check ((select public.is_name_reviewer()));

create or replace function public.proposal_names_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
create trigger proposal_names_stamp before insert or update on public.proposal_names
  for each row execute function public.proposal_names_stamp();
create trigger proposal_names_audit after insert or update or delete on public.proposal_names
  for each row execute function public.write_audit();