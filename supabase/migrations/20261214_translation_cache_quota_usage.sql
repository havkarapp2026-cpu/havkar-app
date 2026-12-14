-- HAVKAR translation cost controls
-- Persistent text cache, paid vs flood budgets, per-user daily quota, usage logs.
-- Apply to STAGING first. Production only after Owner approval.
-- Privacy: cache holds message text hashes + translated text; service_role only; TTL cleanup.

-- ---------------------------------------------------------------------------
-- 1) Persistent translation cache (service_role only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.translation_text_cache (
  cache_key text PRIMARY KEY,
  text_hash text NOT NULL,
  source_lang text NOT NULL DEFAULT 'auto',
  target_lang text NOT NULL,
  source_text text NOT NULL,
  translated_text text NOT NULL,
  char_count integer NOT NULL,
  hit_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_hit_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT translation_text_cache_hash_len
    CHECK (char_length(text_hash) BETWEEN 16 AND 128),
  CONSTRAINT translation_text_cache_langs
    CHECK (
      char_length(source_lang) BETWEEN 1 AND 16
      AND char_length(target_lang) BETWEEN 1 AND 16
    ),
  CONSTRAINT translation_text_cache_text_len
    CHECK (
      char_length(source_text) BETWEEN 1 AND 30000
      AND char_length(translated_text) BETWEEN 1 AND 60000
    ),
  CONSTRAINT translation_text_cache_chars_nonneg
    CHECK (char_count >= 0 AND hit_count >= 0)
);

CREATE INDEX IF NOT EXISTS translation_text_cache_last_hit_idx
  ON public.translation_text_cache (last_hit_at);

CREATE INDEX IF NOT EXISTS translation_text_cache_target_idx
  ON public.translation_text_cache (target_lang, text_hash);

ALTER TABLE public.translation_text_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.translation_text_cache
  FROM PUBLIC, anon, authenticated;

-- No policies for anon/authenticated — service_role bypasses RLS for RPC owner writes.

COMMENT ON TABLE public.translation_text_cache IS
  'Server-only translation cache. Key = sha256(normalized text)+source+target. Privacy-sensitive; TTL cleanup via RPC.';

-- ---------------------------------------------------------------------------
-- 2) Usage events + daily rollups
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.translation_usage_events (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NULL,
  client_ip text NULL,
  kind text NOT NULL,
  cache_hit boolean NOT NULL DEFAULT false,
  mocked boolean NOT NULL DEFAULT false,
  skipped boolean NOT NULL DEFAULT false,
  google_called boolean NOT NULL DEFAULT false,
  request_count integer NOT NULL DEFAULT 1,
  char_count integer NOT NULL DEFAULT 0,
  billed_chars integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(12, 8) NOT NULL DEFAULT 0,
  target_lang text NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT translation_usage_events_kind_check
    CHECK (kind IN ('post', 'languages', 'skip', 'cache', 'mock', 'error')),
  CONSTRAINT translation_usage_events_counts_nonneg
    CHECK (
      request_count >= 0
      AND char_count >= 0
      AND billed_chars >= 0
      AND estimated_cost_usd >= 0
    )
);

CREATE INDEX IF NOT EXISTS translation_usage_events_created_idx
  ON public.translation_usage_events (created_at DESC);

CREATE INDEX IF NOT EXISTS translation_usage_events_user_day_idx
  ON public.translation_usage_events (user_id, created_at DESC);

ALTER TABLE public.translation_usage_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.translation_usage_events
  FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.translation_usage_daily (
  day date NOT NULL,
  requests integer NOT NULL DEFAULT 0,
  cache_hits integer NOT NULL DEFAULT 0,
  google_calls integer NOT NULL DEFAULT 0,
  billed_chars integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  mocked integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(14, 6) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day)
);

ALTER TABLE public.translation_usage_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.translation_usage_daily
  FROM PUBLIC, anon, authenticated;

-- Per-user daily quota counters
CREATE TABLE IF NOT EXISTS public.translation_user_daily (
  user_id uuid NOT NULL,
  day date NOT NULL,
  requests integer NOT NULL DEFAULT 0,
  billed_chars integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day),
  CONSTRAINT translation_user_daily_nonneg
    CHECK (requests >= 0 AND billed_chars >= 0)
);

