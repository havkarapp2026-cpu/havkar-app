-- Keep patient reviews unpublished until Owner moderation.
-- Apply to Staging first. Do not apply to Production without explicit Owner approval.
-- Direct inserts cannot publish a review, and providers cannot change moderation status.

ALTER TABLE public.health_reviews
  ALTER COLUMN publication_status SET DEFAULT 'pending_moderation';

DROP POLICY IF EXISTS "health_reviews_patient_insert" ON public.health_reviews;
CREATE POLICY "health_reviews_patient_insert"
  ON public.health_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = patient_user_id
    AND publication_status = 'pending_moderation'
  );

CREATE UNIQUE INDEX IF NOT EXISTS health_reviews_one_per_patient_uidx
  ON public.health_reviews (provider_id, patient_user_id);

CREATE OR REPLACE FUNCTION public.health_reviews_guard_moderation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.publication_status IS DISTINCT FROM OLD.publication_status
     AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'review_moderation_required';
  END IF;
  IF TG_OP = 'UPDATE'
     AND (
       NEW.provider_id IS DISTINCT FROM OLD.provider_id
       OR NEW.patient_user_id IS DISTINCT FROM OLD.patient_user_id
       OR NEW.rating IS DISTINCT FROM OLD.rating
     )
     AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'review_fields_locked';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS health_reviews_guard_moderation ON public.health_reviews;
CREATE TRIGGER health_reviews_guard_moderation
  BEFORE UPDATE ON public.health_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.health_reviews_guard_moderation();
