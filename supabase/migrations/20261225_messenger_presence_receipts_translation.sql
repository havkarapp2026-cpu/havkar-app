-- HAVKAR Messenger — presence, viewed-read receipts, per-conversation translation prefs.
-- Staging/Preview only until an owner-approved Production release.
-- Does not change finance tables, payments, or message original text.

CREATE TABLE IF NOT EXISTS public.messenger_presence_devices (
  user_id uuid NOT NULL,
  device_id text NOT NULL,
  last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  explicit_offline boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS messenger_presence_devices_heartbeat_idx
  ON public.messenger_presence_devices (user_id, last_heartbeat_at DESC);

ALTER TABLE public.messenger_presence_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own presence devices" ON public.messenger_presence_devices;
CREATE POLICY "Users read own presence devices"
  ON public.messenger_presence_devices
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users write own presence devices" ON public.messenger_presence_devices;
CREATE POLICY "Users write own presence devices"
  ON public.messenger_presence_devices
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users update own presence devices" ON public.messenger_presence_devices;
CREATE POLICY "Users update own presence devices"
  ON public.messenger_presence_devices
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_presence_devices FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messenger_presence_devices TO authenticated;

CREATE TABLE IF NOT EXISTS public.messenger_conversation_prefs (
  user_id uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  write_lang text,
  target_lang text,
  auto_detect_source boolean NOT NULL DEFAULT true,
  use_contact_lang_target boolean NOT NULL DEFAULT false,
  auto_translate boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, conversation_id)
);

ALTER TABLE public.messenger_conversation_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own conversation prefs" ON public.messenger_conversation_prefs;
CREATE POLICY "Users read own conversation prefs"
  ON public.messenger_conversation_prefs
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS "Users write own conversation prefs" ON public.messenger_conversation_prefs;
CREATE POLICY "Users write own conversation prefs"
  ON public.messenger_conversation_prefs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS "Users update own conversation prefs" ON public.messenger_conversation_prefs;
CREATE POLICY "Users update own conversation prefs"
  ON public.messenger_conversation_prefs
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

REVOKE ALL ON TABLE public.messenger_conversation_prefs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messenger_conversation_prefs TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_users_are_blocked(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_blocks b
    WHERE (b.blocker_id = p_a AND b.blocked_id = p_b)
       OR (b.blocker_id = p_b AND b.blocked_id = p_a)
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_users_are_blocked(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_users_are_blocked(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_presence_heartbeat(
  p_device_id text,
  p_offline boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  did text := left(trim(coalesce(p_device_id, '')), 80);
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF did = '' THEN
    RAISE EXCEPTION 'device_id_required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messenger_presence_devices AS d (
    user_id, device_id, last_heartbeat_at, explicit_offline, updated_at
  ) VALUES (
    uid, did, now(), coalesce(p_offline, false), now()
  )
  ON CONFLICT (user_id, device_id) DO UPDATE
    SET last_heartbeat_at = now(),
        explicit_offline = coalesce(p_offline, false),
        updated_at = now();

  RETURN jsonb_build_object('ok', true, 'offline', coalesce(p_offline, false));
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_presence_heartbeat(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_presence_heartbeat(text, boolean) TO authenticated;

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
    AND d.last_heartbeat_at > (now() - interval '32 seconds');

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

CREATE OR REPLACE FUNCTION public.havkar_mark_viewed_messages_read(
  p_conversation_id uuid,
  p_message_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  receipts_on boolean := true;
  now_ts timestamptz := now();
  read_count integer := 0;
  aggregate_count integer := 0;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;
  IF p_message_ids IS NULL OR array_length(p_message_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'read_updated', 0);
  END IF;

  SELECT COALESCE(np.read_receipts_enabled, true)
    INTO receipts_on
  FROM public.messenger_notify_prefs np
  WHERE np.user_id = uid;
  IF NOT FOUND THEN
    receipts_on := true;
  END IF;

  INSERT INTO public.message_receipts (
    message_id, conversation_id, recipient_id, delivered_at
  )
  SELECT m.id, m.conversation_id, uid, now_ts
  FROM public.messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
    AND m.id = ANY (p_message_ids)
  ON CONFLICT (message_id, recipient_id) DO NOTHING;

  UPDATE public.message_receipts mr
  SET read_at = COALESCE(mr.read_at, now_ts)
  WHERE mr.conversation_id = p_conversation_id
    AND mr.recipient_id = uid
    AND mr.message_id = ANY (p_message_ids)
    AND mr.read_at IS NULL;

  GET DIAGNOSTICS read_count = ROW_COUNT;

  IF receipts_on IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'reason', 'read_receipts_disabled',
      'read_updated', read_count
    );
  END IF;

  UPDATE public.messages m
  SET
    delivered_at = coalesce(m.delivered_at, now_ts),
    read_at = coalesce(m.read_at, now_ts),
    is_read = true
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> uid
    AND m.id = ANY (p_message_ids)
    AND (m.read_at IS NULL OR m.is_read IS DISTINCT FROM true)
    AND NOT EXISTS (
      SELECT 1
      FROM public.havkar_conversation_recipient_ids(p_conversation_id, m.sender_id) r
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.message_receipts mr
        WHERE mr.message_id = m.id
          AND mr.recipient_id = r.user_id
          AND mr.read_at IS NOT NULL
      )
    );

  GET DIAGNOSTICS aggregate_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'read_updated', read_count,
    'aggregated', aggregate_count,
    'status', 'read',
    'scope', 'viewed_ids'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_mark_viewed_messages_read(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_mark_viewed_messages_read(uuid, uuid[]) TO authenticated;

COMMENT ON FUNCTION public.havkar_presence_heartbeat(text, boolean) IS
  'Caller may update only their own device heartbeat. Cannot forge another user presence.';
COMMENT ON FUNCTION public.havkar_get_peer_presence(uuid) IS
  'Returns peer online/last seen only for conversation parties, honoring privacy and blocks.';
COMMENT ON FUNCTION public.havkar_mark_viewed_messages_read(uuid, uuid[]) IS
  'Marks only caller-viewed message ids as read. Online or app-open alone does not mark read.';
