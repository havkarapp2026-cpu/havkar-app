-- Durable messenger call session fields for Preview call history cards.
-- Additive. Does not enable Production calls. OWNER_AUTHORIZED stays false by default.

CREATE TABLE IF NOT EXISTS public.messenger_call_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  media_live_at timestamptz,
  ended_at timestamptz,
  duration_sec integer NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
  conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  caller_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  modality text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  end_reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT messenger_call_sessions_modality_check
    CHECK (modality IN ('voice', 'video')),
  CONSTRAINT messenger_call_sessions_status_check
    CHECK (status IN ('pending', 'ringing', 'accepted', 'ended', 'rejected', 'failed', 'cancelled', 'missed')),
  CONSTRAINT messenger_call_sessions_parties_distinct
    CHECK (caller_id <> callee_id)
);

ALTER TABLE public.messenger_call_sessions
  ADD COLUMN IF NOT EXISTS answered_at timestamptz,
  ADD COLUMN IF NOT EXISTS media_live_at timestamptz,
  ADD COLUMN IF NOT EXISTS duration_sec integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS end_reason text;

CREATE INDEX IF NOT EXISTS messenger_call_sessions_conversation_idx
  ON public.messenger_call_sessions (conversation_id, created_at DESC);

ALTER TABLE public.messenger_call_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_call_sessions_select_party ON public.messenger_call_sessions;
CREATE POLICY messenger_call_sessions_select_party
  ON public.messenger_call_sessions
  FOR SELECT
  TO authenticated
  USING (
    caller_id = (SELECT auth.uid())
    OR callee_id = (SELECT auth.uid())
  );

REVOKE ALL ON TABLE public.messenger_call_sessions FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.messenger_call_sessions TO authenticated;
GRANT ALL ON TABLE public.messenger_call_sessions TO service_role;

-- Party-safe upsert/end for Preview duration tracking (no service_role required).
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
    INSERT INTO public.messenger_call_sessions (
      id, conversation_id, caller_id, callee_id, modality, status
    ) VALUES (
      p_call_id,
      p_conversation_id,
      uid,
      p_peer_id,
      modality,
      CASE WHEN ev = 'ringing' THEN 'ringing' ELSE 'pending' END
    )
    RETURNING * INTO row;
  END IF;

  IF row.caller_id IS DISTINCT FROM uid AND row.callee_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
  END IF;

  IF ev = 'accepted' THEN
    UPDATE public.messenger_call_sessions
    SET status = 'accepted',
        answered_at = coalesce(answered_at, now())
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev = 'media_live' THEN
    UPDATE public.messenger_call_sessions
    SET media_live_at = coalesce(media_live_at, now()),
        status = CASE WHEN status IN ('pending','ringing') THEN 'accepted' ELSE status END
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN
    UPDATE public.messenger_call_sessions
    SET status = ev,
        ended_at = coalesce(ended_at, now()),
        duration_sec = CASE
          WHEN media_live_at IS NOT NULL THEN dur
          ELSE 0
        END,
        end_reason = ev
    WHERE id = p_call_id
    RETURNING * INTO row;
  END IF;

  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) TO authenticated, service_role;
