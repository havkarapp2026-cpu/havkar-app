-- HAS-70: Official Visura Camerale (17/11/2026) seller legal fields on issuance gates.
-- Adds CF / PEC / ATECO columns only. Does NOT arm tax_invoicing or SdI.
-- Digits are set in a follow-up data UPDATE after format checks; this DDL is additive.

ALTER TABLE public.havkar_finance_issuance_gates
  ADD COLUMN IF NOT EXISTS codice_fiscale_published text,
  ADD COLUMN IF NOT EXISTS pec_published text,
  ADD COLUMN IF NOT EXISTS ateco_primary text,
  ADD COLUMN IF NOT EXISTS ateco_secondary text[] NOT NULL DEFAULT '{}'::text[];

COMMENT ON COLUMN public.havkar_finance_issuance_gates.codice_fiscale_published IS
  'Seller Codice Fiscale from verified Visura; server-side issuance only — not for public client pages.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.pec_published IS
  'Seller PEC from verified Visura / Registro Imprese.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.ateco_primary IS
  'Primary ATECO from verified Visura.';
COMMENT ON COLUMN public.havkar_finance_issuance_gates.ateco_secondary IS
  'Secondary ATECO codes from verified Visura.';
