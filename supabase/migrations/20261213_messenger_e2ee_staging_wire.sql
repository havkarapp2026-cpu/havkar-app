-- Staging-only E2EE wire (public e2ee_public stays OFF).
-- Additive: device public-key bundles + optional ciphertext on send when e2ee_staging_wire=true.

INSERT INTO public.messenger_feature_flags (flag_key, enabled, notes)
VALUES (
  'e2ee_staging_wire',
  false,
  'When true (Staging ops only): clients may store E2EE ciphertext v1. Production must keep false until Owner audit.'
)
ON CONFLICT (flag_key) DO UPDATE
SET notes = EXCLUDED.notes, updated_at = now();

CREATE TABLE IF NOT EXISTS public.messenger_e2ee_device_bundles (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  device_id smallint NOT NULL DEFAULT 1,
  registration_id integer NOT NULL,
  identity_key_b64 text NOT NULL,
  signed_pre_key jsonb NOT NULL,
  one_time_pre_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_id)
);

ALTER TABLE public.messenger_e2ee_device_bundles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_e2ee_device_bundles FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.messenger_e2ee_device_bundles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_e2ee_device_bundles TO authenticated;
GRANT ALL ON TABLE public.messenger_e2ee_device_bundles TO service_role;

DROP POLICY IF EXISTS messenger_e2ee_bundles_own_rw ON public.messenger_e2ee_device_bundles;
CREATE POLICY messenger_e2ee_bundles_own_rw
  ON public.messenger_e2ee_device_bundles
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.havkar_e2ee_publish_device_bundle(p_bundle jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  wire boolean := false;
  v_device_id smallint := coalesce((p_bundle->>'device_id')::smallint, 1);
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(enabled, false) INTO wire
  FROM public.messenger_feature_flags WHERE flag_key = 'e2ee_staging_wire';
  IF NOT wire THEN
    RAISE EXCEPTION 'e2ee_staging_wire_off' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.havkar_messenger_rate_allow('e2ee_publish', 30, 60) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  IF p_bundle IS NULL OR coalesce(p_bundle->>'identity_key_b64', '') = '' THEN
    RAISE EXCEPTION 'invalid_bundle' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.messenger_e2ee_device_bundles (
    user_id, device_id, registration_id, identity_key_b64, signed_pre_key, one_time_pre_keys
  ) VALUES (
    uid,
    v_device_id,
    coalesce((p_bundle->>'registration_id')::integer, 1),
    p_bundle->>'identity_key_b64',
    coalesce(p_bundle->'signed_pre_key', '{}'::jsonb),
    coalesce(p_bundle->'one_time_pre_keys', '[]'::jsonb)
  )
  ON CONFLICT (user_id, device_id) DO UPDATE SET
    registration_id = EXCLUDED.registration_id,
    identity_key_b64 = EXCLUDED.identity_key_b64,
    signed_pre_key = EXCLUDED.signed_pre_key,
    one_time_pre_keys = EXCLUDED.one_time_pre_keys,
    updated_at = now();
  RETURN jsonb_build_object('ok', true, 'user_id', uid, 'device_id', v_device_id);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_e2ee_publish_device_bundle(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_e2ee_publish_device_bundle(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_e2ee_fetch_peer_bundles(p_peer_user_id uuid)
RETURNS SETOF public.messenger_e2ee_device_bundles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  wire boolean := false;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(enabled, false) INTO wire
  FROM public.messenger_feature_flags WHERE flag_key = 'e2ee_staging_wire';
  IF NOT wire THEN
    RAISE EXCEPTION 'e2ee_staging_wire_off' USING ERRCODE = 'P0001';
  END IF;
  IF p_peer_user_id IS NULL THEN
    RAISE EXCEPTION 'peer_required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp_self
    JOIN public.conversation_participants cp_peer
      ON cp_peer.conversation_id = cp_self.conversation_id
    WHERE cp_self.user_id = uid AND cp_peer.user_id = p_peer_user_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE (c.buyer_id = uid AND c.seller_id = p_peer_user_id)
       OR (c.seller_id = uid AND c.buyer_id = p_peer_user_id)
  ) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT b.*
  FROM public.messenger_e2ee_device_bundles b
  WHERE b.user_id = p_peer_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_e2ee_fetch_peer_bundles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_e2ee_fetch_peer_bundles(uuid) TO authenticated;

-- Extend send RPC (defaults preserve legacy plaintext path).
CREATE OR REPLACE FUNCTION public.havkar_send_chat_message(
  p_conversation_id uuid,
  p_message_text text,
  p_client_message_id uuid DEFAULT NULL::uuid,
  p_translated_text text DEFAULT NULL::text,
  p_translation_target_lang text DEFAULT NULL::text,
  p_translation_source_lang text DEFAULT NULL::text,
  p_reply_to_message_id uuid DEFAULT NULL::uuid,
  p_e2ee_v smallint DEFAULT NULL::smallint,
  p_ciphertext text DEFAULT NULL::text,
  p_e2ee_envelope jsonb DEFAULT NULL::jsonb
)
RETURNS messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  conv public.conversations%ROWTYPE;
  existing public.messages%ROWTYPE;
  inserted public.messages%ROWTYPE;
  preview text;
  original_text text := trim(coalesce(p_message_text, ''));
  translated text := nullif(trim(coalesce(p_translated_text, '')), '');
  target_lang text := nullif(trim(coalesce(p_translation_target_lang, '')), '');
  source_lang text := nullif(trim(coalesce(p_translation_source_lang, '')), '');
  peer uuid;
  reply_id uuid := p_reply_to_message_id;
  peer_preview boolean;
  gate jsonb;
  e2ee_wire boolean := false;
  use_e2ee boolean := coalesce(p_e2ee_v, 0) > 0;
  stored_cipher text := nullif(trim(coalesce(p_ciphertext, '')), '');
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_rate_allow('send', 60, 60) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  IF use_e2ee THEN
    SELECT COALESCE(enabled, false) INTO e2ee_wire
    FROM public.messenger_feature_flags WHERE flag_key = 'e2ee_staging_wire';
    IF NOT e2ee_wire THEN
      RAISE EXCEPTION 'e2ee_staging_wire_off' USING ERRCODE = 'P0001';
    END IF;
    IF stored_cipher IS NULL OR length(stored_cipher) < 8 THEN
      RAISE EXCEPTION 'e2ee_ciphertext_required' USING ERRCODE = '22023';
    END IF;
    original_text := coalesce(nullif(original_text, ''), '[havkar-e2ee:v1]');
    IF char_length(original_text) > 128 THEN
      original_text := '[havkar-e2ee:v1]';
    END IF;
    translated := NULL;
    target_lang := NULL;
    source_lang := NULL;
  ELSE
    IF original_text IS NULL OR length(original_text) = 0 THEN
      RAISE EXCEPTION 'empty_message' USING ERRCODE = '22023';
    END IF;
    IF char_length(original_text) > 4000 THEN
      RAISE EXCEPTION 'message_too_long' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF translated IS NOT NULL AND char_length(translated) > 4000 THEN
    RAISE EXCEPTION 'translated_message_too_long' USING ERRCODE = '22023';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO conv
  FROM public.conversations c
  WHERE c.id = p_conversation_id;

  IF conv.id IS NULL THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(conv.inbox_kind, '') = 'market'
     AND NOT use_e2ee
     AND NOT public.havkar_market_message_is_system_exempt(original_text) THEN
    gate := public.havkar_market_contact_allows_action(p_conversation_id, uid);
    IF coalesce((gate->>'allowed')::boolean, false) IS NOT TRUE
       AND uid = conv.buyer_id THEN
      RAISE EXCEPTION 'market_contact_limit' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF reply_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.messages rm
      WHERE rm.id = reply_id
        AND rm.conversation_id = p_conversation_id
        AND rm.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'invalid_reply_target' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT conv.buyer_id AS other_id
      UNION
      SELECT conv.seller_id
      UNION
      SELECT p.user_id
      FROM public.conversation_participants p
      WHERE p.conversation_id = p_conversation_id
    ) parties
    JOIN public.user_blocks b
      ON (
        (b.blocker_id = uid AND b.blocked_id = parties.other_id)
        OR (b.blocker_id = parties.other_id AND b.blocked_id = uid)
      )
    WHERE parties.other_id IS NOT NULL
      AND parties.other_id <> uid
  ) THEN
    RAISE EXCEPTION 'blocked_by_user' USING ERRCODE = '42501';
  END IF;

  IF p_client_message_id IS NOT NULL THEN
    SELECT * INTO existing
    FROM public.messages m
    WHERE m.sender_id = uid
      AND m.client_message_id = p_client_message_id;

    IF existing.id IS NOT NULL THEN
      RETURN existing;
    END IF;
  END IF;

  INSERT INTO public.messages (
    conversation_id,
    sender_id,
    message_text,
    translated_text,
    translation_target_lang,
    translation_source_lang,
    is_read,
    client_message_id,
    reply_to_message_id,
    e2ee_v,
    ciphertext,
    e2ee_envelope
  ) VALUES (
    p_conversation_id,
    uid,
    original_text,
    translated,
    CASE WHEN translated IS NULL THEN NULL ELSE target_lang END,
    CASE WHEN translated IS NULL THEN NULL ELSE source_lang END,
    false,
    p_client_message_id,
    reply_id,
    CASE WHEN use_e2ee THEN p_e2ee_v ELSE NULL END,
    CASE WHEN use_e2ee THEN stored_cipher ELSE NULL END,
    CASE WHEN use_e2ee THEN p_e2ee_envelope ELSE NULL END
  )
  RETURNING * INTO inserted;

  UPDATE public.conversations
  SET updated_at = now()
  WHERE id = p_conversation_id;

  FOR peer IN
    SELECT DISTINCT other_id
    FROM (
      SELECT conv.buyer_id AS other_id
      UNION
      SELECT conv.seller_id
      UNION
      SELECT p.user_id
      FROM public.conversation_participants p
      WHERE p.conversation_id = p_conversation_id
    ) parties
    WHERE other_id IS NOT NULL
      AND other_id <> uid
  LOOP
    peer_preview := true;
    BEGIN
      SELECT COALESCE(np.preview_enabled, true) INTO peer_preview
      FROM public.messenger_notify_prefs np
      WHERE np.user_id = peer;
    EXCEPTION WHEN OTHERS THEN
      peer_preview := true;
    END;

    IF peer_preview IS FALSE OR use_e2ee THEN
      preview := CASE WHEN use_e2ee THEN 'Encrypted message' ELSE 'New HAVKAR message' END;
    ELSE
      preview := left(original_text, 140);
    END IF;

    BEGIN
      INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        is_read,
        action_url,
        reference_id,
        metadata
      ) VALUES (
        peer,
        'chat_message',
        'New HAVKAR message',
        preview,
        false,
        '/chat.html?conversation_id=' || p_conversation_id::text,
        inserted.id::text,
        jsonb_build_object(
          'conversation_id', p_conversation_id,
          'message_id', inserted.id,
          'sender_id', uid,
          'has_translation', translated IS NOT NULL,
          'reply_to_message_id', reply_id,
          'preview_hidden', peer_preview IS FALSE,
          'e2ee_v', CASE WHEN use_e2ee THEN p_e2ee_v ELSE NULL END
        )
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'havkar_send_chat_message notification skipped: %', SQLERRM;
    END;
  END LOOP;

  RETURN inserted;
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_send_chat_message(uuid, text, uuid, text, text, text, uuid, smallint, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_send_chat_message(uuid, text, uuid, text, text, text, uuid, smallint, text, jsonb) TO authenticated;