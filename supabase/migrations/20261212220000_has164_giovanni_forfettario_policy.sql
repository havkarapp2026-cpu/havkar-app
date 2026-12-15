-- HAS-164: Giovanni Fazio 2026-12-12 Forfettario policy settings (ADDITIVE ONLY).
-- Does NOT arm tax_invoicing_enabled, sdi_enabled, or accountant_approved_at.
-- Does NOT rewrite existing commission / wallet / delivery data.
-- Staging first; Production only with Owner/coordinator approval.

-- Align Staging drift with Prod confirmation columns (additive; defaults OFF).
ALTER TABLE public.havkar_finance_issuance_gates
  ADD COLUMN IF NOT EXISTS regime_fiscale_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS natura_policy_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bollo_policy_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS regime_fiscale_code text,
  ADD COLUMN IF NOT EXISTS giovanni_policy_reply_id text,
  ADD COLUMN IF NOT EXISTS giovanni_policy_reply_date date,
  ADD COLUMN IF NOT EXISTS legal_footer_text text,
  ADD COLUMN IF NOT EXISTS bollo_payer_mode text NOT NULL DEFAULT 'unset',
  ADD COLUMN IF NOT EXISTS forfettario_ceiling_eur numeric(12,2) NOT NULL DEFAULT 85000,
  ADD COLUMN IF NOT EXISTS forfettario_ceiling_2027_100k_activated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS foreign_pdf_email_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS official_sample_mode_only boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'havkar_finance_gates_bollo_payer_mode_chk'
  ) THEN
    ALTER TABLE public.havkar_finance_issuance_gates
      ADD CONSTRAINT havkar_finance_gates_bollo_payer_mode_chk
      CHECK (bollo_payer_mode = ANY (ARRAY['unset','havkar_pays','customer_charged']));
  END IF;
END $$;

-- Record policy metadata only — keep all arming flags false.
UPDATE public.havkar_finance_issuance_gates
SET
  giovanni_policy_reply_id = coalesce(
    giovanni_policy_reply_id,
    'giovanni_fazio_written_reply_2026_12_12'
  ),
  giovanni_policy_reply_date = coalesce(
    giovanni_policy_reply_date,
    DATE '2026-12-12'
  ),
  legal_footer_text = coalesce(
    legal_footer_text,
    'Operazione effettuata ai sensi dell''art. 1, commi da 54 a 89, della Legge n. 190/2014 – Regime forfettario.'
  ),
  bollo_payer_mode = coalesce(bollo_payer_mode, 'unset'),
  forfettario_ceiling_eur = coalesce(forfettario_ceiling_eur, 85000),
  forfettario_ceiling_2027_100k_activated = false,
  foreign_pdf_email_enabled = false,
  official_sample_mode_only = true,
  -- Explicitly do NOT arm issuance:
  tax_invoicing_enabled = false,
  sdi_enabled = false,
  regime_fiscale_confirmed = coalesce(regime_fiscale_confirmed, false),
  natura_policy_confirmed = coalesce(natura_policy_confirmed, false),
  bollo_policy_confirmed = coalesce(bollo_policy_confirmed, false),
  updated_at = now()
WHERE id = true;

-- Immutable issued-document guard (additive trigger): refuse UPDATE of critical fields once issued.
CREATE OR REPLACE FUNCTION public.havkar_finance_documents_forbid_issued_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF lower(OLD.status) IN ('issued','sent','paid') THEN
    IF NEW.document_number IS DISTINCT FROM OLD.document_number
       OR NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
       OR NEW.document_kind IS DISTINCT FROM OLD.document_kind
       OR NEW.issue_date IS DISTINCT FROM OLD.issue_date
       OR NEW.currency IS DISTINCT FROM OLD.currency THEN
      RAISE EXCEPTION 'issued_document_immutable'
        USING ERRCODE = 'P0001',
              DETAIL = 'Issued finance documents cannot change number/amount/kind/date/currency. Use TD04 credit note.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_havkar_finance_documents_immutable ON public.havkar_finance_documents;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'havkar_finance_documents'
  ) THEN
    CREATE TRIGGER trg_havkar_finance_documents_immutable
      BEFORE UPDATE ON public.havkar_finance_documents
      FOR EACH ROW
      EXECUTE FUNCTION public.havkar_finance_documents_forbid_issued_mutation();
  END IF;
END $$;

-- Art.15 proof storage metadata (no binary secrets). Owner-only via existing RLS patterns.
CREATE TABLE IF NOT EXISTS public.havkar_finance_art15_proofs (
  id bigserial PRIMARY KEY,
  source_object_id text NOT NULL,
  customer_user_id uuid,
  proof_storage_ref text NOT NULL,
  ticket_issued_in_customer_name boolean NOT NULL DEFAULT false,
  art15_conditions_met boolean NOT NULL DEFAULT false,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL DEFAULT 'EUR',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  CONSTRAINT havkar_finance_art15_proofs_eligibility_chk
    CHECK (
      (art15_conditions_met = true AND ticket_issued_in_customer_name = true)
      OR (art15_conditions_met = false)
    )
);

ALTER TABLE public.havkar_finance_art15_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.havkar_finance_art15_proofs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.havkar_finance_art15_proofs TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.havkar_finance_art15_proofs_id_seq TO authenticated;

DROP POLICY IF EXISTS havkar_finance_art15_owner_all ON public.havkar_finance_art15_proofs;
CREATE POLICY havkar_finance_art15_owner_all
ON public.havkar_finance_art15_proofs
FOR ALL TO authenticated
USING (havkar_private.caller_is_owner())
WITH CHECK (havkar_private.caller_is_owner());

COMMENT ON TABLE public.havkar_finance_art15_proofs IS
  'HAS-164 Art.15 reimbursement proofs. N1 Natura only when eligibility flags true. Not generalized without accountant approval.';
