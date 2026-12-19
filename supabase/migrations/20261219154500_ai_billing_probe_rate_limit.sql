-- Global server-side rate limit for HAVKAR AI billing probes.
-- Isolate memory is not used. Sales, prices, and tax flags are unchanged.

CREATE TABLE IF NOT EXISTS havkar_private.ai_billing_probe_rate (
  user_id uuid PRIMARY KEY,
  window_start timestamp with time zone NOT NULL,
  hits integer NOT NULL DEFAULT 0,
  CONSTRAINT ai_billing_probe_rate_hits_nonneg CHECK (hits >= 0)
);

ALTER TABLE havkar_private.ai_billing_probe_rate ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE havkar_private.ai_billing_probe_rate
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE havkar_private.ai_billing_probe_rate
  TO service_role;

COMMENT ON TABLE havkar_private.ai_billing_probe_rate IS
  'Per-user 60s probe window shared across Edge isolates. service_role only.';

CREATE OR REPLACE FUNCTION public.consume_ai_billing_probe_rate(p_user_id uuid)
RETURNS TABLE(allowed boolean, retry_after integer)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamp with time zone := pg_catalog.clock_timestamp();
  v_window interval := interval '60 seconds';
  v_max integer := 8;
  v_start timestamp with time zone;
  v_hits integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid billing probe rate request' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  SELECT rate_row.window_start, rate_row.hits
  INTO v_start, v_hits
  FROM havkar_private.ai_billing_probe_rate AS rate_row
  WHERE rate_row.user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_start + v_window <= v_now THEN
    INSERT INTO havkar_private.ai_billing_probe_rate AS rate_row (user_id, window_start, hits)
    VALUES (p_user_id, v_now, 1)
    ON CONFLICT (user_id) DO UPDATE
    SET window_start = EXCLUDED.window_start,
        hits = 1;
    allowed := TRUE;
    retry_after := 0;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_hits >= v_max THEN
    allowed := FALSE;
    retry_after := GREATEST(
      1,
      pg_catalog.ceil(pg_catalog.date_part('epoch', (v_start + v_window) - v_now))::integer
    );
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE havkar_private.ai_billing_probe_rate AS rate_row
  SET hits = rate_row.hits + 1
  WHERE rate_row.user_id = p_user_id;

  allowed := TRUE;
  retry_after := 0;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_billing_probe_rate(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_billing_probe_rate(uuid)
  TO service_role;
