-- HAVKAR Messenger Workstream G / item 3: E2EE scaffold (OFF / inert).
-- Additive only. Does NOT enable encryption. Does NOT rewrite message bodies.
-- e2ee_v NULL or 0 = legacy plaintext in message_text (current production path).
-- Ciphertext columns stay unused until an audited protocol is verified.

-- ---------------------------------------------------------------------------
-- 1) Inert columns on messages (nullable; send path unchanged)
-- ---------------------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS e2ee_v smallint NULL,
  ADD COLUMN IF NOT EXISTS ciphertext text NULL,
  ADD COLUMN IF NOT EXISTS e2ee_envelope jsonb NULL;

COMMENT ON COLUMN public.messages.e2ee_v IS
  'NULL/0 = plaintext legacy (message_text). >=1 reserved for future E2EE protocol version. Public E2EE flag stays OFF until verified.';

COMMENT ON COLUMN public.messages.ciphertext IS
  'Reserved for opaque E2EE ciphertext. UNUSED while E2EE public flag is OFF. Do not treat as encrypted content yet.';

COMMENT ON COLUMN public.messages.e2ee_envelope IS
  'Reserved for E2EE metadata (ratchet headers, device ids). UNUSED while E2EE public flag is OFF.';

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_e2ee_v_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_e2ee_v_check
  CHECK (e2ee_v IS NULL OR e2ee_v >= 0);

COMMENT ON TABLE public.messages IS
  'Messenger messages. Current production: plaintext at rest (TLS in transit + RLS). E2EE columns are scaffold-only and unused. NOT end-to-end encrypted. Do not claim E2EE without an audited protocol and PUBLIC_ENABLED=true.';

-- ---------------------------------------------------------------------------
-- 2) Feature flag row (server-side honesty; cannot secretly enable client crypto)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messenger_feature_flags (
  flag_key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  notes text NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.messenger_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_feature_flags FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.messenger_feature_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.messenger_feature_flags TO authenticated;
GRANT ALL ON TABLE public.messenger_feature_flags TO service_role;

DROP POLICY IF EXISTS "messenger_feature_flags_select_authenticated"
  ON public.messenger_feature_flags;
CREATE POLICY "messenger_feature_flags_select_authenticated"
  ON public.messenger_feature_flags
  FOR SELECT
  TO authenticated
  USING (true);

INSERT INTO public.messenger_feature_flags (flag_key, enabled, notes)
VALUES (
  'e2ee_public',
  false,
  'Public E2EE stays OFF until audited protocol + legacy dual-read + recovery + call/file paths verified. Client also hard-gates PUBLIC_ENABLED=false.'
)
ON CONFLICT (flag_key) DO UPDATE
SET
  enabled = EXCLUDED.enabled,
  notes = EXCLUDED.notes,
  updated_at = now();

-- ---------------------------------------------------------------------------
-- 3) Owner ops snapshot — keep aggregates only; honest E2EE fields
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_messenger_owner_ops_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  owner_id uuid := '9b34b0bb-271a-49ee-aeb7-a9d28be06a06'::uuid;
  result jsonb;
  e2ee_flag boolean := false;
BEGIN
  IF uid IS NULL OR uid <> owner_id THEN
    RAISE EXCEPTION 'owner_only' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(enabled, false) INTO e2ee_flag
  FROM public.messenger_feature_flags
  WHERE flag_key = 'e2ee_public';

  SELECT jsonb_build_object(
    'ok', true,
    'privacy', 'aggregates_only_no_message_bodies',
    'messages_total', (SELECT COUNT(*)::int FROM public.messages),
    'messages_deleted_soft', (SELECT COUNT(*)::int FROM public.messages WHERE deleted_at IS NOT NULL),
    'messages_e2ee_v_nonzero', (
      SELECT COUNT(*)::int FROM public.messages WHERE e2ee_v IS NOT NULL AND e2ee_v > 0
    ),
    'conversations_total', (SELECT COUNT(*)::int FROM public.conversations),
    'push_tokens_active', (SELECT COUNT(*)::int FROM public.havkar_push_device_tokens WHERE revoked_at IS NULL),
    'push_tokens_revoked', (SELECT COUNT(*)::int FROM public.havkar_push_device_tokens WHERE revoked_at IS NOT NULL),
    'abuse_open', (SELECT COUNT(*)::int FROM public.messenger_abuse_reports WHERE status = 'open'),
    'rate_hits_last_hour', (
      SELECT COALESCE(SUM(hit_count), 0)::int
      FROM public.messenger_rate_buckets
      WHERE window_start > now() - interval '1 hour'
    ),
    'push_dedupe_last_hour', (
      SELECT COUNT(*)::int
      FROM public.messenger_push_dedupe
      WHERE created_at > now() - interval '1 hour'
    ),
    'e2ee_status', 'not_implemented_plaintext_at_rest_tls_plus_rls',
    'e2ee_public_enabled', COALESCE(e2ee_flag, false),
    'e2ee_scaffold', true,
    'generated_at', now()
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_owner_ops_snapshot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_owner_ops_snapshot() TO authenticated;
