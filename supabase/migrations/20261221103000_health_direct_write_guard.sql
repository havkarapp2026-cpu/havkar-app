-- Block direct client writes that bypass Owner review and booking rules.
-- Apply to Staging first. Do not apply to Production without explicit Owner approval.
-- The health API uses the service role. Browser clients use anon or authenticated.

CREATE OR REPLACE FUNCTION public.health_client_role()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT current_user IN ('anon', 'authenticated');
$$;

REVOKE ALL ON FUNCTION public.health_client_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.health_client_role() TO anon, authenticated, service_role;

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

DROP TRIGGER IF EXISTS health_providers_guard_publication ON public.health_providers;
CREATE TRIGGER health_providers_guard_publication
  BEFORE INSERT OR UPDATE ON public.health_providers
  FOR EACH ROW
  EXECUTE FUNCTION public.health_providers_guard_publication();

CREATE OR REPLACE FUNCTION public.health_appointments_guard_booking()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  provider_publication text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT p.publication_status
      INTO provider_publication
    FROM public.health_providers p
    WHERE p.id = NEW.provider_id;
    IF provider_publication IS DISTINCT FROM 'published' THEN
      RAISE EXCEPTION 'provider_not_available';
    END IF;
    IF NEW.modality IN ('voice', 'video') THEN
      RAISE EXCEPTION 'telehealth_blocked';
    END IF;
    IF public.health_client_role() THEN
      NEW.status := 'requested';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND public.health_client_role() THEN
    IF NEW.provider_id IS DISTINCT FROM OLD.provider_id
       OR NEW.patient_user_id IS DISTINCT FROM OLD.patient_user_id
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
       OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
       OR NEW.modality IS DISTINCT FROM OLD.modality THEN
      RAISE EXCEPTION 'appointment_fields_locked';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NOT (
         NEW.patient_user_id = (SELECT auth.uid())
         AND NEW.status = 'cancelled'
       ) THEN
      RAISE EXCEPTION 'appointment_status_requires_api';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS health_appointments_guard_booking ON public.health_appointments;
CREATE TRIGGER health_appointments_guard_booking
  BEFORE INSERT OR UPDATE ON public.health_appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.health_appointments_guard_booking();

CREATE OR REPLACE FUNCTION public.health_reviews_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  provider_publication text;
BEGIN
  SELECT p.publication_status
    INTO provider_publication
  FROM public.health_providers p
  WHERE p.id = NEW.provider_id;
  IF provider_publication IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'provider_not_found';
  END IF;
  IF public.health_client_role() THEN
    NEW.publication_status := 'pending_moderation';
    NEW.verified_visit := false;
    NEW.appointment_id := NULL;
    NEW.provider_reply := NULL;
    NEW.provider_replied_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS health_reviews_guard_insert ON public.health_reviews;
CREATE TRIGGER health_reviews_guard_insert
  BEFORE INSERT ON public.health_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.health_reviews_guard_insert();

REVOKE SELECT (
  user_id,
  phone,
  license_document_path,
  verification_notes,
  business_registration_id,
  organization_legal_name
) ON public.health_providers FROM anon;

REVOKE SELECT (patient_user_id, appointment_id) ON public.health_reviews FROM anon;
