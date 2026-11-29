-- HAVKAR Accommodation production readiness (schema only).
-- Does NOT enable public live booking or guest charges.
-- identityVerifiedAllowed / accommodation_booking_enabled remain false until Owner gates.

-- Expand marketing categories (Owner mandate §2). Keep legacy 'bnb'.
ALTER TABLE public.accommodation_properties
  DROP CONSTRAINT IF EXISTS accommodation_properties_marketing_type_check;

ALTER TABLE public.accommodation_properties
  ADD CONSTRAINT accommodation_properties_marketing_type_check
  CHECK (
    marketing_type = ANY (
      ARRAY[
        'hotel'::text,
        'apartment'::text,
        'villa'::text,
        'rural'::text,
        'holiday_home'::text,
        'guesthouse'::text,
        'hostel'::text,
        'resort'::text,
        'camping'::text,
        'coastal'::text,
        'mountain'::text,
        'bnb'::text
      ]
    )
  );

-- Listing discovery metadata for real filters (no fake inventory).
ALTER TABLE public.accommodation_listings
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS star_rating smallint,
  ADD COLUMN IF NOT EXISTS amenities text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS price_nightly_cents integer,
  ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'EUR',
  ADD COLUMN IF NOT EXISTS free_cancellation boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS accessibility_features text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS popularity_score integer NOT NULL DEFAULT 0;

DO $$ BEGIN
  ALTER TABLE public.accommodation_listings
    ADD CONSTRAINT accommodation_listings_star_rating_check
    CHECK (star_rating IS NULL OR (star_rating BETWEEN 1 AND 5));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.accommodation_listings
    ADD CONSTRAINT accommodation_listings_price_nightly_cents_check
    CHECK (price_nightly_cents IS NULL OR price_nightly_cents >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.accommodation_listings
    ADD CONSTRAINT accommodation_listings_popularity_score_check
    CHECK (popularity_score >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.accommodation_listings.price_nightly_cents IS
  'Display/draft nightly amount only. Guest charges stay gated by havkar_private.accommodation_booking_enabled().';

-- Host compliance metadata (status only — identity provider still blocked).
ALTER TABLE public.accommodation_operators
  ADD COLUMN IF NOT EXISTS tax_id_status text NOT NULL DEFAULT 'not_provided',
  ADD COLUMN IF NOT EXISTS activity_license_status text NOT NULL DEFAULT 'not_provided',
  ADD COLUMN IF NOT EXISTS payout_account_status text NOT NULL DEFAULT 'not_provided',
  ADD COLUMN IF NOT EXISTS business_docs_status text NOT NULL DEFAULT 'not_provided';

-- Expand private evidence kinds for host KYC (still no passport/selfie/ID uploads).
ALTER TABLE public.accommodation_evidence
  DROP CONSTRAINT IF EXISTS accommodation_evidence_evidence_type_check;

ALTER TABLE public.accommodation_evidence
  ADD CONSTRAINT accommodation_evidence_evidence_type_check
  CHECK (
    evidence_type = ANY (
      ARRAY[
        'ownership_record'::text,
        'management_mandate'::text,
        'cin_record'::text,
        'regional_code'::text,
        'local_permit'::text,
        'exterior_photo'::text,
        'safety_declaration'::text,
        'activity_license'::text,
        'tax_id_record'::text,
        'payout_account_proof'::text
      ]
    )
  );

-- Seasonal / daily draft pricing (not chargeable).
CREATE TABLE IF NOT EXISTS public.accommodation_seasonal_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.accommodation_properties (id) ON DELETE CASCADE,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  nightly_amount_cents integer NOT NULL CHECK (nightly_amount_cents >= 0),
  currency char(3) NOT NULL DEFAULT 'EUR',
  label text CHECK (label IS NULL OR char_length(label) <= 80),
  charge_status text NOT NULL DEFAULT 'not_charged'
    CHECK (charge_status = 'not_charged'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accommodation_seasonal_range CHECK (ends_on >= starts_on)
);

CREATE INDEX IF NOT EXISTS accommodation_seasonal_prices_property_idx
  ON public.accommodation_seasonal_prices (property_id, starts_on);

ALTER TABLE public.accommodation_seasonal_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accommodation_seasonal_prices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accommodation_seasonal_prices_owner_all
  ON public.accommodation_seasonal_prices;
CREATE POLICY accommodation_seasonal_prices_owner_all
  ON public.accommodation_seasonal_prices
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.accommodation_properties property
      JOIN public.accommodation_operators operator
        ON operator.id = property.operator_id
      WHERE property.id = accommodation_seasonal_prices.property_id
        AND operator.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.accommodation_properties property
      JOIN public.accommodation_operators operator
        ON operator.id = property.operator_id
      WHERE property.id = accommodation_seasonal_prices.property_id
        AND operator.user_id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON TABLE public.accommodation_seasonal_prices FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.accommodation_seasonal_prices TO authenticated;
GRANT ALL ON TABLE public.accommodation_seasonal_prices TO service_role;

-- Geo / legal country matrix: IT stays the only publish-eligible country until Owner expands.
INSERT INTO public.accommodation_country_rules (country_code, publish_enabled, requires_cin)
VALUES
  ('IT', true, true),
  ('DE', false, false),
  ('FR', false, false),
  ('ES', false, false),
  ('AT', false, false),
  ('CH', false, false),
  ('GB', false, false),
  ('US', false, false)
ON CONFLICT (country_code) DO NOTHING;

-- Hard gate remains OFF.
CREATE OR REPLACE FUNCTION havkar_private.accommodation_booking_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT false;
$$;

COMMENT ON FUNCTION havkar_private.accommodation_booking_enabled() IS
  'Public guest booking gate. Remains false until Owner legal/finance/security + live payment authorization.';

-- Allow new host-compliance evidence folders in private storage (still blocks identity docs).
DROP POLICY IF EXISTS accommodation_evidence_storage_insert ON storage.objects;
CREATE POLICY accommodation_evidence_storage_insert
  ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'accommodation-evidence'
    AND (SELECT auth.uid()) IS NOT NULL
    AND lower((storage.foldername(name))[1]) = lower((SELECT auth.uid())::text)
    AND cardinality(storage.foldername(name)) = 4
    AND (storage.foldername(name))[3] IN (
      'ownership_record',
      'management_mandate',
      'cin_record',
      'regional_code',
      'local_permit',
      'exterior_photo',
      'safety_declaration',
      'activity_license',
      'tax_id_record',
      'payout_account_proof'
    )
    AND name !~* '(^|/)identity(/|$)|passport|selfie|id_document'
  );
