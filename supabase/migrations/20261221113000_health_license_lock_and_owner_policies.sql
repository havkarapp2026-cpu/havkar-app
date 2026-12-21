-- Block direct license identity changes and restore owner policies after column grants.
-- Apply to Staging first. Do not apply to Production without explicit Owner approval.
-- The health API uses the service role for license submit and owner review.
-- Private columns stay unreadable. Owner checks use a boolean helper instead of exposing user_id.

CREATE OR REPLACE FUNCTION public.health_owns_provider(p_provider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_provider_id IS NOT NULL
    AND (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.health_providers p
      WHERE p.id = p_provider_id
        AND p.user_id = (SELECT auth.uid())
    );
$$;

REVOKE ALL ON FUNCTION public.health_owns_provider(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.health_owns_provider(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.health_providers_guard_publication()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.health_client_role() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.publication_status = 'published'
         OR NEW.license_status IN ('verified', 'rejected', 'suspended') THEN
        RAISE EXCEPTION 'provider_publication_requires_owner_review';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.publication_status IS DISTINCT FROM OLD.publication_status
         OR NEW.license_status IS DISTINCT FROM OLD.license_status
         OR NEW.license_number IS DISTINCT FROM OLD.license_number
         OR NEW.license_jurisdiction IS DISTINCT FROM OLD.license_jurisdiction
         OR NEW.license_document_path IS DISTINCT FROM OLD.license_document_path
         OR NEW.verification_notes IS DISTINCT FROM OLD.verification_notes
         OR NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.regulated IS DISTINCT FROM OLD.regulated
         OR NEW.subscription_required IS DISTINCT FROM OLD.subscription_required THEN
        RAISE EXCEPTION 'provider_publication_requires_owner_review';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "health_appointments_provider_select" ON public.health_appointments;
CREATE POLICY "health_appointments_provider_select"
  ON public.health_appointments
  FOR SELECT
  TO authenticated
  USING (public.health_owns_provider(provider_id));

DROP POLICY IF EXISTS "health_appointments_provider_update" ON public.health_appointments;
CREATE POLICY "health_appointments_provider_update"
  ON public.health_appointments
  FOR UPDATE
  TO authenticated
  USING (public.health_owns_provider(provider_id))
  WITH CHECK (public.health_owns_provider(provider_id));

DROP POLICY IF EXISTS "health_slots_owner_all" ON public.health_availability_slots;
CREATE POLICY "health_slots_owner_all"
  ON public.health_availability_slots
  FOR ALL
  TO authenticated
  USING (public.health_owns_provider(provider_id))
  WITH CHECK (public.health_owns_provider(provider_id));

DROP POLICY IF EXISTS "health_messages_participants_select" ON public.health_messages;
CREATE POLICY "health_messages_participants_select"
  ON public.health_messages
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = patient_user_id
    OR public.health_owns_provider(provider_id)
  );

DROP POLICY IF EXISTS "health_messages_participants_insert" ON public.health_messages;
CREATE POLICY "health_messages_participants_insert"
  ON public.health_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = sender_user_id
    AND consent_acknowledged = true
    AND (
      (SELECT auth.uid()) = patient_user_id
      OR public.health_owns_provider(provider_id)
    )
  );

DROP POLICY IF EXISTS "health_subscriptions_owner_select" ON public.health_provider_subscriptions;
CREATE POLICY "health_subscriptions_owner_select"
  ON public.health_provider_subscriptions
  FOR SELECT
  TO authenticated
  USING (public.health_owns_provider(provider_id));

DROP POLICY IF EXISTS "health_reviews_provider_reply" ON public.health_reviews;
CREATE POLICY "health_reviews_provider_reply"
  ON public.health_reviews
  FOR UPDATE
  TO authenticated
  USING (public.health_owns_provider(provider_id))
  WITH CHECK (public.health_owns_provider(provider_id));
