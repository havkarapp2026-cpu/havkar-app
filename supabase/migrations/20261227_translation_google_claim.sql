-- Cross-instance claim so two translation workers cannot both call Google
-- for the same cache miss. Apply to STAGING first. Production only after
-- Owner approval, and only together with the matching application release.
-- The claim table is service_role only.

CREATE TABLE IF NOT EXISTS public.translation_google_claims (
  cache_key text PRIMARY KEY,
  claim_token uuid NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT translation_google_claims_key_len
    CHECK (char_length(cache_key) BETWEEN 8 AND 200)
);

ALTER TABLE public.translation_google_claims ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.translation_google_claims
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.translation_google_claim(
  p_cache_key text,
  p_claim_token uuid,
  p_ttl_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_ttl integer;
  v_owned boolean := false;
BEGIN
  IF p_cache_key IS NULL OR pg_catalog.char_length(p_cache_key) < 8
     OR pg_catalog.char_length(p_cache_key) > 200 THEN
    RAISE EXCEPTION 'invalid cache key' USING ERRCODE = '22023';
  END IF;
  IF p_claim_token IS NULL THEN
    RAISE EXCEPTION 'invalid claim token' USING ERRCODE = '22023';
  END IF;

  v_ttl := GREATEST(5, LEAST(COALESCE(p_ttl_seconds, 20), 60));

  INSERT INTO public.translation_google_claims AS c (
    cache_key, claim_token, claimed_at
  ) VALUES (
    p_cache_key, p_claim_token, pg_catalog.now()
  )
  ON CONFLICT (cache_key) DO UPDATE
    SET claim_token = EXCLUDED.claim_token,
        claimed_at = EXCLUDED.claimed_at
    WHERE c.claimed_at < pg_catalog.now() - pg_catalog.make_interval(secs => v_ttl)
  RETURNING true INTO v_owned;

  RETURN COALESCE(v_owned, false);
END;
$function$;

REVOKE ALL ON FUNCTION public.translation_google_claim(text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_google_claim(text, uuid, integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.translation_google_release(
  p_cache_key text,
  p_claim_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.translation_google_claims AS c
  WHERE c.cache_key = p_cache_key
    AND c.claim_token = p_claim_token;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$function$;

REVOKE ALL ON FUNCTION public.translation_google_release(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_google_release(text, uuid)
  TO service_role;
