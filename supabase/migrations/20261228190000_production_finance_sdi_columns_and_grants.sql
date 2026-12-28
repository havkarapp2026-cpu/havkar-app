-- Production finance columns and grants for SdI receipt registration.
-- This file is Production-specific. Do not apply the Staging file
-- 20261227193000_finance_sdi_columns_and_staging_write_grants.sql to Production.
-- Do not apply this file until the owner approves a Production migration.
-- Existing rows are preserved. Columns are added only when absent.
-- Adding owner_approved with DEFAULT false does not change document status,
-- metadata, submissions, receipt events, or audit rows.
-- Production already grants service_role the finance writes below. GRANT is
-- additive and idempotent. It does not insert, update, or delete finance rows.
-- Does not enable tax invoicing, SdI live send, Ads checkout, or payments.
--
-- Apply before 20261228191000_production_atomic_sdi_receipt_registration.sql.
--
-- Rollback, only after confirming no later write depends on the new columns:
--   ALTER TABLE public.havkar_finance_sdi_submissions
--     DROP COLUMN IF EXISTS receipt_code,
--     DROP COLUMN IF EXISTS evidence_ref,
--     DROP COLUMN IF EXISTS metadata;
--   ALTER TABLE public.havkar_finance_documents
--     DROP COLUMN IF EXISTS owner_approved;
-- Do not revoke the Production service_role grants in rollback. Those grants
-- already exist on Production before this migration.

ALTER TABLE public.havkar_finance_sdi_submissions
  ADD COLUMN IF NOT EXISTS receipt_code text;

ALTER TABLE public.havkar_finance_sdi_submissions
  ADD COLUMN IF NOT EXISTS evidence_ref text;

ALTER TABLE public.havkar_finance_sdi_submissions
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.havkar_finance_documents
  ADD COLUMN IF NOT EXISTS owner_approved boolean NOT NULL DEFAULT false;

GRANT UPDATE ON TABLE public.havkar_finance_journal_entries TO service_role;
GRANT INSERT ON TABLE public.havkar_finance_sdi_receipt_events TO service_role;
GRANT INSERT, UPDATE ON TABLE public.havkar_finance_sdi_submissions TO service_role;
GRANT EXECUTE ON FUNCTION public.havkar_finance_allocate_document_number(text, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
