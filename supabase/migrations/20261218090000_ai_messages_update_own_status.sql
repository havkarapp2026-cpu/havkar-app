-- Allow owners to update their own AI message rows (status complete after Continue finishes).
-- Does not change prices, quotas, spend caps, or sales.

GRANT UPDATE ON TABLE public.ai_messages TO authenticated;

DROP POLICY IF EXISTS ai_messages_update_own ON public.ai_messages;

CREATE POLICY ai_messages_update_own
  ON public.ai_messages
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid() AS uid) = user_id)
  WITH CHECK (
    ((SELECT auth.uid() AS uid) = user_id)
    AND (
      EXISTS (
        SELECT 1
        FROM public.ai_conversations conversation
        WHERE conversation.id = ai_messages.conversation_id
          AND conversation.user_id = (SELECT auth.uid() AS uid)
          AND conversation.deleted_at IS NULL
      )
    )
    AND (
      (attachment_path IS NULL)
      OR (lower(split_part(attachment_path, '/'::text, 1)) = lower(((SELECT auth.uid() AS uid))::text))
    )
    AND (
      (image_path IS NULL)
      OR (lower(split_part(image_path, '/'::text, 1)) = lower(((SELECT auth.uid() AS uid))::text))
    )
  );
