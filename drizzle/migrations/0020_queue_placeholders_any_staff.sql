drop policy "Admins or the estimator add projects" on public.projects;
create policy "Admins, the estimator, or staff on a show with no version add projects"
  on public.projects for insert to authenticated
  with check (
    (select public.is_admin())
    or (dataset = 'live' and estimator = (select public.current_profile_name()))
    or (dataset = 'live' and (select public.is_staff()) and json_array_length(doc -> 'wbs') = 0)
  );

drop policy "Admins or the estimator change projects" on public.projects;
create policy "Admins, the estimator, or staff on a show with no version change projects"
  on public.projects for update to authenticated
  using (
    (select public.is_admin())
    or (dataset = 'live' and estimator = (select public.current_profile_name()))
    or (dataset = 'live' and (select public.is_staff()) and json_array_length(doc -> 'wbs') = 0)
  )
  with check (
    (select public.is_admin())
    or (dataset = 'live' and estimator = (select public.current_profile_name()))
    or (dataset = 'live' and (select public.is_staff()) and json_array_length(doc -> 'wbs') = 0)
  );

-- One previewed batch of queue entries, saved together or not at all. Runs as the caller:
-- the policies above decide each row, and write_audit() logs each one.
create or replace function public.apply_project_batch(_dataset text, _items json)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _it json;
  _r public.projects;
  _n integer := 0;
  _c integer;
begin
  if _items is null or json_typeof(_items) <> 'array' or json_array_length(_items) > 60 then
    raise exception 'A batch is a list of at most 60 shows.';
  end if;
  for _it in select value from json_array_elements(_items) loop
    _r := json_populate_record(null::public.projects, _it -> 'row');
    if _r.dataset is distinct from _dataset or _r.id is null or _r.doc is null then
      raise exception 'A row in the batch is not complete.';
    end if;
    if _it ->> 'op' = 'insert' then
      insert into public.projects (dataset, id, job_no, client, show, estimator, status, show_open, due, doc)
      values (_r.dataset, _r.id, _r.job_no, _r.client, _r.show, _r.estimator, _r.status, _r.show_open, _r.due, _r.doc);
    elsif _it ->> 'op' = 'update' then
      update public.projects
         set job_no = _r.job_no, client = _r.client, show = _r.show, estimator = _r.estimator,
             status = _r.status, show_open = _r.show_open, due = _r.due, doc = _r.doc
       where dataset = _dataset and id = _r.id and updated_at = (_it ->> 'base')::timestamptz;
      get diagnostics _c = row_count;
      if _c = 0 then
        raise exception 'Show % changed after the preview, or is not yours to change.', _r.id;
      end if;
    else
      raise exception 'A row in the batch has no action.';
    end if;
    _n := _n + 1;
  end loop;
  return _n;
end $$;

revoke execute on function public.apply_project_batch(text, json) from public, anon;
grant execute on function public.apply_project_batch(text, json) to authenticated, service_role;