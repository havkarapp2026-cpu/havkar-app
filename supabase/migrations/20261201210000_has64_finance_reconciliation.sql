-- HAS-64 Owner Finance reconciliation (auditable corrections + backfills).
-- Never deletes journal rows. No Stripe charges/refunds and no XLM transfers.
-- Allows ONLY reconciliation_status (+ recon metadata) updates on immutable journal.

CREATE OR REPLACE FUNCTION public.havkar_finance_forbid_journal_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'havkar_finance_journal_immutable'
      USING ERRCODE = '42501',
            HINT = 'Corrections must be posted as new adjusting entries (corrects_entry_id).';
  END IF;

  IF TG_TABLE_NAME = 'havkar_finance_journal_lines' THEN
    RAISE EXCEPTION 'havkar_finance_journal_immutable'
      USING ERRCODE = '42501',
            HINT = 'Journal lines are immutable; post a reversing correction entry.';
  END IF;

  -- Entries: allow reconciliation_status / metadata-only updates (HAS-64).
  IF TG_TABLE_NAME = 'havkar_finance_journal_entries' THEN
    IF NEW.entry_ref IS DISTINCT FROM OLD.entry_ref
       OR NEW.source_system IS DISTINCT FROM OLD.source_system
       OR NEW.source_event_id IS DISTINCT FROM OLD.source_event_id
       OR NEW.source_object_id IS DISTINCT FROM OLD.source_object_id
       OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
       OR NEW.posted_at IS DISTINCT FROM OLD.posted_at
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.memo IS DISTINCT FROM OLD.memo
       OR NEW.livemode IS DISTINCT FROM OLD.livemode
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.corrects_entry_id IS DISTINCT FROM OLD.corrects_entry_id
       OR NEW.event_kind IS DISTINCT FROM OLD.event_kind
       OR NEW.revenue_stream IS DISTINCT FROM OLD.revenue_stream
       OR NEW.commercial_model IS DISTINCT FROM OLD.commercial_model
       OR NEW.original_currency IS DISTINCT FROM OLD.original_currency
       OR NEW.original_amount_cents IS DISTINCT FROM OLD.original_amount_cents
       OR NEW.eur_amount_cents IS DISTINCT FROM OLD.eur_amount_cents
       OR NEW.fx_rate IS DISTINCT FROM OLD.fx_rate
       OR NEW.fx_rate_source IS DISTINCT FROM OLD.fx_rate_source
       OR NEW.fx_rate_at IS DISTINCT FROM OLD.fx_rate_at
       OR NEW.tax_status IS DISTINCT FROM OLD.tax_status
       OR NEW.is_havkar_revenue IS DISTINCT FROM OLD.is_havkar_revenue
       OR NEW.is_flow_through IS DISTINCT FROM OLD.is_flow_through
    THEN
      RAISE EXCEPTION 'havkar_finance_journal_immutable'
        USING ERRCODE = '42501',
              HINT = 'Only reconciliation_status/metadata may change; post adjusting entries for amount corrections.';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'havkar_finance_journal_immutable'
    USING ERRCODE = '42501',
          HINT = 'Corrections must be posted as new adjusting entries (corrects_entry_id).';
END;
$$;

-- Service role needs UPDATE for reconciliation_status after REVOKE in HAS-62.
GRANT UPDATE (reconciliation_status, metadata)
  ON TABLE public.havkar_finance_journal_entries TO service_role;

-- 1) Reverse duplicate PaymentIntent revenue when Checkout Session already posted.
INSERT INTO public.havkar_finance_journal_entries (
  entry_ref, source_system, source_event_id, source_object_id, occurred_at,
  currency, memo, reconciliation_status, livemode, metadata,
  corrects_entry_id, event_kind, revenue_stream, commercial_model,
  original_amount_cents, eur_amount_cents, tax_status,
  is_havkar_revenue, is_flow_through
)
SELECT
  'JE-HAS64-REV-JE-evt_3Ueom2ECWiUpELSP1PSYA4kj',
  'manual_owner',
  'has64-rev-6',
  e.source_object_id,
  now(),
  upper(e.currency),
  'HAS-64 reverse duplicate PI revenue (canonical=JE-evt_1Ueom9ECWiUpELSPxBZR3iZe)',
  'matched',
  true,
  jsonb_build_object(
    'adjusting_entry', true,
    'has64_reconciliation', true,
    'reverses_duplicate', true,
    'reversed_entry_id', e.id,
    'reversed_entry_ref', e.entry_ref,
    'canonical_entry_ref', 'JE-evt_1Ueom9ECWiUpELSPxBZR3iZe',
    'payment_intent', 'pi_3Ueom2ECWiUpELSP1GXvevLy',
    'checkout_session', 'cs_live_agc70rAeHfac3jFxnn1gPpVshHffQJJzAL1Qullx88AswKX5n197ng9ArI',
    'owner_test', true
  ),
  e.id,
  'correction',
  coalesce(e.revenue_stream, 'other'),
  coalesce(e.commercial_model, 'direct'),
  102,
  102,
  'not_classified',
  false,
  false
