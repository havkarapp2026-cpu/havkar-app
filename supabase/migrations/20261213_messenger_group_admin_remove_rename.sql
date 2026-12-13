-- Group admin: remove member + rename conversation (owner/admin ACL).
-- Complements havkar_invite_conversation_member / havkar_set_participant_role / havkar_leave_conversation.

CREATE OR REPLACE FUNCTION public.havkar_remove_conversation_member(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  my_role text;
  target_role text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_conversation_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid_args' USING ERRCODE = '22023';
  END IF;
  IF p_user_id = uid THEN
    RAISE EXCEPTION 'use_leave' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO my_role
  FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = uid;
  IF my_role IS NULL OR my_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'remove_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO target_role
  FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
  IF target_role IS NULL THEN
    RAISE EXCEPTION 'participant_missing' USING ERRCODE = 'P0002';
  END IF;
  IF target_role = 'owner' THEN
    RAISE EXCEPTION 'cannot_remove_owner' USING ERRCODE = '42501';
  END IF;
  IF target_role = 'admin' AND my_role <> 'owner' THEN
    RAISE EXCEPTION 'owner_only' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_remove_conversation_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_remove_conversation_member(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_rename_conversation(
  p_conversation_id uuid,
  p_title text
)
RETURNS public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  my_role text;
  title_clean text := left(btrim(coalesce(p_title, '')), 120);
  row public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_conversation_id IS NULL OR title_clean = '' THEN
    RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO my_role
  FROM public.conversation_participants
  WHERE conversation_id = p_conversation_id AND user_id = uid;
  IF my_role IS NULL OR my_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'rename_forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.conversations
  SET title = title_clean,
      updated_at = now()
  WHERE id = p_conversation_id
  RETURNING * INTO row;

  IF row.id IS NULL THEN
    RAISE EXCEPTION 'conversation_missing' USING ERRCODE = 'P0002';
  END IF;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_rename_conversation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_rename_conversation(uuid, text) TO authenticated;
