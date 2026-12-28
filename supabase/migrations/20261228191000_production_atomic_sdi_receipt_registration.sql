-- Production atomic SdI receipt registration.
-- This file is Production-specific. Do not apply the Staging file
-- 20261228180000_staging_atomic_sdi_receipt_registration.sql to Production.
-- Do not apply this file until the owner approves a Production migration.
-- Requires 20261228190000_production_finance_sdi_columns_and_grants.sql first.
-- Requires public.havkar_finance_map_sdi_status, which Production already has.
-- Writes the submission, payload_hash, document SdI fields, receipt event, and audit
-- row in one database transaction. Does not change documents.status.
-- Does not register a receipt, rewrite existing documents, or delete rows.
-- Duplicate and concurrent registration for the same document and receipt code
-- are rejected by a document row lock plus the existing unique indexes.
--
-- Rollback, only before any Production receipt is registered through this function:
--   DROP FUNCTION IF EXISTS public.havkar_finance_register_sdi_receipt_atomic(
--     bigint, text, text, text, text, boolean, boolean, uuid, jsonb
--   );
-- Dropping the function does not delete submissions, receipt events, audit rows,
-- or documents. Do not drop the function after Production has used it.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'havkar_finance_sdi_submissions'
      AND column_name = 'receipt_code'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'havkar_finance_sdi_submissions'
      AND column_name = 'evidence_ref'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'havkar_finance_sdi_submissions'
      AND column_name = 'metadata'
  ) THEN
    RAISE EXCEPTION 'production_atomic_receipt_requires_sdi_columns';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'havkar_finance_map_sdi_status'
  ) THEN
    RAISE EXCEPTION 'production_atomic_receipt_requires_status_map';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.havkar_finance_register_sdi_receipt_atomic(
  p_document_id bigint,
  p_receipt_code text,
  p_evidence_ref text,
  p_lifecycle_status text,
  p_assigned_sdi_pec text,
  p_accepted boolean,
  p_rejected boolean,
  p_registered_by uuid,
  p_registered jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(coalesce(p_receipt_code, '')));
  v_evidence text := nullif(btrim(coalesce(p_evidence_ref, '')), '');
  v_lifecycle text := lower(btrim(coalesce(p_lifecycle_status, '')));
  v_pec text := nullif(lower(btrim(coalesce(p_assigned_sdi_pec, ''))), '');
  v_accepted boolean := coalesce(p_accepted, false);
  v_rejected boolean := coalesce(p_rejected, false);
  v_doc public.havkar_finance_documents%ROWTYPE;
  v_hash text;
  v_submission_id bigint;
  v_event_id bigint;
  v_audit_id bigint;
  v_status text;
  v_registered jsonb;
  v_meta jsonb;
  v_updated integer;
