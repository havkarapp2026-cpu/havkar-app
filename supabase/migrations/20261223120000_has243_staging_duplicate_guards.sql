-- HAS-243: Staging-first duplicate send/receipt guards and isolated recording helpers.
-- Additive only. Does not arm tax_invoicing, sdi_enabled, or sdi_live_submit.
-- Does not send PEC/SdI, does not read a mailbox, and does not rewrite existing invoices.
-- Apply to Staging first. Do not apply to Production without Owner approval.

-- One official receipt code per document. A later different esito remains allowed.
CREATE UNIQUE INDEX IF NOT EXISTS havkar_finance_sdi_receipt_doc_code_uidx
  ON public.havkar_finance_sdi_receipt_events (document_id, receipt_code)
  WHERE document_id IS NOT NULL;

-- One open outbound send per document. Rejected / needs_correction / cancelled rows
-- stay historical so a later corrected resend can be queued.
CREATE UNIQUE INDEX IF NOT EXISTS havkar_finance_sdi_outq_open_document_uidx
  ON public.havkar_finance_sdi_outbound_queue (document_id)
  WHERE document_id IS NOT NULL
    AND status = ANY (ARRAY[
      'pending','processing','submitted','accepted','failed_backoff','blocked_gate'
    ]);

-- One open submission per document. Rejected/discarded/draft rows do not block a later resend.
CREATE UNIQUE INDEX IF NOT EXISTS havkar_finance_sdi_submissions_open_document_uidx
  ON public.havkar_finance_sdi_submissions (document_id)
  WHERE status = ANY (ARRAY['queued','submitted','accepted','blocked']);

