CREATE POLICY "feedback shots: staff add their own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'feedback-shots' AND public.is_staff() AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "feedback shots: sender and admins read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'feedback-shots' AND public.is_staff() AND ((storage.foldername(name))[1] = (select auth.uid())::text OR public.is_admin()));
CREATE POLICY "feedback shots: sender and admins remove" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'feedback-shots' AND public.is_staff() AND ((storage.foldername(name))[1] = (select auth.uid())::text OR public.is_admin()));