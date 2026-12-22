create policy "Staff read reference sheets" on storage.objects for select to authenticated
  using (bucket_id = 'reference' and (select public.is_staff()));