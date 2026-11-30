-- HAS-27: Keep E2E/test Hotels fixtures non-public; activate real Owner as reviewer.
-- Does NOT reassign property ownership. Does NOT weaken host RLS policies.

-- 1) Real Owner as active accommodation reviewer (oversight via existing reviewer SELECT policies).
INSERT INTO public.accommodation_reviewers (user_id, active)
VALUES ('9b34b0bb-271a-49ee-aeb7-a9d28be06a06'::uuid, true)
ON CONFLICT (user_id) DO UPDATE
SET active = true;

-- Deactivate stub/test reviewer id if present (not a real Auth user).
UPDATE public.accommodation_reviewers
SET active = false
WHERE user_id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'::uuid
  AND active IS DISTINCT FROM false;

-- 2) Block publish of test-fixture listings (@havkar.test / E2E display names).
CREATE OR REPLACE FUNCTION public.publish_accommodation_listing(
  p_actor uuid,
  p_listing_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  fixture_email text;
  fixture_name text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.accommodation_reviewers
    WHERE user_id = p_actor AND active
  ) THEN
    RAISE EXCEPTION 'Reviewer access is required.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT u.email, property.display_name
    INTO fixture_email, fixture_name
  FROM public.accommodation_listings listing
  JOIN public.accommodation_properties property
    ON property.id = listing.property_id
  JOIN public.accommodation_operators operator
    ON operator.id = property.operator_id
  LEFT JOIN auth.users u
    ON u.id = operator.user_id
  WHERE listing.id = p_listing_id;

  IF fixture_email IS NULL AND fixture_name IS NULL THEN
    RAISE EXCEPTION 'Listing not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF lower(coalesce(fixture_email, '')) LIKE '%@havkar.test'
     OR fixture_email ~* '^owner\.e2e\.'
     OR coalesce(fixture_name, '') ~* '\mE2E\M'
     OR coalesce(fixture_name, '') ~* '^test[\s_-]'
  THEN
    RAISE EXCEPTION 'Test fixture listings cannot be publicly published.'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.accommodation_listings
  SET publication_status = 'published',
      published_at = now()
  WHERE id = p_listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing not found.'
      USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_accommodation_listing(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_accommodation_listing(uuid, uuid)
  TO service_role;

-- 3) listing_is_public never true for test fixtures (even if status wrongly set).
CREATE OR REPLACE FUNCTION havkar_private.listing_is_public(p_property_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accommodation_listings listing
    JOIN public.accommodation_properties property
      ON property.id = listing.property_id
    JOIN public.accommodation_operators operator
      ON operator.id = property.operator_id
    JOIN public.accommodation_addresses address
      ON address.property_id = property.id
    JOIN public.accommodation_country_rules rule
      ON rule.country_code = address.country_code
    LEFT JOIN auth.users host_user
      ON host_user.id = operator.user_id
    WHERE listing.property_id = p_property_id
      AND listing.publication_status = 'published'
      AND property.property_status = 'approved'
      AND operator.identity_status = 'verified'
      AND rule.publish_enabled
      AND NOT (
        lower(coalesce(host_user.email, '')) LIKE '%@havkar.test'
        OR coalesce(host_user.email, '') ~* '^owner\.e2e\.'
        OR coalesce(property.display_name, '') ~* '\mE2E\M'
        OR coalesce(property.display_name, '') ~* '^test[\s_-]'
      )
  );
$$;

REVOKE ALL ON FUNCTION havkar_private.listing_is_public(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION havkar_private.listing_is_public(uuid) TO anon, authenticated;

-- 4) Hard-force current E2E Crotone listing to stay unpublished (idempotent).
UPDATE public.accommodation_listings
SET publication_status = 'draft',
    published_at = NULL
WHERE property_id = '7cd33fda-8621-4125-95cf-bc05e7adae60'::uuid
  AND publication_status IS DISTINCT FROM 'draft';

COMMENT ON FUNCTION public.publish_accommodation_listing(uuid, uuid) IS
  'Reviewer-only listing publish. Blocks @havkar.test / E2E fixtures. Does not unlock live booking/charges.';
