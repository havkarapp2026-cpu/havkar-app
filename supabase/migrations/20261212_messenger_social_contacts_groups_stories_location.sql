-- HAVKAR Messenger Workstream D: contacts, invites, groups/communities, stories, live location.
-- Additive + non-destructive. No DELETE of user data. Apply Staging first, then Production.
-- Group CALLS are out of scope (Workstream A).

-- ---------------------------------------------------------------------------
-- 0) Extensions / helpers
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.messenger_social_rate_buckets (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  hit_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, bucket, window_start),
  CONSTRAINT messenger_social_rate_buckets_bucket_len CHECK (char_length(bucket) BETWEEN 1 AND 64),
  CONSTRAINT messenger_social_rate_buckets_hits_nonneg CHECK (hit_count >= 0)
);

ALTER TABLE public.messenger_social_rate_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.messenger_social_rate_buckets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.messenger_social_rate_buckets TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_messenger_social_rate_allow(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  win_start timestamptz;
  cnt integer;
  key text;
BEGIN
  IF uid IS NULL THEN
    RETURN false;
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_window_seconds IS NULL OR p_window_seconds < 1 THEN
    RETURN false;
  END IF;
  key := left(btrim(coalesce(p_bucket, 'default')), 64);
  win_start := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);

  INSERT INTO public.messenger_social_rate_buckets (user_id, bucket, window_start, hit_count)
  VALUES (uid, key, win_start, 1)
  ON CONFLICT (user_id, bucket, window_start)
  DO UPDATE SET hit_count = public.messenger_social_rate_buckets.hit_count + 1
  RETURNING hit_count INTO cnt;

  RETURN cnt <= p_limit;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1) Verified phone (owner-only) + contact book (hashed phones, no scraping)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messenger_user_phones (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  e164 text NOT NULL,
  e164_hash text NOT NULL,
  verified_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_user_phones_e164_len CHECK (char_length(e164) BETWEEN 8 AND 20),
  CONSTRAINT messenger_user_phones_hash_len CHECK (char_length(e164_hash) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS messenger_user_phones_e164_hash_uidx
  ON public.messenger_user_phones (e164_hash);
CREATE UNIQUE INDEX IF NOT EXISTS messenger_user_phones_e164_uidx
  ON public.messenger_user_phones (e164);

ALTER TABLE public.messenger_user_phones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_user_phones_select_own ON public.messenger_user_phones;
CREATE POLICY messenger_user_phones_select_own
  ON public.messenger_user_phones FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS messenger_user_phones_upsert_own ON public.messenger_user_phones;
CREATE POLICY messenger_user_phones_insert_own
  ON public.messenger_user_phones FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS messenger_user_phones_update_own ON public.messenger_user_phones;
CREATE POLICY messenger_user_phones_update_own
  ON public.messenger_user_phones FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS messenger_user_phones_delete_own ON public.messenger_user_phones;
CREATE POLICY messenger_user_phones_delete_own
  ON public.messenger_user_phones FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_user_phones FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_user_phones TO authenticated;
GRANT ALL ON TABLE public.messenger_user_phones TO service_role;

CREATE TABLE IF NOT EXISTS public.messenger_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  contact_user_id uuid NULL REFERENCES auth.users (id) ON DELETE SET NULL,
  display_name text NOT NULL DEFAULT '',
  e164_hash text NULL,
  is_havkar boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_contacts_name_len CHECK (char_length(display_name) <= 120),
  CONSTRAINT messenger_contacts_source_check CHECK (source IN ('manual', 'sync', 'invite', 'qr')),
  CONSTRAINT messenger_contacts_hash_len CHECK (e164_hash IS NULL OR char_length(e164_hash) = 64)
);

CREATE INDEX IF NOT EXISTS messenger_contacts_owner_idx
  ON public.messenger_contacts (owner_id, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS messenger_contacts_owner_peer_uidx
  ON public.messenger_contacts (owner_id, contact_user_id)
  WHERE contact_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS messenger_contacts_owner_hash_uidx
  ON public.messenger_contacts (owner_id, e164_hash)
  WHERE e164_hash IS NOT NULL;

ALTER TABLE public.messenger_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_contacts_owner_all ON public.messenger_contacts;
CREATE POLICY messenger_contacts_owner_select
  ON public.messenger_contacts FOR SELECT TO authenticated
  USING (owner_id = auth.uid());
CREATE POLICY messenger_contacts_owner_insert
  ON public.messenger_contacts FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_contacts_owner_update
  ON public.messenger_contacts FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_contacts_owner_delete
  ON public.messenger_contacts FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_contacts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_contacts TO authenticated;
GRANT ALL ON TABLE public.messenger_contacts TO service_role;

CREATE TABLE IF NOT EXISTS public.messenger_contact_sync_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  consented_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz NULL,
  hash_count integer NOT NULL DEFAULT 0,
  matched_count integer NOT NULL DEFAULT 0,
  CONSTRAINT messenger_contact_sync_hash_count_nonneg CHECK (hash_count >= 0 AND hash_count <= 500),
  CONSTRAINT messenger_contact_sync_matched_nonneg CHECK (matched_count >= 0)
);

CREATE INDEX IF NOT EXISTS messenger_contact_sync_owner_idx
  ON public.messenger_contact_sync_sessions (owner_id, consented_at DESC);

ALTER TABLE public.messenger_contact_sync_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS messenger_contact_sync_owner ON public.messenger_contact_sync_sessions;
CREATE POLICY messenger_contact_sync_owner_select
  ON public.messenger_contact_sync_sessions FOR SELECT TO authenticated
  USING (owner_id = auth.uid());
CREATE POLICY messenger_contact_sync_owner_insert
  ON public.messenger_contact_sync_sessions FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_contact_sync_owner_update
  ON public.messenger_contact_sync_sessions FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_contact_sync_owner_delete
  ON public.messenger_contact_sync_sessions FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_contact_sync_sessions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_contact_sync_sessions TO authenticated;
GRANT ALL ON TABLE public.messenger_contact_sync_sessions TO service_role;

-- Official invite tokens (shareable; revocable; no auto-spam)
CREATE TABLE IF NOT EXISTS public.messenger_invite_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  purpose text NOT NULL DEFAULT 'app_invite',
  conversation_id uuid NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  max_uses integer NOT NULL DEFAULT 50,
  use_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_invite_tokens_purpose_check
    CHECK (purpose IN ('app_invite', 'group_invite', 'community_invite', 'qr')),
  CONSTRAINT messenger_invite_tokens_hash_len CHECK (char_length(token_hash) = 64),
  CONSTRAINT messenger_invite_tokens_uses CHECK (max_uses BETWEEN 1 AND 500 AND use_count >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS messenger_invite_tokens_hash_uidx
  ON public.messenger_invite_tokens (token_hash);
CREATE INDEX IF NOT EXISTS messenger_invite_tokens_creator_idx
  ON public.messenger_invite_tokens (creator_id, created_at DESC);

ALTER TABLE public.messenger_invite_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS messenger_invite_tokens_creator ON public.messenger_invite_tokens;
CREATE POLICY messenger_invite_tokens_creator_select
  ON public.messenger_invite_tokens FOR SELECT TO authenticated
  USING (creator_id = auth.uid());
-- Writes only via SECURITY DEFINER RPCs
REVOKE ALL ON TABLE public.messenger_invite_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.messenger_invite_tokens TO authenticated;
GRANT ALL ON TABLE public.messenger_invite_tokens TO service_role;

-- ---------------------------------------------------------------------------
-- 2) Group / community metadata + polls
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS photo_path text,
  ADD COLUMN IF NOT EXISTS community_id uuid,
  ADD COLUMN IF NOT EXISTS max_members integer NOT NULL DEFAULT 256;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'conversations_kind_check'
  ) THEN
    ALTER TABLE public.conversations DROP CONSTRAINT conversations_kind_check;
  END IF;
  ALTER TABLE public.conversations
    ADD CONSTRAINT conversations_kind_check
    CHECK (kind IS NULL OR kind IN ('dm', 'group', 'channel', 'community_announce'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.messenger_communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  photo_path text NULL,
  announce_conversation_id uuid NULL REFERENCES public.conversations (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_communities_title_len CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  CONSTRAINT messenger_communities_desc_len CHECK (char_length(description) <= 500)
);

ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_community_id_fkey;
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_community_id_fkey
  FOREIGN KEY (community_id) REFERENCES public.messenger_communities (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.messenger_community_members (
  community_id uuid NOT NULL REFERENCES public.messenger_communities (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id),
  CONSTRAINT messenger_community_members_role_check CHECK (role IN ('owner', 'admin', 'member'))
);

CREATE TABLE IF NOT EXISTS public.messenger_community_groups (
  community_id uuid NOT NULL REFERENCES public.messenger_communities (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, conversation_id)
);

ALTER TABLE public.messenger_communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_community_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_community_groups ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.havkar_is_community_member(p_community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.messenger_community_members m
    WHERE m.community_id = p_community_id AND m.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_is_community_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.havkar_is_community_member(uuid) TO authenticated, anon, service_role;

DROP POLICY IF EXISTS messenger_communities_member_select ON public.messenger_communities;
CREATE POLICY messenger_communities_member_select
  ON public.messenger_communities FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.havkar_is_community_member(id));

DROP POLICY IF EXISTS messenger_community_members_select ON public.messenger_community_members;
CREATE POLICY messenger_community_members_select
  ON public.messenger_community_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.havkar_is_community_member(community_id));

DROP POLICY IF EXISTS messenger_community_groups_select ON public.messenger_community_groups;
CREATE POLICY messenger_community_groups_select
  ON public.messenger_community_groups FOR SELECT TO authenticated
  USING (public.havkar_is_community_member(community_id));

REVOKE ALL ON TABLE public.messenger_communities FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_community_members FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_community_groups FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.messenger_communities TO authenticated;
GRANT SELECT ON TABLE public.messenger_community_members TO authenticated;
GRANT SELECT ON TABLE public.messenger_community_groups TO authenticated;
GRANT ALL ON TABLE public.messenger_communities TO service_role;
GRANT ALL ON TABLE public.messenger_community_members TO service_role;
GRANT ALL ON TABLE public.messenger_community_groups TO service_role;

CREATE TABLE IF NOT EXISTS public.messenger_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  question text NOT NULL,
  options jsonb NOT NULL,
  allow_multiple boolean NOT NULL DEFAULT false,
  closes_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_polls_question_len CHECK (char_length(btrim(question)) BETWEEN 1 AND 240),
  CONSTRAINT messenger_polls_options_arr CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 12)
);

