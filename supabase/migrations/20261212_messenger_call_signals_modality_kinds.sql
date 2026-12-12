-- Extend durable call signaling for modality upgrade/downgrade consent + screen share.
-- Additive kind values only. Does not delete user data.

ALTER TABLE public.messenger_call_signals
  DROP CONSTRAINT IF EXISTS messenger_call_signals_kind_check;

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
        'screen_share_stop'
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
AS $$
DECLARE
  uid uuid := auth.uid();
  kind text := lower(btrim(coalesce(p_kind, '')));
  call_row public.messenger_call_sessions;
  signal_id bigint;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_calls_live_allowed() THEN
    RAISE EXCEPTION 'messenger_calls_blocked' USING ERRCODE = 'P0001';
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
    coalesce(p_payload, '{}'::jsonb)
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
$$;

COMMENT ON FUNCTION public.havkar_post_messenger_call_signal(uuid, uuid, text, jsonb) IS
  'Membership-gated durable call signaling including modality consent + screen_share kinds.';
