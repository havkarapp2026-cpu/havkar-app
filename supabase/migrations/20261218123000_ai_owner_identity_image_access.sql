-- Owner-verified AI image/logo access via havkar_private.owner_identity only.
-- Does not raise spend caps, prices, or public sales. Does not trust email alone.

CREATE OR REPLACE FUNCTION public.havkar_ai_user_is_owner(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT havkar_private.ai_user_is_owner(p_user_id);
$$;

COMMENT ON FUNCTION public.havkar_ai_user_is_owner(uuid) IS
  'True when p_user_id matches the singleton Primary Owner identity row.';

REVOKE ALL ON FUNCTION public.havkar_ai_user_is_owner(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_ai_user_is_owner(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.consume_ai_image_budget(p_user_id uuid, p_images integer)
RETURNS TABLE(allowed boolean, retry_after integer, monthly_limit integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_epoch bigint;
  v_day bigint;
  v_day_start timestamp with time zone;
  v_month text;
  v_month_start timestamp with time zone;
  v_retry integer;
  v_day_retry integer;
  v_month_retry integer;
  v_ok boolean;
  v_plan text := 'free';
  v_status text := 'free';
  v_period timestamp with time zone;
  v_limit integer := 0;
  v_day_limit integer := 0;
BEGIN
  IF p_user_id IS NULL OR p_images IS NULL OR p_images <> 1 THEN
    RAISE EXCEPTION 'invalid assistant image budget request' USING ERRCODE = '22023';
  END IF;

  SELECT subscription.plan_code, subscription.status, subscription.current_period_end
  INTO v_plan, v_status, v_period
  FROM public.ai_subscriptions AS subscription
  WHERE subscription.user_id = p_user_id;

  IF (
       havkar_private.play_review_business(p_user_id)
       OR havkar_private.ai_user_is_owner(p_user_id)
     )
     AND NOT (
       COALESCE(v_status, '') = 'active'
       AND COALESCE(v_plan, '') IN ('plus', 'pro', 'business')
       AND (v_period IS NULL OR v_period > pg_catalog.now())
     )
  THEN
    v_plan := 'business';
    v_status := 'active';
    v_period := pg_catalog.now() + interval '30 days';
  END IF;

  IF COALESCE(v_status, '') = 'active'
     AND (v_period IS NULL OR v_period > pg_catalog.now())
  THEN
    IF v_plan = 'plus' THEN
      v_limit := 20;
      v_day_limit := 3;
    ELSIF v_plan = 'pro' THEN
      v_limit := 40;
      v_day_limit := 6;
    ELSIF v_plan = 'business' THEN
      v_limit := 80;
      v_day_limit := 10;
    END IF;
  END IF;

  v_epoch := pg_catalog.floor(pg_catalog.date_part('epoch', pg_catalog.clock_timestamp()))::bigint;
  v_day := v_epoch / 86400;
  v_day_start := pg_catalog.to_timestamp(v_day * 86400);
  v_month := pg_catalog.to_char(pg_catalog.clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM');
  v_month_start := (pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  v_day_retry := ((v_day + 1) * 86400 - v_epoch)::integer;
  v_month_retry := GREATEST(1, pg_catalog.floor(pg_catalog.date_part('epoch', v_month_start + interval '1 month' - pg_catalog.clock_timestamp()))::integer);
  IF v_day_retry < 1 THEN v_day_retry := 1; END IF;

  IF v_limit < 1 OR v_day_limit < 1 THEN
    allowed := FALSE;
    retry_after := v_month_retry;
    monthly_limit := 0;
    RETURN NEXT;
    RETURN;
  END IF;

  BEGIN
    v_ok := NULL;
    INSERT INTO havkar_private.ai_image_usage AS usage (bucket_key, window_start, images)
    VALUES ('g:d:' || v_day::text, v_day_start, 1)
    ON CONFLICT (bucket_key) DO UPDATE
    SET images = usage.images + 1
    WHERE usage.images + 1 <= 40
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_day_retry;
      RAISE EXCEPTION 'ai_image_limited' USING ERRCODE = 'P0001';
    END IF;

    v_ok := NULL;
    INSERT INTO havkar_private.ai_image_usage AS usage (bucket_key, window_start, images)
    VALUES ('u:d:' || p_user_id::text || ':' || v_day::text, v_day_start, 1)
    ON CONFLICT (bucket_key) DO UPDATE
    SET images = usage.images + 1
    WHERE usage.images + 1 <= v_day_limit
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_day_retry;
      RAISE EXCEPTION 'ai_image_limited' USING ERRCODE = 'P0001';
    END IF;

    v_ok := NULL;
    INSERT INTO havkar_private.ai_image_usage AS usage (bucket_key, window_start, images)
    VALUES ('u:m:' || p_user_id::text || ':' || v_month, v_month_start, 1)
    ON CONFLICT (bucket_key) DO UPDATE
    SET images = usage.images + 1
    WHERE usage.images + 1 <= v_limit
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_month_retry;
      RAISE EXCEPTION 'ai_image_limited' USING ERRCODE = 'P0001';
    END IF;

    allowed := TRUE;
    retry_after := 0;
    monthly_limit := v_limit;
    RETURN NEXT;
  EXCEPTION
    WHEN SQLSTATE 'P0001' THEN
      allowed := FALSE;
      retry_after := v_retry;
      monthly_limit := v_limit;
      RETURN NEXT;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_image_budget(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_image_budget(uuid, integer)
  TO service_role;