CREATE OR REPLACE FUNCTION public.havkar_finance_map_sdi_status(p_lifecycle text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  life text := lower(btrim(coalesce(p_lifecycle, '')));
BEGIN
  IF life IN ('accepted') THEN
    RETURN 'accepted';
  END IF;
  IF life IN ('rejected', 'needs_correction') THEN
    RETURN 'rejected';
  END IF;
  IF life IN ('ready') THEN
    RETURN 'ready';
  END IF;
  IF life IN ('queued', 'sent', 'pending_send', 'submitted', 'submitted_by_owner') THEN
    RETURN 'queued';
  END IF;
  RETURN 'queued';
END;
$$;

CREATE OR REPLACE FUNCTION public.havkar_finance_enqueue_blocked_send(
  p_document_id bigint,
  p_idempotency_key text,
  p_document_number text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_queue_id bigint;
  v_key text := btrim(coalesce(p_idempotency_key, ''));
BEGIN
  IF p_document_id IS NULL OR v_key = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'document_and_idempotency_required', 'live_send', false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.havkar_finance_documents WHERE id = p_document_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'document_not_found', 'live_send', false);
  END IF;

  INSERT INTO public.havkar_finance_sdi_outbound_queue (
    idempotency_key,
    document_id,
    document_number,
    document_kind,
    status,
    last_error,
    meta
  )
  SELECT
    v_key,
    d.id,
    coalesce(p_document_number, d.document_number),
    d.document_kind,
    'blocked_gate',
    'tax_gates_off_worker_dormant',
    jsonb_build_object('live_send', false, 'staging_record_only', true, 'message_sent', false)
  FROM public.havkar_finance_documents d
  WHERE d.id = p_document_id
  RETURNING id INTO v_queue_id;

  INSERT INTO public.havkar_finance_sdi_submissions (
    document_id,
    payload_hash,
    status,
    blocked_reason
  ) VALUES (
    p_document_id,
    v_key,
    'blocked',
    'tax_gates_off'
  );

  UPDATE public.havkar_finance_documents
  SET
    sdi_status = 'queued',
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'sdi_lifecycle', 'pending_send',
      'live_send', false,
      'staging_queue_recorded', true
    )
  WHERE id = p_document_id;

  INSERT INTO public.havkar_finance_einvoice_audit_log (
    action, document_id, queue_id, detail
  ) VALUES (
    'staging_enqueue_blocked_send',
    p_document_id,
    v_queue_id,
    jsonb_build_object('live_send', false, 'message_sent', false)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'queue_id', v_queue_id,
    'live_send', false,
    'message_sent', false,
    'sdi_status', 'queued'
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'duplicate_invoice_send', 'live_send', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.havkar_finance_record_isolated_receipt(
  p_document_id bigint,
  p_receipt_code text,
  p_evidence_ref text DEFAULT NULL,
  p_imap_uid bigint DEFAULT NULL,
  p_mailbox_folder text DEFAULT 'INBOX'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(coalesce(p_receipt_code, '')));
  v_lifecycle text;
  v_status text;
  v_event_id bigint;
  v_archive_id bigint;
  v_folder text := coalesce(nullif(btrim(p_mailbox_folder), ''), 'INBOX');
BEGIN
  IF p_document_id IS NULL OR v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'document_and_receipt_required', 'accepted', false);
  END IF;
  IF v_code NOT IN ('RC', 'NS', 'MC', 'NE', 'DT', 'AT') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unsupported_receipt_code', 'accepted', false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.havkar_finance_documents WHERE id = p_document_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'document_not_found', 'accepted', false);
  END IF;

  IF v_code = 'RC' THEN
    v_lifecycle := 'accepted';
  ELSIF v_code = 'NS' THEN
    v_lifecycle := 'needs_correction';
  ELSE
    v_lifecycle := 'sent';
  END IF;
  v_status := public.havkar_finance_map_sdi_status(v_lifecycle);

  INSERT INTO public.havkar_finance_sdi_receipt_events (
    document_id, receipt_code, lifecycle_status, evidence_ref, payload
  ) VALUES (
    p_document_id,
    v_code,
    CASE
      WHEN v_lifecycle = 'needs_correction' THEN 'needs_correction'
      WHEN v_lifecycle = 'accepted' THEN 'accepted'
      ELSE 'sent'
    END,
    p_evidence_ref,
    jsonb_build_object(
      'isolated_intake', true,
      'live_mailbox_read', false,
      'accepted', v_code = 'RC'
    )
  )
  RETURNING id INTO v_event_id;

  UPDATE public.havkar_finance_documents
  SET
    sdi_status = v_status,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'sdi_lifecycle', v_lifecycle,
      'sdi_receipt', jsonb_build_object(
        'receipt_code', v_code,
        'evidence_ref', p_evidence_ref,
        'accepted', v_code = 'RC'
      ),
      'sdi_accepted', v_code = 'RC'
    )
  WHERE id = p_document_id;

  IF v_code = 'NS' THEN
    UPDATE public.havkar_finance_sdi_submissions
    SET status = 'rejected', updated_at = now()
    WHERE document_id = p_document_id
      AND status = ANY (ARRAY['queued','submitted','accepted','blocked']);
    UPDATE public.havkar_finance_sdi_outbound_queue
    SET status = 'needs_correction', updated_at = now(), last_esito = 'NS'
    WHERE document_id = p_document_id
      AND status = ANY (ARRAY['pending','processing','submitted','accepted','failed_backoff','blocked_gate']);
  ELSIF v_code = 'RC' THEN
    UPDATE public.havkar_finance_sdi_submissions
    SET status = 'accepted', updated_at = now()
    WHERE document_id = p_document_id
      AND status = ANY (ARRAY['queued','submitted','blocked']);
    UPDATE public.havkar_finance_sdi_outbound_queue
    SET status = 'accepted', updated_at = now(), last_esito = 'RC'
    WHERE document_id = p_document_id
      AND status = ANY (ARRAY['pending','processing','submitted','failed_backoff','blocked_gate']);
  END IF;

  IF v_code = 'RC' THEN
    INSERT INTO public.havkar_finance_conservazione_archive (
      document_id, retention_until, retention_years, accredited_provider, status, metadata
    ) VALUES (
      p_document_id,
      (CURRENT_DATE + INTERVAL '10 years')::date,
      10,
      false,
      'retained',
      jsonb_build_object(
        'local_archive', true,
        'legal_conservazione_a_norma', false,
        'isolated_intake', true
      )
    )
    ON CONFLICT (document_id) DO NOTHING
    RETURNING id INTO v_archive_id;
  END IF;

  IF p_imap_uid IS NOT NULL AND p_imap_uid >= 0 THEN
    INSERT INTO public.havkar_finance_pec_imap_cursors (
      mailbox_folder, last_uid, last_polled_at, meta
    ) VALUES (
      v_folder,
      p_imap_uid,
      now(),
      jsonb_build_object('live_mailbox_read', false, 'isolated_intake', true)
    )
    ON CONFLICT (mailbox_folder) DO UPDATE
    SET
      last_uid = EXCLUDED.last_uid,
      last_polled_at = now(),
      updated_at = now(),
      meta = EXCLUDED.meta
    WHERE public.havkar_finance_pec_imap_cursors.last_uid < EXCLUDED.last_uid;
  END IF;

  INSERT INTO public.havkar_finance_einvoice_audit_log (
    action, document_id, detail
  ) VALUES (
    'staging_record_isolated_receipt',
    p_document_id,
    jsonb_build_object(
      'receipt_code', v_code,
      'event_id', v_event_id,
      'archive_id', v_archive_id,
      'live_mailbox_read', false
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'event_id', v_event_id,
    'receipt_code', v_code,
    'sdi_status', v_status,
    'accepted', v_code = 'RC',
    'archive_id', v_archive_id,
    'live_mailbox_read', false
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'duplicate_receipt_registration', 'accepted', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.havkar_finance_advance_imap_cursor(
  p_mailbox_folder text,
  p_last_uid bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_folder text := coalesce(nullif(btrim(p_mailbox_folder), ''), 'INBOX');
  v_prev bigint;
BEGIN
  IF p_last_uid IS NULL OR p_last_uid < 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'imap_uid_required', 'live_mailbox_read', false);
  END IF;

  SELECT last_uid INTO v_prev
  FROM public.havkar_finance_pec_imap_cursors
  WHERE mailbox_folder = v_folder;

  IF v_prev IS NOT NULL AND p_last_uid <= v_prev THEN
    RETURN jsonb_build_object(
      'ok', true,
      'advanced', false,
      'last_uid', v_prev,
      'live_mailbox_read', false
    );
  END IF;

  INSERT INTO public.havkar_finance_pec_imap_cursors (
    mailbox_folder, last_uid, last_polled_at, meta
  ) VALUES (
    v_folder,
    p_last_uid,
    now(),
    jsonb_build_object('live_mailbox_read', false)
  )
  ON CONFLICT (mailbox_folder) DO UPDATE
  SET
    last_uid = EXCLUDED.last_uid,
    last_polled_at = now(),
    updated_at = now(),
    meta = EXCLUDED.meta
  WHERE public.havkar_finance_pec_imap_cursors.last_uid < EXCLUDED.last_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'advanced', true,
    'last_uid', p_last_uid,
    'live_mailbox_read', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_finance_map_sdi_status(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.havkar_finance_enqueue_blocked_send(bigint, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.havkar_finance_record_isolated_receipt(bigint, text, text, bigint, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.havkar_finance_advance_imap_cursor(text, bigint) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.havkar_finance_map_sdi_status(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.havkar_finance_enqueue_blocked_send(bigint, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.havkar_finance_record_isolated_receipt(bigint, text, text, bigint, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.havkar_finance_advance_imap_cursor(text, bigint) TO service_role;
