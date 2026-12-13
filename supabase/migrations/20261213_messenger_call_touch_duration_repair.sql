-- Repair call duration when a second hangup arrives after status is already terminal.
-- Additive function replace only. No DELETE of user rows / no DROP TABLE.

CREATE OR REPLACE FUNCTION public.havkar_messenger_call_touch(
  p_call_id uuid,
  p_conversation_id uuid,
  p_peer_id uuid,
  p_modality text,
  p_event text,
  p_duration_sec integer DEFAULT 0
)
RETURNS messenger_call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  modality text := lower(btrim(coalesce(p_modality, 'voice')));
  ev text := lower(btrim(coalesce(p_event, '')));
  row public.messenger_call_sessions;
  dur integer := greatest(0, coalesce(p_duration_sec, 0));
  insert_caller uuid;
  insert_callee uuid;
  gate jsonb;
  derived integer := 0;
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

  IF ev IN ('ringing', 'pending', '') OR ev IS NULL THEN
    gate := public.havkar_market_contact_allows_action(p_conversation_id, uid);
    IF coalesce(gate->>'error', '') = 'market_contact_limit'
       OR (
         coalesce((gate->>'ok')::boolean, false)
         AND coalesce((gate->>'allowed')::boolean, true) IS NOT TRUE
         AND coalesce(gate->>'role', '') = 'customer'
       ) THEN
      RAISE EXCEPTION 'market_contact_limit' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
  IF row.id IS NULL THEN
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
        end_reason = coalesce(nullif(end_reason, ''), ev)
    WHERE id = p_call_id
      AND status NOT IN ('ended', 'rejected', 'failed', 'cancelled', 'missed')
    RETURNING * INTO row;

    -- Second hangup / late duration: repair duration_sec without reopening the call.
    IF row.id IS NULL THEN
      SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
      IF row.media_live_at IS NOT NULL THEN
        derived := greatest(
          0,
          floor(extract(epoch from (coalesce(row.ended_at, now()) - row.media_live_at)))::integer
        );
        UPDATE public.messenger_call_sessions
        SET duration_sec = greatest(coalesce(duration_sec, 0), dur, derived),
            ended_at = coalesce(ended_at, now()),
            end_reason = coalesce(nullif(end_reason, ''), ev)
        WHERE id = p_call_id
        RETURNING * INTO row;
      END IF;
    END IF;
  END IF;

  RETURN row;
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) TO authenticated, service_role;
