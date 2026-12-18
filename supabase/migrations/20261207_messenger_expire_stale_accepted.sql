-- tip-o: expire stuck accepted sessions (both parties crash / kill after accept).
-- Recurring-safe: only touches non-terminal accepted older than 3 minutes without ended_at.
-- Preview/Staging hygiene; does not enable Production calls.

CREATE OR REPLACE FUNCTION public.havkar_expire_stale_accepted_calls(
  p_max_age_seconds integer DEFAULT 180,
  p_limit integer DEFAULT 50
)
RETURNS SETOF public.messenger_call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  max_age integer := greatest(60, least(coalesce(p_max_age_seconds, 180), 3600));
  lim integer := greatest(1, least(coalesce(p_limit, 50), 200));
BEGIN
  RETURN QUERY
  UPDATE public.messenger_call_sessions s
  SET
    status = CASE
      WHEN s.media_live_at IS NOT NULL THEN 'ended'
      ELSE 'failed'
    END,
    ended_at = coalesce(s.ended_at, now()),
    duration_sec = CASE
      WHEN s.media_live_at IS NOT NULL THEN
        greatest(
          coalesce(s.duration_sec, 0),
          greatest(0, floor(extract(epoch from (now() - s.media_live_at)))::integer)
        )
      ELSE 0
    END,
    end_reason = CASE
      WHEN s.media_live_at IS NOT NULL THEN 'ended'
      ELSE 'failed'
    END
  WHERE s.id IN (
    SELECT id
    FROM public.messenger_call_sessions
    WHERE status = 'accepted'
      AND ended_at IS NULL
      AND created_at < now() - make_interval(secs => max_age)
    ORDER BY created_at ASC
    LIMIT lim
  )
  RETURNING s.*;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_expire_stale_accepted_calls(integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_expire_stale_accepted_calls(integer, integer)
  TO service_role;

COMMENT ON FUNCTION public.havkar_expire_stale_accepted_calls(integer, integer) IS
  'tip-o: close stuck accepted messenger_call_sessions older than max age; service_role only';