FROM public.havkar_finance_journal_entries e
WHERE e.entry_ref = 'JE-evt_3Ueom2ECWiUpELSP1PSYA4kj'
  AND NOT EXISTS (
    SELECT 1 FROM public.havkar_finance_journal_entries x
    WHERE x.entry_ref = 'JE-HAS64-REV-JE-evt_3Ueom2ECWiUpELSP1PSYA4kj'
  );

INSERT INTO public.havkar_finance_journal_lines (
  entry_id, account_code, debit_cents, credit_cents, party_role, description
)
SELECT
  c.id,
  l.account_code,
  l.credit_cents,
  l.debit_cents,
  coalesce(l.party_role, 'platform'),
  'HAS-64 reverse duplicate: ' || coalesce(l.description, '')
FROM public.havkar_finance_journal_entries c
JOIN public.havkar_finance_journal_entries d
  ON d.entry_ref = 'JE-evt_3Ueom2ECWiUpELSP1PSYA4kj'
JOIN public.havkar_finance_journal_lines l ON l.entry_id = d.id
WHERE c.entry_ref = 'JE-HAS64-REV-JE-evt_3Ueom2ECWiUpELSP1PSYA4kj'
  AND NOT EXISTS (
    SELECT 1 FROM public.havkar_finance_journal_lines x WHERE x.entry_id = c.id
  );

INSERT INTO public.havkar_finance_journal_entries (
  entry_ref, source_system, source_event_id, source_object_id, occurred_at,
  currency, memo, reconciliation_status, livemode, metadata,
  corrects_entry_id, event_kind, revenue_stream, commercial_model,
  original_amount_cents, eur_amount_cents, tax_status,
  is_havkar_revenue, is_flow_through
)
SELECT
  'JE-HAS64-REV-JE-evt_3UepmzECWiUpELSP1FyJlGT0',
  'manual_owner',
  'has64-rev-8',
  e.source_object_id,
  now(),
  upper(e.currency),
  'HAS-64 reverse duplicate PI revenue (canonical=JE-evt_1Uepn6ECWiUpELSPE8TxClh8)',
  'matched',
  true,
  jsonb_build_object(
    'adjusting_entry', true,
    'has64_reconciliation', true,
    'reverses_duplicate', true,
    'reversed_entry_id', e.id,
    'reversed_entry_ref', e.entry_ref,
    'canonical_entry_ref', 'JE-evt_1Uepn6ECWiUpELSPE8TxClh8',
    'payment_intent', 'pi_3UepmzECWiUpELSP106fev3g',
    'checkout_session', 'cs_live_agD3e4jMu96y7lJ4ilPxdcqadFL8iY9nndbxzG8Llj20P0wQtqWi1yzZEi',
    'owner_test', true
  ),
  e.id,
  'correction',
  coalesce(e.revenue_stream, 'other'),
  coalesce(e.commercial_model, 'direct'),
  100,
  100,
  'not_classified',
  false,
  false
FROM public.havkar_finance_journal_entries e
WHERE e.entry_ref = 'JE-evt_3UepmzECWiUpELSP1FyJlGT0'
  AND NOT EXISTS (
    SELECT 1 FROM public.havkar_finance_journal_entries x
    WHERE x.entry_ref = 'JE-HAS64-REV-JE-evt_3UepmzECWiUpELSP1FyJlGT0'
  );

INSERT INTO public.havkar_finance_journal_lines (
  entry_id, account_code, debit_cents, credit_cents, party_role, description
)
SELECT
  c.id,
  l.account_code,
  l.credit_cents,
  l.debit_cents,
  coalesce(l.party_role, 'platform'),
  'HAS-64 reverse duplicate: ' || coalesce(l.description, '')
