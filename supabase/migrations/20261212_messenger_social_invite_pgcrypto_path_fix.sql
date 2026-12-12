-- Fix pgcrypto resolution for invite tokens + phone hashing (search_path includes extensions).
CREATE OR REPLACE FUNCTION public.havkar_create_invite_token(
  p_purpose text DEFAULT 'app_invite',
  p_conversation_id uuid DEFAULT NULL,
  p_max_uses integer DEFAULT 50,
  p_ttl_hours integer DEFAULT 720
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  uid uuid := auth.uid();
  raw text := encode(gen_random_bytes(24), 'hex');
  th text := encode(digest(raw, 'sha256'), 'hex');
  purpose text := lower(btrim(coalesce(p_purpose, 'app_invite')));
  ttl integer := greatest(1, least(coalesce(p_ttl_hours, 720), 24 * 90));
  uses integer := greatest(1, least(coalesce(p_max_uses, 50), 500));
  row_id uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('create_invite', 20, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF purpose NOT IN ('app_invite', 'group_invite', 'community_invite', 'qr') THEN
    RAISE EXCEPTION 'invalid_purpose' USING ERRCODE = '22023';
  END IF;
  IF purpose IN ('group_invite', 'community_invite') THEN
    IF p_conversation_id IS NULL OR NOT public.havkar_is_conversation_member(p_conversation_id) THEN
      RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = p_conversation_id
        AND cp.user_id = uid
        AND cp.role IN ('owner', 'admin')
    ) THEN
      RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.messenger_invite_tokens (
    creator_id, token_hash, purpose, conversation_id, max_uses, expires_at
  ) VALUES (
    uid, th, purpose, p_conversation_id, uses, now() + make_interval(hours => ttl)
  ) RETURNING id INTO row_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', row_id,
    'token', raw,
    'purpose', purpose,
    'expires_at', now() + make_interval(hours => ttl)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.havkar_set_my_verified_phone(p_e164 text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  uid uuid := auth.uid();
  cleaned text := regexp_replace(btrim(coalesce(p_e164, '')), '[^0-9+]', '', 'g');
  hash_hex text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('set_phone', 5, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF cleaned !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'invalid_e164' USING ERRCODE = '22023';
  END IF;
  hash_hex := encode(digest(cleaned, 'sha256'), 'hex');
  INSERT INTO public.messenger_user_phones (user_id, e164, e164_hash, verified_at, updated_at)
  VALUES (uid, cleaned, hash_hex, now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET e164 = EXCLUDED.e164,
        e164_hash = EXCLUDED.e164_hash,
        verified_at = now(),
        updated_at = now();
  RETURN jsonb_build_object('ok', true, 'e164', cleaned);
END;
$$;
