-- HAS-62 Owner Finance Center
-- Extends existing double-entry finance with streams, tax review, VIES audit,
-- FX conversion evidence, webhook recovery, invoice statuses, and Owner files.
-- Does NOT enable SdI live transmission, Ads public checkout, or invent Partita IVA.
-- RLS: Owner-only for all new finance tables (service role writes via API).

-- ---------------------------------------------------------------------------
-- Chart of accounts: module revenue streams (HAVKAR-owned commission/direct)
-- ---------------------------------------------------------------------------
INSERT INTO public.havkar_finance_accounts (code, name, account_type, is_havkar_owned) VALUES
  ('4400', 'Ads package / boost revenue', 'revenue', true),
  ('4500', 'Jobs listing / subscription revenue', 'revenue', true),
  ('4600', 'Delivery platform commission', 'revenue', true),
  ('4700', 'Hotels / accommodation commission', 'revenue', true),
  ('4800', 'Transport / travel commission', 'revenue', true),
  ('4900', 'Health / telehealth platform revenue', 'revenue', true),
  ('4950', 'AI subscription revenue', 'revenue', true),
  ('4960', 'Events adjacent / other platform revenue', 'revenue', true),
  ('5400', 'Tax / VAT clearing adjustments', 'liability', true),
  ('5500', 'Dispute / chargeback fees', 'expense', true)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Journal: adjusting entries + commercial classification (immutable base rows)
-- ---------------------------------------------------------------------------
ALTER TABLE public.havkar_finance_journal_entries
  ADD COLUMN IF NOT EXISTS corrects_entry_id bigint
    REFERENCES public.havkar_finance_journal_entries (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS event_kind text NOT NULL DEFAULT 'payment_success',
  ADD COLUMN IF NOT EXISTS revenue_stream text NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS commercial_model text NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS original_currency text,
  ADD COLUMN IF NOT EXISTS original_amount_cents bigint,
  ADD COLUMN IF NOT EXISTS eur_amount_cents bigint,
  ADD COLUMN IF NOT EXISTS fx_rate numeric,
  ADD COLUMN IF NOT EXISTS fx_rate_source text,
  ADD COLUMN IF NOT EXISTS fx_rate_at timestamptz,
  ADD COLUMN IF NOT EXISTS tax_status text NOT NULL DEFAULT 'not_classified',
  ADD COLUMN IF NOT EXISTS is_havkar_revenue boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_flow_through boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'havkar_finance_journal_event_kind_chk'
  ) THEN
    ALTER TABLE public.havkar_finance_journal_entries
      ADD CONSTRAINT havkar_finance_journal_event_kind_chk
      CHECK (event_kind = ANY (ARRAY[
        'payment_success','payment_fail','revenue','commission','processor_fee',
        'tax','refund','cancel','dispute','settlement','correction','adjustment'
      ]));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'havkar_finance_journal_stream_chk'
  ) THEN
    ALTER TABLE public.havkar_finance_journal_entries
      ADD CONSTRAINT havkar_finance_journal_stream_chk
      CHECK (revenue_stream = ANY (ARRAY[
        'ads','buysell','jobs','services','hotels','transport','delivery',
        'health','events','ai_subscriptions','stellar','other'
      ]));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'havkar_finance_journal_model_chk'
  ) THEN
    ALTER TABLE public.havkar_finance_journal_entries
      ADD CONSTRAINT havkar_finance_journal_model_chk
      CHECK (commercial_model = ANY (ARRAY[
        'direct','intermediary','flow_through','platform_fee_only'
      ]));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'havkar_finance_journal_tax_status_chk'
  ) THEN
    ALTER TABLE public.havkar_finance_journal_entries
      ADD CONSTRAINT havkar_finance_journal_tax_status_chk
      CHECK (tax_status = ANY (ARRAY[
        'not_classified','classified','BLOCKED_FOR_TAX_REVIEW',
        'exempt_forfettario_domestic','reverse_charge_candidate',
        'oss_required_blocked','non_eu_blocked'
      ]));
  END IF;
END $$;