CREATE TABLE IF NOT EXISTS public.messenger_poll_votes (
  poll_id uuid NOT NULL REFERENCES public.messenger_polls (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  option_index integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id, option_index),
  CONSTRAINT messenger_poll_votes_idx_nonneg CHECK (option_index >= 0 AND option_index < 12)
);

ALTER TABLE public.messenger_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_polls_member_select ON public.messenger_polls;
CREATE POLICY messenger_polls_member_select
  ON public.messenger_polls FOR SELECT TO authenticated
  USING (public.havkar_is_conversation_member(conversation_id));

DROP POLICY IF EXISTS messenger_poll_votes_member_select ON public.messenger_poll_votes;
CREATE POLICY messenger_poll_votes_member_select
  ON public.messenger_poll_votes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messenger_polls p
      WHERE p.id = poll_id AND public.havkar_is_conversation_member(p.conversation_id)
    )
  );

REVOKE ALL ON TABLE public.messenger_polls FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_poll_votes FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.messenger_polls TO authenticated;
GRANT SELECT ON TABLE public.messenger_poll_votes TO authenticated;
GRANT ALL ON TABLE public.messenger_polls TO service_role;
GRANT ALL ON TABLE public.messenger_poll_votes TO service_role;

-- ---------------------------------------------------------------------------
-- 3) Stories (48/72h) + archive + viewers + privacy
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messenger_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'text',
  body text NOT NULL DEFAULT '',
  media_path text NULL,
  audience text NOT NULL DEFAULT 'contacts',
  hide_user_ids uuid[] NOT NULL DEFAULT '{}',
  lifetime_hours integer NOT NULL DEFAULT 48,
  expires_at timestamptz NOT NULL,
  deleted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_stories_kind_check CHECK (kind IN ('text', 'photo', 'video', 'draw')),
  CONSTRAINT messenger_stories_audience_check CHECK (audience IN ('contacts', 'close', 'everyone_selected')),
  CONSTRAINT messenger_stories_lifetime_check CHECK (lifetime_hours IN (48, 72)),
  CONSTRAINT messenger_stories_body_len CHECK (char_length(body) <= 2000)
);

