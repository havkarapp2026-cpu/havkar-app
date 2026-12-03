-- HAVKAR Messenger Dual-Inbox (personal | market)
-- STAGING-FIRST. Do NOT apply to Production without Owner OK + valid backup.
-- Preserves PR #363 security model: membership, blocks, abuse RPC, no client message INSERT/DELETE.
-- Never DELETE conversations/messages. Additive only.
-- Owner structure: Personal = friends/family/contacts/groups;
-- Market = buy/sell + independent jobs/employment category (market_category).

-- ---------------------------------------------------------------------------
-- 0) Lightweight prerequisites (safe IF NOT EXISTS / CREATE OR REPLACE)
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_group boolean NOT NULL DEFAULT false;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS title text;

CREATE TABLE IF NOT EXISTS public.conversation_participants (
  conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.havkar_is_conversation_member(cid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_participants p
    WHERE p.conversation_id = cid AND p.user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = cid AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.havkar_is_conversation_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.havkar_is_conversation_member(uuid) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1) Dual-inbox durable columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS inbox_kind text;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS market_listing_id bigint;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS market_deal_id text;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS market_category text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_inbox_kind_check'
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_inbox_kind_check
      CHECK (inbox_kind IS NULL OR inbox_kind IN ('personal', 'market'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_market_category_check'
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_market_category_check
      CHECK (
        market_category IS NULL
        OR market_category IN ('listing', 'jobs')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS conversations_inbox_kind_updated_idx
  ON public.conversations (inbox_kind, updated_at DESC);

CREATE INDEX IF NOT EXISTS conversations_market_listing_idx
  ON public.conversations (market_listing_id)
  WHERE market_listing_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS conversations_market_category_idx
  ON public.conversations (inbox_kind, market_category)
  WHERE inbox_kind = 'market';

-- Ambiguous-row audit (no deletes — report only)
CREATE TABLE IF NOT EXISTS public.messenger_inbox_backfill_flags (
  conversation_id uuid PRIMARY KEY REFERENCES public.conversations (id) ON DELETE CASCADE,
  flagged_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  suggested_kind text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.messenger_inbox_backfill_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.messenger_inbox_backfill_flags FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.messenger_inbox_backfill_flags TO service_role;

-- ---------------------------------------------------------------------------
-- 2) Deterministic backfill (no DELETE)
-- ---------------------------------------------------------------------------
-- Market: live listing link
UPDATE public.conversations c
SET
  inbox_kind = 'market',
  market_listing_id = COALESCE(c.market_listing_id, c.ad_id),
  market_category = COALESCE(c.market_category, 'listing')
WHERE c.ad_id IS NOT NULL
  AND (c.inbox_kind IS DISTINCT FROM 'market'
    OR c.market_listing_id IS NULL
    OR c.market_category IS NULL);

-- Jobs threads linked from job_applications (Owner: market category = jobs)
UPDATE public.conversations c
SET
  inbox_kind = 'market',
  market_category = 'jobs',
  market_listing_id = COALESCE(
    c.market_listing_id,
    (
      SELECT ja.job_id
      FROM public.job_applications ja
      WHERE ja.conversation_id = c.id
      LIMIT 1
    )
  )
WHERE c.ad_id IS NULL
  AND EXISTS (
    SELECT 1 FROM public.job_applications ja WHERE ja.conversation_id = c.id
  )
  AND (
    c.inbox_kind IS DISTINCT FROM 'market'
    OR c.market_category IS DISTINCT FROM 'jobs'
  );

-- Groups → personal
UPDATE public.conversations c
SET inbox_kind = 'personal'
WHERE COALESCE(c.is_group, false) = true
  AND c.inbox_kind IS DISTINCT FROM 'personal';

-- Remaining NULL ad_id / non-group / non-job → personal (report residual risk)
INSERT INTO public.messenger_inbox_backfill_flags (conversation_id, reason, suggested_kind, metadata)
SELECT
  c.id,
  'ambiguous_null_ad_defaulted_personal',
  'personal',
  jsonb_build_object(
    'ad_id', c.ad_id,
    'is_group', c.is_group,
    'buyer_id', c.buyer_id,
    'seller_id', c.seller_id,
    'note', 'Former detached market threads cannot be proven; defaulted personal without delete'
  )
FROM public.conversations c
WHERE c.inbox_kind IS NULL
  AND c.ad_id IS NULL
  AND COALESCE(c.is_group, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM public.job_applications ja WHERE ja.conversation_id = c.id
  )
ON CONFLICT (conversation_id) DO NOTHING;

UPDATE public.conversations c
SET inbox_kind = 'personal'
WHERE c.inbox_kind IS NULL;

-- ---------------------------------------------------------------------------
-- 3) Listing RPC → always market + durable listing id
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.havkar_get_or_create_listing_conversation(bigint);

CREATE OR REPLACE FUNCTION public.havkar_get_or_create_listing_conversation(
  p_ad_id bigint
)
RETURNS TABLE (
  id uuid,
  ad_id bigint,
  buyer_id uuid,
  seller_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  inbox_kind text,
  market_listing_id bigint,
  market_category text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  listing public.ads%ROWTYPE;
  conv public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_ad_id IS NULL OR p_ad_id <= 0 THEN
    RAISE EXCEPTION 'Listing id is required';
  END IF;

  SELECT * INTO listing FROM public.ads a WHERE a.id = p_ad_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing not found';
  END IF;

  IF listing.user_id IS NULL THEN
    RAISE EXCEPTION 'Seller is not available for this listing';
  END IF;

  IF listing.user_id = uid THEN
    RAISE EXCEPTION 'Cannot message yourself about your own listing';
  END IF;

  -- Block either direction
  IF EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = uid AND b.blocked_id = listing.user_id)
       OR (b.blocker_id = listing.user_id AND b.blocked_id = uid)
  ) THEN
    RAISE EXCEPTION 'blocked_by_user' USING ERRCODE = '42501';
  END IF;

  LOOP
    SELECT * INTO conv
    FROM public.conversations c
    WHERE c.market_listing_id = listing.id
      AND c.buyer_id = uid
      AND c.seller_id = listing.user_id
      AND c.inbox_kind = 'market'
      AND COALESCE(c.market_category, 'listing') = 'listing'
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT * INTO conv
      FROM public.conversations c
      WHERE c.ad_id = listing.id
        AND c.buyer_id = uid
        AND c.seller_id = listing.user_id
      LIMIT 1;
    END IF;

    IF FOUND THEN
      UPDATE public.conversations
      SET
        inbox_kind = 'market',
        market_listing_id = COALESCE(market_listing_id, listing.id),
        market_category = COALESCE(market_category, 'listing'),
        ad_id = COALESCE(ad_id, listing.id),
        updated_at = now()
      WHERE public.conversations.id = conv.id
      RETURNING * INTO conv;

      id := conv.id;
      ad_id := conv.ad_id;
      buyer_id := conv.buyer_id;
      seller_id := conv.seller_id;
      created_at := conv.created_at;
      updated_at := conv.updated_at;
      inbox_kind := conv.inbox_kind;
      market_listing_id := conv.market_listing_id;
      market_category := conv.market_category;
      RETURN NEXT;
      RETURN;
    END IF;

    BEGIN
      INSERT INTO public.conversations (
        ad_id, buyer_id, seller_id,
        inbox_kind, market_listing_id, market_category, is_group
      ) VALUES (
        listing.id, uid, listing.user_id,
        'market', listing.id, 'listing', false
      )
      RETURNING
        public.conversations.id,
        public.conversations.ad_id,
        public.conversations.buyer_id,
        public.conversations.seller_id,
        public.conversations.created_at,
        public.conversations.updated_at,
        public.conversations.inbox_kind,
        public.conversations.market_listing_id,
        public.conversations.market_category
      INTO
        id, ad_id, buyer_id, seller_id, created_at, updated_at,
        inbox_kind, market_listing_id, market_category;

      RETURN NEXT;
      RETURN;
    EXCEPTION
      WHEN unique_violation THEN
        NULL;
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_or_create_listing_conversation(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.havkar_get_or_create_listing_conversation(bigint) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4) Personal DM RPC (never market)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_get_or_create_personal_dm(
  p_peer_id uuid
)
RETURNS public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  conv public.conversations%ROWTYPE;
  left_id uuid;
  right_id uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_peer_id IS NULL OR p_peer_id = uid THEN
    RAISE EXCEPTION 'invalid_peer' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = uid AND b.blocked_id = p_peer_id)
       OR (b.blocker_id = p_peer_id AND b.blocked_id = uid)
  ) THEN
    RAISE EXCEPTION 'blocked_by_user' USING ERRCODE = '42501';
  END IF;

  IF uid < p_peer_id THEN
    left_id := uid;
    right_id := p_peer_id;
  ELSE
    left_id := p_peer_id;
    right_id := uid;
  END IF;

  SELECT * INTO conv
  FROM public.conversations c
  WHERE c.inbox_kind = 'personal'
    AND COALESCE(c.is_group, false) = false
    AND c.ad_id IS NULL
    AND c.market_listing_id IS NULL
    AND (
      (c.buyer_id = left_id AND c.seller_id = right_id)
      OR (c.buyer_id = right_id AND c.seller_id = left_id)
    )
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    RETURN conv;
  END IF;

  INSERT INTO public.conversations (
    ad_id, buyer_id, seller_id, inbox_kind, is_group, market_category, market_listing_id
  ) VALUES (
    NULL, left_id, right_id, 'personal', false, NULL, NULL
  )
  RETURNING * INTO conv;

  RETURN conv;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_or_create_personal_dm(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_or_create_personal_dm(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5) Jobs market conversation (independent market category)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_get_or_create_jobs_conversation(
  p_job_application_id uuid
)
RETURNS public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  app public.job_applications%ROWTYPE;
  employer uuid;
  conv public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_job_application_id IS NULL THEN
    RAISE EXCEPTION 'application_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO app
  FROM public.job_applications ja
  WHERE ja.id = p_job_application_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'application_not_found' USING ERRCODE = '22023';
  END IF;

  -- Resolve employer from jobs table when present
  BEGIN
    EXECUTE
      'SELECT user_id FROM public.jobs WHERE id = $1'
      INTO employer
      USING app.job_id;
  EXCEPTION WHEN undefined_table OR undefined_column THEN
    employer := NULL;
  END;

  IF employer IS NULL THEN
    RAISE EXCEPTION 'employer_unavailable' USING ERRCODE = '22023';
  END IF;

  IF uid <> app.applicant_id AND uid <> employer THEN
    RAISE EXCEPTION 'not_application_party' USING ERRCODE = '42501';
  END IF;

  IF app.conversation_id IS NOT NULL THEN
    SELECT * INTO conv FROM public.conversations WHERE id = app.conversation_id;
    IF FOUND THEN
      UPDATE public.conversations
      SET
        inbox_kind = 'market',
        market_category = 'jobs',
        market_listing_id = COALESCE(market_listing_id, app.job_id),
        updated_at = now()
      WHERE id = conv.id
      RETURNING * INTO conv;
      RETURN conv;
    END IF;
  END IF;

  INSERT INTO public.conversations (
    ad_id, buyer_id, seller_id,
    inbox_kind, market_category, market_listing_id, is_group
  ) VALUES (
    NULL,
    app.applicant_id,
    employer,
    'market',
    'jobs',
    app.job_id,
    false
  )
  RETURNING * INTO conv;

  UPDATE public.job_applications
  SET conversation_id = conv.id
  WHERE id = app.id
    AND conversation_id IS NULL;

  RETURN conv;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_or_create_jobs_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_or_create_jobs_conversation(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6) Server-side inbox list (UI filter alone is insufficient)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_list_inbox_conversations(
  p_inbox_kind text,
  p_market_category text DEFAULT NULL
)
RETURNS SETOF public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_inbox_kind IS NULL OR p_inbox_kind NOT IN ('personal', 'market') THEN
    RAISE EXCEPTION 'invalid_inbox_kind' USING ERRCODE = '22023';
  END IF;

  IF p_market_category IS NOT NULL AND p_market_category NOT IN ('listing', 'jobs') THEN
    RAISE EXCEPTION 'invalid_market_category' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT c.*
  FROM public.conversations c
  WHERE c.inbox_kind = p_inbox_kind
    AND (
      c.buyer_id = uid
      OR c.seller_id = uid
      OR EXISTS (
        SELECT 1 FROM public.conversation_participants p
        WHERE p.conversation_id = c.id AND p.user_id = uid
      )
    )
    AND (
      p_inbox_kind <> 'market'
      OR p_market_category IS NULL
      OR c.market_category = p_market_category
    )
    AND NOT EXISTS (
      SELECT 1
      FROM (
        SELECT c.buyer_id AS other_id
        UNION ALL
        SELECT c.seller_id
      ) parties
      JOIN public.user_blocks b
        ON (
          (b.blocker_id = uid AND b.blocked_id = parties.other_id)
          OR (b.blocker_id = parties.other_id AND b.blocked_id = uid)
        )
      WHERE parties.other_id IS NOT NULL AND parties.other_id <> uid
    )
  ORDER BY c.updated_at DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_list_inbox_conversations(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_list_inbox_conversations(text, text) TO authenticated;

COMMENT ON COLUMN public.conversations.inbox_kind IS
  'Dual-inbox kind: personal | market. Server-enforced; never mix inboxes.';
COMMENT ON COLUMN public.conversations.market_listing_id IS
  'Durable listing/job reference that survives ad_id detach.';
COMMENT ON COLUMN public.conversations.market_category IS
  'Within market inbox: listing (buy/sell) or jobs (employment).';

-- ---------------------------------------------------------------------------
-- 7) Personal user search (no phone/email; authenticated only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_search_messenger_users(
  p_query text,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid,
  full_name text,
  avatar_url text,
  city text,
  country text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
  q text := lower(btrim(coalesce(p_query, '')));
  lim integer := GREATEST(1, LEAST(coalesce(p_limit, 20), 40));
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF char_length(q) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    p.avatar_url,
    p.city,
    p.country
  FROM public.profiles p
  WHERE p.id <> uid
    AND coalesce(p.full_name, '') <> ''
    AND lower(p.full_name) LIKE '%' || q || '%'
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = uid AND b.blocked_id = p.id)
         OR (b.blocker_id = p.id AND b.blocked_id = uid)
    )
  ORDER BY p.full_name ASC
  LIMIT lim;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_search_messenger_users(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_search_messenger_users(text, integer) TO authenticated;

COMMENT ON FUNCTION public.havkar_search_messenger_users(text, integer) IS
  'Personal-inbox user search by public full_name only. Never returns phone/email.';
