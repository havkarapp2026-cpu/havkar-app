-- HAS-73: Final invoicing ops + international sales activation flags.
-- Does NOT arm tax_invoicing, sdi_enabled, regime/natura/bollo_confirmed, or sdi_live_submit.
-- Arms EU B2C under proven €10k origin threshold + US non-EU in feature labels only;
-- commercial Checkout remains driven by existing Vercel SALES/CHECKOUT/BILLING flags.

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
  'partial_it_eu_b2b_eu_b2c_threshold_us',
  'HAS-73: IT B2C/B2B + EU B2B + EU B2C origin under €10k + US; other non-EU/XLM OFF; tax/SdI legal-precondition gated',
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
  'has73_international_sales',
  true,
  true,
  'eu_b2c_threshold_us_partial',
  'HAS-73 international sales: EU B2C art.59c threshold + US non-EU matrix; SdI AdE/PEC ops without fake send',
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
  'sdi_ade_portale_ops',
  true,
  true,
  'manual_owner_spid',
  'HAS-73: AdE Fatture e Corrispettivi prepare/register path ready; auto-submit OFF — Owner SPID/CIE required; no PEC API credentials',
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
  'HAS-72/73 Ads webhook posts ledger + payment_receipt + honest FatturaPA attempt; never fakes SdI acceptance',
  now()
)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  updated_at = now();

-- Explicit non-arming guard for tax/SdI/RF19.
UPDATE public.havkar_finance_issuance_gates
SET
  tax_invoicing_enabled = false,
  sdi_enabled = false,
  regime_fiscale_confirmed = false,
  natura_policy_confirmed = false,
  bollo_policy_confirmed = false,
  notes = coalesce(notes, '') || ' HAS-73: international sales arm (EU B2C threshold + US); tax/SdI/RF19 remain blocked pending AdE forfettario protocollo + Natura/Bollo/footer.',
  updated_at = now()
WHERE id = true;

UPDATE public.havkar_finance_center_features
SET
  enabled = false,
  status_label = 'disabled',
  reason = 'HAS-73: SdI LIVE submit stays OFF — free AdE Portale requires Owner SPID; no PEC mailbox API; no fake acceptance',
  updated_at = now()
WHERE feature_key = 'sdi_live_submit';