FROM public.havkar_finance_journal_entries c
JOIN public.havkar_finance_journal_entries d
  ON d.entry_ref = 'JE-evt_3UepmzECWiUpELSP1FyJlGT0'
JOIN public.havkar_finance_journal_lines l ON l.entry_id = d.id
WHERE c.entry_ref = 'JE-HAS64-REV-JE-evt_3UepmzECWiUpELSP1FyJlGT0'
  AND NOT EXISTS (
    SELECT 1 FROM public.havkar_finance_journal_lines x WHERE x.entry_id = c.id
  );

-- 2) Backfill missing live Stripe PaymentIntents (no new charges).
INSERT INTO public.havkar_finance_journal_entries (
  entry_ref, source_system, source_event_id, source_object_id, occurred_at,
  currency, memo, reconciliation_status, livemode, metadata,
  event_kind, revenue_stream, commercial_model,
  original_currency, original_amount_cents, eur_amount_cents, tax_status,
  is_havkar_revenue, is_flow_through
)
SELECT
  'JE-HAS64-BF-pi_3UeUqAECWiUpELSP1tMJox36',
  'owner_backfill',
  'evt_3UeUqAECWiUpELSP1GSJcu2b',
  'pi_3UeUqAECWiUpELSP1tMJox36',
  '2026-11-22T07:05:34+00',
  'EUR',
  'Owner Jobs EUR 1.00 micro-test PaymentIntent',
  'matched',
  true,
  jsonb_build_object(
    'has64_reconciliation', true,
    'has64_backfill', true,
    'no_new_charge', true,
    'owner_test', true,
    'havkar_owner_jobs_micro_test', true,
    'payment_intent', 'pi_3UeUqAECWiUpELSP1tMJox36',
    'checkout_session', 'cs_live_agJ8I6HK0zDZQMYSPtt2az74cj7Oh1FXGJ87I9uf1ZFe8TEw28QFLza0En',
    'charge', 'py_3UeUqAECWiUpELSP1cU1M6TE',
    'revenue_stream', 'jobs'
  ),
  'payment_success',
  'jobs',
  'direct',
  'EUR',
  100,
  100,
  'not_classified',
  true,
  false
WHERE NOT EXISTS (
  SELECT 1 FROM public.havkar_finance_journal_entries e
  WHERE e.entry_ref = 'JE-HAS64-BF-pi_3UeUqAECWiUpELSP1tMJox36'
     OR e.source_object_id = 'pi_3UeUqAECWiUpELSP1tMJox36'
);

INSERT INTO public.havkar_finance_journal_lines (
  entry_id, account_code, debit_cents, credit_cents, party_role, description
)
SELECT e.id, '1000', 100, 0, 'platform', 'Stripe cash received'
FROM public.havkar_finance_journal_entries e
WHERE e.entry_ref = 'JE-HAS64-BF-pi_3UeUqAECWiUpELSP1tMJox36'
  AND NOT EXISTS (SELECT 1 FROM public.havkar_finance_journal_lines l WHERE l.entry_id = e.id);

INSERT INTO public.havkar_finance_journal_lines (
  entry_id, account_code, debit_cents, credit_cents, party_role, description
)
SELECT e.id, '4500', 0, 100, 'platform', 'Owner Jobs EUR 1.00 micro-test PaymentIntent'
FROM public.havkar_finance_journal_entries e
WHERE e.entry_ref = 'JE-HAS64-BF-pi_3UeUqAECWiUpELSP1tMJox36'
  AND NOT EXISTS (
    SELECT 1 FROM public.havkar_finance_journal_lines l
    WHERE l.entry_id = e.id AND l.account_code = '4500'
  );

