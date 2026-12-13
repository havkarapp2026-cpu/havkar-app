-- Staging E2EE wire fixes: publish RPC ambiguity + single send RPC overload for PostgREST.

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

DROP FUNCTION IF EXISTS public.havkar_send_chat_message(
  uuid,
  text,
  uuid,
  text,
  text,
  text,
  uuid
);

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
    'send', 'report', 'push_register', 'push_notify', 'call_signal', 'e2ee_publish'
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

ALTER TABLE public.messenger_rate_buckets
  DROP CONSTRAINT IF EXISTS messenger_rate_buckets_action_check;

ALTER TABLE public.messenger_rate_buckets
  ADD CONSTRAINT messenger_rate_buckets_action_check CHECK (
    action = ANY (
      ARRAY[
        'send'::text,
        'report'::text,
        'push_register'::text,
        'push_notify'::text,
        'call_signal'::text,
        'e2ee_publish'::text
      ]
    )
  );