ALTER TABLE public.translation_user_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.translation_user_daily
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Cache lookup / store / cleanup
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.translation_cache_lookup(
  p_cache_key text
)
RETURNS TABLE (
  translated_text text,
  source_lang text,
  target_lang text,
  char_count integer,
  hit_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_cache_key IS NULL OR pg_catalog.char_length(p_cache_key) < 8
     OR pg_catalog.char_length(p_cache_key) > 200 THEN
    RAISE EXCEPTION 'invalid cache key' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  UPDATE public.translation_text_cache AS c
  SET hit_count = c.hit_count + 1,
      last_hit_at = pg_catalog.now()
  WHERE c.cache_key = p_cache_key
  RETURNING
    c.translated_text,
    c.source_lang,
    c.target_lang,
    c.char_count,
    c.hit_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.translation_cache_lookup(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_cache_lookup(text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.translation_cache_store(
  p_cache_key text,
  p_text_hash text,
  p_source_lang text,
  p_target_lang text,
  p_source_text text,
  p_translated_text text,
  p_char_count integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_cache_key IS NULL OR p_text_hash IS NULL
     OR p_source_text IS NULL OR p_translated_text IS NULL
     OR p_target_lang IS NULL OR p_char_count IS NULL
     OR p_char_count < 0 OR p_char_count > 30000 THEN
    RAISE EXCEPTION 'invalid cache store' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.translation_text_cache AS c (
    cache_key,
    text_hash,
    source_lang,
    target_lang,
    source_text,
    translated_text,
    char_count,
    hit_count,
    created_at,
    last_hit_at
  ) VALUES (
    p_cache_key,
    p_text_hash,
    coalesce(nullif(trim(p_source_lang), ''), 'auto'),
    trim(p_target_lang),
    p_source_text,
    p_translated_text,
    p_char_count,
    0,
    pg_catalog.now(),
    pg_catalog.now()
  )
  ON CONFLICT (cache_key) DO UPDATE
  SET translated_text = EXCLUDED.translated_text,
      char_count = EXCLUDED.char_count,
      last_hit_at = pg_catalog.now();

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.translation_cache_store(text, text, text, text, text, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_cache_store(text, text, text, text, text, text, integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.translation_cache_cleanup(
  p_max_age_days integer DEFAULT 30,
  p_max_rows integer DEFAULT 50000
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF p_max_age_days IS NULL OR p_max_age_days < 1 OR p_max_age_days > 3650 THEN
    RAISE EXCEPTION 'invalid max age' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.translation_text_cache
  WHERE last_hit_at < pg_catalog.now() - make_interval(days => p_max_age_days);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF p_max_rows IS NOT NULL AND p_max_rows > 0 THEN
    DELETE FROM public.translation_text_cache
    WHERE cache_key IN (
      SELECT cache_key
      FROM public.translation_text_cache
      ORDER BY last_hit_at ASC
      OFFSET p_max_rows
    );
  END IF;

  RETURN v_deleted;
END;
$function$;

REVOKE ALL ON FUNCTION public.translation_cache_cleanup(integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_cache_cleanup(integer, integer)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 4) Flood (cheap) vs paid Google budgets
-- Reuses translation_rate_buckets with kind prefixes.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_translation_flood(
  p_kind text,
  p_client_ip text,
  p_user_id uuid,
  p_requests integer
)
RETURNS TABLE (
  allowed boolean,
  retry_after integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_ip text;
  v_epoch bigint;
  v_window bigint;
  v_window_start timestamptz;
  v_retry integer;
  v_ip_key text;
  v_user_key text;
  v_ip_max integer;
  v_user_max integer;
  v_ok boolean;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('post', 'languages')
     OR p_requests IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'invalid translation flood request' USING ERRCODE = '22023';
  END IF;

  IF p_client_ip IS NULL OR pg_catalog.length(p_client_ip) < 3
     OR pg_catalog.length(p_client_ip) > 45
     OR p_client_ip !~ '^[0-9A-Fa-f:.]+$' THEN
    RAISE EXCEPTION 'invalid translation flood request' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_ip := pg_catalog.host(p_client_ip::pg_catalog.inet);
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'invalid translation flood request' USING ERRCODE = '22023';
  END;

  IF v_ip IS NULL OR v_ip = '' THEN
    RAISE EXCEPTION 'invalid translation flood request' USING ERRCODE = '22023';
  END IF;

  -- Cheap anti-flood (not Google-paid): higher than paid budget.
  IF p_kind = 'post' THEN
    v_ip_max := 120;
    v_user_max := 90;
  ELSE
    v_ip_max := 40;
    v_user_max := 30;
  END IF;

  v_epoch := pg_catalog.floor(
    pg_catalog.date_part('epoch', pg_catalog.clock_timestamp())
  )::bigint;
  v_window := v_epoch / 60;
  v_window_start := pg_catalog.to_timestamp(v_window * 60);
  v_retry := (((v_window + 1) * 60) - v_epoch)::integer;
  IF v_retry < 1 THEN
    v_retry := 1;
  END IF;

  v_ip_key := 'f:i:' || p_kind || ':' || v_window::text || ':' || v_ip;
  v_user_key := CASE
    WHEN p_user_id IS NULL THEN NULL
    ELSE 'f:u:' || p_kind || ':' || v_window::text || ':' || p_user_id::text
  END;

  DELETE FROM public.translation_rate_buckets
  WHERE window_start < v_window_start - interval '10 minutes';

  BEGIN
    v_ok := NULL;
    INSERT INTO public.translation_rate_buckets AS bucket (
      bucket_key, window_start, requests, characters
    ) VALUES (
      v_ip_key, v_window_start, p_requests, 0
    )
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + EXCLUDED.requests
    WHERE bucket.requests + EXCLUDED.requests <= v_ip_max
    RETURNING TRUE INTO v_ok;

    IF v_ok IS NOT TRUE THEN
      RAISE EXCEPTION 'translation_rate_limited' USING ERRCODE = 'P0001';
    END IF;

    IF v_user_key IS NOT NULL THEN
      v_ok := NULL;
      INSERT INTO public.translation_rate_buckets AS bucket (
        bucket_key, window_start, requests, characters
      ) VALUES (
        v_user_key, v_window_start, p_requests, 0
      )
      ON CONFLICT (bucket_key) DO UPDATE
      SET requests = bucket.requests + EXCLUDED.requests
      WHERE bucket.requests + EXCLUDED.requests <= v_user_max
      RETURNING TRUE INTO v_ok;

      IF v_ok IS NOT TRUE THEN
        RAISE EXCEPTION 'translation_rate_limited' USING ERRCODE = 'P0001';
      END IF;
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
$function$;

REVOKE ALL ON FUNCTION public.consume_translation_flood(text, text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_translation_flood(text, text, uuid, integer)
  TO service_role;

-- Paid Google-bound budget (characters that will hit Google)
CREATE OR REPLACE FUNCTION public.consume_translation_paid_budget(
  p_client_ip text,
  p_user_id uuid,
  p_characters integer
)
RETURNS TABLE (
  allowed boolean,
  retry_after integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_ip text;
  v_epoch bigint;
  v_window bigint;
  v_window_start timestamptz;
  v_retry integer;
  v_global_key text;
  v_ip_key text;
  v_user_key text;
  v_ok boolean;
BEGIN
  IF p_characters IS NULL OR p_characters < 1 OR p_characters > 30000 THEN
    RAISE EXCEPTION 'invalid paid translation budget' USING ERRCODE = '22023';
  END IF;

  IF p_client_ip IS NULL OR pg_catalog.length(p_client_ip) < 3
     OR pg_catalog.length(p_client_ip) > 45
     OR p_client_ip !~ '^[0-9A-Fa-f:.]+$' THEN
    RAISE EXCEPTION 'invalid paid translation budget' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_ip := pg_catalog.host(p_client_ip::pg_catalog.inet);
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'invalid paid translation budget' USING ERRCODE = '22023';
  END;

  v_epoch := pg_catalog.floor(
    pg_catalog.date_part('epoch', pg_catalog.clock_timestamp())
  )::bigint;
  v_window := v_epoch / 60;
  v_window_start := pg_catalog.to_timestamp(v_window * 60);
  v_retry := (((v_window + 1) * 60) - v_epoch)::integer;
  IF v_retry < 1 THEN
    v_retry := 1;
  END IF;

  v_global_key := 'p:g:post:' || v_window::text;
  v_ip_key := 'p:i:post:' || v_window::text || ':' || v_ip;
  v_user_key := CASE
    WHEN p_user_id IS NULL THEN NULL
    ELSE 'p:u:post:' || v_window::text || ':' || p_user_id::text
  END;

  DELETE FROM public.translation_rate_buckets
  WHERE window_start < v_window_start - interval '10 minutes';

  BEGIN
    -- Global paid chars / minute
    v_ok := NULL;
    INSERT INTO public.translation_rate_buckets AS bucket (
      bucket_key, window_start, requests, characters
    ) VALUES (
      v_global_key, v_window_start, 1, p_characters
    )
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + 1,
        characters = bucket.characters + EXCLUDED.characters
    WHERE bucket.characters + EXCLUDED.characters <= 300000
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      RAISE EXCEPTION 'translation_rate_limited' USING ERRCODE = 'P0001';
    END IF;

    -- Per-IP paid
    v_ok := NULL;
    INSERT INTO public.translation_rate_buckets AS bucket (
      bucket_key, window_start, requests, characters
    ) VALUES (
      v_ip_key, v_window_start, 1, p_characters
    )
    ON CONFLICT (bucket_key) DO UPDATE
    SET requests = bucket.requests + 1,
        characters = bucket.characters + EXCLUDED.characters
    WHERE bucket.requests + 1 <= 60
      AND bucket.characters + EXCLUDED.characters <= 60000
    RETURNING TRUE INTO v_ok;
    IF v_ok IS NOT TRUE THEN
      RAISE EXCEPTION 'translation_rate_limited' USING ERRCODE = 'P0001';
    END IF;

    -- Per-user paid minute
    IF v_user_key IS NOT NULL THEN
      v_ok := NULL;
      INSERT INTO public.translation_rate_buckets AS bucket (
        bucket_key, window_start, requests, characters
      ) VALUES (
        v_user_key, v_window_start, 1, p_characters
      )
      ON CONFLICT (bucket_key) DO UPDATE
      SET requests = bucket.requests + 1,
          characters = bucket.characters + EXCLUDED.characters
      WHERE bucket.requests + 1 <= 40
        AND bucket.characters + EXCLUDED.characters <= 40000
      RETURNING TRUE INTO v_ok;
      IF v_ok IS NOT TRUE THEN
        RAISE EXCEPTION 'translation_rate_limited' USING ERRCODE = 'P0001';
      END IF;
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
$function$;

REVOKE ALL ON FUNCTION public.consume_translation_paid_budget(text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_translation_paid_budget(text, uuid, integer)
  TO service_role;

-- Per-user daily quota (billed chars only)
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

-- ---------------------------------------------------------------------------
-- 5) Usage logging + Owner summary
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_translation_usage(
  p_user_id uuid,
  p_client_ip text,
  p_kind text,
  p_cache_hit boolean,
  p_mocked boolean,
  p_skipped boolean,
  p_google_called boolean,
  p_request_count integer,
  p_char_count integer,
  p_billed_chars integer,
  p_price_per_million numeric,
  p_target_lang text,
  p_meta jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_cost numeric(12, 8);
  v_day date := (pg_catalog.timezone('utc', pg_catalog.now()))::date;
  v_price numeric := coalesce(nullif(p_price_per_million, 0), 20);
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('post', 'languages', 'skip', 'cache', 'mock', 'error') THEN
    RAISE EXCEPTION 'invalid usage kind' USING ERRCODE = '22023';
  END IF;

  v_cost := (coalesce(p_billed_chars, 0)::numeric / 1000000.0) * v_price;

  INSERT INTO public.translation_usage_events (
    user_id, client_ip, kind, cache_hit, mocked, skipped, google_called,
    request_count, char_count, billed_chars, estimated_cost_usd, target_lang, meta
  ) VALUES (
    p_user_id,
    left(coalesce(p_client_ip, ''), 45),
    p_kind,
    coalesce(p_cache_hit, false),
    coalesce(p_mocked, false),
    coalesce(p_skipped, false),
    coalesce(p_google_called, false),
    greatest(coalesce(p_request_count, 1), 0),
    greatest(coalesce(p_char_count, 0), 0),
    greatest(coalesce(p_billed_chars, 0), 0),
    v_cost,
    nullif(trim(coalesce(p_target_lang, '')), ''),
    coalesce(p_meta, '{}'::jsonb)
  );

  INSERT INTO public.translation_usage_daily AS d (
    day, requests, cache_hits, google_calls, billed_chars, skipped, mocked,
    estimated_cost_usd, updated_at
  ) VALUES (
    v_day,
    greatest(coalesce(p_request_count, 1), 0),
    CASE WHEN p_cache_hit THEN 1 ELSE 0 END,
    CASE WHEN p_google_called THEN 1 ELSE 0 END,
    greatest(coalesce(p_billed_chars, 0), 0),
    CASE WHEN p_skipped THEN 1 ELSE 0 END,
    CASE WHEN p_mocked THEN 1 ELSE 0 END,
    v_cost,
    pg_catalog.now()
  )
  ON CONFLICT (day) DO UPDATE
  SET requests = d.requests + EXCLUDED.requests,
      cache_hits = d.cache_hits + EXCLUDED.cache_hits,
      google_calls = d.google_calls + EXCLUDED.google_calls,
      billed_chars = d.billed_chars + EXCLUDED.billed_chars,
      skipped = d.skipped + EXCLUDED.skipped,
      mocked = d.mocked + EXCLUDED.mocked,
      estimated_cost_usd = d.estimated_cost_usd + EXCLUDED.estimated_cost_usd,
      updated_at = pg_catalog.now();
END;
$function$;

REVOKE ALL ON FUNCTION public.log_translation_usage(
  uuid, text, text, boolean, boolean, boolean, boolean, integer, integer, integer, numeric, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_translation_usage(
  uuid, text, text, boolean, boolean, boolean, boolean, integer, integer, integer, numeric, text, jsonb
) TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_translation_usage_summary(
  p_days integer DEFAULT 14
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_days integer := coalesce(p_days, 14);
  v_daily jsonb;
  v_totals jsonb;
BEGIN
  IF NOT havkar_private.caller_is_owner() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_days < 1 OR v_days > 90 THEN
    v_days := 14;
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.day DESC), '[]'::jsonb)
    INTO v_daily
  FROM (
    SELECT *
    FROM public.translation_usage_daily d
    WHERE d.day >= (pg_catalog.timezone('utc', pg_catalog.now()))::date - (v_days - 1)
    ORDER BY d.day DESC
  ) x;

  SELECT jsonb_build_object(
    'requests', coalesce(sum(d.requests), 0),
    'cache_hits', coalesce(sum(d.cache_hits), 0),
    'google_calls', coalesce(sum(d.google_calls), 0),
    'billed_chars', coalesce(sum(d.billed_chars), 0),
    'skipped', coalesce(sum(d.skipped), 0),
    'mocked', coalesce(sum(d.mocked), 0),
    'estimated_cost_usd', coalesce(sum(d.estimated_cost_usd), 0)
  )
    INTO v_totals
  FROM public.translation_usage_daily d
  WHERE d.day >= (pg_catalog.timezone('utc', pg_catalog.now()))::date - (v_days - 1);

  RETURN jsonb_build_object(
    'ok', true,
    'days', v_days,
    'totals', v_totals,
    'daily', v_daily
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_translation_usage_summary(integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_translation_usage_summary(integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.havkar_translation_usage_summary(integer) IS
  'Owner-only translation usage rollups for cost monitoring.';
