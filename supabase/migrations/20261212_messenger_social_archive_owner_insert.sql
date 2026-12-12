-- Allow story owners to insert into their private archive (expire RPC already can via definer).
DROP POLICY IF EXISTS messenger_story_archive_owner_insert ON public.messenger_story_archive;
CREATE POLICY messenger_story_archive_owner_insert
  ON public.messenger_story_archive FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
GRANT INSERT ON TABLE public.messenger_story_archive TO authenticated;
