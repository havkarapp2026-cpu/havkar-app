-- HAS-72: Arm Ads commercial Checkout for Owner FINAL tariff (IT/EU B2B paths).
-- Does NOT arm tax_invoicing, sdi_enabled, regime/natura/bollo_confirmed, or sdi_live_submit.
-- RF19 remains unconfirmed until Giovanni.

UPDATE public.ad_tariff_versions
SET checkout_enabled = true,
    updated_at = now()
WHERE version_code = 'ads-v2-owner-final'
  AND status = 'approved';

INSERT INTO public.havkar_finance_center_features AS f (
  feature_key,
  enabled,
  ship_without_blocking_center,
  status_label,
  reason,
  updated_at
)
VALUES (
  'ads_public_checkout',
  true,
  true,
  'partial_it_eu_b2b',
  'HAS-72: IT B2C/B2B + EU B2B Stripe Live Checkout armed; EU B2C/non-EU/XLM OFF; tax/SdI Giovanni-gated',
  now()
)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  updated_at = now();

INSERT INTO public.havkar_finance_center_features AS f (
  feature_key,
  enabled,
  ship_without_blocking_center,
  status_label,
  reason,
  updated_at
)
VALUES (
  'has72_ads_finance_bridge',
  true,
  true,
  'ledger_receipt_pending_fatturapa',
  'HAS-72 Ads webhook posts ledger + payment_receipt + honest FatturaPA attempt; never fakes SdI acceptance',
  now()
)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  updated_at = now();

-- Explicit non-arming guard: keep tax/SdI/Giovanni flags OFF.
UPDATE public.havkar_finance_issuance_gates
SET
  tax_invoicing_enabled = false,
  sdi_enabled = false,
  regime_fiscale_confirmed = false,
  natura_policy_confirmed = false,
  bollo_policy_confirmed = false,
  notes = coalesce(notes, '') || ' HAS-72: Ads commercial partial arm; tax/SdI/RF19 remain Giovanni-gated.',
  updated_at = now()
WHERE id = true;

UPDATE public.havkar_finance_center_features
SET
  enabled = false,
  status_label = 'disabled',
  reason = 'HAS-72: SdI LIVE submit stays OFF — free AdE Portale requires Owner SPID; no fake acceptance',
  updated_at = now()
WHERE feature_key = 'sdi_live_submit';