CREATE INDEX IF NOT EXISTS messenger_stories_owner_active_idx
  ON public.messenger_stories (owner_id, expires_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS messenger_stories_expires_idx
  ON public.messenger_stories (expires_at)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.messenger_story_views (
  story_id uuid NOT NULL REFERENCES public.messenger_stories (id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);

CREATE TABLE IF NOT EXISTS public.messenger_story_archive (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  story_id uuid NULL REFERENCES public.messenger_stories (id) ON DELETE SET NULL,
  kind text NOT NULL,
  body text NOT NULL DEFAULT '',
  media_path text NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  permanently_deleted_at timestamptz NULL,
  CONSTRAINT messenger_story_archive_owner_story UNIQUE (owner_id, story_id)
);

CREATE TABLE IF NOT EXISTS public.messenger_story_mutes (
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  muted_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, muted_user_id)
);

CREATE TABLE IF NOT EXISTS public.messenger_story_prefs (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  archive_enabled boolean NOT NULL DEFAULT true,
  default_lifetime_hours integer NOT NULL DEFAULT 48,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_story_prefs_lifetime CHECK (default_lifetime_hours IN (48, 72))
);

ALTER TABLE public.messenger_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_mutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_story_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_stories_owner_select ON public.messenger_stories;
CREATE POLICY messenger_stories_owner_select
  ON public.messenger_stories FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR (
      deleted_at IS NULL
      AND expires_at > now()
      AND NOT (auth.uid() = ANY (hide_user_ids))
    )
  );

