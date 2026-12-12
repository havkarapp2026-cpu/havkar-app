-- Preview #371 nine-gaps: chat pin/mute/archive + message pins + conversation.kind
-- Additive + reversible. Apply to Staging first (Production OFF).

-- 1) Chat-level pin / mute / archive on participant row (per-user)
ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS muted_until timestamptz NULL,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS conversation_participants_user_pinned_idx
  ON public.conversation_participants (user_id, pinned_at DESC NULLS LAST)
  WHERE pinned_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS conversation_participants_user_archived_idx
  ON public.conversation_participants (user_id, archived_at DESC NULLS LAST)
  WHERE archived_at IS NOT NULL;

GRANT UPDATE (pinned_at, muted_until, archived_at) ON TABLE public.conversation_participants TO authenticated;

DROP POLICY IF EXISTS conversation_participants_update_self ON public.conversation_participants;
CREATE POLICY conversation_participants_update_self
  ON public.conversation_participants
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.havkar_set_conversation_flags(
  p_conversation_id uuid,
  p_pinned boolean DEFAULT NULL,
  p_muted_minutes integer DEFAULT NULL,
  p_archived boolean DEFAULT NULL
)
RETURNS public.conversation_participants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  row public.conversation_participants;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_conversation_id IS NULL THEN
    RAISE EXCEPTION 'conversation_required' USING ERRCODE = '22023';
  END IF;
  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (p_conversation_id, uid, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  UPDATE public.conversation_participants
  SET
    pinned_at = CASE
      WHEN p_pinned IS TRUE THEN coalesce(pinned_at, now())
      WHEN p_pinned IS FALSE THEN NULL
      ELSE pinned_at
    END,
    muted_until = CASE
      WHEN p_muted_minutes IS NULL THEN muted_until
      WHEN p_muted_minutes <= 0 THEN NULL
      ELSE now() + make_interval(mins => p_muted_minutes)
    END,
    archived_at = CASE
      WHEN p_archived IS TRUE THEN coalesce(archived_at, now())
      WHEN p_archived IS FALSE THEN NULL
      ELSE archived_at
    END
  WHERE conversation_id = p_conversation_id
    AND user_id = uid
  RETURNING * INTO row;

  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_set_conversation_flags(uuid, boolean, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_set_conversation_flags(uuid, boolean, integer, boolean) TO authenticated;

-- 2) Message pins (conversation-scoped, member ACL)
CREATE TABLE IF NOT EXISTS public.messenger_message_pins (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  pinned_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pinned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, message_id)
);

CREATE INDEX IF NOT EXISTS messenger_message_pins_conv_idx
  ON public.messenger_message_pins (conversation_id, pinned_at DESC);

ALTER TABLE public.messenger_message_pins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_message_pins_select_member ON public.messenger_message_pins;
CREATE POLICY messenger_message_pins_select_member
  ON public.messenger_message_pins
  FOR SELECT
  TO authenticated
  USING (public.havkar_is_conversation_member(conversation_id));

