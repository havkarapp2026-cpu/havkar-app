-- Workstream E re-audit of Worker D messenger social tables.
-- Non-destructive: no DROP TABLE, no DELETE of user rows.
-- Critical fix: stories SELECT was world-readable to any authenticated user.

-- ---------------------------------------------------------------------------
-- 1) Helper: can the current user view a story row?
--    contacts / close / everyone_selected all require being in owner's
--    contact book (contact_user_id), not hidden, not muted, and not expired.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_can_view_messenger_story(p_story_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.messenger_stories s
    WHERE s.id = p_story_id
      AND (
        s.owner_id = (SELECT auth.uid())
        OR (
          s.deleted_at IS NULL
          AND s.expires_at > now()
          AND (SELECT auth.uid()) IS NOT NULL
          AND NOT ((SELECT auth.uid()) = ANY (COALESCE(s.hide_user_ids, '{}'::uuid[])))
          AND NOT EXISTS (
            SELECT 1
            FROM public.messenger_story_mutes m
            WHERE m.owner_id = (SELECT auth.uid())
              AND m.muted_user_id = s.owner_id
          )
          AND EXISTS (
            SELECT 1
            FROM public.messenger_contacts c
            WHERE c.owner_id = s.owner_id
              AND c.contact_user_id = (SELECT auth.uid())
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_can_view_messenger_story(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_can_view_messenger_story(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2) Replace overly-permissive stories SELECT
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS messenger_stories_owner_select ON public.messenger_stories;
CREATE POLICY messenger_stories_owner_select
  ON public.messenger_stories
  FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (
      deleted_at IS NULL
      AND expires_at > now()
      AND NOT ((SELECT auth.uid()) = ANY (COALESCE(hide_user_ids, '{}'::uuid[])))
      AND NOT EXISTS (
        SELECT 1
        FROM public.messenger_story_mutes m
        WHERE m.owner_id = (SELECT auth.uid())
          AND m.muted_user_id = messenger_stories.owner_id
      )
      AND EXISTS (
        SELECT 1
        FROM public.messenger_contacts c
        WHERE c.owner_id = messenger_stories.owner_id
          AND c.contact_user_id = (SELECT auth.uid())
      )
    )
  );

-- Story views: only if the viewer can actually see the story
DROP POLICY IF EXISTS messenger_story_views_insert ON public.messenger_story_views;
CREATE POLICY messenger_story_views_insert
  ON public.messenger_story_views
  FOR INSERT
  TO authenticated
  WITH CHECK (
    viewer_id = (SELECT auth.uid())
    AND public.havkar_can_view_messenger_story(story_id)
  );

-- Live locations: hide stopped/expired from peer SELECT (sharer still sees own via sharer update path)
DROP POLICY IF EXISTS messenger_live_locations_member_select ON public.messenger_live_locations;
CREATE POLICY messenger_live_locations_member_select
  ON public.messenger_live_locations
  FOR SELECT
  TO authenticated
  USING (
    havkar_is_conversation_member(conversation_id)
    AND (
      sharer_id = (SELECT auth.uid())
      OR (
        stopped_at IS NULL
        AND expires_at > now()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 3) FORCE RLS + tighten destructive grants on D tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.messenger_communities FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_community_groups FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_community_members FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_contact_sync_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_live_locations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_stories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_archive FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_mutes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_prefs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_views FORCE ROW LEVEL SECURITY;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_communities FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_community_groups FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_community_members FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_contacts FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_contact_sync_sessions FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_live_locations FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_stories FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_story_archive FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_story_mutes FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_story_prefs FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_story_views FROM authenticated;

-- Communities/members/groups: client writes go through SECURITY DEFINER RPCs only
REVOKE INSERT, UPDATE, DELETE ON TABLE public.messenger_communities FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.messenger_community_groups FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.messenger_community_members FROM authenticated;
GRANT SELECT ON TABLE public.messenger_communities TO authenticated;
GRANT SELECT ON TABLE public.messenger_community_groups TO authenticated;
GRANT SELECT ON TABLE public.messenger_community_members TO authenticated;

COMMENT ON TABLE public.messenger_stories IS
  'Stories: audience contacts/close/everyone_selected still require owner contact-book membership + mute/hide checks. NOT world-readable.';