DROP POLICY IF EXISTS messenger_stories_owner_write ON public.messenger_stories;
CREATE POLICY messenger_stories_owner_insert
  ON public.messenger_stories FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_stories_owner_update
  ON public.messenger_stories FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS messenger_story_views_select ON public.messenger_story_views;
CREATE POLICY messenger_story_views_select
  ON public.messenger_story_views FOR SELECT TO authenticated
  USING (
    viewer_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.messenger_stories s
      WHERE s.id = story_id AND s.owner_id = auth.uid()
    )
  );
CREATE POLICY messenger_story_views_insert
  ON public.messenger_story_views FOR INSERT TO authenticated
  WITH CHECK (viewer_id = auth.uid());

DROP POLICY IF EXISTS messenger_story_archive_owner ON public.messenger_story_archive;
CREATE POLICY messenger_story_archive_owner_select
  ON public.messenger_story_archive FOR SELECT TO authenticated
  USING (owner_id = auth.uid() AND permanently_deleted_at IS NULL);
CREATE POLICY messenger_story_archive_owner_insert
  ON public.messenger_story_archive FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_story_archive_owner_update
  ON public.messenger_story_archive FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY messenger_story_archive_owner_delete
  ON public.messenger_story_archive FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS messenger_story_mutes_owner ON public.messenger_story_mutes;
CREATE POLICY messenger_story_mutes_owner_all
  ON public.messenger_story_mutes FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS messenger_story_prefs_owner ON public.messenger_story_prefs;
CREATE POLICY messenger_story_prefs_owner_all
  ON public.messenger_story_prefs FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_stories FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_story_views FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_story_archive FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_story_mutes FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.messenger_story_prefs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messenger_stories TO authenticated;
GRANT SELECT, INSERT ON TABLE public.messenger_story_views TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_story_archive TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_story_mutes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_story_prefs TO authenticated;
GRANT ALL ON TABLE public.messenger_stories TO service_role;
GRANT ALL ON TABLE public.messenger_story_views TO service_role;
GRANT ALL ON TABLE public.messenger_story_archive TO service_role;
GRANT ALL ON TABLE public.messenger_story_mutes TO service_role;
GRANT ALL ON TABLE public.messenger_story_prefs TO service_role;

-- ---------------------------------------------------------------------------
-- 4) Live location sessions (permission-based; stoppable)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messenger_live_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  sharer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  accuracy_m double precision NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  stopped_at timestamptz NULL,
  last_update_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messenger_live_locations_lat CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT messenger_live_locations_lng CHECK (lng BETWEEN -180 AND 180)
);

CREATE INDEX IF NOT EXISTS messenger_live_locations_conv_active_idx
  ON public.messenger_live_locations (conversation_id, expires_at DESC)
  WHERE stopped_at IS NULL;

ALTER TABLE public.messenger_live_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_live_locations_member_select ON public.messenger_live_locations;
CREATE POLICY messenger_live_locations_member_select
  ON public.messenger_live_locations FOR SELECT TO authenticated
  USING (public.havkar_is_conversation_member(conversation_id));

DROP POLICY IF EXISTS messenger_live_locations_sharer_write ON public.messenger_live_locations;
CREATE POLICY messenger_live_locations_sharer_insert
  ON public.messenger_live_locations FOR INSERT TO authenticated
  WITH CHECK (
    sharer_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );
CREATE POLICY messenger_live_locations_sharer_update
  ON public.messenger_live_locations FOR UPDATE TO authenticated
  USING (sharer_id = auth.uid())
  WITH CHECK (sharer_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_live_locations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messenger_live_locations TO authenticated;
GRANT ALL ON TABLE public.messenger_live_locations TO service_role;

-- ---------------------------------------------------------------------------
-- 5) Private storage bucket for stories / group photos
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'messenger-social',
  'messenger-social',
  false,
  15728640,
  ARRAY['image/jpeg','image/png','image/webp','video/mp4','video/webm']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS messenger_social_storage_own_read ON storage.objects;
