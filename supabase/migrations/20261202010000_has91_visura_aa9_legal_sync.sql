-- HAS-91: Complete Visura identity + AA9/12 Owner-declared forfettario (non-arming).
-- Adds registry/identity metadata + AA9/12 declaration columns.
-- Does NOT set tax_invoicing_enabled, sdi_enabled, accountant_approved_*,
-- regime_fiscale_confirmed, natura_policy_confirmed, or bollo_policy_confirmed.

ALTER TABLE public.havkar_finance_issuance_gates
  ADD COLUMN IF NOT EXISTS legal_entity_name text,
  ADD COLUMN IF NOT EXISTS owner_name text,
  ADD COLUMN IF NOT EXISTS legal_form text,
  ADD COLUMN IF NOT EXISTS impresa_status text,
  ADD COLUMN IF NOT EXISTS registered_address text,
  ADD COLUMN IF NOT EXISTS rea_published text,
  ADD COLUMN IF NOT EXISTS tax_start_date date,
  ADD COLUMN IF NOT EXISTS activity_start_date date,
  ADD COLUMN IF NOT EXISTS company_registration_date date,
  ADD COLUMN IF NOT EXISTS visura_extract_date date,
  ADD COLUMN IF NOT EXISTS aa9_12_option text,
  ADD COLUMN IF NOT EXISTS aa9_12_regime_requested text,
  ADD COLUMN IF NOT EXISTS aa9_12_declared_by text,
  ADD COLUMN IF NOT EXISTS aa9_12_declared_at timestamptz,
  ADD COLUMN IF NOT EXISTS aa9_12_source text;

COMMENT ON COLUMN public.havkar_finance_issuance_gates.legal_entity_name IS
  'HAS-91: Seller legal entity name from Official Visura Camerale.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.owner_name IS
  'HAS-91: Owner name as on Visura (server/gates; public pages may mirror without CF).';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.legal_form IS
  'HAS-91: Legal form (e.g. impresa_individuale).';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.impresa_status IS
  'HAS-91: Company register status (e.g. active).';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.registered_address IS
  'HAS-91: Legal address from Visura.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.rea_published IS
  'HAS-91: REA number from Visura.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.tax_start_date IS
  'HAS-91: Tax start date declared (Owner/Visura).';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.activity_start_date IS
  'HAS-91: Activity start in company register.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.company_registration_date IS
  'HAS-91: Company registration date.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.visura_extract_date IS
  'HAS-91: Visura Camerale extract date.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.aa9_12_option IS
  'HAS-91: AA9/12 option declared by Owner (e.g. 2). NOT accountant confirmation.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.aa9_12_regime_requested IS
  'HAS-91: AA9/12 regime requested (regime_forfettario). Owner-declared only.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.aa9_12_declared_by IS
  'HAS-91: Who declared AA9/12 into HAVKAR (owner).';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.aa9_12_declared_at IS
  'HAS-91: When Owner declaration was recorded in HAVKAR — not AdE acceptance.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.aa9_12_source IS
  'HAS-91: Source label for declaration (AA9/12).';

-- Sync verified identity + AA9/12 Owner declaration. Hard-lock: never flip Giovanni arms.
UPDATE public.havkar_finance_issuance_gates
SET
  legal_entity_name = 'HAVKAR DI JALILNIA AMIR',
  owner_name = 'JALILNIA AMIR',
  legal_form = 'impresa_individuale',
  impresa_status = 'active',
  registered_address = 'VIA FRANCESCO ANTONIO LUCIFERO 40, 88900 CROTONE (KR), ITALIA',
  rea_published = 'KR-234170',
  tax_start_date = DATE '2026-10-21',
  activity_start_date = DATE '2026-10-30',
  company_registration_date = DATE '2026-11-03',
  visura_extract_date = DATE '2026-11-17',
  aa9_12_option = '2',
  aa9_12_regime_requested = 'regime_forfettario',
  aa9_12_declared_by = 'owner',
  aa9_12_declared_at = timestamptz '2026-12-02 00:00:00+00',
  aa9_12_source = 'AA9/12',
  -- Reconfirm Visura IDs without inventing new digits
  partita_iva_published = '04086440791',
  /* Owner Codice Fiscale is not seeded from public git; set via dashboard or HAVKAR_OWNER_CODICE_FISCALE. */
  codice_fiscale_published = NULL,
  pec_published = 'amirjalilnia@pec.it',
  ateco_primary = '63.91.00',
  ateco_secondary = ARRAY[
    '47.91.10',
    '47.91.20',
    '55.40.00',
    '62.10.00',
    '63.10.10',
    '73.11.02'
  ]::text[],
  -- Explicit non-arming
  tax_invoicing_enabled = false,
  sdi_enabled = false,
  accountant_approved_at = NULL,
  accountant_approved_by = NULL,
  regime_fiscale_confirmed = false,
  natura_policy_confirmed = false,
  bollo_policy_confirmed = false,
  regime_fiscale_code = NULL,
  notes = coalesce(notes, '') ||
    CASE
      WHEN coalesce(notes, '') LIKE '%HAS-91:%' THEN ''
      ELSE ' | HAS-91: Visura identity + AA9/12 option-2 forfettario Owner-declared recorded; regime/natura/bollo_confirmed stay false; tax_invoicing/sdi/accountant untouched OFF.'
    END,
  updated_at = now()
WHERE id = true;

INSERT INTO public.havkar_finance_center_features AS f (
  feature_key,
  enabled,
  ship_without_blocking_center,
  status_label,
  reason,
  updated_at
)
VALUES (
  'visura_aa9_legal_sync',
  true,
  true,
  'owner_declared_identity_aa9',
  'HAS-91 Visura+AA9/12 Owner-declared sync; does not arm tax/SdI/Ads/regime_confirmed',
  now()
)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  updated_at = now();

-- Hard-lock reminder features stay OFF
UPDATE public.havkar_finance_center_features
SET
  enabled = false,
  status_label = 'disabled',
  updated_at = now()
WHERE feature_key IN ('sdi_live_submit', 'ads_public_checkout')
  AND enabled IS DISTINCT FROM false;
