-- Durable per-user HAVKAR AI memory and subscription expiry.
-- Does not change prices, request caps, spend caps, or payment collection.

ALTER TABLE public.ai_subscriptions
  DROP CONSTRAINT IF EXISTS ai_subscriptions_status;

ALTER TABLE public.ai_subscriptions
  ADD CONSTRAINT ai_subscriptions_status
  CHECK (status = ANY (ARRAY[
    'free'::text,
    'incomplete'::text,
    'active'::text,
    'past_due'::text,
    'canceled'::text,
    'unpaid'::text,
    'expired'::text
  ]));

CREATE TABLE IF NOT EXISTS public.ai_memory_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content text NOT NULL,
  source text NOT NULL DEFAULT 'user',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ai_memories_content_len CHECK (char_length(content) BETWEEN 1 AND 280),
  CONSTRAINT ai_memories_source_check CHECK (source = ANY (ARRAY['user'::text, 'chat'::text]))
);

CREATE INDEX IF NOT EXISTS ai_memories_user_updated_idx
  ON public.ai_memories (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS havkar_private.ai_payment_settlements (
  settlement_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_code text NOT NULL,
  method text NOT NULL,
  currency text,
  confirmed_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ai_payment_settlements_plan CHECK (plan_code = ANY (ARRAY['plus'::text, 'pro'::text, 'business'::text])),
  CONSTRAINT ai_payment_settlements_method CHECK (method = ANY (ARRAY['stripe'::text, 'xlm'::text])),
  CONSTRAINT ai_payment_settlements_id_len CHECK (char_length(settlement_id) BETWEEN 1 AND 180)
);

ALTER TABLE public.ai_memory_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE havkar_private.ai_payment_settlements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ai_memory_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ai_memories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE havkar_private.ai_payment_settlements FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.ai_memory_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_memories TO authenticated;
GRANT ALL ON TABLE public.ai_memory_settings TO service_role;
GRANT ALL ON TABLE public.ai_memories TO service_role;
GRANT ALL ON TABLE havkar_private.ai_payment_settlements TO service_role;

DROP POLICY IF EXISTS ai_memory_settings_select_own ON public.ai_memory_settings;
DROP POLICY IF EXISTS ai_memory_settings_insert_own ON public.ai_memory_settings;
DROP POLICY IF EXISTS ai_memory_settings_update_own ON public.ai_memory_settings;
DROP POLICY IF EXISTS ai_memories_select_own ON public.ai_memories;
DROP POLICY IF EXISTS ai_memories_insert_own ON public.ai_memories;
DROP POLICY IF EXISTS ai_memories_update_own ON public.ai_memories;
DROP POLICY IF EXISTS ai_memories_delete_own ON public.ai_memories;

CREATE POLICY ai_memory_settings_select_own
  ON public.ai_memory_settings
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE POLICY ai_memory_settings_insert_own
  ON public.ai_memory_settings
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE POLICY ai_memory_settings_update_own
  ON public.ai_memory_settings
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE POLICY ai_memories_select_own
  ON public.ai_memories
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE POLICY ai_memories_insert_own
  ON public.ai_memories
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE POLICY ai_memories_update_own
  ON public.ai_memories
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE POLICY ai_memories_delete_own
  ON public.ai_memories
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION havkar_private.ai_memories_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*)::integer
  INTO v_count
  FROM public.ai_memories
  WHERE user_id = NEW.user_id
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF v_count >= 40 THEN
    RAISE EXCEPTION 'memory limit reached' USING ERRCODE = 'P0001';
  END IF;

  NEW.content := btrim(NEW.content);
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ai_memories_limit_ins ON public.ai_memories;
DROP TRIGGER IF EXISTS ai_memories_limit_upd ON public.ai_memories;

CREATE TRIGGER ai_memories_limit_ins
  BEFORE INSERT ON public.ai_memories
  FOR EACH ROW
  EXECUTE FUNCTION havkar_private.ai_memories_limit();

CREATE TRIGGER ai_memories_limit_upd
  BEFORE UPDATE ON public.ai_memories
  FOR EACH ROW
  EXECUTE FUNCTION havkar_private.ai_memories_limit();

CREATE OR REPLACE FUNCTION public.expire_ai_subscriptions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.ai_subscriptions
  SET
    status = 'expired',
    plan_code = 'free',
    cancel_at_period_end = false,
    updated_at = pg_catalog.now()
  WHERE status IN ('active', 'past_due', 'unpaid')
    AND current_period_end IS NOT NULL
    AND current_period_end <= pg_catalog.now();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_ai_subscriptions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_ai_subscriptions() TO service_role;

CREATE OR REPLACE FUNCTION public.confirm_ai_payment_settlement(
  p_settlement_id text,
  p_user_id uuid,
  p_plan_code text,
  p_method text,
  p_currency text,
  p_period_end timestamp with time zone
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inserted boolean := false;
BEGIN
  IF p_settlement_id IS NULL
     OR char_length(p_settlement_id) < 1
     OR char_length(p_settlement_id) > 180
     OR p_user_id IS NULL
     OR p_plan_code NOT IN ('plus', 'pro', 'business')
     OR p_method NOT IN ('stripe', 'xlm')
     OR p_period_end IS NULL
     OR p_period_end <= pg_catalog.now()
  THEN
    RETURN FALSE;
  END IF;

  BEGIN
    INSERT INTO havkar_private.ai_payment_settlements (
      settlement_id, user_id, plan_code, method, currency
    ) VALUES (
      p_settlement_id, p_user_id, p_plan_code, p_method, p_currency
    );
    v_inserted := true;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN FALSE;
  END;

  IF v_inserted IS NOT TRUE THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.ai_subscriptions AS subscription (
    user_id, plan_code, status, current_period_end, cancel_at_period_end, updated_at
  ) VALUES (
    p_user_id, p_plan_code, 'active', p_period_end, false, pg_catalog.now()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    plan_code = EXCLUDED.plan_code,
    status = 'active',
    current_period_end = EXCLUDED.current_period_end,
    cancel_at_period_end = false,
    updated_at = pg_catalog.now();

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_ai_payment_settlement(text, uuid, text, text, text, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_ai_payment_settlement(text, uuid, text, text, text, timestamp with time zone) TO service_role;
