-- HAVKAR Messenger security hardening (sections 11+14).
-- Additive / policy+function only. No DROP TABLE, no DELETE of user rows.
-- Staging-first: call_signals/settings may be absent on Staging — guarded.
-- Goals:
--   1) FORCE RLS on messenger call + rate-bucket tables
--   2) Rate-limit durable call signaling (anti-spam / DoS)
--   3) Cap signal payload size (SDP/ICE flood resistance)
--   4) Keep group calls deferred (1:1 only)
--   5) Drop image/svg+xml from marketplace-media allowlist (XSS surface)

-- ---------------------------------------------------------------------------
-- 1) FORCE RLS (defense in depth; service_role still bypasses)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_call_sessions') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_call_sessions FORCE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.messenger_call_signals') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_call_signals FORCE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.messenger_call_settings') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_call_settings FORCE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.messenger_rate_buckets') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_rate_buckets FORCE ROW LEVEL SECURITY';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2) Extend rate-bucket actions with call_signal (keep existing rows)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_rate_buckets') IS NOT NULL THEN
    ALTER TABLE public.messenger_rate_buckets
      DROP CONSTRAINT IF EXISTS messenger_rate_buckets_action_check;
    ALTER TABLE public.messenger_rate_buckets
      ADD CONSTRAINT messenger_rate_buckets_action_check
      CHECK (
        action = ANY (
          ARRAY[
            'send'::text,
            'report'::text,
            'push_register'::text,
            'push_notify'::text,
            'call_signal'::text
          ]
        )
      );
  END IF;
END $$;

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

  IF p_action IS NULL OR p_action NOT IN (
    'send', 'report', 'push_register', 'push_notify', 'call_signal'
  ) THEN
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
-- 3) Rate-limit + payload cap on durable call signaling (when table exists)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_call_signals') IS NULL THEN
    RAISE NOTICE 'messenger_call_signals absent — skip signal RPC rewrite';
    RETURN;
  END IF;

  EXECUTE $fn$
CREATE OR REPLACE FUNCTION public.havkar_post_messenger_call_signal(
  p_call_id uuid,
  p_to_user_id uuid,
  p_kind text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $body$
DECLARE
  uid uuid := auth.uid();
  kind text := lower(btrim(coalesce(p_kind, '')));
  call_row public.messenger_call_sessions;
  signal_id bigint;
  payload jsonb := coalesce(p_payload, '{}'::jsonb);
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_calls_live_allowed() THEN
    RAISE EXCEPTION 'messenger_calls_blocked' USING ERRCODE = 'P0001';
  END IF;

  -- ICE floods are expected during connect; 300/min is generous for 1:1 mesh.
  IF NOT public.havkar_messenger_rate_allow('call_signal', 300, 60) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  IF octet_length(payload::text) > 32768 THEN
    RAISE EXCEPTION 'signal_payload_too_large' USING ERRCODE = '22023';
  END IF;

  IF kind IS NULL OR kind NOT IN (
    'offer', 'answer', 'ice_candidate', 'hangup', 'reject', 'ringing', 'accepted',
    'ice_restart', 'modality_request', 'modality_accept', 'modality_reject',
    'screen_share_request', 'screen_share_stop'
  ) THEN
    RAISE EXCEPTION 'invalid_signal_kind' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO call_row
  FROM public.messenger_call_sessions s
  WHERE s.id = p_call_id;

  IF call_row.id IS NULL THEN
    RAISE EXCEPTION 'call_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF uid <> call_row.caller_id AND uid <> call_row.callee_id THEN
    RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
  END IF;

  IF p_to_user_id IS NULL OR p_to_user_id = uid THEN
    RAISE EXCEPTION 'invalid_signal_party' USING ERRCODE = '22023';
  END IF;

  IF p_to_user_id <> call_row.caller_id AND p_to_user_id <> call_row.callee_id THEN
    RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(call_row.conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.messenger_call_signals (
    call_id,
    conversation_id,
    from_user_id,
    to_user_id,
    kind,
    payload
  ) VALUES (
    call_row.id,
    call_row.conversation_id,
    uid,
    p_to_user_id,
    kind,
    payload
  )
  RETURNING id INTO signal_id;

  IF kind = 'ringing' THEN
    UPDATE public.messenger_call_sessions
    SET status = 'ringing'
    WHERE id = call_row.id AND status = 'pending';
  ELSIF kind IN ('answer', 'accepted') THEN
    UPDATE public.messenger_call_sessions
    SET status = 'accepted'
    WHERE id = call_row.id AND status IN ('pending', 'ringing');
  ELSIF kind IN ('hangup', 'reject') THEN
    UPDATE public.messenger_call_sessions
    SET status = CASE WHEN kind = 'reject' THEN 'rejected' ELSE 'ended' END,
        ended_at = now()
    WHERE id = call_row.id AND ended_at IS NULL;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', signal_id,
    'call_id', call_row.id,
    'kind', kind
  );
END;
$body$;
$fn$;

  EXECUTE $c$
COMMENT ON FUNCTION public.havkar_post_messenger_call_signal(uuid, uuid, text, jsonb) IS
  'Membership-gated call signaling with call_signal rate limit (300/min) and 32KB payload cap. Group calls stay deferred at session create.';
$c$;
END $$;

-- Reaffirm group calls remain blocked at session create (function body already raises).
COMMENT ON TABLE public.messenger_call_sessions IS
  '1:1 messenger call sessions only. Group calls deferred (group_calls_deferred) until SFU + Owner cost approval. NOT E2EE — DTLS-SRTP on P2P is transport crypto, not end-to-end messaging E2EE.';

-- ---------------------------------------------------------------------------
-- 4) Storage MIME: remove SVG (scriptable) from chat/marketplace media bucket
-- ---------------------------------------------------------------------------
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg','image/png','image/webp','image/gif',
  'video/mp4','video/webm',
  'audio/webm','audio/mpeg','audio/mp4','audio/ogg','audio/wav','audio/x-wav','audio/wave',
  'application/pdf','text/plain',
  'application/octet-stream'
]
WHERE id = 'marketplace-media';
