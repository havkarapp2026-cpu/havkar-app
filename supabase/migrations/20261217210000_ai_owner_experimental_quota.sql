-- Owner-only experimental AI request/character quota.
-- Does NOT change normal user limits, subscription prices, global spend caps,
-- paid sales gates, or free image monthly_limit=0.
-- Owner detection is server-side via havkar_private.owner_identity only
-- (never trust client flags). Quota is disableable by Primary Owner.

CREATE TABLE IF NOT EXISTS havkar_private.ai_runtime_settings (
  setting_key text PRIMARY KEY,
  setting_value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_by uuid NULL,
  CONSTRAINT ai_runtime_settings_key_len
    CHECK (char_length(setting_key) BETWEEN 1 AND 64),
  CONSTRAINT ai_runtime_settings_value_len
    CHECK (char_length(setting_value) BETWEEN 1 AND 200)
);

ALTER TABLE havkar_private.ai_runtime_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE havkar_private.ai_runtime_settings
  FROM PUBLIC, anon, authenticated;

INSERT INTO havkar_private.ai_runtime_settings (setting_key, setting_value)
VALUES ('owner_experimental_quota', '1')
ON CONFLICT (setting_key) DO NOTHING;

COMMENT ON TABLE havkar_private.ai_runtime_settings IS
  'Server-only AI runtime flags. owner_experimental_quota=1 enables Owner test ceilings.';

