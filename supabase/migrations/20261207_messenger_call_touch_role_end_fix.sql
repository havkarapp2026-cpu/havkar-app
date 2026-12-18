-- tip-m: fix call_touch INSERT role when callee accepts/rejects before caller row,
-- and allow closing stuck "accepted" sessions that never received an end event.
-- Additive. Preview-safe. Does not enable Production calls.

CREATE OR REPLACE FUNCTION public.havkar_messenger_call_touch(
  p_call_id uuid,
  p_conversation_id uuid,
  p_peer_id uuid,
  p_modality text,
  p_event text,
  p_duration_sec integer DEFAULT 0
)
RETURNS public.messenger_call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  modality text := lower(btrim(coalesce(p_modality, 'voice')));
  ev text := lower(btrim(coalesce(p_event, '')));
  row public.messenger_call_sessions;
  dur integer := greatest(0, coalesce(p_duration_sec, 0));
  insert_caller uuid;
  insert_callee uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_call_id IS NULL OR p_conversation_id IS NULL OR p_peer_id IS NULL THEN
    RAISE EXCEPTION 'call_params_required' USING ERRCODE = '22023';
  END IF;
  IF modality NOT IN ('voice', 'video') THEN
    modality := 'voice';
  END IF;

  SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
  IF row.id IS NULL THEN
    -- Callee-first events must not swap caller/callee identities.
    IF ev IN ('accepted', 'rejected', 'missed') THEN
      insert_caller := p_peer_id;
      insert_callee := uid;
    ELSE
      insert_caller := uid;
      insert_callee := p_peer_id;
    END IF;

    INSERT INTO public.messenger_call_sessions (
      id, conversation_id, caller_id, callee_id, modality, status
    ) VALUES (
      p_call_id,
      p_conversation_id,
      insert_caller,
      insert_callee,
      modality,
      CASE
        WHEN ev = 'ringing' THEN 'ringing'
        WHEN ev = 'accepted' THEN 'accepted'
        WHEN ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN ev
        ELSE 'pending'
      END
    )
    RETURNING * INTO row;

    IF ev = 'accepted' THEN
      UPDATE public.messenger_call_sessions
      SET answered_at = coalesce(answered_at, now())
      WHERE id = p_call_id
      RETURNING * INTO row;
    ELSIF ev = 'media_live' THEN
      UPDATE public.messenger_call_sessions
      SET media_live_at = coalesce(media_live_at, now()),
          status = CASE WHEN status IN ('pending','ringing') THEN 'accepted' ELSE status END,
          answered_at = coalesce(answered_at, now())
      WHERE id = p_call_id
      RETURNING * INTO row;
    ELSIF ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN
      UPDATE public.messenger_call_sessions
      SET ended_at = coalesce(ended_at, now()),
          duration_sec = CASE WHEN media_live_at IS NOT NULL THEN dur ELSE 0 END,
          end_reason = ev
      WHERE id = p_call_id
      RETURNING * INTO row;
    END IF;

    RETURN row;
  END IF;

  IF row.caller_id IS DISTINCT FROM uid AND row.callee_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
  END IF;

  IF ev = 'ringing' THEN
    UPDATE public.messenger_call_sessions
    SET status = CASE
          WHEN status IN ('pending') THEN 'ringing'
          ELSE status
        END
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev = 'accepted' THEN
    UPDATE public.messenger_call_sessions
    SET status = CASE
          WHEN status IN ('pending','ringing','accepted') THEN 'accepted'
          ELSE status
        END,
        answered_at = coalesce(answered_at, now())
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev = 'media_live' THEN
    UPDATE public.messenger_call_sessions
    SET media_live_at = coalesce(media_live_at, now()),
        status = CASE WHEN status IN ('pending','ringing') THEN 'accepted' ELSE status END,
        answered_at = coalesce(answered_at, now())
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN
    UPDATE public.messenger_call_sessions
    SET status = ev,
        ended_at = coalesce(ended_at, now()),
        duration_sec = CASE
          WHEN media_live_at IS NOT NULL THEN greatest(dur, coalesce(duration_sec, 0))
          ELSE 0
        END,
        end_reason = ev
    WHERE id = p_call_id
      AND status NOT IN ('ended', 'rejected', 'failed', 'cancelled', 'missed')
    RETURNING * INTO row;
    IF row.id IS NULL THEN
      SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
    END IF;
  END IF;

  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) TO authenticated, service_role;

-- One-time hygiene: close stuck mid-call rows older than 2 minutes (Preview).
UPDATE public.messenger_call_sessions
SET status = CASE
      WHEN media_live_at IS NOT NULL THEN 'ended'
      ELSE 'cancelled'
    END,
    ended_at = coalesce(ended_at, now()),
    duration_sec = CASE
      WHEN media_live_at IS NOT NULL THEN greatest(coalesce(duration_sec, 0), 1)
      ELSE 0
    END,
    end_reason = coalesce(nullif(end_reason, ''), 'stuck_accepted_cleanup')
WHERE status = 'accepted'
  AND ended_at IS NULL
  AND created_at < now() - interval '2 minutes';
