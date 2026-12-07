-- HAVKAR Messenger — honest per-recipient delivery/read receipts (Preview/Staging).
-- message_receipts already exists on staging; wire RPCs so groups use real recipients.
-- Aggregate messages.delivered_at / read_at only when ALL non-sender recipients match.
-- Opening the app alone does not call these RPCs (client gate); RPCs still require membership.

CREATE TABLE IF NOT EXISTS public.message_receipts (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  PRIMARY KEY (message_id, recipient_id)
);

CREATE INDEX IF NOT EXISTS message_receipts_conversation_idx
  ON public.message_receipts (conversation_id, recipient_id);

CREATE INDEX IF NOT EXISTS message_receipts_read_idx
  ON public.message_receipts (conversation_id, read_at);

ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view message receipts" ON public.message_receipts;
CREATE POLICY "Participants can view message receipts"
  ON public.message_receipts
  FOR SELECT
  TO authenticated
  USING (public.havkar_is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Recipients acknowledge their own messages" ON public.message_receipts;
CREATE POLICY "Recipients acknowledge their own messages"
  ON public.message_receipts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    recipient_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS "Recipients record a read receipt" ON public.message_receipts;
CREATE POLICY "Recipients record a read receipt"
  ON public.message_receipts
  FOR UPDATE
  TO authenticated
  USING (
    recipient_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  )
  WITH CHECK (
    recipient_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

REVOKE ALL ON TABLE public.message_receipts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.message_receipts TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_conversation_recipient_ids(
  p_conversation_id uuid,
  p_exclude_user_id uuid DEFAULT NULL
)
RETURNS TABLE (user_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH parts AS (
    SELECT cp.user_id
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND (p_exclude_user_id IS NULL OR cp.user_id IS DISTINCT FROM p_exclude_user_id)
    UNION
    SELECT c.buyer_id
    FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND c.buyer_id IS NOT NULL
      AND (p_exclude_user_id IS NULL OR c.buyer_id IS DISTINCT FROM p_exclude_user_id)
    UNION
    SELECT c.seller_id
    FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND c.seller_id IS NOT NULL
      AND (p_exclude_user_id IS NULL OR c.seller_id IS DISTINCT FROM p_exclude_user_id)
  )
  SELECT DISTINCT parts.user_id
  FROM parts
  WHERE parts.user_id IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.havkar_conversation_recipient_ids(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_conversation_recipient_ids(uuid, uuid) TO authenticated;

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
  updated_count integer := 0;
  aggregate_count integer := 0;
  now_ts timestamptz := now();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  -- Per-recipient device ack (this session's user only).
  INSERT INTO public.message_receipts AS mr (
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
  ON CONFLICT (message_id, recipient_id) DO UPDATE
    SET delivered_at = LEAST(mr.delivered_at, EXCLUDED.delivered_at);

  GET DIAGNOSTICS updated_count = ROW_COUNT;

  -- Aggregate message.delivered_at only when EVERY non-sender recipient has a receipt.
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
    'updated', updated_count,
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
  updated_count integer := 0;
  aggregate_count integer := 0;
  now_ts timestamptz := now();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  -- Ensure delivery row exists, then stamp read_at for THIS recipient only.
  INSERT INTO public.message_receipts AS mr (
    message_id,
    conversation_id,
    recipient_id,
    delivered_at,
    read_at
  )
  SELECT
    m.id,
    m.conversation_id,
    uid,
    now_ts,
    now_ts
  FROM public.messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
  ON CONFLICT (message_id, recipient_id) DO UPDATE
    SET
      delivered_at = LEAST(mr.delivered_at, EXCLUDED.delivered_at),
      read_at = coalesce(mr.read_at, EXCLUDED.read_at);

  GET DIAGNOSTICS updated_count = ROW_COUNT;

  -- Aggregate message.read_at only when EVERY recipient has read_at.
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
    'updated', updated_count,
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
