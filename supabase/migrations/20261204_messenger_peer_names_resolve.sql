-- HAVKAR Messenger — resolve peer public names for conversation list/header.
-- Profiles SELECT is owner-only; this SECURITY DEFINER RPC returns public
-- display names only for users who share a conversation with the caller.
-- Never returns email/phone.

CREATE OR REPLACE FUNCTION public.havkar_resolve_messenger_peer_names(
  p_user_ids uuid[]
)
RETURNS TABLE (
  id uuid,
  full_name text,
  avatar_url text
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
    p.avatar_url
  FROM allowed a
  LEFT JOIN public.profiles p ON p.id = a.peer_id
  LEFT JOIN auth.users u ON u.id = a.peer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) TO authenticated;

COMMENT ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) IS
  'Return public display names for conversation peers only. Never email/phone.';
