-- HAVKAR Messenger Workstream E: security / notify hardening (non-destructive).
-- Additive only: no DROP TABLE, no DELETE of user message rows, no bucket wipe.
-- Goals: tighter grants, preview privacy, rate limits, owner ops aggregates,
-- GDPR erasure request hook, honest E2EE documentation comment.

-- ---------------------------------------------------------------------------
-- 1) Notification preview preference (peer privacy)
-- ---------------------------------------------------------------------------
ALTER TABLE public.messenger_notify_prefs
  ADD COLUMN IF NOT EXISTS preview_enabled boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.messenger_notify_prefs.preview_enabled IS
  'When false, push/in-app notify body must be generic (no private message text).';

-- ---------------------------------------------------------------------------
-- 2) Rate-limit buckets (spam / scrape resistance)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messenger_rate_buckets (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  action text NOT NULL,
  window_start timestamptz NOT NULL,
  hit_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, action, window_start),
  CONSTRAINT messenger_rate_buckets_action_check
    CHECK (action = ANY (ARRAY['send'::text, 'report'::text, 'push_register'::text, 'push_notify'::text])),
  CONSTRAINT messenger_rate_buckets_hits_check CHECK (hit_count >= 0)
);

ALTER TABLE public.messenger_rate_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.messenger_rate_buckets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.messenger_rate_buckets TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_messenger_rate_allow(
  p_action text,
  p_limit integer,
  p_window_seconds integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  win timestamptz;
  hits integer;
  lim integer := GREATEST(COALESCE(p_limit, 1), 1);
  secs integer := GREATEST(COALESCE(p_window_seconds, 60), 1);
BEGIN
  IF uid IS NULL THEN
    RETURN false;
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('send', 'report', 'push_register', 'push_notify') THEN
    RAISE EXCEPTION 'invalid_rate_action' USING ERRCODE = '22023';
  END IF;

  win := to_timestamp(floor(extract(epoch FROM now()) / secs) * secs);

  INSERT INTO public.messenger_rate_buckets (user_id, action, window_start, hit_count)
  VALUES (uid, p_action, win, 1)
  ON CONFLICT (user_id, action, window_start)
  DO UPDATE SET hit_count = public.messenger_rate_buckets.hit_count + 1
  RETURNING hit_count INTO hits;

  RETURN hits <= lim;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_rate_allow(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_rate_allow(text, integer, integer)
  TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Push dedupe (message_id / call_id) — prevents duplicate tray spam
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messenger_push_dedupe (
  dedupe_key text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.messenger_push_dedupe ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.messenger_push_dedupe FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.messenger_push_dedupe TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_messenger_push_dedupe_claim(
  p_dedupe_key text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_dedupe_key IS NULL OR length(btrim(p_dedupe_key)) < 8 THEN
    RETURN false;
  END IF;
  BEGIN
    INSERT INTO public.messenger_push_dedupe (dedupe_key) VALUES (left(btrim(p_dedupe_key), 200));
    RETURN true;
  EXCEPTION WHEN unique_violation THEN
    RETURN false;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_push_dedupe_claim(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_push_dedupe_claim(text)
  TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4) Tighten destructive grants (RLS still applies; remove TRUNCATE/DELETE where unused)
-- ---------------------------------------------------------------------------
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messages FROM authenticated;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.conversations FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.conversation_participants FROM authenticated;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.havkar_push_device_tokens FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.messenger_abuse_reports FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.messenger_call_sessions FROM authenticated;

DO $$
BEGIN
  IF to_regclass('public.messenger_call_signals') IS NOT NULL THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_call_signals FROM authenticated';
    EXECUTE 'GRANT SELECT ON TABLE public.messenger_call_signals TO authenticated';
  END IF;
END $$;

GRANT SELECT ON TABLE public.messenger_abuse_reports TO authenticated;
GRANT SELECT ON TABLE public.messenger_call_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.havkar_push_device_tokens TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.conversation_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messages TO authenticated;

-- Force RLS evaluation even for table owners (defense in depth; service_role still bypasses).
ALTER TABLE public.messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.havkar_push_device_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_abuse_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_notify_prefs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.message_receipts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_message_pins FORCE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks FORCE ROW LEVEL SECURITY;

COMMENT ON TABLE public.messages IS
  'Messenger plaintext messages at rest (TLS in transit + RLS). NOT end-to-end encrypted. Do not claim E2EE without an audited protocol.';

-- ---------------------------------------------------------------------------
-- 5) Rate-limit send + privacy-aware in-app notification preview
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_send_chat_message(
  p_conversation_id uuid,
  p_message_text text,
  p_client_message_id uuid DEFAULT NULL::uuid,
  p_translated_text text DEFAULT NULL::text,
  p_translation_target_lang text DEFAULT NULL::text,
  p_translation_source_lang text DEFAULT NULL::text,
  p_reply_to_message_id uuid DEFAULT NULL::uuid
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
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_rate_allow('send', 60, 60) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  IF original_text IS NULL OR length(original_text) = 0 THEN
    RAISE EXCEPTION 'empty_message' USING ERRCODE = '22023';
  END IF;

  IF char_length(original_text) > 4000 THEN
    RAISE EXCEPTION 'message_too_long' USING ERRCODE = '22023';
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
    reply_to_message_id
  ) VALUES (
    p_conversation_id,
    uid,
    original_text,
    translated,
    CASE WHEN translated IS NULL THEN NULL ELSE target_lang END,
    CASE WHEN translated IS NULL THEN NULL ELSE source_lang END,
    false,
    p_client_message_id,
    reply_id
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

    IF peer_preview IS FALSE THEN
      preview := 'New HAVKAR message';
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
          'preview_hidden', peer_preview IS FALSE
        )
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'havkar_send_chat_message notification skipped: %', SQLERRM;
    END;
  END LOOP;

  RETURN inserted;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6) Rate-limit abuse reports
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_report_messenger_conversation(
  p_conversation_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  cleaned text := left(btrim(coalesce(p_reason, '')), 2000);
  report_id bigint;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_rate_allow('report', 10, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  IF cleaned IS NULL OR length(cleaned) = 0 THEN
    RAISE EXCEPTION 'empty_reason' USING ERRCODE = '22023';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.messenger_abuse_reports (
    reporter_id,
    conversation_id,
    reason,
    metadata
  ) VALUES (
    uid,
    p_conversation_id,
    cleaned,
    jsonb_build_object('source', 'chat.html')
  )
  RETURNING id INTO report_id;

  RETURN jsonb_build_object('ok', true, 'id', report_id, 'status', 'open');
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_report_messenger_conversation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_report_messenger_conversation(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7) GDPR: messenger erasure REQUEST only (does not auto-delete money/legal rows)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_request_messenger_erasure(
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  req_id bigint;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_rate_allow('report', 5, 86400) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  -- Existing CHECK: request_type IN (deletion, export); status = requested.
  INSERT INTO public.privacy_requests (user_id, request_type, status)
  VALUES (uid, 'deletion', 'requested')
  RETURNING id INTO req_id;

  -- Revoke push endpoints for this account immediately (safe, non-message).
  UPDATE public.havkar_push_device_tokens
  SET revoked_at = now()
  WHERE user_id = uid
    AND revoked_at IS NULL;

  RETURN jsonb_build_object(
    'ok', true,
    'privacy_request_id', req_id,
    'request_type', 'deletion',
    'scope', 'messenger_plus_account_review',
    'note', 'Request stored as privacy deletion. Messages are not auto-deleted; authorized review required. Push tokens revoked.',
    'user_note', left(btrim(coalesce(p_note, '')), 500)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_request_messenger_erasure(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_request_messenger_erasure(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8) Owner ops snapshot — aggregates only, no message bodies / no media URLs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_messenger_owner_ops_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  owner_id uuid := '9b34b0bb-271a-49ee-aeb7-a9d28be06a06'::uuid;
  result jsonb;
BEGIN
  IF uid IS NULL OR uid <> owner_id THEN
    RAISE EXCEPTION 'owner_only' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'ok', true,
    'privacy', 'aggregates_only_no_message_bodies',
    'messages_total', (SELECT COUNT(*)::int FROM public.messages),
    'messages_deleted_soft', (SELECT COUNT(*)::int FROM public.messages WHERE deleted_at IS NOT NULL),
    'conversations_total', (SELECT COUNT(*)::int FROM public.conversations),
    'push_tokens_active', (SELECT COUNT(*)::int FROM public.havkar_push_device_tokens WHERE revoked_at IS NULL),
    'push_tokens_revoked', (SELECT COUNT(*)::int FROM public.havkar_push_device_tokens WHERE revoked_at IS NOT NULL),
    'abuse_open', (SELECT COUNT(*)::int FROM public.messenger_abuse_reports WHERE status = 'open'),
    'rate_hits_last_hour', (
      SELECT COALESCE(SUM(hit_count), 0)::int
      FROM public.messenger_rate_buckets
      WHERE window_start > now() - interval '1 hour'
    ),
    'push_dedupe_last_hour', (
      SELECT COUNT(*)::int
      FROM public.messenger_push_dedupe
      WHERE created_at > now() - interval '1 hour'
    ),
    'e2ee_status', 'not_implemented_plaintext_at_rest_tls_plus_rls',
    'generated_at', now()
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_owner_ops_snapshot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_owner_ops_snapshot() TO authenticated;