-- Expand source_system allow-list without rewriting historical rows.
ALTER TABLE public.havkar_finance_journal_entries
  DROP CONSTRAINT IF EXISTS havkar_finance_journal_entries_source_system_check;

ALTER TABLE public.havkar_finance_journal_entries
  ADD CONSTRAINT havkar_finance_journal_entries_source_system_check
  CHECK (source_system = ANY (ARRAY[
    'stripe_live','stripe_connect','stellar_mainnet','stellar_testnet',
    'manual_owner','system','webhook_recovery','owner_backfill'
  ]));

-- Hard immutability: no silent deletes of journal entries/lines.
REVOKE DELETE ON TABLE public.havkar_finance_journal_entries FROM PUBLIC, anon, authenticated;
REVOKE DELETE ON TABLE public.havkar_finance_journal_lines FROM PUBLIC, anon, authenticated;
REVOKE UPDATE ON TABLE public.havkar_finance_journal_entries FROM PUBLIC, anon, authenticated;
REVOKE UPDATE ON TABLE public.havkar_finance_journal_lines FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.havkar_finance_forbid_journal_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'havkar_finance_journal_immutable'
    USING ERRCODE = '42501',
          HINT = 'Corrections must be posted as new adjusting entries (corrects_entry_id).';
END;
$$;

DROP TRIGGER IF EXISTS trg_havkar_finance_entries_no_update ON public.havkar_finance_journal_entries;
CREATE TRIGGER trg_havkar_finance_entries_no_update
BEFORE UPDATE OR DELETE ON public.havkar_finance_journal_entries
FOR EACH ROW EXECUTE FUNCTION public.havkar_finance_forbid_journal_mutation();

DROP TRIGGER IF EXISTS trg_havkar_finance_lines_no_update ON public.havkar_finance_journal_lines;
CREATE TRIGGER trg_havkar_finance_lines_no_update
BEFORE UPDATE OR DELETE ON public.havkar_finance_journal_lines
FOR EACH ROW EXECUTE FUNCTION public.havkar_finance_forbid_journal_mutation();

-- ---------------------------------------------------------------------------
-- Documents: professional invoice statuses (keep legacy values)
-- ---------------------------------------------------------------------------
ALTER TABLE public.havkar_finance_documents
  DROP CONSTRAINT IF EXISTS havkar_finance_documents_status_check;

ALTER TABLE public.havkar_finance_documents
  ADD CONSTRAINT havkar_finance_documents_status_check
  CHECK (status = ANY (ARRAY[
    'draft','DRAFT','issued','ISSUED','sent','SENT','paid','PAID',
    'overdue','OVERDUE','void','VOID','superseded','SUPERSEDED',
    'CANCELLED_OR_CORRECTED','cancelled_or_corrected'
  ]));

ALTER TABLE public.havkar_finance_documents
  ADD COLUMN IF NOT EXISTS invoice_status text,
  ADD COLUMN IF NOT EXISTS archive_path text,
  ADD COLUMN IF NOT EXISTS xml_body text,
  ADD COLUMN IF NOT EXISTS natura_code text,
  ADD COLUMN IF NOT EXISTS regime_fiscale text,
  ADD COLUMN IF NOT EXISTS tax_classification text,
  ADD COLUMN IF NOT EXISTS sdi_ready boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sdi_submitted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS internal_pdf_not_sdi boolean NOT NULL DEFAULT true;

UPDATE public.havkar_finance_documents
SET invoice_status = upper(status)
WHERE invoice_status IS NULL;

UPDATE public.havkar_finance_documents
SET invoice_status = 'ISSUED'
WHERE invoice_status IN ('ISSUED', 'issued') OR invoice_status IS NULL;

