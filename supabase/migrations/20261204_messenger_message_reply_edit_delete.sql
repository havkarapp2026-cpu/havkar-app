-- Messenger message reply / edit / soft-delete (Production schema).
-- Preserves existing send ACL; adds optional reply_to and owner-only edit/delete.

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid NULL REFERENCES public.messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deleted_by uuid NULL;

CREATE INDEX IF NOT EXISTS messages_reply_to_idx
  ON public.messages (reply_to_message_id)
  WHERE reply_to_message_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.havkar_edit_chat_message(
  p_message_id uuid,
  p_message_text text
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  original_text text := trim(coalesce(p_message_text, ''));
  updated public.messages%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF original_text IS NULL OR length(original_text) = 0 THEN
    RAISE EXCEPTION 'empty_message' USING ERRCODE = '22023';
  END IF;
  IF char_length(original_text) > 4000 THEN
    RAISE EXCEPTION 'message_too_long' USING ERRCODE = '22023';
  END IF;

  UPDATE public.messages m
  SET
    message_text = original_text,
    edited_at = now(),
    translated_text = NULL,
    translation_target_lang = NULL,
    translation_source_lang = NULL
  WHERE m.id = p_message_id
    AND m.sender_id = uid
    AND m.deleted_at IS NULL
  RETURNING * INTO updated;

  IF updated.id IS NULL THEN
    RAISE EXCEPTION 'message_edit_forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_is_conversation_member(updated.conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  RETURN updated;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_edit_chat_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_edit_chat_message(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_soft_delete_chat_message(
  p_message_id uuid
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  updated public.messages%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.messages m
  SET
    deleted_at = now(),
    deleted_by = uid,
    message_text = CASE
      WHEN m.sender_id = uid THEN m.message_text
      ELSE m.message_text
    END
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL
    AND (
      m.sender_id = uid
      OR public.havkar_is_conversation_member(m.conversation_id)
    )
  RETURNING * INTO updated;

  IF updated.id IS NULL THEN
    RAISE EXCEPTION 'message_delete_forbidden' USING ERRCODE = '42501';
  END IF;

  -- Only sender may soft-delete (strict).
  IF updated.sender_id <> uid THEN
    RAISE EXCEPTION 'message_delete_forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN updated;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_soft_delete_chat_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_soft_delete_chat_message(uuid) TO authenticated;

-- NOTE: Production also received an updated havkar_send_chat_message(..., p_reply_to_message_id uuid)
-- applied via Supabase MCP apply_migration messenger_message_reply_edit_delete (2026-12-04).
-- Clients may pass p_reply_to_message_id when sending.
