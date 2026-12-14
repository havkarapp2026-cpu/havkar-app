-- HAVKAR Messenger Market — shared commercial contact + server-side 2-message anti-harassment
-- STAGING-FIRST. Backup before Production. Additive; never DELETE conversations/messages.
-- Preserves Dual-Inbox (#364) + phase-one security. Does not change finance / HAS-164 / PR #414.
-- Personal chats unrestricted. System/order/payment/security/support prefixes remain exempt.
-- Medical: Market contact carries non-PHI context only; health_messages path stays authoritative for clinical text.

-- ---------------------------------------------------------------------------
-- 1) Durable Market contact columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS market_context jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS market_customer_outreach_count integer NOT NULL DEFAULT 0;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS market_provider_replied_at timestamptz;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_market_category_check'
  ) THEN
    ALTER TABLE public.conversations
      DROP CONSTRAINT conversations_market_category_check;
  END IF;

  ALTER TABLE public.conversations
    ADD CONSTRAINT conversations_market_category_check
    CHECK (
      market_category IS NULL
      OR market_category IN (
        'listing',
        'jobs',
        'services',
        'accommodation',
        'health',
        'transport',
        'delivery',
        'advertising',
        'tickets',
        'events',
        'other'
      )
    );
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_market_outreach_count_check'
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_market_outreach_count_check
      CHECK (
        market_customer_outreach_count >= 0
        AND market_customer_outreach_count <= 2
      );
  END IF;
END $$;

COMMENT ON COLUMN public.conversations.market_context IS
  'Commercial context card (title/href/ref). Never store medical PHI here.';
COMMENT ON COLUMN public.conversations.market_customer_outreach_count IS
  'Race-safe customer outreach count before a real provider reply (max 2).';
COMMENT ON COLUMN public.conversations.market_provider_replied_at IS
  'Set when provider sends a real (non-system/non-auto) reply; unlocks customer contact.';

-- Canonical deal key for duplicate-conversation resistance across categories
-- Format: "<category>:<ref>" e.g. listing:12, services:9, health:<uuid>
UPDATE public.conversations c
SET market_deal_id = COALESCE(
  NULLIF(btrim(c.market_deal_id), ''),
  CASE
    WHEN c.inbox_kind = 'market' AND c.market_category IS NOT NULL AND c.market_listing_id IS NOT NULL
      THEN c.market_category || ':' || c.market_listing_id::text
    WHEN c.inbox_kind = 'market' AND c.ad_id IS NOT NULL
      THEN 'listing:' || c.ad_id::text
    ELSE c.market_deal_id
  END
)
WHERE c.inbox_kind = 'market'
  AND (
    c.market_deal_id IS NULL
    OR btrim(c.market_deal_id) = ''
  );

