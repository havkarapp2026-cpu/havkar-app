-- Expand guard_property submit allow-list to match marketing_type check.
-- Require at least one legal property evidence file before submit (Italy path).
-- Does NOT enable identity verified, publish, or guest booking/charges.

CREATE OR REPLACE FUNCTION havkar_private.guard_property()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  owner_id uuid;
  property_country char(2);
  address_city text;
  address_street text;
  address_number text;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.property_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'A property starts as a draft.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' AND current_user = 'authenticated' THEN
    IF NOT havkar_private.caller_email_confirmed() THEN
      RAISE EXCEPTION 'A confirmed email is required.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE'
     AND current_user = 'authenticated'
     AND current_setting('havkar.property_decision', true) IS DISTINCT FROM 'allow'
     AND OLD.property_status NOT IN ('draft', 'needs_more_info')
     AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'This application can no longer be changed.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.property_status IS DISTINCT FROM OLD.property_status THEN
    SELECT operator.user_id INTO owner_id
    FROM public.accommodation_operators operator
    WHERE operator.id = NEW.operator_id;

    IF OLD.property_status IN ('draft', 'needs_more_info')
       AND NEW.property_status = 'submitted'
       AND current_user = 'authenticated'
       AND auth.uid() = owner_id THEN
      IF NOT havkar_private.caller_email_confirmed() THEN
        RAISE EXCEPTION 'A confirmed email is required.'
          USING ERRCODE = 'check_violation';
      END IF;

      IF char_length(btrim(NEW.display_name)) < 2
         OR NEW.marketing_type NOT IN (
           'hotel', 'bnb', 'apartment', 'holiday_home', 'villa', 'guesthouse',
           'rural', 'hostel', 'resort', 'camping', 'coastal', 'mountain'
         )
         OR NEW.legal_category NOT IN (
           'hotel_structure', 'non_hotel_structure', 'short_let', 'tourist_lease'
         ) THEN
        RAISE EXCEPTION 'Property name, type, and legal category are required.'
          USING ERRCODE = 'check_violation';
      END IF;

      SELECT a.country_code, a.city, a.street, a.street_number
        INTO property_country, address_city, address_street, address_number
      FROM public.accommodation_addresses a
      WHERE a.property_id = NEW.id;

      IF property_country IS NULL
         OR char_length(btrim(coalesce(address_city, ''))) < 1
         OR char_length(btrim(coalesce(address_street, ''))) < 1
         OR char_length(btrim(coalesce(address_number, ''))) < 1 THEN
        RAISE EXCEPTION 'City, street, and building number are required.'
          USING ERRCODE = 'check_violation';
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM public.accommodation_country_rules r
        WHERE r.country_code = property_country
          AND r.publish_enabled
      ) THEN
        RAISE EXCEPTION 'Submission is open for Italy only.'
          USING ERRCODE = 'check_violation';
      END IF;

      IF EXISTS (
        SELECT 1 FROM public.accommodation_country_rules r
        WHERE r.country_code = property_country
          AND r.requires_cin
      ) AND NOT EXISTS (
        SELECT 1 FROM public.accommodation_credentials c
        WHERE c.property_id = NEW.id
          AND c.credential_type = 'cin'
          AND c.credential_value ~ '^[A-Z0-9]{15}$'
      ) THEN
        RAISE EXCEPTION 'A 15 character CIN is required before submission.'
          USING ERRCODE = 'check_violation';
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM public.accommodation_evidence e
        WHERE e.property_id = NEW.id
          AND e.evidence_type IN (
            'ownership_record',
            'management_mandate',
            'cin_record',
            'local_permit',
            'activity_license',
            'safety_declaration'
          )
      ) THEN
        RAISE EXCEPTION 'Upload at least one ownership, CIN, permit, or license document before submission.'
          USING ERRCODE = 'check_violation';
      END IF;
    ELSIF current_setting('havkar.property_decision', true) = 'allow'
          AND current_user = (
            SELECT pg_catalog.pg_get_userbyid(proc.proowner)
            FROM pg_catalog.pg_proc proc
            JOIN pg_catalog.pg_namespace namespace
              ON namespace.oid = proc.pronamespace
            WHERE proc.proname = 'decide_accommodation_review'
              AND namespace.nspname = 'public'
          ) THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'Property status can only change through review or owner submission.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION havkar_private.guard_property() FROM PUBLIC, anon, authenticated, service_role;
