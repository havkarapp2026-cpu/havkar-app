-- HAVKAR: lock down profiles.phone (and full profile row) to the owner only.
-- Staging still had SELECT USING (true); production already owner-only — make both
-- idempotent, FORCE RLS, and strip anon table grants.

-- ---------------------------------------------------------------------------
-- 1) RLS policies: owner-only SELECT / INSERT / UPDATE
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view profiles" ON public.profiles;
CREATE POLICY "Users can view profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- No DELETE policy for authenticated (preserve existing behavior).

-- ---------------------------------------------------------------------------
-- 2) Grants: anon must not touch profiles; authenticated CRUD without TRUNCATE
-- ---------------------------------------------------------------------------
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.profiles FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

-- ---------------------------------------------------------------------------
-- 3) Owner-only phone RPCs (explicit API; never returns another user's phone)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_get_my_profile_phone()
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
  v text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT NULLIF(btrim(p.phone), '') INTO v
  FROM public.profiles p
  WHERE p.id = uid;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.havkar_set_my_profile_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  cleaned text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  cleaned := NULLIF(btrim(COALESCE(p_phone, '')), '');
  IF cleaned IS NOT NULL AND char_length(cleaned) > 40 THEN
    RAISE EXCEPTION 'phone_too_long' USING ERRCODE = '22001';
  END IF;
  INSERT INTO public.profiles (id, phone)
  VALUES (uid, cleaned)
  ON CONFLICT (id) DO UPDATE
    SET phone = EXCLUDED.phone
  WHERE public.profiles.id = uid;
  RETURN cleaned;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_my_profile_phone() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.havkar_set_my_profile_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_my_profile_phone() TO authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_set_my_profile_phone(text) TO authenticated;

COMMENT ON FUNCTION public.havkar_get_my_profile_phone() IS
  'Return caller profiles.phone only. Never another user.';
COMMENT ON FUNCTION public.havkar_set_my_profile_phone(text) IS
  'Set caller profiles.phone only (max 40). Never another user.';

COMMENT ON COLUMN public.profiles.phone IS
  'Owner-private contact phone. Readable/writable only by auth.uid()=id via RLS. Not for peer/messenger display.';
