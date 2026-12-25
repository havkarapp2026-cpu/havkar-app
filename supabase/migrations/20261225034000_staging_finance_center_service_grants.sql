-- Staging finance-center read grants.
-- Production already grants service_role on these tables. Staging did not.
-- Invoice history and the HAS-126 schema probe read receipt events,
-- document sequences, and the conservazione archive through the service role.
-- Additive grants only. Does not insert finance rows.
-- Does not enable tax invoicing, SdI live send, Ads checkout, or payments.

GRANT SELECT ON TABLE public.havkar_finance_sdi_receipt_events TO service_role;
GRANT SELECT ON TABLE public.havkar_finance_sdi_submissions TO service_role;
GRANT SELECT ON TABLE public.havkar_finance_document_sequences TO service_role;
GRANT SELECT ON TABLE public.havkar_finance_conservazione_archive TO service_role;
GRANT SELECT ON TABLE public.havkar_finance_einvoice_audit_log TO service_role;
GRANT SELECT ON TABLE public.havkar_finance_art15_proofs TO service_role;

NOTIFY pgrst, 'reload schema';
