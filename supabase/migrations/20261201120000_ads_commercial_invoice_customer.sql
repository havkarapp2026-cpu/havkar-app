-- HAS-60: Ads commercial customer/invoice fields.
-- Does NOT enable checkout_enabled. Does NOT invent tax or change tariffs.

ALTER TABLE public.ad_package_payments
  ADD COLUMN IF NOT EXISTS company_name text,
  ADD COLUMN IF NOT EXISTS stripe_customer_id text,
  ADD COLUMN IF NOT EXISTS stripe_invoice_id text,
  ADD COLUMN IF NOT EXISTS invoice_pdf text,
  ADD COLUMN IF NOT EXISTS receipt_url text;

COMMENT ON COLUMN public.ad_package_payments.company_name IS
  'Legal / business name for B2B Ads Checkout (HAS-60). Required server-side for B2B.';
COMMENT ON COLUMN public.ad_package_payments.stripe_customer_id IS
  'Stripe Customer created by Ads Checkout (customer_creation=always) for invoice + tax ID persistence.';
COMMENT ON COLUMN public.ad_package_payments.stripe_invoice_id IS
  'Stripe Invoice id from Checkout invoice_creation after paid Session (technical PDF — not claimed as Italian SdI).';
COMMENT ON COLUMN public.ad_package_payments.invoice_pdf IS
  'Stripe hosted invoice PDF URL when available.';
COMMENT ON COLUMN public.ad_package_payments.receipt_url IS
  'Stripe payment receipt URL when available.';

-- Keep Owner FINAL tariff checkout OFF.
UPDATE public.ad_tariff_versions
SET checkout_enabled = false,
    updated_at = timezone('utc', now())
WHERE version_code = 'ads-v2-owner-final';
