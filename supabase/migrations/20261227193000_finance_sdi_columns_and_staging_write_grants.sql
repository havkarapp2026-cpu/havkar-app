-- Additive finance columns used by register-receipt and prepare-send.
-- Apply to STAGING first. Do not apply to Production until the owner approves.
-- Existing rows are preserved. Columns are added only when absent.
-- Staging service_role write grants match the Production grants the finance API needs.
-- GRANT is additive and does not insert, update, or delete finance rows.
-- Does not enable tax invoicing, SdI live send, Ads checkout, or payments.
--
-- Rollback (Staging), only after confirming no later write depends on the new columns:
--   ALTER TABLE public.havkar_finance_sdi_submissions
--     DROP COLUMN IF EXISTS receipt_code,
--     DROP COLUMN IF EXISTS evidence_ref,
--     DROP COLUMN IF EXISTS metadata;
--   ALTER TABLE public.havkar_finance_documents
--     DROP COLUMN IF EXISTS owner_approved;
--   REVOKE UPDATE ON TABLE public.havkar_finance_journal_entries FROM service_role;
--   REVOKE INSERT ON TABLE public.havkar_finance_sdi_receipt_events FROM service_role;
--   REVOKE INSERT, UPDATE ON TABLE public.havkar_finance_sdi_submissions FROM service_role;
--   REVOKE EXECUTE ON FUNCTION public.havkar_finance_allocate_document_number(text, integer) FROM service_role;
-- The revoke lines restore the Staging grants recorded before this migration.
-- Do not run the rollback on Production.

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