CREATE UNIQUE INDEX IF NOT EXISTS conversations_market_contact_uidx
  ON public.conversations (
    market_category,
    market_deal_id,
    buyer_id,
    seller_id
  )
  WHERE inbox_kind = 'market'
    AND COALESCE(is_group, false) = false
    AND market_category IS NOT NULL
    AND market_deal_id IS NOT NULL
    AND buyer_id IS NOT NULL
    AND seller_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2) Helpers: system/auto classification + allow gate
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_market_message_is_system_exempt(p_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    btrim(coalesce(p_text, '')) LIKE '[havkar-system]%'
    OR btrim(coalesce(p_text, '')) LIKE '[havkar-order]%'
    OR btrim(coalesce(p_text, '')) LIKE '[havkar-payment]%'
    OR btrim(coalesce(p_text, '')) LIKE '[havkar-security]%'
    OR btrim(coalesce(p_text, '')) LIKE '[havkar-support]%';
$$;

CREATE OR REPLACE FUNCTION public.havkar_market_message_is_auto_reply(p_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(coalesce(p_text, '')) LIKE '[havkar-auto]%';
$$;

CREATE OR REPLACE FUNCTION public.havkar_market_contact_allows_action(
  p_conversation_id uuid,
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  uid uuid := coalesce(p_user_id, auth.uid());
  conv public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO conv FROM public.conversations WHERE id = p_conversation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'conversation_not_found');
  END IF;

  IF COALESCE(conv.inbox_kind, '') <> 'market' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'allowed', true,
      'inbox_kind', coalesce(conv.inbox_kind, 'personal'),
      'reason', 'personal_unrestricted'
    );
  END IF;

  IF uid = conv.seller_id THEN
    RETURN jsonb_build_object(
      'ok', true,
      'allowed', true,
      'inbox_kind', 'market',
      'role', 'provider',
      'outreach_count', conv.market_customer_outreach_count,
      'provider_replied', conv.market_provider_replied_at IS NOT NULL
    );
  END IF;

  IF uid IS DISTINCT FROM conv.buyer_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_conversation_party');
  END IF;

  IF conv.market_provider_replied_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'allowed', true,
      'inbox_kind', 'market',
      'role', 'customer',
      'outreach_count', conv.market_customer_outreach_count,
      'provider_replied', true,
      'reason', 'provider_replied'
    );
  END IF;

  IF coalesce(conv.market_customer_outreach_count, 0) >= 2 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'allowed', false,
      'inbox_kind', 'market',
      'role', 'customer',
      'outreach_count', conv.market_customer_outreach_count,
      'provider_replied', false,
      'error', 'market_contact_limit',
      'reason', 'awaiting_provider_reply'
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'allowed', true,
    'inbox_kind', 'market',
    'role', 'customer',
    'outreach_count', conv.market_customer_outreach_count,
    'provider_replied', false,
    'remaining', 2 - coalesce(conv.market_customer_outreach_count, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_market_contact_allows_action(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_market_contact_allows_action(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Race-safe BEFORE INSERT guard on messages (covers RPC + direct INSERT)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_messages_market_outreach_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conv public.conversations%ROWTYPE;
  bumped integer;
BEGIN
  IF NEW.conversation_id IS NULL OR NEW.sender_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO conv
  FROM public.conversations
  WHERE id = NEW.conversation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF COALESCE(conv.inbox_kind, '') <> 'market' THEN
    RETURN NEW;
  END IF;

  IF public.havkar_market_message_is_system_exempt(NEW.message_text) THEN
    RETURN NEW;
  END IF;

  -- Real provider reply unlocks (auto-replies do not)
  IF NEW.sender_id = conv.seller_id THEN
    IF NOT public.havkar_market_message_is_auto_reply(NEW.message_text) THEN
      UPDATE public.conversations
      SET market_provider_replied_at = COALESCE(market_provider_replied_at, now()),
          updated_at = now()
      WHERE id = conv.id;
    END IF;
    RETURN NEW;
  END IF;

  -- Customer outreach cap before real reply
  IF NEW.sender_id = conv.buyer_id THEN
    IF conv.market_provider_replied_at IS NOT NULL THEN
      RETURN NEW;
    END IF;

    UPDATE public.conversations
    SET market_customer_outreach_count = market_customer_outreach_count + 1,
        updated_at = now()
    WHERE id = conv.id
      AND market_provider_replied_at IS NULL
      AND market_customer_outreach_count < 2
    RETURNING market_customer_outreach_count INTO bumped;

    IF bumped IS NULL THEN
      RAISE EXCEPTION 'market_contact_limit'
        USING ERRCODE = 'P0001',
              DETAIL = 'Customer may send at most 2 messages before a real provider reply.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_market_outreach_guard ON public.messages;
CREATE TRIGGER trg_messages_market_outreach_guard
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.havkar_messages_market_outreach_guard();

-- ---------------------------------------------------------------------------
-- 4) Backfill outreach state from existing market threads
-- ---------------------------------------------------------------------------
UPDATE public.conversations c
SET market_provider_replied_at = COALESCE(
  c.market_provider_replied_at,
  (
    SELECT min(m.created_at)
    FROM public.messages m
    WHERE m.conversation_id = c.id
      AND m.sender_id = c.seller_id
      AND m.deleted_at IS NULL
      AND NOT public.havkar_market_message_is_system_exempt(m.message_text)
      AND NOT public.havkar_market_message_is_auto_reply(m.message_text)
  )
)
WHERE c.inbox_kind = 'market'
  AND c.seller_id IS NOT NULL
  AND c.market_provider_replied_at IS NULL;

UPDATE public.conversations c
SET market_customer_outreach_count = LEAST(
  2,
  (
    SELECT count(*)::integer
    FROM public.messages m
    WHERE m.conversation_id = c.id
      AND m.sender_id = c.buyer_id
      AND m.deleted_at IS NULL
      AND NOT public.havkar_market_message_is_system_exempt(m.message_text)
  )
)
WHERE c.inbox_kind = 'market'
  AND c.buyer_id IS NOT NULL
  AND c.market_provider_replied_at IS NULL;

-- ---------------------------------------------------------------------------
-- 5) Shared Market contact RPC (all commercial sections)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_get_or_create_market_contact(
  p_market_category text,
  p_context_ref text,
  p_provider_id uuid DEFAULT NULL,
  p_context jsonb DEFAULT '{}'::jsonb,
  p_listing_id bigint DEFAULT NULL
)
RETURNS public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  cat text := lower(btrim(coalesce(p_market_category, '')));
  ref_raw text := btrim(coalesce(p_context_ref, ''));
  deal_id text;
  provider uuid := p_provider_id;
  listing_bigint bigint := p_listing_id;
  context_title text;
  ctx jsonb := coalesce(p_context, '{}'::jsonb);
  conv public.conversations%ROWTYPE;
  tmp_uuid uuid;
  tmp_bigint bigint;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF cat NOT IN (
    'listing', 'jobs', 'services', 'accommodation', 'health',
    'transport', 'delivery', 'advertising', 'tickets', 'events', 'other'
  ) THEN
    RAISE EXCEPTION 'invalid_market_category' USING ERRCODE = '22023';
  END IF;

  IF ref_raw = '' AND listing_bigint IS NULL AND provider IS NULL THEN
    RAISE EXCEPTION 'context_required' USING ERRCODE = '22023';
  END IF;

  -- Resolve provider + title per category (server-side; never trust client alone)
  IF cat = 'listing' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'listing_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT a.user_id, a.title, a.id
      INTO provider, context_title, listing_bigint
    FROM public.ads a
    WHERE a.id = tmp_bigint;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'listing_not_found' USING ERRCODE = '22023';
    END IF;
    ref_raw := listing_bigint::text;

  ELSIF cat = 'jobs' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'job_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT j.user_id, j.title, j.id
      INTO provider, context_title, listing_bigint
    FROM public.jobs j
    WHERE j.id = tmp_bigint;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'job_not_found' USING ERRCODE = '22023';
    END IF;
    ref_raw := listing_bigint::text;

  ELSIF cat = 'services' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'service_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT s.provider_id, s.title, s.id
      INTO provider, context_title, listing_bigint
    FROM public.services s
    WHERE s.id = tmp_bigint;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'service_not_found' USING ERRCODE = '22023';
    END IF;
    ref_raw := listing_bigint::text;

  ELSIF cat = 'health' THEN
    BEGIN
      tmp_uuid := NULLIF(ref_raw, '')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      tmp_uuid := NULL;
    END;
    IF tmp_uuid IS NULL THEN
      RAISE EXCEPTION 'health_provider_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT hp.user_id, hp.display_name
      INTO provider, context_title
    FROM public.health_providers hp
    WHERE hp.id = tmp_uuid;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'health_provider_unavailable' USING ERRCODE = '22023';
    END IF;
    -- Non-PHI context only
    ctx := jsonb_strip_nulls(jsonb_build_object(
      'title', context_title,
      'category', 'health',
      'provider_kind', (SELECT provider_kind FROM public.health_providers WHERE id = tmp_uuid),
      'href', '/health-provider.html?id=' || tmp_uuid::text,
      'ref', tmp_uuid::text
    ));
    ref_raw := tmp_uuid::text;

  ELSIF cat = 'delivery' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'delivery_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT dr.user_id, dr.driver_id, dr.id
      INTO tmp_uuid, provider, listing_bigint
    FROM public.delivery_requests dr
    WHERE dr.id = tmp_bigint
      AND (dr.user_id = uid OR dr.driver_id = uid);
    -- tmp_uuid = delivery owner; provider temporarily holds driver_id
    IF listing_bigint IS NULL THEN
      RAISE EXCEPTION 'delivery_not_found' USING ERRCODE = '22023';
    END IF;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'delivery_provider_unavailable' USING ERRCODE = '22023';
    END IF;
    IF uid = tmp_uuid THEN
      NULL; -- customer → assigned driver (already in provider)
    ELSIF uid = provider THEN
      provider := tmp_uuid; -- driver → customer
    ELSE
      RAISE EXCEPTION 'not_delivery_party' USING ERRCODE = '42501';
    END IF;
    context_title := 'Delivery #' || listing_bigint::text;
    ref_raw := listing_bigint::text;

  ELSIF cat = 'events' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'event_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT e.user_id, e.title, e.id
      INTO provider, context_title, listing_bigint
    FROM public.events e
    WHERE e.id = tmp_bigint;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'event_not_found' USING ERRCODE = '22023';
    END IF;
    ref_raw := listing_bigint::text;

  ELSIF cat = 'advertising' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NOT NULL THEN
      BEGIN
        SELECT ac.user_id, coalesce(ac.title, 'Ad campaign'), ac.id
          INTO provider, context_title, listing_bigint
        FROM public.ad_campaigns ac
        WHERE ac.id = tmp_bigint;
      EXCEPTION WHEN undefined_table OR undefined_column THEN
        NULL;
      END;
    END IF;
    IF provider IS NULL THEN
      provider := p_provider_id;
      context_title := coalesce(ctx->>'title', 'Advertising');
      ref_raw := coalesce(NULLIF(ref_raw, ''), provider::text);
    ELSE
      ref_raw := listing_bigint::text;
    END IF;

  ELSIF cat = 'accommodation' THEN
    -- Tables may be absent on some envs; resolve dynamically when present.
    BEGIN
      EXECUTE
        $q$
        SELECT o.user_id, l.title
        FROM public.accommodation_listings l
        JOIN public.accommodation_properties p ON p.id = l.property_id
        JOIN public.accommodation_operators o ON o.id = p.operator_id
        WHERE l.id = $1::uuid
        $q$
        INTO provider, context_title
        USING ref_raw;
    EXCEPTION WHEN undefined_table OR undefined_column OR invalid_text_representation THEN
      provider := coalesce(provider, p_provider_id);
      context_title := coalesce(context_title, ctx->>'title', 'Accommodation');
    END;
    IF provider IS NULL THEN
      provider := p_provider_id;
    END IF;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'accommodation_host_unavailable' USING ERRCODE = '22023';
    END IF;
    ref_raw := coalesce(NULLIF(ref_raw, ''), provider::text);

  ELSIF cat IN ('transport', 'tickets', 'other') THEN
    provider := p_provider_id;
    context_title := coalesce(ctx->>'title', initcap(cat));
    IF provider IS NULL THEN
      RAISE EXCEPTION 'provider_required' USING ERRCODE = '22023';
    END IF;
    IF ref_raw = '' THEN
      ref_raw := provider::text;
    END IF;
  END IF;

  IF provider IS NULL THEN
    RAISE EXCEPTION 'provider_unavailable' USING ERRCODE = '22023';
  END IF;

  IF provider = uid THEN
    RAISE EXCEPTION 'cannot_contact_self' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = uid AND b.blocked_id = provider)
       OR (b.blocker_id = provider AND b.blocked_id = uid)
  ) THEN
    RAISE EXCEPTION 'blocked_by_user' USING ERRCODE = '42501';
  END IF;

  deal_id := cat || ':' || ref_raw;

  ctx := coalesce(ctx, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'title', coalesce(nullif(ctx->>'title', ''), context_title),
    'category', cat,
    'ref', ref_raw,
    'href', nullif(ctx->>'href', '')
  ));

  -- Health: strip any accidental PHI keys from client context
  IF cat = 'health' THEN
    ctx := ctx - 'body' - 'symptoms' - 'diagnosis' - 'notes' - 'message' - 'phi';
  END IF;

  LOOP
    SELECT * INTO conv
    FROM public.conversations c
    WHERE c.inbox_kind = 'market'
      AND c.market_category = cat
      AND c.buyer_id = uid
      AND c.seller_id = provider
      AND COALESCE(c.is_group, false) = false
      AND (
        c.market_deal_id = deal_id
        OR (
          listing_bigint IS NOT NULL
          AND (
            c.market_listing_id = listing_bigint
            OR (cat = 'listing' AND c.ad_id = listing_bigint)
          )
        )
      )
    ORDER BY
      CASE WHEN c.market_deal_id = deal_id THEN 0 ELSE 1 END,
      c.created_at ASC
    LIMIT 1;

    IF FOUND THEN
      UPDATE public.conversations c
      SET
        market_deal_id = COALESCE(NULLIF(btrim(c.market_deal_id), ''), deal_id),
        market_context = CASE
          WHEN c.market_context = '{}'::jsonb THEN ctx
          ELSE c.market_context || ctx
        END,
        market_listing_id = COALESCE(c.market_listing_id, listing_bigint),
        ad_id = CASE WHEN cat = 'listing' THEN COALESCE(c.ad_id, listing_bigint) ELSE c.ad_id END,
        title = COALESCE(NULLIF(c.title, ''), NULLIF(ctx->>'title', ''), context_title),
        updated_at = now()
      WHERE c.id = conv.id
      RETURNING * INTO conv;
      RETURN conv;
    END IF;

    BEGIN
      INSERT INTO public.conversations (
        ad_id,
        buyer_id,
        seller_id,
        inbox_kind,
        market_category,
        market_listing_id,
        market_deal_id,
        market_context,
        title,
        is_group,
        market_customer_outreach_count
      ) VALUES (
        CASE WHEN cat = 'listing' THEN listing_bigint ELSE NULL END,
        uid,
        provider,
        'market',
        cat,
        listing_bigint,
        deal_id,
        ctx,
        coalesce(nullif(ctx->>'title', ''), context_title),
        false,
        0
      )
      RETURNING * INTO conv;

      INSERT INTO public.conversation_participants (conversation_id, user_id, role)
      VALUES
        (conv.id, uid, 'member'),
        (conv.id, provider, 'member')
      ON CONFLICT DO NOTHING;

      RETURN conv;
    EXCEPTION
      WHEN unique_violation THEN
        NULL;
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_or_create_market_contact(text, text, uuid, jsonb, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_or_create_market_contact(text, text, uuid, jsonb, bigint) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6) Keep listing/jobs RPCs aligned with deal_id + context
-- ---------------------------------------------------------------------------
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
  conv public.conversations%ROWTYPE;
