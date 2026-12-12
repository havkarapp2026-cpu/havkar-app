-- Workstream H: story media viewer read, invite redeem, GIF MIME for social bucket.
-- Staging first. No secrets. Idempotent where possible.

-- Allow GIF in messenger-social (user-uploaded animated images; no paid API).
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm'
],
    file_size_limit = 15728640
WHERE id = 'messenger-social';

-- Chat media: SVG stickers (open pack / user upload) without paid GIF APIs.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg','image/png','image/webp','image/gif','image/svg+xml',
  'video/mp4','video/webm',
  'audio/webm','audio/mpeg','audio/mp4','audio/ogg','audio/wav','audio/x-wav','audio/wave',
  'application/pdf','text/plain',
  'application/octet-stream'
]
WHERE id = 'marketplace-media';

-- Viewers of an active story may read its media object (signed URL still required client-side).
DROP POLICY IF EXISTS messenger_social_storage_active_story_read ON storage.objects;
CREATE POLICY messenger_social_storage_active_story_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'messenger-social'
    AND EXISTS (
      SELECT 1
      FROM public.messenger_stories s
      WHERE s.media_path = name
        AND s.deleted_at IS NULL
        AND s.expires_at > now()
        AND NOT (auth.uid() = ANY (s.hide_user_ids))
    )
  );

-- Redeem invite / QR token (hash match only; raw token never stored).
CREATE OR REPLACE FUNCTION public.havkar_redeem_invite_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  uid uuid := auth.uid();
  raw text := lower(btrim(coalesce(p_token, '')));
  th text;
  tok public.messenger_invite_tokens%ROWTYPE;
  conv public.conversations%ROWTYPE;
  peer_name text;
  action_done text := 'none';
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('redeem_invite', 30, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF raw !~ '^[a-f0-9]{32,128}$' THEN
    RAISE EXCEPTION 'invalid_token' USING ERRCODE = '22023';
  END IF;

  th := encode(digest(raw, 'sha256'), 'hex');

  SELECT * INTO tok
  FROM public.messenger_invite_tokens t
  WHERE t.token_hash = th
  FOR UPDATE;

  IF tok.id IS NULL THEN
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF tok.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'invite_revoked' USING ERRCODE = '22023';
  END IF;
  IF tok.expires_at <= now() THEN
    RAISE EXCEPTION 'invite_expired' USING ERRCODE = '22023';
  END IF;
  IF tok.use_count >= tok.max_uses THEN
    RAISE EXCEPTION 'invite_exhausted' USING ERRCODE = '22023';
  END IF;
  IF tok.creator_id = uid THEN
    RETURN jsonb_build_object(
      'ok', true,
      'self', true,
      'purpose', tok.purpose,
      'conversation_id', tok.conversation_id,
      'creator_id', tok.creator_id
    );
  END IF;

  IF tok.purpose IN ('group_invite', 'community_invite') THEN
    IF tok.conversation_id IS NULL THEN
      RAISE EXCEPTION 'invite_missing_conversation' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.conversation_participants (conversation_id, user_id, role)
    VALUES (tok.conversation_id, uid, 'member')
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
    action_done := 'joined_conversation';
    conv := NULL;
    SELECT * INTO conv FROM public.conversations WHERE id = tok.conversation_id;
  ELSIF tok.purpose IN ('app_invite', 'qr') THEN
    conv := public.havkar_get_or_create_personal_dm(tok.creator_id);
    INSERT INTO public.conversation_participants (conversation_id, user_id, role)
    VALUES (conv.id, uid, 'member')
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
    INSERT INTO public.conversation_participants (conversation_id, user_id, role)
    VALUES (conv.id, tok.creator_id, 'member')
    ON CONFLICT (conversation_id, user_id) DO NOTHING;

    SELECT coalesce(nullif(btrim(pr.full_name), ''), 'HAVKAR user')
      INTO peer_name
    FROM public.profiles pr
    WHERE pr.id = tok.creator_id;

    IF NOT EXISTS (
      SELECT 1 FROM public.messenger_contacts mc
      WHERE mc.owner_id = uid AND mc.contact_user_id = tok.creator_id
    ) THEN
      INSERT INTO public.messenger_contacts (
        owner_id, contact_user_id, display_name, is_havkar, source
      ) VALUES (
        uid,
        tok.creator_id,
        coalesce(peer_name, 'HAVKAR user'),
        true,
        CASE WHEN tok.purpose = 'qr' THEN 'qr' ELSE 'invite' END
      );
    END IF;
    action_done := CASE WHEN tok.purpose = 'qr' THEN 'contact_qr' ELSE 'dm_created' END;
  ELSE
    RAISE EXCEPTION 'invalid_purpose' USING ERRCODE = '22023';
  END IF;

  UPDATE public.messenger_invite_tokens
  SET use_count = use_count + 1
  WHERE id = tok.id;

  RETURN jsonb_build_object(
    'ok', true,
    'action', action_done,
    'purpose', tok.purpose,
    'creator_id', tok.creator_id,
    'conversation_id', coalesce(conv.id, tok.conversation_id),
    'token_id', tok.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_redeem_invite_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_redeem_invite_token(text) TO authenticated;

COMMENT ON FUNCTION public.havkar_redeem_invite_token(text) IS
  'Redeem invite/QR token by SHA-256 hash. Creates DM+contact for app_invite/qr; joins group for group_invite.';