-- ---------------------------------------------------------------------------
-- Tax classification audit (never invent rates; BLOCKED_FOR_TAX_REVIEW allowed)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.havkar_finance_tax_classifications (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  journal_entry_id bigint REFERENCES public.havkar_finance_journal_entries (id) ON DELETE RESTRICT,
  document_id bigint REFERENCES public.havkar_finance_documents (id) ON DELETE RESTRICT,
  revenue_stream text NOT NULL,
  customer_country text,
  customer_type text,
  classification text NOT NULL,
  natura_code text,
  regime_fiscale text,
  ten_k_threshold_applicable boolean NOT NULL DEFAULT false,
  ten_k_threshold_reason text NOT NULL DEFAULT '',
  official_rule_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  blocked_reason text,
  classified_at timestamptz NOT NULL DEFAULT now(),
  classified_by uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS havkar_finance_tax_class_entry_idx
  ON public.havkar_finance_tax_classifications (journal_entry_id);

-- ---------------------------------------------------------------------------
-- VIES checks: format vs live must never be conflated
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.havkar_finance_vies_checks (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  vat_id_normalized text NOT NULL,
  country_code text NOT NULL,
  check_mode text NOT NULL
    CHECK (check_mode = ANY (ARRAY['format_only','live_vies'])),
  format_valid boolean,
  live_valid boolean,
  live_available boolean NOT NULL DEFAULT false,
  live_outage boolean NOT NULL DEFAULT false,
  checked_at timestamptz NOT NULL DEFAULT now(),
  result_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  CONSTRAINT havkar_finance_vies_never_fake_live CHECK (
    check_mode <> 'live_vies' OR live_available = true OR live_outage = true
  )
);

CREATE INDEX IF NOT EXISTS havkar_finance_vies_vat_idx
  ON public.havkar_finance_vies_checks (vat_id_normalized, checked_at DESC);

-- ---------------------------------------------------------------------------
-- FX conversion evidence (EUR conversion only with real rate+source+time)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.havkar_finance_fx_conversions (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  journal_entry_id bigint REFERENCES public.havkar_finance_journal_entries (id) ON DELETE RESTRICT,
  from_currency text NOT NULL,
  to_currency text NOT NULL DEFAULT 'EUR',
  from_amount_cents bigint NOT NULL,
  to_amount_cents bigint NOT NULL,
  rate numeric NOT NULL CHECK (rate > 0),
  rate_source text NOT NULL,
  rate_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- ---------------------------------------------------------------------------
-- Webhook recovery / reconciliation (late or failed webhooks)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.havkar_finance_webhook_recovery (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  provider text NOT NULL DEFAULT 'stripe',
  external_event_id text,
  external_object_id text,
  event_type text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status = ANY (ARRAY[
      'pending','recovered','duplicate','failed','waived','needs_review'
    ])),
  mismatch_alert boolean NOT NULL DEFAULT false,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  recovered_at timestamptz,
  recovered_entry_id bigint REFERENCES public.havkar_finance_journal_entries (id),
  UNIQUE NULLS NOT DISTINCT (provider, external_event_id)
);

CREATE INDEX IF NOT EXISTS havkar_finance_webhook_recovery_status_idx
  ON public.havkar_finance_webhook_recovery (status, first_seen_at DESC);

-- ---------------------------------------------------------------------------
-- Owner file uploads (invoices / accountant packs) — metadata only in DB
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.havkar_finance_owner_files (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES auth.users (id),
  document_id bigint REFERENCES public.havkar_finance_documents (id),
  file_name text NOT NULL,
  content_type text NOT NULL DEFAULT 'application/octet-stream',
  storage_path text NOT NULL,
  byte_size integer,
  sha256 text,
  purpose text NOT NULL DEFAULT 'owner_upload'
    CHECK (purpose = ANY (ARRAY[
      'owner_upload','accountant_pack','invoice_pdf','invoice_xml','archive'
    ])),
  created_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- ---------------------------------------------------------------------------
-- Feature capability registry (incomplete features explicitly disabled)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.havkar_finance_center_features (
  feature_key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  ship_without_blocking_center boolean NOT NULL DEFAULT true,
  status_label text NOT NULL DEFAULT 'disabled',
  reason text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.havkar_finance_center_features
  (feature_key, enabled, ship_without_blocking_center, status_label, reason)
VALUES
  ('dashboard', true, true, 'live', 'Owner Finance Center dashboard'),
  ('ledger', true, true, 'live', 'Immutable double-entry ledger'),
  ('reports', true, true, 'live', 'Period reports from real journal data'),
  ('exports', true, true, 'live', 'CSV/PDF/XML/accountant pack downloads'),
  ('invoices_internal', true, true, 'live', 'Internal numbered invoices/receipts (not SdI-accepted)'),
  ('sdi_live_submit', false, true, 'disabled', 'No valid SdI transmitter/credential; XML draft only'),
  ('sdi_auto_accept', false, true, 'disabled', 'Never fake SdI acceptance'),
  ('vies_live', false, true, 'disabled_format_only', 'Live VIES optional; format checks available'),
  ('accountant_portal', false, true, 'disabled', 'No accountant login; Owner downloads only'),
  ('ads_public_checkout', false, true, 'disabled', 'HAS-62: Ads PUBLIC CHECKOUT remains OFF'),
  ('auto_email_accountant', false, true, 'disabled', 'Never auto-send without Owner action')
ON CONFLICT (feature_key) DO UPDATE
  SET reason = EXCLUDED.reason,
      updated_at = now();

-- Keep issuance gates OFF (do not invent Partita / accountant approval).
UPDATE public.havkar_finance_issuance_gates
SET notes = coalesce(notes, '') ||
  ' HAS-62 Owner Finance Center shipped; SdI live submit remains gated OFF.',
    updated_at = now()
WHERE id = true;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.havkar_finance_tax_classifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.havkar_finance_vies_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.havkar_finance_fx_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.havkar_finance_webhook_recovery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.havkar_finance_owner_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.havkar_finance_center_features ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.havkar_finance_tax_classifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.havkar_finance_vies_checks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.havkar_finance_fx_conversions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.havkar_finance_webhook_recovery FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.havkar_finance_owner_files FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.havkar_finance_center_features FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.havkar_finance_tax_classifications TO authenticated;
GRANT SELECT ON TABLE public.havkar_finance_vies_checks TO authenticated;
GRANT SELECT ON TABLE public.havkar_finance_fx_conversions TO authenticated;
GRANT SELECT ON TABLE public.havkar_finance_webhook_recovery TO authenticated;
GRANT SELECT ON TABLE public.havkar_finance_owner_files TO authenticated;
GRANT SELECT ON TABLE public.havkar_finance_center_features TO authenticated;

DROP POLICY IF EXISTS havkar_finance_tax_owner_read ON public.havkar_finance_tax_classifications;
CREATE POLICY havkar_finance_tax_owner_read
ON public.havkar_finance_tax_classifications FOR SELECT TO authenticated
USING (havkar_private.caller_is_owner());

DROP POLICY IF EXISTS havkar_finance_vies_owner_read ON public.havkar_finance_vies_checks;
CREATE POLICY havkar_finance_vies_owner_read
ON public.havkar_finance_vies_checks FOR SELECT TO authenticated
USING (havkar_private.caller_is_owner());

DROP POLICY IF EXISTS havkar_finance_fx_owner_read ON public.havkar_finance_fx_conversions;
CREATE POLICY havkar_finance_fx_owner_read
ON public.havkar_finance_fx_conversions FOR SELECT TO authenticated
USING (havkar_private.caller_is_owner());

DROP POLICY IF EXISTS havkar_finance_wh_owner_read ON public.havkar_finance_webhook_recovery;
CREATE POLICY havkar_finance_wh_owner_read
ON public.havkar_finance_webhook_recovery FOR SELECT TO authenticated
USING (havkar_private.caller_is_owner());

DROP POLICY IF EXISTS havkar_finance_files_owner_read ON public.havkar_finance_owner_files;
CREATE POLICY havkar_finance_files_owner_read
ON public.havkar_finance_owner_files FOR SELECT TO authenticated
USING (havkar_private.caller_is_owner());

DROP POLICY IF EXISTS havkar_finance_features_owner_read ON public.havkar_finance_center_features;
CREATE POLICY havkar_finance_features_owner_read
ON public.havkar_finance_center_features FOR SELECT TO authenticated
USING (havkar_private.caller_is_owner());
