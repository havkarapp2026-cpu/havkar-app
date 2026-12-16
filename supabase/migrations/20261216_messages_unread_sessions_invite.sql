-- Messages final Dec 16: coordinated unread totals, active-session listing,
-- reusable app-invite without returning stored raw tokens.
-- No user-history deletes. RLS unchanged.

CREATE OR REPLACE FUNCTION public.havkar_my_unread_totals()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  personal_n integer := 0;
  market_n integer := 0;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN COALESCE(c.inbox_kind, CASE WHEN c.ad_id IS NOT NULL OR c.market_listing_id IS NOT NULL OR c.market_category IS NOT NULL THEN 'market' ELSE 'personal' END) = 'market' THEN u.n ELSE 0 END), 0)::integer,
    COALESCE(SUM(CASE WHEN COALESCE(c.inbox_kind, CASE WHEN c.ad_id IS NOT NULL OR c.market_listing_id IS NOT NULL OR c.market_category IS NOT NULL THEN 'market' ELSE 'personal' END) = 'personal' THEN u.n ELSE 0 END), 0)::integer
  INTO market_n, personal_n
  FROM public.conversations c
  JOIN LATERAL (
    SELECT public.havkar_conversation_unread_count(c.id) AS n
  ) u ON true
  WHERE public.havkar_is_conversation_member(c.id);

  RETURN jsonb_build_object(
    'personal', personal_n,
    'market', market_n,
    'total', personal_n + market_n
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_my_unread_totals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_my_unread_totals() TO authenticated;

COMMENT ON FUNCTION public.havkar_my_unread_totals() IS
  'Messages: unread received-message totals for personal/market/home tile.';

-- Recreate session list with extra classification columns.
DROP FUNCTION IF EXISTS public.havkar_list_my_auth_sessions();

CREATE FUNCTION public.havkar_list_my_auth_sessions()
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  refreshed_at timestamp,
  user_agent text,
  ip text,
  is_current boolean,
  session_kind text,
  last_active_at timestamptz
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
    (sid IS NOT NULL AND s.id = sid) AS is_current,
    CASE
      WHEN coalesce(s.user_agent, '') ~* '(curl|python|httpx|aiohttp|node-fetch|undici|go-http|okhttp|HeadlessChrome|Playwright)'
        THEN 'automated'
      WHEN coalesce(s.user_agent, '') = '' THEN 'unknown'
      ELSE 'browser'
    END AS session_kind,
    COALESCE(s.refreshed_at::timestamptz, s.updated_at, s.created_at) AS last_active_at
  FROM auth.sessions s
  WHERE s.user_id = uid
    AND (s.not_after IS NULL OR s.not_after > now())
    AND (
      (sid IS NOT NULL AND s.id = sid)
      OR COALESCE(s.refreshed_at::timestamptz, s.updated_at, s.created_at) > now() - interval '30 days'
    )
  ORDER BY (sid IS NOT NULL AND s.id = sid) DESC,
           COALESCE(s.refreshed_at::timestamptz, s.updated_at, s.created_at) DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_list_my_auth_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_list_my_auth_sessions() TO authenticated;

COMMENT ON FUNCTION public.havkar_list_my_auth_sessions() IS
  'Messenger: active Auth sessions for the caller. Stale (>30d) hidden unless current. Does not revoke.';

CREATE OR REPLACE FUNCTION public.havkar_get_active_app_invite()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  rec public.messenger_invite_tokens%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO rec
  FROM public.messenger_invite_tokens t
  WHERE t.creator_id = uid
    AND t.purpose = 'app_invite'
    AND t.revoked_at IS NULL
    AND t.expires_at > now()
    AND t.use_count < t.max_uses
  ORDER BY t.created_at DESC
  LIMIT 1;

  IF rec.id IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'active', false);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'active', true,
    'id', rec.id,
    'purpose', rec.purpose,
    'expires_at', rec.expires_at,
    'use_count', rec.use_count,
    'max_uses', rec.max_uses
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_active_app_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_active_app_invite() TO authenticated;

COMMENT ON FUNCTION public.havkar_get_active_app_invite() IS
  'Returns the caller''s latest active app invite metadata without the raw token.';