DROP POLICY IF EXISTS messenger_message_pins_insert_member ON public.messenger_message_pins;
CREATE POLICY messenger_message_pins_insert_member
  ON public.messenger_message_pins
  FOR INSERT
  TO authenticated
  WITH CHECK (
    pinned_by = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS messenger_message_pins_delete_member ON public.messenger_message_pins;
CREATE POLICY messenger_message_pins_delete_member
  ON public.messenger_message_pins
  FOR DELETE
  TO authenticated
  USING (public.havkar_is_conversation_member(conversation_id));

REVOKE ALL ON TABLE public.messenger_message_pins FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.messenger_message_pins TO authenticated;
GRANT ALL ON TABLE public.messenger_message_pins TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_pin_chat_message(
  p_message_id uuid,
  p_pin boolean DEFAULT true
)
RETURNS public.messenger_message_pins
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  msg public.messages%ROWTYPE;
  row public.messenger_message_pins;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO msg FROM public.messages WHERE id = p_message_id AND deleted_at IS NULL;
  IF msg.id IS NULL THEN
    RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.havkar_is_conversation_member(msg.conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;

  IF coalesce(p_pin, true) THEN
    INSERT INTO public.messenger_message_pins (conversation_id, message_id, pinned_by)
    VALUES (msg.conversation_id, msg.id, uid)
    ON CONFLICT (conversation_id, message_id) DO UPDATE
      SET pinned_by = EXCLUDED.pinned_by,
          pinned_at = now()
    RETURNING * INTO row;
  ELSE
    DELETE FROM public.messenger_message_pins
    WHERE conversation_id = msg.conversation_id
      AND message_id = msg.id
    RETURNING * INTO row;
  END IF;

  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_pin_chat_message(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_pin_chat_message(uuid, boolean) TO authenticated;

-- 3) Conversation kind (dm | group | channel)
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS kind text;

UPDATE public.conversations
SET kind = CASE
  WHEN kind IS NOT NULL THEN kind
  WHEN coalesce(is_group, false) = false THEN 'dm'
  WHEN lower(coalesce(title, '')) LIKE '#%' OR lower(coalesce(title, '')) LIKE '%[channel]%' THEN 'channel'
  ELSE 'group'
END
WHERE kind IS NULL;

ALTER TABLE public.conversations
  ALTER COLUMN kind SET DEFAULT 'dm';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'conversations_kind_check'
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_kind_check
      CHECK (kind IS NULL OR kind IN ('dm', 'group', 'channel'));
  END IF;
END $$;

-- 4) Group/channel leave + role set (owner/admin ACL)
CREATE OR REPLACE FUNCTION public.havkar_leave_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = uid;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_leave_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_leave_conversation(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_set_participant_role(
  p_conversation_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS public.conversation_participants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  my_role text;
  role_norm text := lower(btrim(coalesce(p_role, 'member')));
  row public.conversation_participants;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF role_norm NOT IN ('owner', 'admin', 'member') THEN
    RAISE EXCEPTION 'invalid_role' USING ERRCODE = '22023';
  END IF;
  SELECT role INTO my_role
  FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = uid;
  IF my_role IS NULL OR my_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'role_forbidden' USING ERRCODE = '42501';
  END IF;
  IF role_norm = 'owner' AND my_role <> 'owner' THEN
    RAISE EXCEPTION 'owner_only' USING ERRCODE = '42501';
  END IF;

  UPDATE public.conversation_participants
  SET role = role_norm
  WHERE conversation_id = p_conversation_id AND user_id = p_user_id
  RETURNING * INTO row;

  IF row.user_id IS NULL THEN
    RAISE EXCEPTION 'participant_missing' USING ERRCODE = 'P0002';
  END IF;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_set_participant_role(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_set_participant_role(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_invite_conversation_member(
  p_conversation_id uuid,
  p_user_id uuid,
  p_role text DEFAULT 'member'
)
RETURNS public.conversation_participants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  my_role text;
  role_norm text := lower(btrim(coalesce(p_role, 'member')));
  row public.conversation_participants;
  conv public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO conv FROM public.conversations WHERE id = p_conversation_id;
  IF conv.id IS NULL THEN
    RAISE EXCEPTION 'conversation_missing' USING ERRCODE = 'P0002';
  END IF;
  SELECT role INTO my_role
  FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = uid;
  IF my_role IS NULL OR my_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'invite_forbidden' USING ERRCODE = '42501';
  END IF;
  IF role_norm NOT IN ('admin', 'member') THEN
    role_norm := 'member';
  END IF;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (p_conversation_id, p_user_id, role_norm)
  ON CONFLICT (conversation_id, user_id) DO UPDATE
    SET role = EXCLUDED.role
  RETURNING * INTO row;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_invite_conversation_member(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_invite_conversation_member(uuid, uuid, text) TO authenticated;

-- Channel publish ACL: only owner/admin may send when kind=channel
CREATE OR REPLACE FUNCTION public.havkar_can_publish_in_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  k text;
  r text;
BEGIN
  IF uid IS NULL THEN RETURN false; END IF;
  SELECT kind INTO k FROM public.conversations WHERE id = p_conversation_id;
  IF k IS DISTINCT FROM 'channel' THEN
    RETURN public.havkar_is_conversation_member(p_conversation_id);
  END IF;
  SELECT role INTO r FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = uid;
  RETURN r IN ('owner', 'admin');
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_can_publish_in_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_can_publish_in_conversation(uuid) TO authenticated;

-- 5) Auto-miss ringing sessions past TTL (callee or caller may expire)
CREATE OR REPLACE FUNCTION public.havkar_expire_ringing_call(
  p_call_id uuid,
  p_ttl_sec integer DEFAULT 45
)
RETURNS public.messenger_call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  row public.messenger_call_sessions;
  ttl integer := greatest(15, least(coalesce(p_ttl_sec, 45), 120));
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
  IF row.id IS NULL THEN
    RAISE EXCEPTION 'call_missing' USING ERRCODE = 'P0002';
  END IF;
  IF row.caller_id IS DISTINCT FROM uid AND row.callee_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
  END IF;
  IF row.status IN ('ringing', 'pending')
     AND row.created_at < now() - make_interval(secs => ttl) THEN
    UPDATE public.messenger_call_sessions
    SET status = 'missed',
        ended_at = coalesce(ended_at, now()),
        end_reason = 'missed_ttl',
        duration_sec = 0
    WHERE id = p_call_id
    RETURNING * INTO row;
  END IF;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_expire_ringing_call(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_expire_ringing_call(uuid, integer) TO authenticated;

-- List open ringing for current user (boot catch-up)
CREATE OR REPLACE FUNCTION public.havkar_list_open_ringing_calls(p_limit integer DEFAULT 5)
RETURNS SETOF public.messenger_call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  lim integer := greatest(1, least(coalesce(p_limit, 5), 20));
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT s.*
  FROM public.messenger_call_sessions s
  WHERE (s.callee_id = uid OR s.caller_id = uid)
    AND s.status IN ('ringing', 'pending')
    AND s.created_at > now() - interval '2 minutes'
  ORDER BY s.created_at DESC
  LIMIT lim;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_list_open_ringing_calls(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_list_open_ringing_calls(integer) TO authenticated;

-- 6) Per-user notification prefs (msg/call/group/channel)
CREATE TABLE IF NOT EXISTS public.messenger_notify_prefs (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  messages_enabled boolean NOT NULL DEFAULT true,
  calls_enabled boolean NOT NULL DEFAULT true,
  groups_enabled boolean NOT NULL DEFAULT true,
  channels_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.messenger_notify_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_notify_prefs_self ON public.messenger_notify_prefs;
CREATE POLICY messenger_notify_prefs_self
  ON public.messenger_notify_prefs
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_notify_prefs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messenger_notify_prefs TO authenticated;
GRANT ALL ON TABLE public.messenger_notify_prefs TO service_role;
