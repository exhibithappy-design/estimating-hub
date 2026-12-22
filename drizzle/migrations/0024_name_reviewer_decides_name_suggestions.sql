alter policy "Admins read every data gap, others their own" on public.data_gaps
  using (
    (select public.is_admin())
    or ((select public.is_staff()) and reported_by = (select auth.uid()))
    or ((select public.is_name_reviewer()) and rc_table = 'glossary' and field = 'name')
  );

alter policy "Admins decide data gaps" on public.data_gaps
  using ((select public.is_admin()) or ((select public.is_name_reviewer()) and rc_table = 'glossary' and field = 'name'))
  with check ((select public.is_admin()) or ((select public.is_name_reviewer()) and rc_table = 'glossary' and field = 'name'));