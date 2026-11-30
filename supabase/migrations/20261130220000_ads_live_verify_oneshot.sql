-- HAS-59: tag Owner one-shot Italy Live verify payments + enforce single active row.
-- Public Ads Checkout remains OFF; this does not arm sales/checkout flags.

ALTER TABLE public.ad_package_payments
  ADD COLUMN IF NOT EXISTS purpose text;

COMMENT ON COLUMN public.ad_package_payments.purpose IS
  'Optional flow purpose tag. has59_italy_basic_live_verify marks the Owner one-shot Live verify payment.';

-- At most one non-failed Live-verify BASIC attempt may exist (created/open/paid/refunded).
-- Failed/cancelled rows stay out of the index so a failed prepare can be retried without a second charge.
CREATE UNIQUE INDEX IF NOT EXISTS ad_package_payments_live_verify_oneshot_uidx
  ON public.ad_package_payments (purpose)
  WHERE purpose = 'has59_italy_basic_live_verify'
    AND status IN ('created', 'checkout_open', 'paid', 'refunded');
