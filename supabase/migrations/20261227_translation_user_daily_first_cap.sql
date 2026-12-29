-- Reject the first daily translation request when it would exceed the
-- configured character cap. INSERT ... ON CONFLICT WHERE only guards
-- later updates, so the first insert previously skipped p_max_characters.
-- Apply to Staging first. Do not apply to Production without Owner approval.
-- Duplicate-claim, request-cap, and soft-kill behavior stay unchanged.

CREATE OR REPLACE FUNCTION public.consume_translation_user_daily(
  p_user_id uuid,
  p_characters integer,
  p_max_requests integer DEFAULT 500,
  p_max_characters integer DEFAULT 100000
)
RETURNS TABLE (
  allowed boolean,
  retry_after integer,
  used_requests integer,
  used_characters integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_day date := (pg_catalog.timezone('utc', pg_catalog.now()))::date;
  v_requests integer;
  v_chars integer;
BEGIN
  IF p_user_id IS NULL OR p_characters IS NULL OR p_characters < 1
     OR p_characters > 30000 THEN
    RAISE EXCEPTION 'invalid daily quota request' USING ERRCODE = '22023';
  END IF;

  IF p_max_requests IS NULL OR p_max_requests < 1 THEN
    p_max_requests := 500;
  END IF;
  IF p_max_characters IS NULL OR p_max_characters < 1 THEN
    p_max_characters := 100000;
  END IF;

  -- The first insert does not run the ON CONFLICT WHERE clause.
  IF p_characters > p_max_characters THEN
    SELECT d.requests, d.billed_chars
      INTO v_requests, v_chars
    FROM public.translation_user_daily d
    WHERE d.user_id = p_user_id AND d.day = v_day;

    allowed := FALSE;
    retry_after := 86400;
    used_requests := coalesce(v_requests, 0);
    used_characters := coalesce(v_chars, 0);
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.translation_user_daily AS d (
    user_id, day, requests, billed_chars, updated_at
  ) VALUES (
    p_user_id, v_day, 1, p_characters, pg_catalog.now()
  )
  ON CONFLICT (user_id, day) DO UPDATE
  SET requests = d.requests + 1,
      billed_chars = d.billed_chars + EXCLUDED.billed_chars,
      updated_at = pg_catalog.now()
  WHERE d.requests + 1 <= p_max_requests
    AND d.billed_chars + EXCLUDED.billed_chars <= p_max_characters
  RETURNING d.requests, d.billed_chars
    INTO v_requests, v_chars;

  IF v_requests IS NULL THEN
    SELECT d.requests, d.billed_chars
      INTO v_requests, v_chars
    FROM public.translation_user_daily d
    WHERE d.user_id = p_user_id AND d.day = v_day;

    allowed := FALSE;
    retry_after := 86400;
    used_requests := coalesce(v_requests, 0);
    used_characters := coalesce(v_chars, 0);
    RETURN NEXT;
    RETURN;
  END IF;

  allowed := TRUE;
  retry_after := 0;
  used_requests := v_requests;
  used_characters := v_chars;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_translation_user_daily(uuid, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_translation_user_daily(uuid, integer, integer, integer)
  TO service_role;
