-- Production small-mesh group calls (≤4). Rollback: set group_mesh_enabled=false.
-- Does NOT enable e2ee_public.

INSERT INTO public.messenger_feature_flags (flag_key, enabled, notes)
VALUES (
  'group_mesh_enabled',
  true,
  'Full-mesh group voice/video cap 4. Rollback: SET enabled=false. $0 extra. Not E2EE.'
)
ON CONFLICT (flag_key) DO UPDATE
SET notes = EXCLUDED.notes, updated_at = now();

-- Keep e2ee_public OFF if the row exists.
UPDATE public.messenger_feature_flags
SET enabled = false
WHERE flag_key = 'e2ee_public';

CREATE OR REPLACE FUNCTION public.havkar_group_mesh_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT enabled FROM public.messenger_feature_flags WHERE flag_key = 'group_mesh_enabled'),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_group_mesh_enabled() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_group_mesh_enabled() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.havkar_create_messenger_call_session(
  p_conversation_id uuid,
  p_callee_id uuid,
  p_modality text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  modality text := lower(btrim(coalesce(p_modality, '')));
  is_group boolean;
  member_count integer := 0;
  call_row public.messenger_call_sessions;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_calls_live_allowed() THEN
    RAISE EXCEPTION 'messenger_calls_blocked' USING ERRCODE = 'P0001';
  END IF;

  IF modality IS NULL OR modality NOT IN ('voice', 'video') THEN
    RAISE EXCEPTION 'invalid_modality' USING ERRCODE = '22023';
  END IF;

  IF p_callee_id IS NULL OR p_callee_id = uid THEN
    RAISE EXCEPTION 'invalid_callee' USING ERRCODE = '22023';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.conversation_participants p
    WHERE p.conversation_id = p_conversation_id
      AND p.user_id = p_callee_id
  ) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  SELECT c.is_group INTO is_group
  FROM public.conversations c
  WHERE c.id = p_conversation_id;

  IF is_group IS TRUE THEN
    IF NOT public.havkar_group_mesh_enabled() THEN
      RAISE EXCEPTION 'group_calls_deferred' USING ERRCODE = 'P0001';
    END IF;
    SELECT COUNT(*)::integer INTO member_count
    FROM public.conversation_participants p
    WHERE p.conversation_id = p_conversation_id;
    IF member_count > 4 THEN
      RAISE EXCEPTION 'group_calls_capacity_exceeded' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_blocks b
    WHERE (b.blocker_id = uid AND b.blocked_id = p_callee_id)
       OR (b.blocker_id = p_callee_id AND b.blocked_id = uid)
  ) THEN
    RAISE EXCEPTION 'blocked_by_user' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.messenger_call_sessions (
    conversation_id,
    caller_id,
    callee_id,
    modality,
    status,
    metadata
  ) VALUES (
    p_conversation_id,
    uid,
    p_callee_id,
    modality,
    'pending',
    jsonb_build_object(
      'source', 'havkar_create_messenger_call_session',
      'mesh', (is_group IS TRUE),
      'member_count', member_count
    )
  )
  RETURNING * INTO call_row;

  RETURN jsonb_build_object(
    'ok', true,
    'id', call_row.id,
    'status', call_row.status,
    'modality', call_row.modality,
    'conversation_id', call_row.conversation_id,
    'caller_id', call_row.caller_id,
    'callee_id', call_row.callee_id,
    'mesh', (is_group IS TRUE),
    'member_count', member_count
  );
END;
$function$;

DO $$
BEGIN
  IF to_regclass('public.messenger_call_signals') IS NULL THEN
    RAISE NOTICE 'messenger_call_signals absent — skip kind check';
    RETURN;
  END IF;
  ALTER TABLE public.messenger_call_signals
    DROP CONSTRAINT IF EXISTS messenger_call_signals_kind_check;
END $$;

ALTER TABLE public.messenger_call_signals
  ADD CONSTRAINT messenger_call_signals_kind_check
  CHECK (
    kind = ANY (
      ARRAY[
        'offer',
        'answer',
        'ice_candidate',
        'hangup',
        'reject',
        'ringing',
        'accepted',
        'ice_restart',
        'modality_request',
        'modality_accept',
        'modality_reject',
        'screen_share_request',
        'screen_share_stop',
        'mesh_offer',
        'mesh_answer',
        'mesh_ice',
        'mesh_leave'
      ]::text[]
    )
  );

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
AS $function$
DECLARE
  uid uuid := auth.uid();
  kind text := lower(btrim(coalesce(p_kind, '')));
  call_row public.messenger_call_sessions;
  signal_id bigint;
  payload jsonb := coalesce(p_payload, '{}'::jsonb);
  is_group boolean := false;
  mesh_ok boolean := false;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_calls_live_allowed() THEN
    RAISE EXCEPTION 'messenger_calls_blocked' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.havkar_messenger_rate_allow('call_signal', 300, 60) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  IF octet_length(payload::text) > 32768 THEN
    RAISE EXCEPTION 'signal_payload_too_large' USING ERRCODE = '22023';
  END IF;

  IF kind IS NULL OR kind NOT IN (
    'offer', 'answer', 'ice_candidate', 'hangup', 'reject', 'ringing', 'accepted',
    'ice_restart', 'modality_request', 'modality_accept', 'modality_reject',
    'screen_share_request', 'screen_share_stop',
    'mesh_offer', 'mesh_answer', 'mesh_ice', 'mesh_leave'
  ) THEN
    RAISE EXCEPTION 'invalid_signal_kind' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO call_row
  FROM public.messenger_call_sessions s
  WHERE s.id = p_call_id;

  IF call_row.id IS NULL THEN
    RAISE EXCEPTION 'call_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(c.is_group, false) INTO is_group
  FROM public.conversations c
  WHERE c.id = call_row.conversation_id;

  mesh_ok := is_group IS TRUE AND public.havkar_group_mesh_enabled();

  IF mesh_ok THEN
    IF NOT public.havkar_is_conversation_member(call_row.conversation_id) THEN
      RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.conversation_participants p
      WHERE p.conversation_id = call_row.conversation_id
        AND p.user_id = p_to_user_id
    ) THEN
      RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF uid <> call_row.caller_id AND uid <> call_row.callee_id THEN
      RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
    END IF;
    IF p_to_user_id <> call_row.caller_id AND p_to_user_id <> call_row.callee_id THEN
      RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
    END IF;
    IF NOT public.havkar_is_conversation_member(call_row.conversation_id) THEN
      RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_to_user_id IS NULL OR p_to_user_id = uid THEN
    RAISE EXCEPTION 'invalid_signal_party' USING ERRCODE = '22023';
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
  ELSIF kind IN ('hangup', 'reject', 'mesh_leave') THEN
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
$function$;

COMMENT ON TABLE public.messenger_call_sessions IS
  '1:1 plus optional small-mesh group sessions (cap 4) when group_mesh_enabled. Rollback that flag. NOT messaging E2EE.';
