-- Compat with enforce_message_receipt trigger:
-- INSERT forces read_at NULL; UPDATE cannot change delivered_at.
-- Read path = ensure delivery INSERT, then separate read_at UPDATE, then aggregate.

CREATE OR REPLACE FUNCTION public.havkar_mark_messages_delivered(
  p_conversation_id uuid,
  p_message_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  inserted_count integer := 0;
  aggregate_count integer := 0;
  now_ts timestamptz := now();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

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
    AND (
      p_message_ids IS NULL
      OR m.id = ANY (p_message_ids)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.message_receipts mr
      WHERE mr.message_id = m.id AND mr.recipient_id = uid
    );

  GET DIAGNOSTICS inserted_count = ROW_COUNT;

  UPDATE public.messages m
  SET delivered_at = coalesce(m.delivered_at, now_ts)
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
    AND m.delivered_at IS NULL
    AND (
      p_message_ids IS NULL
      OR m.id = ANY (p_message_ids)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.havkar_conversation_recipient_ids(p_conversation_id, m.sender_id) r
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.message_receipts mr
        WHERE mr.message_id = m.id
          AND mr.recipient_id = r.user_id
          AND mr.delivered_at IS NOT NULL
      )
    );

  GET DIAGNOSTICS aggregate_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'inserted', inserted_count,
    'aggregated', aggregate_count,
    'status', 'delivered',
    'scope', 'per_recipient'
  );
END;
$$;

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
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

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

REVOKE ALL ON FUNCTION public.havkar_mark_messages_delivered(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.havkar_mark_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_mark_messages_delivered(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_mark_messages_read(uuid) TO authenticated;
