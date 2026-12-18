-- HAVKAR Messenger: server-side privacy prefs (last seen, photo, read receipts).
-- Replaces localStorage-only privacy toggles with validated DB control.

-- ---------------------------------------------------------------------------
-- 1) Columns on messenger_notify_prefs
-- ---------------------------------------------------------------------------
ALTER TABLE public.messenger_notify_prefs
  ADD COLUMN IF NOT EXISTS last_seen_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS photo_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS read_receipts_enabled boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.messenger_notify_prefs.last_seen_visible IS
  'When false, peers must not show Online / last-seen for this user.';
COMMENT ON COLUMN public.messenger_notify_prefs.photo_visible IS
  'When false, peer-name RPC returns NULL avatar_url.';
COMMENT ON COLUMN public.messenger_notify_prefs.read_receipts_enabled IS
  'When false, havkar_mark_messages_read skips setting read_at for this user.';

-- ---------------------------------------------------------------------------
-- 2) Peer resolve: redact avatar + expose last_seen_visible
--    (DROP required: RETURNS TABLE shape change)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.havkar_resolve_messenger_peer_names(uuid[]);

CREATE FUNCTION public.havkar_resolve_messenger_peer_names(
  p_user_ids uuid[]
)
RETURNS TABLE (
  id uuid,
  full_name text,
  avatar_url text,
  last_seen_visible boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_user_ids IS NULL OR cardinality(p_user_ids) = 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH wanted AS (
    SELECT DISTINCT unnest(p_user_ids) AS peer_id
  ),
  allowed AS (
    SELECT w.peer_id
    FROM wanted w
    WHERE w.peer_id IS NOT NULL
      AND w.peer_id <> uid
      AND EXISTS (
        SELECT 1
        FROM public.conversations c
        WHERE (
            (c.buyer_id = uid AND c.seller_id = w.peer_id)
            OR (c.seller_id = uid AND c.buyer_id = w.peer_id)
            OR EXISTS (
              SELECT 1
              FROM public.conversation_participants me
              JOIN public.conversation_participants peer
                ON peer.conversation_id = me.conversation_id
               AND peer.user_id = w.peer_id
              WHERE me.user_id = uid
            )
          )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks b
        WHERE (b.blocker_id = uid AND b.blocked_id = w.peer_id)
           OR (b.blocker_id = w.peer_id AND b.blocked_id = uid)
      )
  )
  SELECT
    a.peer_id,
    NULLIF(
      btrim(
        coalesce(
          nullif(btrim(coalesce(p.full_name, '')), ''),
          nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
          nullif(btrim(coalesce(u.raw_user_meta_data->>'name', '')), ''),
          nullif(btrim(coalesce(u.raw_user_meta_data->>'username', '')), '')
        )
      ),
      ''
    ) AS full_name,
    CASE
      WHEN COALESCE(np.photo_visible, true) THEN p.avatar_url
      ELSE NULL
    END AS avatar_url,
    COALESCE(np.last_seen_visible, true) AS last_seen_visible
  FROM allowed a
  LEFT JOIN public.profiles p ON p.id = a.peer_id
  LEFT JOIN auth.users u ON u.id = a.peer_id
  LEFT JOIN public.messenger_notify_prefs np ON np.user_id = a.peer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) TO authenticated;

COMMENT ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) IS
  'Public peer names for shared conversations. Never email/phone. Avatar/last-seen respect peer privacy prefs.';

-- ---------------------------------------------------------------------------
-- 3) Mark-read RPC: honor read_receipts_enabled server-side
-- ---------------------------------------------------------------------------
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

  IF receipts_on IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'reason', 'read_receipts_disabled',
      'status', 'skipped'
    );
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

REVOKE ALL ON FUNCTION public.havkar_mark_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_mark_messages_read(uuid) TO authenticated;
