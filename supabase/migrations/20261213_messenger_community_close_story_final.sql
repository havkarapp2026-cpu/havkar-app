-- Community admin RPCs, close-friends story audience, story delete/react, join requests.
-- Non-destructive: additive columns + SECURITY DEFINER RPCs.

ALTER TABLE public.messenger_contacts
  ADD COLUMN IF NOT EXISTS is_close_friend boolean NOT NULL DEFAULT false;

ALTER TABLE public.messenger_communities
  ADD COLUMN IF NOT EXISTS join_mode text NOT NULL DEFAULT 'invite',
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'messenger_communities_join_mode_check'
  ) THEN
    ALTER TABLE public.messenger_communities
      ADD CONSTRAINT messenger_communities_join_mode_check
      CHECK (join_mode IN ('invite', 'request'));
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.messenger_story_views
  ADD COLUMN IF NOT EXISTS reaction text NULL;

CREATE TABLE IF NOT EXISTS public.messenger_community_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id uuid NOT NULL REFERENCES public.messenger_communities (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz NULL,
  resolved_by uuid NULL REFERENCES auth.users (id) ON DELETE SET NULL,
  CONSTRAINT messenger_community_join_requests_status_check
    CHECK (status IN ('pending', 'approved', 'rejected')),
  CONSTRAINT messenger_community_join_requests_unique_pending
    UNIQUE (community_id, user_id)
);

ALTER TABLE public.messenger_community_join_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_community_join_requests_select ON public.messenger_community_join_requests;
CREATE POLICY messenger_community_join_requests_select
  ON public.messenger_community_join_requests FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.messenger_community_members m
      WHERE m.community_id = messenger_community_join_requests.community_id
        AND m.user_id = (SELECT auth.uid())
        AND m.role IN ('owner', 'admin')
    )
  );

REVOKE ALL ON TABLE public.messenger_community_join_requests FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.messenger_community_join_requests TO authenticated;
GRANT ALL ON TABLE public.messenger_community_join_requests TO service_role;