CREATE POLICY messenger_social_storage_own_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'messenger-social'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS messenger_social_storage_own_write ON storage.objects;
CREATE POLICY messenger_social_storage_own_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'messenger-social'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
CREATE POLICY messenger_social_storage_own_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'messenger-social'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'messenger-social'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
CREATE POLICY messenger_social_storage_own_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'messenger-social'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 6) SECURITY DEFINER RPCs (server-side authorization)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_set_my_verified_phone(p_e164 text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  uid uuid := auth.uid();
  cleaned text := regexp_replace(btrim(coalesce(p_e164, '')), '[^0-9+]', '', 'g');
  hash_hex text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('set_phone', 5, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF cleaned !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'invalid_e164' USING ERRCODE = '22023';
  END IF;
  hash_hex := encode(digest(cleaned, 'sha256'), 'hex');
  INSERT INTO public.messenger_user_phones (user_id, e164, e164_hash, verified_at, updated_at)
  VALUES (uid, cleaned, hash_hex, now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET e164 = EXCLUDED.e164,
        e164_hash = EXCLUDED.e164_hash,
        verified_at = now(),
        updated_at = now();
  RETURN jsonb_build_object('ok', true, 'e164', cleaned);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_set_my_verified_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_set_my_verified_phone(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_get_my_verified_phone()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  row public.messenger_user_phones%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO row FROM public.messenger_user_phones WHERE user_id = uid;
  IF row.user_id IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'e164', null, 'verified_at', null);
  END IF;
  RETURN jsonb_build_object('ok', true, 'e164', row.e164, 'verified_at', row.verified_at);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_my_verified_phone() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_my_verified_phone() TO authenticated;

-- Match contact hashes (max 200 / call). Never returns phone numbers.
CREATE OR REPLACE FUNCTION public.havkar_match_contact_hashes(p_hashes text[])
RETURNS TABLE (e164_hash text, user_id uuid, public_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  cleaned text[];
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('match_hashes', 10, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  cleaned := (
    SELECT array_agg(DISTINCT lower(h))
    FROM unnest(coalesce(p_hashes, ARRAY[]::text[])) AS h
    WHERE h ~ '^[a-f0-9]{64}$'
    LIMIT 200
  );
  IF cleaned IS NULL OR array_length(cleaned, 1) IS NULL THEN
    RETURN;
  END IF;
  IF array_length(cleaned, 1) > 200 THEN
    RAISE EXCEPTION 'too_many_hashes' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT p.e164_hash,
         p.user_id,
         coalesce(nullif(btrim(pr.full_name), ''), 'HAVKAR user') AS public_name
  FROM public.messenger_user_phones p
  LEFT JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.e164_hash = ANY (cleaned)
    AND p.user_id <> uid;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_match_contact_hashes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_match_contact_hashes(text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_cancel_contact_sync()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  deleted_contacts integer;
  deleted_sessions integer;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.messenger_contacts
  WHERE owner_id = uid AND source = 'sync';
  GET DIAGNOSTICS deleted_contacts = ROW_COUNT;
  UPDATE public.messenger_contact_sync_sessions
  SET cancelled_at = now()
  WHERE owner_id = uid AND cancelled_at IS NULL;
  GET DIAGNOSTICS deleted_sessions = ROW_COUNT;
  RETURN jsonb_build_object(
    'ok', true,
    'deleted_synced_contacts', deleted_contacts,
    'cancelled_sessions', deleted_sessions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_cancel_contact_sync() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_cancel_contact_sync() TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_create_invite_token(
  p_purpose text DEFAULT 'app_invite',
  p_conversation_id uuid DEFAULT NULL,
  p_max_uses integer DEFAULT 50,
  p_ttl_hours integer DEFAULT 720
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  uid uuid := auth.uid();
  raw text := encode(gen_random_bytes(24), 'hex');
  th text := encode(digest(raw, 'sha256'), 'hex');
  purpose text := lower(btrim(coalesce(p_purpose, 'app_invite')));
  ttl integer := greatest(1, least(coalesce(p_ttl_hours, 720), 24 * 90));
  uses integer := greatest(1, least(coalesce(p_max_uses, 50), 500));
  row_id uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('create_invite', 20, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF purpose NOT IN ('app_invite', 'group_invite', 'community_invite', 'qr') THEN
    RAISE EXCEPTION 'invalid_purpose' USING ERRCODE = '22023';
  END IF;
  IF purpose IN ('group_invite', 'community_invite') THEN
    IF p_conversation_id IS NULL OR NOT public.havkar_is_conversation_member(p_conversation_id) THEN
      RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = p_conversation_id
        AND cp.user_id = uid
        AND cp.role IN ('owner', 'admin')
    ) THEN
      RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.messenger_invite_tokens (
    creator_id, token_hash, purpose, conversation_id, max_uses, expires_at
  ) VALUES (
    uid, th, purpose, p_conversation_id, uses, now() + make_interval(hours => ttl)
  ) RETURNING id INTO row_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', row_id,
    'token', raw,
    'purpose', purpose,
    'expires_at', now() + make_interval(hours => ttl)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_create_invite_token(text, uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_create_invite_token(text, uuid, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_revoke_invite_token(p_token_id uuid)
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
  UPDATE public.messenger_invite_tokens
  SET revoked_at = now()
  WHERE id = p_token_id AND creator_id = uid AND revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN
    RAISE EXCEPTION 'not_found_or_already_revoked' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_token_id, 'revoked', true);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_revoke_invite_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_revoke_invite_token(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_create_group_chat(
  p_title text,
  p_member_ids uuid[],
  p_description text DEFAULT '',
  p_community_id uuid DEFAULT NULL
)
RETURNS public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  title text := left(btrim(coalesce(p_title, '')), 80);
  desc_text text := left(btrim(coalesce(p_description, '')), 500);
  members uuid[];
  mid uuid;
  conv public.conversations%ROWTYPE;
  cap integer := 256;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('create_group', 10, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF title IS NULL OR char_length(title) < 1 THEN
    RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
  END IF;
  members := ARRAY(
    SELECT DISTINCT m
    FROM unnest(coalesce(p_member_ids, ARRAY[]::uuid[])) AS m
    WHERE m IS NOT NULL AND m <> uid
  );
  IF coalesce(array_length(members, 1), 0) < 1 THEN
    RAISE EXCEPTION 'members_required' USING ERRCODE = '22023';
  END IF;
  IF coalesce(array_length(members, 1), 0) > (cap - 1) THEN
    RAISE EXCEPTION 'too_many_members' USING ERRCODE = '22023';
  END IF;
  IF p_community_id IS NOT NULL AND NOT public.havkar_is_community_member(p_community_id) THEN
    RAISE EXCEPTION 'not_community_member' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.conversations (
    buyer_id, seller_id, ad_id, is_group, title, description, kind, inbox_kind, community_id, max_members
  ) VALUES (
    uid, members[1], NULL, true, title, desc_text, 'group', 'personal', p_community_id, cap
  ) RETURNING * INTO conv;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (conv.id, uid, 'owner')
  ON CONFLICT DO NOTHING;

  FOREACH mid IN ARRAY members LOOP
    INSERT INTO public.conversation_participants (conversation_id, user_id, role)
    VALUES (conv.id, mid, 'member')
    ON CONFLICT DO NOTHING;
  END LOOP;

  IF p_community_id IS NOT NULL THEN
    INSERT INTO public.messenger_community_groups (community_id, conversation_id)
    VALUES (p_community_id, conv.id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN conv;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_create_group_chat(text, uuid[], text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_create_group_chat(text, uuid[], text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_create_community(
  p_title text,
  p_description text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  title text := left(btrim(coalesce(p_title, '')), 80);
  desc_text text := left(btrim(coalesce(p_description, '')), 500);
  community_id uuid;
  announce public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('create_community', 5, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF title IS NULL OR char_length(title) < 1 THEN
    RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messenger_communities (owner_id, title, description)
  VALUES (uid, title, desc_text)
  RETURNING id INTO community_id;

  INSERT INTO public.messenger_community_members (community_id, user_id, role)
  VALUES (community_id, uid, 'owner');

  INSERT INTO public.conversations (
    buyer_id, seller_id, ad_id, is_group, title, description, kind, inbox_kind, community_id, max_members
  ) VALUES (
    uid, uid, NULL, true, title || ' · announcements', 'Admin announcements', 'community_announce', 'personal', community_id, 1024
  ) RETURNING * INTO announce;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (announce.id, uid, 'owner')
  ON CONFLICT DO NOTHING;

  UPDATE public.messenger_communities
  SET announce_conversation_id = announce.id, updated_at = now()
  WHERE id = community_id;

  INSERT INTO public.messenger_community_groups (community_id, conversation_id)
  VALUES (community_id, announce.id)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'community_id', community_id,
    'announce_conversation_id', announce.id,
    'title', title
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_create_community(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_create_community(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_transfer_group_ownership(
  p_conversation_id uuid,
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
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF lower(btrim(coalesce(p_confirm, ''))) <> 'transfer' THEN
    RAISE EXCEPTION 'confirm_required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_participants
    WHERE conversation_id = p_conversation_id AND user_id = uid AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'owner_required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_participants
    WHERE conversation_id = p_conversation_id AND user_id = p_new_owner_id
  ) THEN
    RAISE EXCEPTION 'new_owner_not_member' USING ERRCODE = '22023';
  END IF;

  UPDATE public.conversation_participants
  SET role = 'admin'
  WHERE conversation_id = p_conversation_id AND user_id = uid;

  UPDATE public.conversation_participants
  SET role = 'owner'
  WHERE conversation_id = p_conversation_id AND user_id = p_new_owner_id;

  UPDATE public.conversations
  SET buyer_id = p_new_owner_id, updated_at = now()
  WHERE id = p_conversation_id;

  RETURN jsonb_build_object('ok', true, 'conversation_id', p_conversation_id, 'owner_id', p_new_owner_id);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_transfer_group_ownership(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_transfer_group_ownership(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_create_poll(
  p_conversation_id uuid,
  p_question text,
  p_options text[],
  p_allow_multiple boolean DEFAULT false
)
RETURNS public.messenger_polls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  q text := left(btrim(coalesce(p_question, '')), 240);
  opts jsonb;
  row public.messenger_polls%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('create_poll', 30, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF q IS NULL OR char_length(q) < 1 THEN
    RAISE EXCEPTION 'question_required' USING ERRCODE = '22023';
  END IF;
  opts := to_jsonb(ARRAY(
    SELECT left(btrim(o), 120)
    FROM unnest(coalesce(p_options, ARRAY[]::text[])) AS o
    WHERE btrim(o) <> ''
  ));
  IF jsonb_array_length(opts) < 2 OR jsonb_array_length(opts) > 12 THEN
    RAISE EXCEPTION 'options_range' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messenger_polls (conversation_id, creator_id, question, options, allow_multiple)
  VALUES (p_conversation_id, uid, q, opts, coalesce(p_allow_multiple, false))
  RETURNING * INTO row;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_create_poll(uuid, text, text[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_create_poll(uuid, text, text[], boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_vote_poll(
  p_poll_id uuid,
  p_option_indexes integer[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  poll public.messenger_polls%ROWTYPE;
  idx integer;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO poll FROM public.messenger_polls WHERE id = p_poll_id;
  IF poll.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.havkar_is_conversation_member(poll.conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;
  IF poll.closes_at IS NOT NULL AND poll.closes_at <= now() THEN
    RAISE EXCEPTION 'poll_closed' USING ERRCODE = '22023';
  END IF;
  IF NOT poll.allow_multiple THEN
    DELETE FROM public.messenger_poll_votes WHERE poll_id = p_poll_id AND user_id = uid;
  END IF;
  FOREACH idx IN ARRAY coalesce(p_option_indexes, ARRAY[]::integer[]) LOOP
    IF idx < 0 OR idx >= jsonb_array_length(poll.options) THEN
      CONTINUE;
    END IF;
    INSERT INTO public.messenger_poll_votes (poll_id, user_id, option_index)
    VALUES (p_poll_id, uid, idx)
    ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'poll_id', p_poll_id);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_vote_poll(uuid, integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_vote_poll(uuid, integer[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_publish_story(
  p_kind text,
  p_body text DEFAULT '',
  p_media_path text DEFAULT NULL,
  p_audience text DEFAULT 'contacts',
  p_hide_user_ids uuid[] DEFAULT '{}',
  p_lifetime_hours integer DEFAULT 48
)
RETURNS public.messenger_stories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  life integer := coalesce(p_lifetime_hours, 48);
  row public.messenger_stories%ROWTYPE;
  kind text := lower(btrim(coalesce(p_kind, 'text')));
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('publish_story', 30, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  IF life NOT IN (48, 72) THEN
    RAISE EXCEPTION 'invalid_lifetime' USING ERRCODE = '22023';
  END IF;
  IF kind NOT IN ('text', 'photo', 'video', 'draw') THEN
    RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messenger_stories (
    owner_id, kind, body, media_path, audience, hide_user_ids, lifetime_hours, expires_at
  ) VALUES (
    uid,
    kind,
    left(coalesce(p_body, ''), 2000),
    nullif(btrim(coalesce(p_media_path, '')), ''),
    CASE WHEN coalesce(p_audience, 'contacts') IN ('contacts', 'close', 'everyone_selected')
      THEN p_audience ELSE 'contacts' END,
    coalesce(p_hide_user_ids, '{}'::uuid[]),
    life,
    now() + make_interval(hours => life)
  ) RETURNING * INTO row;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_publish_story(text, text, text, text, uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_publish_story(text, text, text, text, uuid[], integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_expire_and_archive_stories()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  n integer := 0;
  r record;
  archive_on boolean;
BEGIN
  FOR r IN
    SELECT s.*
    FROM public.messenger_stories s
    WHERE s.deleted_at IS NULL
      AND s.expires_at <= now()
    LIMIT 500
  LOOP
    SELECT coalesce(p.archive_enabled, true) INTO archive_on
    FROM public.messenger_story_prefs p
    WHERE p.user_id = r.owner_id;
    archive_on := coalesce(archive_on, true);

    IF archive_on THEN
      INSERT INTO public.messenger_story_archive (owner_id, story_id, kind, body, media_path)
      VALUES (r.owner_id, r.id, r.kind, r.body, r.media_path)
      ON CONFLICT (owner_id, story_id) DO NOTHING;
    END IF;

    UPDATE public.messenger_stories
    SET deleted_at = now()
    WHERE id = r.id AND deleted_at IS NULL;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_expire_and_archive_stories() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_expire_and_archive_stories() TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_republish_archived_story(
  p_archive_id uuid,
  p_lifetime_hours integer DEFAULT 48
)
RETURNS public.messenger_stories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  a public.messenger_story_archive%ROWTYPE;
  life integer := coalesce(p_lifetime_hours, 48);
  row public.messenger_stories%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF life NOT IN (48, 72) THEN
    RAISE EXCEPTION 'invalid_lifetime' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO a FROM public.messenger_story_archive
  WHERE id = p_archive_id AND owner_id = uid AND permanently_deleted_at IS NULL;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.messenger_stories (
    owner_id, kind, body, media_path, audience, lifetime_hours, expires_at
  ) VALUES (
    uid, a.kind, a.body, a.media_path, 'contacts', life, now() + make_interval(hours => life)
  ) RETURNING * INTO row;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_republish_archived_story(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_republish_archived_story(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_start_live_location(
  p_conversation_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_duration_minutes integer DEFAULT 15,
  p_accuracy_m double precision DEFAULT NULL
)
RETURNS public.messenger_live_locations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  mins integer := greatest(1, least(coalesce(p_duration_minutes, 15), 60));
  row public.messenger_live_locations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RAISE EXCEPTION 'invalid_coords' USING ERRCODE = '22023';
  END IF;
  IF NOT public.havkar_messenger_social_rate_allow('live_location', 20, 3600) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  UPDATE public.messenger_live_locations
  SET stopped_at = now()
  WHERE conversation_id = p_conversation_id
    AND sharer_id = uid
    AND stopped_at IS NULL;

  INSERT INTO public.messenger_live_locations (
    conversation_id, sharer_id, lat, lng, accuracy_m, expires_at
  ) VALUES (
    p_conversation_id, uid, p_lat, p_lng, p_accuracy_m,
    now() + make_interval(mins => mins)
  ) RETURNING * INTO row;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_start_live_location(uuid, double precision, double precision, integer, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_start_live_location(uuid, double precision, double precision, integer, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_stop_live_location(p_session_id uuid)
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
  UPDATE public.messenger_live_locations
  SET stopped_at = now(), last_update_at = now()
  WHERE id = p_session_id AND sharer_id = uid AND stopped_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'stopped', n > 0, 'id', p_session_id);
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_stop_live_location(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_stop_live_location(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.havkar_update_live_location(
  p_session_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m double precision DEFAULT NULL
)
RETURNS public.messenger_live_locations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  row public.messenger_live_locations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RAISE EXCEPTION 'invalid_coords' USING ERRCODE = '22023';
  END IF;
  UPDATE public.messenger_live_locations
  SET lat = p_lat,
      lng = p_lng,
      accuracy_m = coalesce(p_accuracy_m, accuracy_m),
      last_update_at = now(),
      stopped_at = CASE WHEN expires_at <= now() THEN coalesce(stopped_at, now()) ELSE stopped_at END
  WHERE id = p_session_id
    AND sharer_id = uid
    AND stopped_at IS NULL
  RETURNING * INTO row;
  IF row.id IS NULL THEN
    RAISE EXCEPTION 'not_active' USING ERRCODE = 'P0002';
  END IF;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_update_live_location(uuid, double precision, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_update_live_location(uuid, double precision, double precision, double precision) TO authenticated;

COMMENT ON TABLE public.messenger_user_phones IS
  'Owner-only verified E.164 phones for contact matching. Never expose to other users via SELECT policies.';
COMMENT ON TABLE public.messenger_invite_tokens IS
  'Revocable invite / QR tokens. Raw token returned once from havkar_create_invite_token.';
COMMENT ON TABLE public.messenger_stories IS
  'Ephemeral stories with 48/72h expiry. Archive is private to owner.';
COMMENT ON TABLE public.messenger_live_locations IS
  'Consented live location sessions; sharer can stop instantly.';
