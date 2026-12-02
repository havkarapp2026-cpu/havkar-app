-- HAS-78: FatturaPA + official free PEC SdI path feature flags.
-- Does NOT arm tax_invoicing, sdi_enabled, regime/natura/bollo_confirmed, or sdi_live_submit.
-- Priority free channel: Owner PEC → sdi01@pec.fatturapa.it (AdE official).

INSERT INTO public.havkar_finance_center_features AS f (
  feature_key,
  enabled,
  ship_without_blocking_center,
  status_label,
  reason,
  updated_at
)
VALUES (
  'sdi_pec_ops',
  true,
  true,
  'manual_owner_pec_priority',
  'HAS-78: free official PEC path Owner amirjalilnia@pec.it → sdi01@pec.fatturapa.it; auto-submit OFF; no fake accept; no PEC API credentials',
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
  'has78_fatturapa_sdi_pec',
  true,
  true,
  'pec_path_ready_tax_gated',
  'HAS-78 FatturaPA ops + official PEC SdI readiness; tax/RF19/live submit remain OFF until Owner preconditions',
  now()
)
ON CONFLICT (feature_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  status_label = EXCLUDED.status_label,
  reason = EXCLUDED.reason,
  updated_at = now();

-- Keep AdE Portale as secondary free ops path.
UPDATE public.havkar_finance_center_features
SET
  status_label = 'manual_owner_spid_secondary',
  reason = 'HAS-78: AdE Portale remains secondary free path after priority Owner PEC → sdi01@pec.fatturapa.it; auto-submit OFF',
  updated_at = now()
WHERE feature_key = 'sdi_ade_portale_ops';

-- Explicit non-arming guard for tax/SdI/RF19 (continue HAS-73 honesty).
UPDATE public.havkar_finance_issuance_gates
SET
  tax_invoicing_enabled = false,
  sdi_enabled = false,
  regime_fiscale_confirmed = false,
  natura_policy_confirmed = false,
  bollo_policy_confirmed = false,
  notes = coalesce(notes, '') || ' HAS-78: official PEC SdI path ready (sdi01@pec.fatturapa.it); tax/RF19/Natura/Bollo remain blocked — AA9 option 2 is REQUEST not confirmed accession.',
  updated_at = now()
WHERE id = true;

UPDATE public.havkar_finance_center_features
SET
  enabled = false,
  status_label = 'disabled',
  reason = 'HAS-78: SdI LIVE submit stays OFF — Owner manual PEC to sdi01@pec.fatturapa.it or AdE Portale SPID; no mailbox API; no fake acceptance',
  updated_at = now()
WHERE feature_key = 'sdi_live_submit';