-- Story visibility: honour audience=close via is_close_friend on owner's contact row.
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
              AND (
                s.audience = 'contacts'
                OR (s.audience = 'close' AND c.is_close_friend = true)
                OR s.audience = 'everyone_selected'
              )
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_can_view_messenger_story(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_can_view_messenger_story(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.havkar_set_close_friend(
  p_contact_user_id uuid,
  p_is_close boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_contact_user_id IS NULL THEN
    RAISE EXCEPTION 'contact_required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.messenger_contacts
  SET is_close_friend = COALESCE(p_is_close, false), updated_at = now()
  WHERE owner_id = uid AND contact_user_id = p_contact_user_id;
  IF NOT FOUND THEN
    INSERT INTO public.messenger_contacts (
      owner_id, contact_user_id, display_name, is_havkar, source, is_close_friend
    )
    VALUES (uid, p_contact_user_id, '', true, 'manual', COALESCE(p_is_close, false));
  END IF;
  RETURN jsonb_build_object('ok', true, 'contact_user_id', p_contact_user_id, 'is_close_friend', COALESCE(p_is_close, false));
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_set_close_friend(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_set_close_friend(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_delete_messenger_story(p_story_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  n integer;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  UPDATE public.messenger_stories
  SET deleted_at = now()
  WHERE id = p_story_id AND owner_id = uid AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n < 1 THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('ok', true, 'story_id', p_story_id);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_delete_messenger_story(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_delete_messenger_story(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_react_messenger_story(
  p_story_id uuid,
  p_reaction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  r text := left(btrim(coalesce(p_reaction, '')), 16);
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_can_view_messenger_story(p_story_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.messenger_story_views (story_id, viewer_id, viewed_at, reaction)
  VALUES (p_story_id, uid, now(), NULLIF(r, ''))
  ON CONFLICT (story_id, viewer_id) DO UPDATE
  SET reaction = EXCLUDED.reaction, viewed_at = now();
  RETURN jsonb_build_object('ok', true, 'story_id', p_story_id, 'reaction', NULLIF(r, ''));
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_react_messenger_story(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_react_messenger_story(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_is_community_admin(p_community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.messenger_community_members m
    WHERE m.community_id = p_community_id
      AND m.user_id = (SELECT auth.uid())
      AND m.role IN ('owner', 'admin')
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_is_community_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_is_community_admin(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.havkar_set_community_member_role(
  p_community_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  next_role text := lower(btrim(coalesce(p_role, 'member')));
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF next_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'invalid_role' USING ERRCODE = '22023';
  END IF;
  IF NOT public.havkar_is_community_admin(p_community_id) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.messenger_community_members
    WHERE community_id = p_community_id AND user_id = uid AND role = 'owner'
  ) AND next_role = 'admin' THEN
    RAISE EXCEPTION 'owner_required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.messenger_community_members
  SET role = next_role
  WHERE community_id = p_community_id AND user_id = p_user_id AND role <> 'owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_set_community_member_role(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_set_community_member_role(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_remove_community_member(
  p_community_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF NOT public.havkar_is_community_admin(p_community_id) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = uid THEN
    RAISE EXCEPTION 'use_leave' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.messenger_community_members
  WHERE community_id = p_community_id AND user_id = p_user_id AND role <> 'owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_remove_community_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_remove_community_member(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_transfer_community_ownership(
  p_community_id uuid,
  p_new_owner_id uuid,
  p_confirm text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF lower(btrim(coalesce(p_confirm, ''))) <> 'transfer' THEN
    RAISE EXCEPTION 'confirm_required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.messenger_community_members
    WHERE community_id = p_community_id AND user_id = uid AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'owner_required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.messenger_community_members
    WHERE community_id = p_community_id AND user_id = p_new_owner_id
  ) THEN
    RAISE EXCEPTION 'new_owner_not_member' USING ERRCODE = '22023';
  END IF;
  UPDATE public.messenger_community_members SET role = 'admin'
  WHERE community_id = p_community_id AND user_id = uid;
  UPDATE public.messenger_community_members SET role = 'owner'
  WHERE community_id = p_community_id AND user_id = p_new_owner_id;
  UPDATE public.messenger_communities SET owner_id = p_new_owner_id, updated_at = now()
  WHERE id = p_community_id;
  RETURN jsonb_build_object('ok', true, 'owner_id', p_new_owner_id);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_transfer_community_ownership(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_transfer_community_ownership(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_leave_community(p_community_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  r text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT role INTO r FROM public.messenger_community_members
  WHERE community_id = p_community_id AND user_id = uid;
  IF r IS NULL THEN RAISE EXCEPTION 'not_member' USING ERRCODE = 'P0002'; END IF;
  IF r = 'owner' THEN
    RAISE EXCEPTION 'owner_must_transfer' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.messenger_community_members
  WHERE community_id = p_community_id AND user_id = uid;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_leave_community(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_leave_community(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_delete_community(p_community_id uuid, p_confirm text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF lower(btrim(coalesce(p_confirm, ''))) <> 'delete' THEN
    RAISE EXCEPTION 'confirm_required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.messenger_communities c
    WHERE c.id = p_community_id AND c.owner_id = uid AND c.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'owner_required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.messenger_communities
  SET deleted_at = now(), updated_at = now()
  WHERE id = p_community_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_delete_community(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_delete_community(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_request_community_join(p_community_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  mode text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT join_mode INTO mode FROM public.messenger_communities
  WHERE id = p_community_id AND deleted_at IS NULL;
  IF mode IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF public.havkar_is_community_member(p_community_id) THEN
    RETURN jsonb_build_object('ok', true, 'status', 'already_member');
  END IF;
  IF mode <> 'request' THEN
    RAISE EXCEPTION 'invite_only' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.messenger_community_join_requests (community_id, user_id, status)
  VALUES (p_community_id, uid, 'pending')
  ON CONFLICT (community_id, user_id) DO UPDATE
  SET status = 'pending', resolved_at = NULL, resolved_by = NULL, created_at = now()
  WHERE messenger_community_join_requests.status <> 'pending';
  RETURN jsonb_build_object('ok', true, 'status', 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_request_community_join(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_request_community_join(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_resolve_community_join_request(
  p_request_id uuid,
  p_approve boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  req public.messenger_community_join_requests%ROWTYPE;
  new_status text := CASE WHEN COALESCE(p_approve, false) THEN 'approved' ELSE 'rejected' END;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO req FROM public.messenger_community_join_requests WHERE id = p_request_id;
  IF req.id IS NULL OR req.status <> 'pending' THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.havkar_is_community_admin(req.community_id) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.messenger_community_join_requests
  SET status = new_status, resolved_at = now(), resolved_by = uid
  WHERE id = p_request_id;
  IF new_status = 'approved' THEN
    INSERT INTO public.messenger_community_members (community_id, user_id, role)
    VALUES (req.community_id, req.user_id, 'member')
    ON CONFLICT (community_id, user_id) DO NOTHING;
    IF EXISTS (
      SELECT 1 FROM public.messenger_communities c
      WHERE c.id = req.community_id AND c.announce_conversation_id IS NOT NULL
    ) THEN
      INSERT INTO public.conversation_participants (conversation_id, user_id, role)
      SELECT c.announce_conversation_id, req.user_id, 'member'
      FROM public.messenger_communities c WHERE c.id = req.community_id
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', new_status);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_resolve_community_join_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_resolve_community_join_request(uuid, boolean) TO authenticated;