INSERT INTO public.havkar_finance_journal_entries (
  entry_ref, source_system, source_event_id, source_object_id, occurred_at,
  currency, memo, reconciliation_status, livemode, metadata,
  event_kind, revenue_stream, commercial_model,
  original_currency, original_amount_cents, eur_amount_cents, tax_status,
  is_havkar_revenue, is_flow_through
)
SELECT
  'JE-HAS64-BF-pi_3UKBgqECWiUpELSP05v5g8Qq',
  'owner_backfill',
  'has64-events-pi_3UKBgqECWiUpELSP05v5g8Qq',
  'pi_3UKBgqECWiUpELSP05v5g8Qq',
  '2026-09-27T06:36:00+00',
  'EUR',
  'Event ticket live Stripe payment',
  'matched',
  true,
  jsonb_build_object(
    'has64_reconciliation', true,
    'has64_backfill', true,
    'no_new_charge', true,
    'owner_test', false,
    'payment_intent', 'pi_3UKBgqECWiUpELSP05v5g8Qq',
    'checkout_session', 'cs_live_a1qpTYzUDbahuStzDULo8fmFcTK9iMS79YI9PMVBPhZjVEnTlgvO9avjcw',
    'charge', 'ch_3UKBgqECWiUpELSP0yBNDJRv',
    'revenue_stream', 'events',
    'note', 'Pre-finance-ledger live ticket PI; commercial revenue EUR 1.00'
  ),
  'payment_success',
  'events',
  'direct',
  'EUR',
  100,
  100,
  'not_classified',
  true,
  false
WHERE NOT EXISTS (
  SELECT 1 FROM public.havkar_finance_journal_entries e
  WHERE e.entry_ref = 'JE-HAS64-BF-pi_3UKBgqECWiUpELSP05v5g8Qq'
     OR e.source_object_id = 'pi_3UKBgqECWiUpELSP05v5g8Qq'
);

INSERT INTO public.havkar_finance_journal_lines (
  entry_id, account_code, debit_cents, credit_cents, party_role, description
)
SELECT e.id, '1000', 100, 0, 'platform', 'Stripe cash received'
FROM public.havkar_finance_journal_entries e
WHERE e.entry_ref = 'JE-HAS64-BF-pi_3UKBgqECWiUpELSP05v5g8Qq'
  AND NOT EXISTS (SELECT 1 FROM public.havkar_finance_journal_lines l WHERE l.entry_id = e.id);

INSERT INTO public.havkar_finance_journal_lines (
  entry_id, account_code, debit_cents, credit_cents, party_role, description
)
SELECT e.id, '4200', 0, 100, 'platform', 'Event ticket live Stripe payment'
FROM public.havkar_finance_journal_entries e
WHERE e.entry_ref = 'JE-HAS64-BF-pi_3UKBgqECWiUpELSP05v5g8Qq'
  AND NOT EXISTS (
    SELECT 1 FROM public.havkar_finance_journal_lines l
    WHERE l.entry_id = e.id AND l.account_code = '4200'
  );

-- 3) Mark statuses: duplicates = exception; evidenced rows = matched.
UPDATE public.havkar_finance_journal_entries e
SET reconciliation_status = 'exception',
    metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
      'has64_reconciliation', true,
      'accounting_duplicate_superseded', true,
      'reconciliation_detail', jsonb_build_object(
        'reason', 'duplicate_pi_superseded_by_checkout_session'
      )
    )
WHERE e.entry_ref IN (
  'JE-evt_3Ueom2ECWiUpELSP1PSYA4kj',
  'JE-evt_3UepmzECWiUpELSP1FyJlGT0'
);

UPDATE public.havkar_finance_journal_entries e
SET reconciliation_status = 'matched',
    metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
      'has64_reconciliation', true,
      'reconciled_at', now()
    )
WHERE e.reconciliation_status = 'unreconciled'
  AND (
    e.entry_ref LIKE 'JE-HAS59-%'
    OR e.entry_ref LIKE 'JE-HAS64-%'
    OR e.entry_ref LIKE 'JE-stellar-%'
    OR e.entry_ref IN (
      'JE-evt_1Ua6E1ECWiUpELSPhjQiUCB0',
      'JE-evt_1Ub409ECWiUpELSPvGaCAGEc',
      'JE-evt_1Ueom9ECWiUpELSPxBZR3iZe',
      'JE-evt_1Uepn6ECWiUpELSPE8TxClh8'
    )
  );

INSERT INTO public.havkar_finance_audit_events (
  actor_user_id, action, entity_type, entity_id, detail
)
VALUES (
  NULL,
  'has64_finance_reconciliation',
  'ledger',
  'owner_finance',
  jsonb_build_object(
    'no_new_charge', true,
    'no_new_refund', true,
    'no_xlm_transfer', true,
    'duplicate_pairs_reversed', 2,
    'stripe_backfills', ARRAY[
      'pi_3UeUqAECWiUpELSP1tMJox36',
      'pi_3UKBgqECWiUpELSP05v5g8Qq'
    ],
    'note', 'HAS-64 applied via migration; Owner reconcile endpoint remains idempotent'
  )
);
