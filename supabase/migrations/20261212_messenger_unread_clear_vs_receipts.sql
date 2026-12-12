-- HAVKAR Messenger: clear inbox unread even when peer read-receipts are disabled.
-- Peer-visible messages.read_at / is_read still skipped when read_receipts_enabled=false.
-- Unread for the viewer uses message_receipts.read_at for that recipient.

CREATE OR REPLACE FUNCTION public.havkar_mark_messages_read(
  p_conversation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  inserted_count integer := 0;
  read_count integer := 0;
  aggregate_count integer := 0;
  now_ts timestamptz := now();
  receipts_on boolean := true;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(np.read_receipts_enabled, true)
    INTO receipts_on
  FROM public.messenger_notify_prefs np
  WHERE np.user_id = uid;

  IF NOT FOUND THEN
    receipts_on := true;
  END IF;

  -- Always ensure delivery + per-recipient read_at for THIS user (clears their unread),
  -- even when they opted out of peer-visible read receipts.
  INSERT INTO public.message_receipts (
    message_id,
    conversation_id,
    recipient_id,
    delivered_at
  )
  SELECT
    m.id,
    m.conversation_id,
    uid,
    now_ts
  FROM public.messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
    AND NOT EXISTS (
      SELECT 1 FROM public.message_receipts mr
      WHERE mr.message_id = m.id AND mr.recipient_id = uid
    );

  GET DIAGNOSTICS inserted_count = ROW_COUNT;

  UPDATE public.message_receipts mr
  SET read_at = now_ts
  WHERE mr.conversation_id = p_conversation_id
    AND mr.recipient_id = uid
    AND mr.read_at IS NULL;

  GET DIAGNOSTICS read_count = ROW_COUNT;

  IF receipts_on IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'reason', 'read_receipts_disabled',
      'status', 'skipped',
      'inbox_cleared', true,
      'inserted', inserted_count,
      'read_updated', read_count,
      'aggregated', 0,
      'scope', 'inbox_only'
    );
  END IF;

  -- Peer-visible aggregate only when receipts enabled.
  UPDATE public.messages m
  SET
    delivered_at = coalesce(m.delivered_at, now_ts),
    read_at = coalesce(m.read_at, now_ts),
    is_read = true
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
    AND (m.read_at IS NULL OR m.is_read IS DISTINCT FROM true)
    AND NOT EXISTS (
      SELECT 1
      FROM public.havkar_conversation_recipient_ids(p_conversation_id, m.sender_id) r
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.message_receipts mr
        WHERE mr.message_id = m.id
          AND mr.recipient_id = r.user_id
          AND mr.read_at IS NOT NULL
      )
    );

  GET DIAGNOSTICS aggregate_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'inserted', inserted_count,
    'read_updated', read_count,
    'aggregated', aggregate_count,
    'status', 'read',
    'scope', 'per_recipient'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_mark_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_mark_messages_read(uuid) TO authenticated;

COMMENT ON FUNCTION public.havkar_mark_messages_read(uuid) IS
  'Clears inbox unread via message_receipts for the caller. Peer-visible messages.read_at only when read_receipts_enabled.';

-- Count unread for current user from per-recipient receipts (not aggregate is_read).
CREATE OR REPLACE FUNCTION public.havkar_conversation_unread_count(
  p_conversation_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
  n integer := 0;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RETURN 0;
  END IF;

  SELECT count(*)::integer
    INTO n
  FROM public.messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
    AND NOT EXISTS (
      SELECT 1
      FROM public.message_receipts mr
      WHERE mr.message_id = m.id
        AND mr.recipient_id = uid
        AND mr.read_at IS NOT NULL
    );

  RETURN COALESCE(n, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_conversation_unread_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_conversation_unread_count(uuid) TO authenticated;