BEGIN
  conv := public.havkar_get_or_create_market_contact(
    'listing',
    p_ad_id::text,
    NULL,
    jsonb_build_object(
      'href', '/ad-details.html?id=' || p_ad_id::text,
      'category', 'listing'
    ),
    p_ad_id
  );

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
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_or_create_listing_conversation(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.havkar_get_or_create_listing_conversation(bigint) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7) Expand inbox list category filter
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

  IF p_market_category IS NOT NULL AND p_market_category NOT IN (
    'listing', 'jobs', 'services', 'accommodation', 'health',
    'transport', 'delivery', 'advertising', 'tickets', 'events', 'other'
  ) THEN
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

-- ---------------------------------------------------------------------------
-- 8) Send RPC: clear market_contact_limit surface (trigger is authoritative)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_send_chat_message(
  p_conversation_id uuid,
  p_message_text text,
  p_client_message_id uuid DEFAULT NULL::uuid,
  p_translated_text text DEFAULT NULL::text,
  p_translation_target_lang text DEFAULT NULL::text,
  p_translation_source_lang text DEFAULT NULL::text,
  p_reply_to_message_id uuid DEFAULT NULL::uuid
)
RETURNS messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  conv public.conversations%ROWTYPE;
  existing public.messages%ROWTYPE;
  inserted public.messages%ROWTYPE;
  preview text;
  original_text text := trim(coalesce(p_message_text, ''));
  translated text := nullif(trim(coalesce(p_translated_text, '')), '');
  target_lang text := nullif(trim(coalesce(p_translation_target_lang, '')), '');
  source_lang text := nullif(trim(coalesce(p_translation_source_lang, '')), '');
  peer uuid;
  reply_id uuid := p_reply_to_message_id;
  peer_preview boolean;
  gate jsonb;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.havkar_messenger_rate_allow('send', 60, 60) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;

  IF original_text IS NULL OR length(original_text) = 0 THEN
    RAISE EXCEPTION 'empty_message' USING ERRCODE = '22023';
  END IF;

  IF char_length(original_text) > 4000 THEN
    RAISE EXCEPTION 'message_too_long' USING ERRCODE = '22023';
  END IF;

  IF translated IS NOT NULL AND char_length(translated) > 4000 THEN
    RAISE EXCEPTION 'translated_message_too_long' USING ERRCODE = '22023';
  END IF;

  IF NOT public.havkar_is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO conv
  FROM public.conversations c
  WHERE c.id = p_conversation_id;

  IF conv.id IS NULL THEN
    RAISE EXCEPTION 'not_conversation_party' USING ERRCODE = '42501';
  END IF;

  -- Pre-check (trigger still enforces atomically)
  IF COALESCE(conv.inbox_kind, '') = 'market'
     AND NOT public.havkar_market_message_is_system_exempt(original_text) THEN
    gate := public.havkar_market_contact_allows_action(p_conversation_id, uid);
    IF coalesce((gate->>'allowed')::boolean, false) IS NOT TRUE
       AND uid = conv.buyer_id THEN
      RAISE EXCEPTION 'market_contact_limit' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF reply_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.messages rm
      WHERE rm.id = reply_id
        AND rm.conversation_id = p_conversation_id
        AND rm.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'invalid_reply_target' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT conv.buyer_id AS other_id
      UNION
      SELECT conv.seller_id
      UNION
      SELECT p.user_id
      FROM public.conversation_participants p
      WHERE p.conversation_id = p_conversation_id
    ) parties
    JOIN public.user_blocks b
      ON (
        (b.blocker_id = uid AND b.blocked_id = parties.other_id)
        OR (b.blocker_id = parties.other_id AND b.blocked_id = uid)
      )
    WHERE parties.other_id IS NOT NULL
      AND parties.other_id <> uid
  ) THEN
    RAISE EXCEPTION 'blocked_by_user' USING ERRCODE = '42501';
  END IF;

  IF p_client_message_id IS NOT NULL THEN
    SELECT * INTO existing
    FROM public.messages m
    WHERE m.sender_id = uid
      AND m.client_message_id = p_client_message_id;

    IF existing.id IS NOT NULL THEN
      RETURN existing;
    END IF;
  END IF;

  INSERT INTO public.messages (
    conversation_id,
    sender_id,
    message_text,
    translated_text,
    translation_target_lang,
    translation_source_lang,
    is_read,
    client_message_id,
    reply_to_message_id
  ) VALUES (
    p_conversation_id,
    uid,
    original_text,
    translated,
    CASE WHEN translated IS NULL THEN NULL ELSE target_lang END,
    CASE WHEN translated IS NULL THEN NULL ELSE source_lang END,
    false,
    p_client_message_id,
    reply_id
  )
  RETURNING * INTO inserted;

  UPDATE public.conversations
  SET updated_at = now()
  WHERE id = p_conversation_id;

  FOR peer IN
    SELECT DISTINCT other_id
    FROM (
      SELECT conv.buyer_id AS other_id
      UNION
      SELECT conv.seller_id
      UNION
      SELECT p.user_id
      FROM public.conversation_participants p
      WHERE p.conversation_id = p_conversation_id
    ) parties
    WHERE other_id IS NOT NULL
      AND other_id <> uid
  LOOP
    peer_preview := true;
    BEGIN
      SELECT COALESCE(np.preview_enabled, true) INTO peer_preview
      FROM public.messenger_notify_prefs np
      WHERE np.user_id = peer;
    EXCEPTION WHEN OTHERS THEN
      peer_preview := true;
    END;

    IF peer_preview IS FALSE THEN
      preview := 'New HAVKAR message';
    ELSE
      preview := left(original_text, 140);
    END IF;

    BEGIN
      INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        is_read,
        action_url,
        reference_id,
        metadata
      ) VALUES (
        peer,
        'chat_message',
        'New HAVKAR message',
        preview,
        false,
        '/chat.html?conversation_id=' || p_conversation_id::text,
        inserted.id::text,
        jsonb_build_object(
          'conversation_id', p_conversation_id,
          'message_id', inserted.id,
          'sender_id', uid,
          'has_translation', translated IS NOT NULL,
          'reply_to_message_id', reply_id,
          'preview_hidden', peer_preview IS FALSE
        )
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'havkar_send_chat_message notification skipped: %', SQLERRM;
    END;
  END LOOP;

  RETURN inserted;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 9) Block call-session creation when market contact limit is active
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.havkar_messenger_call_touch(
  p_call_id uuid,
  p_conversation_id uuid,
  p_peer_id uuid,
  p_modality text,
  p_event text,
  p_duration_sec integer DEFAULT 0
)
RETURNS public.messenger_call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  modality text := lower(btrim(coalesce(p_modality, 'voice')));
  ev text := lower(btrim(coalesce(p_event, '')));
  row public.messenger_call_sessions;
  dur integer := greatest(0, coalesce(p_duration_sec, 0));
  insert_caller uuid;
  insert_callee uuid;
  gate jsonb;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_call_id IS NULL OR p_conversation_id IS NULL OR p_peer_id IS NULL THEN
    RAISE EXCEPTION 'call_params_required' USING ERRCODE = '22023';
  END IF;
  IF modality NOT IN ('voice', 'video') THEN
    modality := 'voice';
  END IF;

  -- Anti-harassment: customer cannot start/ring calls after 2 unanswered market messages
  IF ev IN ('ringing', 'pending', '') OR ev IS NULL THEN
    gate := public.havkar_market_contact_allows_action(p_conversation_id, uid);
    IF coalesce(gate->>'error', '') = 'market_contact_limit'
       OR (
         coalesce((gate->>'ok')::boolean, false)
         AND coalesce((gate->>'allowed')::boolean, true) IS NOT TRUE
         AND coalesce(gate->>'role', '') = 'customer'
       ) THEN
      RAISE EXCEPTION 'market_contact_limit' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
  IF row.id IS NULL THEN
    IF ev IN ('accepted', 'rejected', 'missed') THEN
      insert_caller := p_peer_id;
      insert_callee := uid;
    ELSE
      insert_caller := uid;
      insert_callee := p_peer_id;
    END IF;

    INSERT INTO public.messenger_call_sessions (
      id, conversation_id, caller_id, callee_id, modality, status
    ) VALUES (
      p_call_id,
      p_conversation_id,
      insert_caller,
      insert_callee,
      modality,
      CASE
        WHEN ev = 'ringing' THEN 'ringing'
        WHEN ev = 'accepted' THEN 'accepted'
        WHEN ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN ev
        ELSE 'pending'
      END
    )
    RETURNING * INTO row;

    IF ev = 'accepted' THEN
      UPDATE public.messenger_call_sessions
      SET answered_at = coalesce(answered_at, now())
      WHERE id = p_call_id
      RETURNING * INTO row;
    ELSIF ev = 'media_live' THEN
      UPDATE public.messenger_call_sessions
      SET media_live_at = coalesce(media_live_at, now()),
          status = CASE WHEN status IN ('pending','ringing') THEN 'accepted' ELSE status END,
          answered_at = coalesce(answered_at, now())
      WHERE id = p_call_id
      RETURNING * INTO row;
    ELSIF ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN
      UPDATE public.messenger_call_sessions
      SET ended_at = coalesce(ended_at, now()),
          duration_sec = CASE WHEN media_live_at IS NOT NULL THEN dur ELSE 0 END,
          end_reason = ev
      WHERE id = p_call_id
      RETURNING * INTO row;
    END IF;

    RETURN row;
  END IF;

  IF row.caller_id IS DISTINCT FROM uid AND row.callee_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'not_call_party' USING ERRCODE = '42501';
  END IF;

  IF ev = 'ringing' THEN
    UPDATE public.messenger_call_sessions
    SET status = CASE
          WHEN status IN ('pending') THEN 'ringing'
          ELSE status
        END
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev = 'accepted' THEN
    UPDATE public.messenger_call_sessions
    SET status = CASE
          WHEN status IN ('pending','ringing','accepted') THEN 'accepted'
          ELSE status
        END,
        answered_at = coalesce(answered_at, now())
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev = 'media_live' THEN
    UPDATE public.messenger_call_sessions
    SET media_live_at = coalesce(media_live_at, now()),
        status = CASE WHEN status IN ('pending','ringing') THEN 'accepted' ELSE status END,
        answered_at = coalesce(answered_at, now())
    WHERE id = p_call_id
    RETURNING * INTO row;
  ELSIF ev IN ('ended', 'rejected', 'failed', 'cancelled', 'missed') THEN
    UPDATE public.messenger_call_sessions
    SET status = ev,
        ended_at = coalesce(ended_at, now()),
        duration_sec = CASE
          WHEN media_live_at IS NOT NULL THEN greatest(dur, coalesce(duration_sec, 0))
          ELSE 0
        END,
        end_reason = ev
    WHERE id = p_call_id
      AND status NOT IN ('ended', 'rejected', 'failed', 'cancelled', 'missed')
    RETURNING * INTO row;
    IF row.id IS NULL THEN
      SELECT * INTO row FROM public.messenger_call_sessions WHERE id = p_call_id;
    END IF;
  END IF;

  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_messenger_call_touch(uuid, uuid, uuid, text, text, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.havkar_get_or_create_market_contact(text, text, uuid, jsonb, bigint) IS
  'Shared commercial contact path → Messenger Market inbox with product/service context.';
COMMENT ON FUNCTION public.havkar_market_contact_allows_action(uuid, uuid) IS
  'Server gate for Market anti-harassment (messages + calls). Personal chats always allowed.';
