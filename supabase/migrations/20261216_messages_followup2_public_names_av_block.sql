-- Messages follow-up 2:
-- 1) Peer names come only from public profiles.full_name (never auth metadata, email, or phone).
-- 2) Chat-path storage rejects audio/video MIME and extensions. Marketplace/story paths stay unchanged.
-- 3) New chat messages cannot carry audio/video media payloads. Historical rows are not deleted.
-- Apply on Staging now. Production only with the Owner-approved final release.

CREATE OR REPLACE FUNCTION public.havkar_resolve_messenger_peer_names(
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
    NULLIF(btrim(coalesce(p.full_name, '')), '') AS full_name,
    CASE
      WHEN COALESCE(np.photo_visible, true) THEN p.avatar_url
      ELSE NULL
    END AS avatar_url,
    COALESCE(np.last_seen_visible, true) AS last_seen_visible
  FROM allowed a
  LEFT JOIN public.profiles p ON p.id = a.peer_id
  LEFT JOIN public.messenger_notify_prefs np ON np.user_id = a.peer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) TO authenticated;

COMMENT ON FUNCTION public.havkar_resolve_messenger_peer_names(uuid[]) IS
  'Public peer names from profiles.full_name only. Never email, phone, or auth metadata.';

CREATE OR REPLACE FUNCTION public.havkar_search_messenger_users(
  p_query text,
  p_limit integer DEFAULT 20
)
RETURNS TABLE(id uuid, full_name text, avatar_url text, city text, country text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  q text := lower(btrim(coalesce(p_query, '')));
  lim integer := GREATEST(1, LEAST(coalesce(p_limit, 20), 40));
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF char_length(q) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    NULLIF(btrim(coalesce(p.full_name, '')), '') AS full_name,
    p.avatar_url,
    p.city,
    p.country
  FROM public.profiles p
  WHERE p.id <> uid
    AND NULLIF(btrim(coalesce(p.full_name, '')), '') IS NOT NULL
    AND lower(p.full_name) LIKE '%' || q || '%'
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = uid AND b.blocked_id = p.id)
         OR (b.blocker_id = p.id AND b.blocked_id = uid)
    )
  ORDER BY p.full_name ASC
  LIMIT lim;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_search_messenger_users(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_search_messenger_users(text, integer) TO authenticated;

DROP POLICY IF EXISTS marketplace_media_insert_own ON storage.objects;
CREATE POLICY marketplace_media_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'marketplace-media'
    AND (SELECT auth.uid()) IS NOT NULL
    AND name LIKE ((SELECT auth.uid())::text || '/%')
    AND POSITION('..' IN name) = 0
    AND (
      NOT (
        cardinality(storage.foldername(name)) >= 2
        AND (storage.foldername(name))[2] = 'chat'
      )
      OR (
        cardinality(storage.foldername(name)) >= 3
        AND (storage.foldername(name))[2] = 'chat'
        AND (storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.havkar_is_conversation_member(((storage.foldername(name))[3])::uuid)
        AND lower(storage.extension(name)) = ANY (ARRAY['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf'])
        AND lower(coalesce(metadata->>'mimetype', '')) NOT LIKE 'audio/%'
        AND lower(coalesce(metadata->>'mimetype', '')) NOT LIKE 'video/%'
        AND (
          lower(coalesce(metadata->>'mimetype', '')) = ''
          OR lower(metadata->>'mimetype') = ANY (ARRAY[
            'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'
          ])
        )
      )
    )
  );

CREATE OR REPLACE FUNCTION public.havkar_messages_block_chat_av()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  payload text;
  obj jsonb;
  kind text;
  mime text;
  path text;
  fname text;
BEGIN
  IF NEW.message_text IS NULL OR NEW.message_text NOT LIKE '[havkar-media]%' THEN
    RETURN NEW;
  END IF;

  payload := substr(NEW.message_text, length('[havkar-media]') + 1);
  BEGIN
    obj := payload::jsonb;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'chat_media_invalid' USING ERRCODE = '22023';
  END;

  kind := lower(coalesce(obj->>'kind', ''));
  mime := lower(coalesce(obj->>'mime', ''));
  path := lower(coalesce(obj->>'path', ''));
  fname := lower(coalesce(obj->>'name', ''));

  IF kind IN ('audio', 'video')
     OR mime LIKE 'audio/%'
     OR mime LIKE 'video/%'
     OR path ~ '\.(mp4|webm|mov|mkv|mp3|m4a|wav|ogg|aac|oga)(\?|$)'
     OR fname ~ '\.(mp4|webm|mov|mkv|mp3|m4a|wav|ogg|aac|oga)$'
  THEN
    RAISE EXCEPTION 'chat_audio_video_blocked' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_block_chat_av ON public.messages;
CREATE TRIGGER trg_messages_block_chat_av
  BEFORE INSERT OR UPDATE OF message_text ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.havkar_messages_block_chat_av();

REVOKE ALL ON FUNCTION public.havkar_messages_block_chat_av() FROM PUBLIC, anon, authenticated;
