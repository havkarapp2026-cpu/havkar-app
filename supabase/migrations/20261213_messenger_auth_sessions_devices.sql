-- Additive: list/revoke own Auth sessions (connected devices) for Messenger privacy UI.
-- Scoped to auth.uid() only. No DROP TABLE / no mass user-data delete.

CREATE OR REPLACE FUNCTION public.havkar_list_my_auth_sessions()
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  refreshed_at timestamp,
  user_agent text,
  ip text,
  is_current boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, public
AS $$
DECLARE
  uid uuid := auth.uid();
  sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.created_at,
    s.updated_at,
    s.refreshed_at,
    coalesce(s.user_agent, '')::text,
    CASE WHEN s.ip IS NULL THEN '' ELSE host(s.ip)::text END,
    (sid IS NOT NULL AND s.id = sid) AS is_current
  FROM auth.sessions s
  WHERE s.user_id = uid
    AND (s.not_after IS NULL OR s.not_after > now())
  ORDER BY (sid IS NOT NULL AND s.id = sid) DESC,
           coalesce(s.refreshed_at, s.updated_at, s.created_at) DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_list_my_auth_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_list_my_auth_sessions() TO authenticated;

COMMENT ON FUNCTION public.havkar_list_my_auth_sessions() IS
  'Messenger: list the caller''s Auth sessions (connected devices).';

CREATE OR REPLACE FUNCTION public.havkar_revoke_my_auth_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, public
AS $$
DECLARE
  uid uuid := auth.uid();
  sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  deleted int := 0;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'session_id_required';
  END IF;
  IF sid IS NOT NULL AND p_session_id = sid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'cannot_revoke_current');
  END IF;

  DELETE FROM auth.sessions s
  WHERE s.id = p_session_id
    AND s.user_id = uid;

  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN jsonb_build_object('ok', deleted > 0, 'deleted', deleted);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_revoke_my_auth_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_revoke_my_auth_session(uuid) TO authenticated;

COMMENT ON FUNCTION public.havkar_revoke_my_auth_session(uuid) IS
  'Messenger: revoke one of the caller''s other Auth sessions.';

CREATE OR REPLACE FUNCTION public.havkar_revoke_my_other_auth_sessions()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, public
AS $$
DECLARE
  uid uuid := auth.uid();
  sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  deleted int := 0;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  DELETE FROM auth.sessions s
  WHERE s.user_id = uid
    AND (sid IS NULL OR s.id <> sid);

  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'deleted', deleted);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_revoke_my_other_auth_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_revoke_my_other_auth_sessions() TO authenticated;

COMMENT ON FUNCTION public.havkar_revoke_my_other_auth_sessions() IS
  'Messenger: revoke all Auth sessions except the current one.';
