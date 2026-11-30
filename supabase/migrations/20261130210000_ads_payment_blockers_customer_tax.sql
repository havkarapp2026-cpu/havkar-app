-- HAS-58: store Ads Checkout customer country / B2C|B2B / VAT ID on payment intents.
-- Does NOT enable checkout_enabled. Does NOT invent prices or charges.

ALTER TABLE public.ad_package_payments
  ADD COLUMN IF NOT EXISTS customer_country text,
  ADD COLUMN IF NOT EXISTS customer_type text,
  ADD COLUMN IF NOT EXISTS vat_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ad_package_payments_customer_type_check'
  ) THEN
    ALTER TABLE public.ad_package_payments
      ADD CONSTRAINT ad_package_payments_customer_type_check
      CHECK (
        customer_type IS NULL
        OR lower(customer_type) = ANY (ARRAY['b2c', 'b2b'])
      );
  END IF;
END $$;

COMMENT ON COLUMN public.ad_package_payments.customer_country IS
  'ISO-3166 alpha-2 billing country collected before Ads Checkout (HAS-58).';
COMMENT ON COLUMN public.ad_package_payments.customer_type IS
  'b2c or b2b — required for sellability matrix (HAS-58).';
COMMENT ON COLUMN public.ad_package_payments.vat_id IS
  'Customer VAT / Partita IVA when required (EU B2B). Format-validated server-side; not a live VIES claim.';

-- Keep Owner FINAL tariff checkout OFF.
UPDATE public.ad_tariff_versions
SET checkout_enabled = false,
    updated_at = timezone('utc', now())
WHERE version_code = 'ads-v2-owner-final';