BEGIN
  IF p_document_id IS NULL OR v_code = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'document_and_receipt_required',
      'accepted', false
    );
  END IF;
  IF v_code NOT IN ('RC', 'NS', 'MC', 'NE', 'DT', 'AT') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'unsupported_receipt_code',
      'accepted', false
    );
  END IF;
  IF v_lifecycle NOT IN (
    'ready', 'pending_send', 'sent', 'accepted', 'rejected', 'needs_correction'
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'unsupported_lifecycle_status',
      'accepted', false
    );
  END IF;
  IF v_pec IS NOT NULL AND v_pec !~ '^sdi[0-9]{2}@pec\.fatturapa\.it$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'invalid_assigned_sdi_pec_format',
      'accepted', false
    );
  END IF;

  SELECT *
  INTO v_doc
  FROM public.havkar_finance_documents
  WHERE id = p_document_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found', 'accepted', false);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.havkar_finance_sdi_receipt_events
    WHERE document_id = p_document_id
      AND receipt_code = v_code
  ) OR upper(btrim(coalesce(v_doc.metadata -> 'sdi_receipt' ->> 'receipt_code', ''))) = v_code THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'duplicate_receipt_registration',
      'accepted', false
    );
  END IF;

  v_hash := encode(
    sha256(
      convert_to(
        '{"document_id":' || p_document_id::text
        || ',"receipt_code":' || to_json(v_code)::text
        || ',"evidence_ref":' || coalesce(to_json(v_evidence)::text, 'null')
        || ',"lifecycle_status":' || to_json(v_lifecycle)::text
        || ',"assigned_sdi_pec":' || coalesce(to_json(v_pec)::text, 'null')
        || ',"accepted":' || CASE WHEN v_accepted THEN 'true' ELSE 'false' END
        || '}',
        'UTF8'
      )
    ),
    'hex'
  );
  IF v_hash IS NULL OR v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'receipt_payload_hash_write_failed';
  END IF;

  v_status := public.havkar_finance_map_sdi_status(v_lifecycle);
  v_registered := coalesce(p_registered, '{}'::jsonb) || jsonb_build_object(
    'ok', true,
    'receipt_code', v_code,
    'evidence_ref', to_jsonb(v_evidence),
    'lifecycle_status', v_lifecycle,
    'assigned_sdi_pec', to_jsonb(v_pec),
    'accepted', v_accepted,
    'rejected', v_rejected
  );
  v_meta := coalesce(v_doc.metadata, '{}'::jsonb) || jsonb_build_object(
    'sdi_receipt', v_registered,
    'sdi_accepted', v_accepted,
    'italian_sdi_claimed', v_accepted,
    'assigned_sdi_pec', coalesce(v_pec, v_doc.metadata ->> 'assigned_sdi_pec'),
    'sdi_lifecycle', v_lifecycle
  );

  INSERT INTO public.havkar_finance_sdi_submissions (
    document_id,
    payload_hash,
    status,
    receipt_code,
    evidence_ref,
    metadata
  ) VALUES (
    p_document_id,
    v_hash,
    v_status,
    v_code,
    v_evidence,
    v_registered
  )
  RETURNING id INTO v_submission_id;

  IF v_submission_id IS NULL THEN
    RAISE EXCEPTION 'receipt_submission_write_failed';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.havkar_finance_sdi_submissions
    WHERE id = v_submission_id
      AND document_id = p_document_id
      AND payload_hash = v_hash
  ) THEN
    RAISE EXCEPTION 'receipt_payload_hash_write_failed';
  END IF;

  UPDATE public.havkar_finance_documents
  SET
    sdi_status = v_status,
    sdi_submitted = true,
    sdi_ready = v_accepted,
    metadata = v_meta
  WHERE id = p_document_id;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'receipt_document_write_failed';
  END IF;

  INSERT INTO public.havkar_finance_sdi_receipt_events (
    document_id,
    submission_id,
    receipt_code,
    lifecycle_status,
    evidence_ref,
    assigned_sdi_pec,
    payload,
    registered_by
  ) VALUES (
    p_document_id,
    v_submission_id,
    v_code,
    v_lifecycle,
    v_evidence,
    v_pec,
    jsonb_build_object(
      'owner_registered', true,
      'accepted', v_accepted,
      'fake_accept', false
    ),
    p_registered_by
  )
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'receipt_event_write_failed';
  END IF;

  INSERT INTO public.havkar_finance_audit_events (
    actor_user_id,
    action,
    entity_type,
    entity_id,
    detail
  ) VALUES (
    p_registered_by,
    'sdi_register_receipt',
    'finance',
    NULL,
    jsonb_build_object(
      'document_id', p_document_id,
      'receipt_code', v_code,
      'accepted', v_accepted,
      'rejected', v_rejected,
      'lifecycle_status', v_lifecycle
    )
  )
  RETURNING id INTO v_audit_id;

  IF v_audit_id IS NULL THEN
    RAISE EXCEPTION 'receipt_audit_write_failed';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'accepted', v_accepted,
    'rejected', v_rejected,
    'lifecycle_status', v_lifecycle,
    'receipt_code', v_code,
    'payload_hash', v_hash,
    'fake_accept', false
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'duplicate_receipt_registration',
      'accepted', false
    );
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'receipt_atomic_write_failed',
      'accepted', false
    );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_finance_register_sdi_receipt_atomic(
  bigint, text, text, text, text, boolean, boolean, uuid, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.havkar_finance_register_sdi_receipt_atomic(
  bigint, text, text, text, text, boolean, boolean, uuid, jsonb
) TO service_role;

NOTIFY pgrst, 'reload schema';
