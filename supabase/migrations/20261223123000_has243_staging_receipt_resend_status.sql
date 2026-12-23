-- HAS-243 Staging follow-up: after NS, close the open send so a corrected resend can be queued.
-- Staging only. Do not apply to Production without Owner approval.
-- Does not arm tax/SdI gates and does not send mail.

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

REVOKE ALL ON FUNCTION public.havkar_finance_record_isolated_receipt(bigint, text, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_finance_record_isolated_receipt(bigint, text, text, bigint, text) TO service_role;
