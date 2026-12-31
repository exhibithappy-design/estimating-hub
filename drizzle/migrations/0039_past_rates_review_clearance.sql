CREATE OR REPLACE FUNCTION public.guard_past_rates_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.workbooks;
BEGIN
 IF NEW.issue_key='rates-to-review' THEN
  IF NOT public.is_staff() OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'estimator')) OR NEW.reviewed_by<>auth.uid() THEN RAISE EXCEPTION 'Only admins and estimators can clear Rates to review' USING errcode='42501'; END IF;
  SELECT * INTO w FROM public.workbooks WHERE dataset='live' AND id=NEW.workbook_id AND deleted_at IS NULL;
  IF w.id IS NULL OR w.doc->>'past' IS NULL OR coalesce((w.doc->'past'->>'ratesToReview')::boolean,false)=false THEN RAISE EXCEPTION 'No Rates to review tag on this version'; END IF;
  NEW.reviewed_at=now();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_past_rates_review BEFORE INSERT ON public.past_job_reviews FOR EACH ROW EXECUTE FUNCTION public.guard_past_rates_review();
CREATE OR REPLACE FUNCTION public.audit_past_rates_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.issue_key='rates-to-review' THEN
  INSERT INTO public.audit_log(actor,actor_name,tool,table_name,record_id,dataset,action,after) VALUES(auth.uid(),public.current_profile_name(),'Past job rates review','workbooks',NEW.workbook_id,'live','rates_review_cleared',json_build_object('reviewed_by',NEW.reviewed_by,'reviewed_at',NEW.reviewed_at,'issued_prices_unchanged',true));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_past_rates_review AFTER INSERT ON public.past_job_reviews FOR EACH ROW EXECUTE FUNCTION public.audit_past_rates_review();
ALTER POLICY past_reviews_remove ON public.past_job_reviews USING (public.is_staff() AND issue_key<>'rates-to-review');