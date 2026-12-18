-- HAVKAR Messenger — public-name discovery fix (Staging-first)
-- Search must find users who have a public name in profiles OR auth metadata.
-- Never returns email/phone. Does not bypass RLS for messages.

CREATE OR REPLACE FUNCTION public.havkar_search_messenger_users(
  p_query text,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid,
  full_name text,
  avatar_url text,
  city text,
  country text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
  q text := lower(btrim(coalesce(p_query, '')));
  lim integer := GREATEST(1, LEAST(coalesce(p_limit, 20), 40));
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF char_length(q) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH named AS (
    SELECT
      p.id AS peer_id,
      NULLIF(
        btrim(
          coalesce(
            nullif(btrim(coalesce(p.full_name, '')), ''),
            nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
            nullif(btrim(coalesce(u.raw_user_meta_data->>'name', '')), ''),
            nullif(btrim(coalesce(u.raw_user_meta_data->>'username', '')), '')
          )
        ),
        ''
      ) AS public_name,
      p.avatar_url AS avatar,
      p.city AS city_name,
      p.country AS country_name
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.id <> uid
  )
  SELECT
    n.peer_id,
    n.public_name,
    n.avatar,
    n.city_name,
    n.country_name
  FROM named n
  WHERE n.public_name IS NOT NULL
    AND lower(n.public_name) LIKE '%' || q || '%'
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = uid AND b.blocked_id = n.peer_id)
         OR (b.blocker_id = n.peer_id AND b.blocked_id = uid)
    )
  ORDER BY n.public_name ASC
  LIMIT lim;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_search_messenger_users(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_search_messenger_users(text, integer) TO authenticated;

COMMENT ON FUNCTION public.havkar_search_messenger_users(text, integer) IS
  'Personal-inbox user search by public display name (profiles.full_name or auth metadata). Never returns phone/email.';

-- Backfill empty profiles.full_name from auth metadata (public-safe fields only).
UPDATE public.profiles p
SET full_name = src.public_name
FROM (
  SELECT
    u.id,
    NULLIF(
      btrim(
        coalesce(
          nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
          nullif(btrim(coalesce(u.raw_user_meta_data->>'name', '')), ''),
          nullif(btrim(coalesce(u.raw_user_meta_data->>'username', '')), '')
        )
      ),
      ''
    ) AS public_name
  FROM auth.users u
) src
WHERE p.id = src.id
  AND coalesce(btrim(p.full_name), '') = ''
  AND src.public_name IS NOT NULL;

-- Ensure profile rows exist for authenticated users that only have auth metadata names.
INSERT INTO public.profiles (id, full_name)
SELECT
  u.id,
  NULLIF(
    btrim(
      coalesce(
        nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
        nullif(btrim(coalesce(u.raw_user_meta_data->>'name', '')), ''),
        nullif(btrim(coalesce(u.raw_user_meta_data->>'username', '')), '')
      )
    ),
    ''
  )
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id)
  AND NULLIF(
    btrim(
      coalesce(
        nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
        nullif(btrim(coalesce(u.raw_user_meta_data->>'name', '')), ''),
        nullif(btrim(coalesce(u.raw_user_meta_data->>'username', '')), '')
      )
    ),
    ''
  ) IS NOT NULL
ON CONFLICT (id) DO NOTHING;
