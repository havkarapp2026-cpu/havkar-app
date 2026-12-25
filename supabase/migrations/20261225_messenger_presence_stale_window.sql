-- Staging/Preview only. Shorten peer online window so a missed heartbeat
-- cannot keep a disconnected user looking online for 32 seconds.
-- Production is not migrated by this change.

CREATE OR REPLACE FUNCTION public.havkar_get_peer_presence(p_peer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  visible boolean := true;
  latest timestamptz;
  online boolean := false;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_peer_id IS NULL OR p_peer_id = uid THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_peer');
  END IF;

  IF public.havkar_users_are_blocked(uid, p_peer_id) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'hidden', true,
      'online', false,
      'last_seen_at', NULL,
      'reason', 'blocked'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.conversation_participants a
    JOIN public.conversation_participants b
      ON a.conversation_id = b.conversation_id
    WHERE a.user_id = uid
      AND b.user_id = p_peer_id
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.conversations c
    WHERE (c.buyer_id = uid AND c.seller_id = p_peer_id)
       OR (c.seller_id = uid AND c.buyer_id = p_peer_id)
  ) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(np.last_seen_visible, true)
    INTO visible
  FROM public.messenger_notify_prefs np
  WHERE np.user_id = p_peer_id;
  IF NOT FOUND THEN
    visible := true;
  END IF;

  SELECT max(d.last_heartbeat_at)
    INTO latest
  FROM public.messenger_presence_devices d
  WHERE d.user_id = p_peer_id
    AND d.explicit_offline IS NOT TRUE
    AND d.last_heartbeat_at > (now() - interval '10 seconds');

  online := latest IS NOT NULL;

  IF visible IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'ok', true,
      'hidden', true,
      'online', false,
      'last_seen_at', NULL
    );
  END IF;

  IF online THEN
    RETURN jsonb_build_object(
      'ok', true,
      'hidden', false,
      'online', true,
      'last_seen_at', latest
    );
  END IF;

  SELECT max(d.last_heartbeat_at)
    INTO latest
  FROM public.messenger_presence_devices d
  WHERE d.user_id = p_peer_id;

  RETURN jsonb_build_object(
    'ok', true,
    'hidden', false,
    'online', false,
    'last_seen_at', latest
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_peer_presence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_peer_presence(uuid) TO authenticated;
