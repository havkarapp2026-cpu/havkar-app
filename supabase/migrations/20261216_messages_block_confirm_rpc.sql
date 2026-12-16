-- Explicit named-target block. Direct inserts remain possible for older clients
-- only until this release; the messenger UI now requires confirmation and this RPC.
-- Owner contact blocks need a second confirm token.

CREATE OR REPLACE FUNCTION public.havkar_block_user(
  p_blocked_id uuid,
  p_confirm text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  owner_id uuid := '9b34b0bb-271a-49ee-aeb7-a9d28be06a06';
  expected text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_blocked_id IS NULL OR p_blocked_id = uid THEN
    RAISE EXCEPTION 'invalid_block_target' USING ERRCODE = '22023';
  END IF;

  IF p_blocked_id = owner_id THEN
    expected := 'BLOCK OWNER:' || p_blocked_id::text;
  ELSE
    expected := 'BLOCK:' || p_blocked_id::text;
  END IF;

  IF coalesce(p_confirm, '') IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'block_confirm_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (uid, p_blocked_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'blocked_id', p_blocked_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_block_user(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_block_user(uuid, text) TO authenticated;

-- Confirm token is enforced by the RPC. Direct inserts skip that check.
REVOKE INSERT ON TABLE public.user_blocks FROM authenticated;
DROP POLICY IF EXISTS user_blocks_insert_own ON public.user_blocks;

COMMENT ON FUNCTION public.havkar_block_user(uuid, text) IS
  'Blocks one explicit user after a matching confirm token. Owner blocks need BLOCK OWNER:<uuid>.';
