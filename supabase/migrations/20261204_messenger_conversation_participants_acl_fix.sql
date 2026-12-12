-- Fix Staging ACL: messages RLS referenced conversation_participants while
-- authenticated lacked SELECT grants and the table had no policies.
-- Applied on havkar-staging (keglioewbkgdabsizvys) during Owner-final unify.

GRANT SELECT, INSERT, DELETE ON TABLE public.conversation_participants TO authenticated;

DROP POLICY IF EXISTS conversation_participants_select_member ON public.conversation_participants;
CREATE POLICY conversation_participants_select_member
  ON public.conversation_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id
        AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
    )
    OR public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS conversation_participants_insert_member ON public.conversation_participants;
CREATE POLICY conversation_participants_insert_member
  ON public.conversation_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id
        AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS conversation_participants_delete_self ON public.conversation_participants;
CREATE POLICY conversation_participants_delete_self
  ON public.conversation_participants
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
