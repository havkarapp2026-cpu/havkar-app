-- Fix: messenger_stories SELECT used inline EXISTS on messenger_contacts.
-- Under RLS, viewers cannot read the owner's contact book, so peers never saw stories.
-- Use SECURITY DEFINER helper havkar_can_view_messenger_story(id) instead.

DROP POLICY IF EXISTS messenger_stories_owner_select ON public.messenger_stories;
CREATE POLICY messenger_stories_owner_select
  ON public.messenger_stories
  FOR SELECT
  TO authenticated
  USING (public.havkar_can_view_messenger_story(id));

-- Storage story media read: also route through the definer helper (by path).
CREATE OR REPLACE FUNCTION public.havkar_can_view_messenger_story_media(p_media_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.messenger_stories s
    WHERE s.media_path = nullif(btrim(coalesce(p_media_path, '')), '')
      AND public.havkar_can_view_messenger_story(s.id)
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_can_view_messenger_story_media(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_can_view_messenger_story_media(text) TO authenticated, service_role;

DROP POLICY IF EXISTS messenger_social_storage_active_story_read ON storage.objects;
CREATE POLICY messenger_social_storage_active_story_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'messenger-social'
    AND public.havkar_can_view_messenger_story_media(name)
  );

COMMENT ON FUNCTION public.havkar_can_view_messenger_story_media(text) IS
  'SECURITY DEFINER: whether auth.uid() may read a messenger-social object path tied to an active visible story.';
