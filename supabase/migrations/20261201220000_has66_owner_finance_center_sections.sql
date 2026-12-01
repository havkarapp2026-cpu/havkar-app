-- HAS-66 Owner Finance Center sections / features (non-destructive)
-- Does NOT enable SdI submit, Ads public checkout, or invent Partita IVA.

INSERT INTO public.havkar_finance_center_features
  (feature_key, enabled, status_label, reason, ship_without_blocking_center)
VALUES
  ('revenues', true, 'live', 'Revenue section from live ledger', true),
  ('expenses', true, 'live', 'Expense section from live ledger', true),
  ('fees', true, 'live', 'Processor fee section', true),
  ('refunds', true, 'live', 'Refunds / cancel section', true),
  ('settlements', true, 'live', 'Settlements / Stellar section', true),
  ('invoices', true, 'live', 'Internal invoices & receipts', true),
  ('accountant_pack', true, 'live', 'Giovanni pack Owner download only', true),
  ('document_archive', true, 'live', 'Document archive search/download', true),
  ('reconciliation', true, 'live', 'Stripe/Stellar reconciliation', true),
  ('fatturapa_xml_draft', true, 'xml_generate_on_gates', 'XML generate when gates allow; SdI submit OFF', true)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  ship_without_blocking_center = EXCLUDED.ship_without_blocking_center;

-- Keep hard offs explicit
UPDATE public.havkar_finance_center_features
SET enabled = false,
    status_label = 'disabled',
    reason = 'No valid SdI transmitter — Finance Center does not depend on SdI'
WHERE feature_key = 'sdi_live_submit';

UPDATE public.havkar_finance_center_features
SET enabled = false,
    status_label = 'disabled',
    reason = 'Never fake SdI acceptance'
WHERE feature_key = 'sdi_auto_accept';

UPDATE public.havkar_finance_center_features
SET enabled = false,
    status_label = 'disabled',
    reason = 'Owner download only — no Giovanni portal'
WHERE feature_key = 'accountant_portal';

UPDATE public.havkar_finance_center_features
SET enabled = false,
    status_label = 'disabled',
    reason = 'No auto-send without Owner OK'
WHERE feature_key = 'auto_email_accountant';

UPDATE public.havkar_finance_center_features
SET enabled = false,
    status_label = 'disabled',
    reason = 'HAS-66 Ads PUBLIC CHECKOUT OFF'
WHERE feature_key = 'ads_public_checkout';
