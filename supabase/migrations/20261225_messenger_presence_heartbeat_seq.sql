-- Staging/Preview only. Ignore an older online heartbeat that finishes
-- after a newer offline heartbeat from the same device.
-- Production is not migrated by this change.

ALTER TABLE public.messenger_presence_devices
  ADD COLUMN IF NOT EXISTS heartbeat_seq bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.havkar_presence_heartbeat(
  p_device_id text,
  p_offline boolean DEFAULT false,
  p_seq bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  did text := left(trim(coalesce(p_device_id, '')), 80);
  seq bigint := coalesce(p_seq, 0);
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF did = '' THEN
    RAISE EXCEPTION 'device_id_required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messenger_presence_devices AS d (
    user_id, device_id, last_heartbeat_at, explicit_offline, updated_at, heartbeat_seq
  ) VALUES (
    uid, did, now(), coalesce(p_offline, false), now(), seq
  )
  ON CONFLICT (user_id, device_id) DO UPDATE
    SET last_heartbeat_at = now(),
        explicit_offline = coalesce(p_offline, false),
        updated_at = now(),
        heartbeat_seq = excluded.heartbeat_seq
    WHERE d.heartbeat_seq <= excluded.heartbeat_seq
       OR p_seq IS NULL;

  RETURN jsonb_build_object('ok', true, 'offline', coalesce(p_offline, false));
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_presence_heartbeat(text, boolean, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_presence_heartbeat(text, boolean, bigint) TO authenticated;

-- Keep the previous two-argument signature for older clients, still auth-bound.
CREATE OR REPLACE FUNCTION public.havkar_presence_heartbeat(
  p_device_id text,
  p_offline boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.havkar_presence_heartbeat(p_device_id, p_offline, NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_presence_heartbeat(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_presence_heartbeat(text, boolean) TO authenticated;
