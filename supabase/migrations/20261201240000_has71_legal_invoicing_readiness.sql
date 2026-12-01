-- HAS-71: Legal invoicing readiness columns (non-arming).
-- Adds accountant confirmation flags for RegimeFiscale / Natura / Bollo.
-- Defaults FALSE — does NOT enable tax_invoicing, SdI, Ads checkout, or OSS/VIES.

ALTER TABLE public.havkar_finance_issuance_gates
  ADD COLUMN IF NOT EXISTS regime_fiscale_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS natura_policy_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bollo_policy_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS regime_fiscale_code text;

COMMENT ON COLUMN public.havkar_finance_issuance_gates.regime_fiscale_confirmed IS
  'HAS-71: true only after accountant confirms FatturaPA RegimeFiscale (e.g. RF19). Default false — candidate must not be treated as definitive.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.natura_policy_confirmed IS
  'HAS-71: true only after accountant confirms Natura policy (e.g. N2.2 domestic). Default false.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.bollo_policy_confirmed IS
  'HAS-71: true only after accountant confirms Bollo virtuale (€2 / €77.47) product path. Default false.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.regime_fiscale_code IS
  'Optional confirmed RegimeFiscale code once accountant approves; null while candidate-only.';

-- Hard-lock reminder: never flip tax/sdi/ads here.
UPDATE public.havkar_finance_issuance_gates
SET
  notes = coalesce(notes, '') ||
    ' | HAS-71: readiness columns regime/natura/bollo_confirmed default false; tax_invoicing/sdi untouched.',
  updated_at = now()
WHERE id = true
  AND coalesce(notes, '') NOT LIKE '%HAS-71:%';

INSERT INTO public.havkar_finance_center_features AS f (
  feature_key,
  enabled,
  ship_without_blocking_center,
  status_label,
  reason,
  updated_at
)
VALUES (
  'legal_invoicing_readiness',
  true,
  true,
  'inventory_only',
  'HAS-71 Owner-only readiness inventory; does not arm tax/SdI/Ads',
  now()
)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  updated_at = now();