CREATE OR REPLACE FUNCTION havkar_private.ai_user_is_owner(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM havkar_private.owner_identity AS owner_row
    WHERE owner_row.singleton
      AND owner_row.user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION havkar_private.ai_user_is_owner(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION havkar_private.ai_owner_experimental_quota_enabled()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_val text;
BEGIN
  SELECT s.setting_value
    INTO v_val
  FROM havkar_private.ai_runtime_settings AS s
  WHERE s.setting_key = 'owner_experimental_quota';

  RETURN coalesce(v_val, '0') = '1';
END;
$function$;

REVOKE ALL ON FUNCTION havkar_private.ai_owner_experimental_quota_enabled()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.havkar_ai_get_owner_experimental_quota()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT havkar_private.ai_owner_experimental_quota_enabled();
$$;

REVOKE ALL ON FUNCTION public.havkar_ai_get_owner_experimental_quota()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_ai_get_owner_experimental_quota()
  TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_ai_set_owner_experimental_quota(
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT havkar_private.caller_is_owner() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO havkar_private.ai_runtime_settings AS s (
    setting_key, setting_value, updated_at, updated_by
  ) VALUES (
    'owner_experimental_quota',
    CASE WHEN coalesce(p_enabled, false) THEN '1' ELSE '0' END,
    pg_catalog.now(),
    auth.uid()
  )
  ON CONFLICT (setting_key) DO UPDATE
  SET setting_value = EXCLUDED.setting_value,
      updated_at = pg_catalog.now(),
      updated_by = auth.uid();

  RETURN jsonb_build_object(
    'ok', true,
    'owner_experimental_quota', coalesce(p_enabled, false)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_ai_set_owner_experimental_quota(boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_ai_set_owner_experimental_quota(boolean)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.havkar_ai_set_owner_experimental_quota(boolean) IS
  'Primary Owner only. Disables/enables Owner experimental AI request/character quota.';

CREATE OR REPLACE FUNCTION public.consume_ai_budget(p_user_id uuid, p_characters integer)
RETURNS TABLE(allowed boolean, retry_after integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_epoch bigint;
  v_hour bigint;
  v_day bigint;
  v_hour_start timestamp with time zone;
  v_day_start timestamp with time zone;
  v_month text;
  v_month_start timestamp with time zone;
  v_hour_retry integer;
  v_day_retry integer;
  v_month_retry integer;
  v_retry integer;
  v_ok boolean;
  v_plan text := 'free';
  v_status text := 'free';
  v_period timestamp with time zone;
  v_paid_active boolean := false;
  v_hour_requests integer := 4;
  v_day_requests integer := 8;
  v_month_requests integer := 40;
  v_hour_characters integer := 6000;
  v_day_characters integer := 48000;
  v_month_characters integer := 240000;
BEGIN
  IF p_user_id IS NULL
     OR p_characters IS NULL
     OR p_characters < 1
     OR p_characters > 6000
  THEN
    RAISE EXCEPTION 'invalid assistant budget request'
      USING ERRCODE = '22023';
  END IF;

  SELECT subscription.plan_code, subscription.status, subscription.current_period_end
  INTO v_plan, v_status, v_period
  FROM public.ai_subscriptions AS subscription
  WHERE subscription.user_id = p_user_id;

  -- Staging may lack play_review_business; guard like image-budget parity.
  IF pg_catalog.to_regprocedure('havkar_private.play_review_business(uuid)') IS NOT NULL THEN
    IF havkar_private.play_review_business(p_user_id)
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
  END IF;

  v_paid_active :=
    COALESCE(v_status, '') = 'active'
    AND COALESCE(v_plan, '') IN ('plus', 'pro', 'business')
    AND (v_period IS NULL OR v_period > pg_catalog.now());

  IF v_paid_active THEN
    IF v_plan = 'plus' THEN
      v_hour_requests := 8;
      v_day_requests := 20;
      v_month_requests := 240;
      v_hour_characters := 48000;
      v_day_characters := 120000;
      v_month_characters := 1440000;
    ELSIF v_plan = 'pro' THEN
      v_hour_requests := 12;
      v_day_requests := 32;
      v_month_requests := 480;
      v_hour_characters := 72000;
      v_day_characters := 192000;
      v_month_characters := 2880000;
    ELSIF v_plan = 'business' THEN
      v_hour_requests := 20;
      v_day_requests := 60;
      v_month_requests := 900;
      v_hour_characters := 120000;
      v_day_characters := 360000;
      v_month_characters := 5400000;
    END IF;
  ELSIF havkar_private.ai_user_is_owner(p_user_id)
        AND havkar_private.ai_owner_experimental_quota_enabled()
  THEN
    -- Owner experimental: 30/hr 100/day 500/month.
    -- Character ceilings scaled from free 6000/48000/240000 by the same ratios
    -- (30/4, 100/8, 500/40) → 45000 / 600000 / 3000000.
    v_hour_requests := 30;
    v_day_requests := 100;
    v_month_requests := 500;
    v_hour_characters := 45000;
    v_day_characters := 600000;
    v_month_characters := 3000000;
  END IF;

  v_epoch := pg_catalog.floor(pg_catalog.date_part('epoch', pg_catalog.clock_timestamp()))::bigint;
  v_hour := v_epoch / 3600;
  v_day := v_epoch / 86400;
  v_hour_start := pg_catalog.to_timestamp(v_hour * 3600);
  v_day_start := pg_catalog.to_timestamp(v_day * 86400);
  v_month := pg_catalog.to_char(pg_catalog.clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM');
  v_month_start := (pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  v_hour_retry := ((v_hour + 1) * 3600 - v_epoch)::integer;
  v_day_retry := ((v_day + 1) * 86400 - v_epoch)::integer;
  v_month_retry := GREATEST(1, pg_catalog.floor(pg_catalog.date_part('epoch', v_month_start + interval '1 month' - pg_catalog.clock_timestamp()))::integer);
  IF v_hour_retry < 1 THEN v_hour_retry := 1; END IF;
  IF v_day_retry < 1 THEN v_day_retry := 1; END IF;

  DELETE FROM havkar_private.ai_usage_buckets
  WHERE window_start < v_day_start - interval '2 days'
    AND bucket_key NOT LIKE 'u:m:%';

  BEGIN
    v_ok := NULL;
    INSERT INTO havkar_private.ai_usage_buckets AS bucket (bucket_key, window_start, requests, characters)
    VALUES ('g:d:' || v_day::text, v_day_start, 1, p_characters)
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + EXCLUDED.requests,
        characters = bucket.characters + EXCLUDED.characters
    WHERE bucket.requests + EXCLUDED.requests <= 1500
      AND bucket.characters + EXCLUDED.characters <= 400000
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_day_retry;
      RAISE EXCEPTION 'ai_budget_limited' USING ERRCODE = 'P0001';
    END IF;

    v_ok := NULL;
    INSERT INTO havkar_private.ai_usage_buckets AS bucket (bucket_key, window_start, requests, characters)
    VALUES ('u:m:' || p_user_id::text || ':' || v_month, v_month_start, 1, p_characters)
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + EXCLUDED.requests,
        characters = bucket.characters + EXCLUDED.characters
    WHERE bucket.requests + EXCLUDED.requests <= v_month_requests
      AND bucket.characters + EXCLUDED.characters <= v_month_characters
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_month_retry;
      RAISE EXCEPTION 'ai_budget_limited' USING ERRCODE = 'P0001';
    END IF;

    v_ok := NULL;
    INSERT INTO havkar_private.ai_usage_buckets AS bucket (bucket_key, window_start, requests, characters)
    VALUES ('u:d:' || p_user_id::text || ':' || v_day::text, v_day_start, 1, p_characters)
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + EXCLUDED.requests,
        characters = bucket.characters + EXCLUDED.characters
    WHERE bucket.requests + EXCLUDED.requests <= v_day_requests
      AND bucket.characters + EXCLUDED.characters <= v_day_characters
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_day_retry;
      RAISE EXCEPTION 'ai_budget_limited' USING ERRCODE = 'P0001';
    END IF;

    v_ok := NULL;
    INSERT INTO havkar_private.ai_usage_buckets AS bucket (bucket_key, window_start, requests, characters)
    VALUES ('u:h:' || p_user_id::text || ':' || v_hour::text, v_hour_start, 1, p_characters)
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + EXCLUDED.requests,
        characters = bucket.characters + EXCLUDED.characters
    WHERE bucket.requests + EXCLUDED.requests <= v_hour_requests
      AND bucket.characters + EXCLUDED.characters <= v_hour_characters
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      v_retry := v_hour_retry;
      RAISE EXCEPTION 'ai_budget_limited' USING ERRCODE = 'P0001';
    END IF;

    allowed := TRUE;
    retry_after := 0;
    RETURN NEXT;
  EXCEPTION
    WHEN SQLSTATE 'P0001' THEN
      allowed := FALSE;
      retry_after := v_retry;
      RETURN NEXT;
  END;
END;
$$;

COMMENT ON FUNCTION public.consume_ai_budget(uuid, integer) IS
  'AI request/character budget. Free 4/8/40; paid plans unchanged; Owner experimental 30/100/500 when flag on.';
