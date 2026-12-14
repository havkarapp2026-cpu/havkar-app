-- HAVKAR Messages-simple (Owner 2026-12-14):
-- Reject creation of new messenger call sessions at the DB RPC layer.
-- Does NOT delete historical call rows. Existing end/list RPCs remain.
-- Production signature: (p_conversation_id, p_callee_id, p_modality)
CREATE OR REPLACE FUNCTION public.havkar_create_messenger_call_session(
  p_conversation_id uuid,
  p_callee_id uuid,
  p_modality text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RAISE EXCEPTION 'messages_only_calls_disabled'
    USING ERRCODE = 'P0001',
          HINT = 'HAVKAR Messages no longer creates call sessions.';
END;
$$;

-- Staging / older signature variant (p_callee_id, p_conversation_id, p_call_kind)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'havkar_create_messenger_call_session'
      AND pg_get_function_identity_arguments(p.oid) = 'p_callee_id uuid, p_conversation_id uuid, p_call_kind text'
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.havkar_create_messenger_call_session(
        p_callee_id uuid,
        p_conversation_id uuid DEFAULT NULL,
        p_call_kind text DEFAULT 'voice'
      )
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public
      AS $body$
      BEGIN
        RAISE EXCEPTION 'messages_only_calls_disabled'
          USING ERRCODE = 'P0001',
                HINT = 'HAVKAR Messages no longer creates call sessions.';
      END;
      $body$;
    $fn$;
  END IF;
END $$;

COMMENT ON FUNCTION public.havkar_create_messenger_call_session(uuid, uuid, text) IS
  'Messages-simple: permanently rejects new messenger call sessions (Owner 2026-12-14).';
