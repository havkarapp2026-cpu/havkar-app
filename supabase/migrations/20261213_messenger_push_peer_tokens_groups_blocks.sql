-- HAVKAR Messenger: peer push tokens for groups/channels + block/mute filters.
-- Non-destructive data: DROP FUNCTION only to widen OUT columns (adds user_id).
-- Backup counts Staging 20261213T123846Z:
--   havkar_push_device_tokens=12, user_blocks=0, conversation_participants=15,
--   messenger_push_dedupe=5, messenger_stories=10, conversations_groupish=6

DROP FUNCTION IF EXISTS public.havkar_list_peer_push_tokens(uuid);

CREATE OR REPLACE FUNCTION public.havkar_list_peer_push_tokens(
  p_conversation_id uuid
)
RETURNS TABLE (
  id bigint,
  platform text,
  endpoint text,
  p256dh text,
  auth_secret text,
  fcm_token text,
  user_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  is_member boolean := false;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_conversation_id IS NULL THEN
    RAISE EXCEPTION 'conversation_required' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND (
        c.buyer_id = uid
        OR c.seller_id = uid
        OR EXISTS (
          SELECT 1
          FROM public.conversation_participants cp
          WHERE cp.conversation_id = c.id
            AND cp.user_id = uid
        )
      )
  )
  INTO is_member;

  IF NOT is_member THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH peers AS (
    SELECT DISTINCT other_id
    FROM (
      SELECT c.buyer_id AS other_id
      FROM public.conversations c
      WHERE c.id = p_conversation_id
      UNION
      SELECT c.seller_id
      FROM public.conversations c
      WHERE c.id = p_conversation_id
      UNION
      SELECT cp.user_id
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = p_conversation_id
    ) parties
    WHERE other_id IS NOT NULL
      AND other_id <> uid
      AND NOT EXISTS (
        SELECT 1
        FROM public.user_blocks b
        WHERE (b.blocker_id = uid AND b.blocked_id = other_id)
           OR (b.blocker_id = other_id AND b.blocked_id = uid)
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.conversation_participants mute
        WHERE mute.conversation_id = p_conversation_id
          AND mute.user_id = other_id
          AND mute.muted_until IS NOT NULL
          AND mute.muted_until > now()
      )
  )
  SELECT
    t.id,
    t.platform,
    t.endpoint,
    t.p256dh,
    t.auth_secret,
    t.fcm_token,
    t.user_id
  FROM public.havkar_push_device_tokens t
  JOIN peers p ON p.other_id = t.user_id
  WHERE t.revoked_at IS NULL
  ORDER BY t.last_seen_at DESC NULLS LAST
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_list_peer_push_tokens(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_list_peer_push_tokens(uuid) TO authenticated;

COMMENT ON FUNCTION public.havkar_list_peer_push_tokens(uuid) IS
  'Active push tokens for conversation peers excluding caller, blocked users either direction, and peers with muted_until in the future. Supports DM + group/channel participants.';
