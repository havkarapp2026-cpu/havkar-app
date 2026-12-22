-- Staging follow-up. Do not apply to Production from this change.
-- Accommodation contact must resolve the host from the listing. A client provider id cannot replace a missing host.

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
  customer_id uuid;
  driver_id uuid;
  listing_surface text;
  buyer_fixed uuid;
  seller_fixed uuid;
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

  IF cat = 'listing' THEN
    tmp_bigint := coalesce(listing_bigint, NULLIF(ref_raw, '')::bigint);
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'listing_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT a.user_id, a.title, a.id, a.listing_surface
      INTO provider, context_title, listing_bigint, listing_surface
    FROM public.ads a
    WHERE a.id = tmp_bigint;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'listing_not_found' USING ERRCODE = '22023';
    END IF;
    IF listing_surface = 'advertising' THEN
      RAISE EXCEPTION 'listing_not_found' USING ERRCODE = '22023';
    END IF;
    IF listing_surface IS NOT NULL AND listing_surface <> 'marketplace' THEN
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
      INTO customer_id, driver_id, listing_bigint
    FROM public.delivery_requests dr
    WHERE dr.id = tmp_bigint
      AND (dr.user_id = uid OR dr.driver_id = uid);
    IF listing_bigint IS NULL THEN
      RAISE EXCEPTION 'delivery_not_found' USING ERRCODE = '22023';
    END IF;
    IF driver_id IS NULL THEN
      RAISE EXCEPTION 'delivery_provider_unavailable' USING ERRCODE = '22023';
    END IF;
    IF uid <> customer_id AND uid <> driver_id THEN
      RAISE EXCEPTION 'not_delivery_party' USING ERRCODE = '42501';
    END IF;
    -- Canonical pair: customer is buyer, driver is seller, whoever opens the thread.
    buyer_fixed := customer_id;
    seller_fixed := driver_id;
    provider := CASE WHEN uid = customer_id THEN driver_id ELSE customer_id END;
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
    IF tmp_bigint IS NULL THEN
      RAISE EXCEPTION 'advertising_id_required' USING ERRCODE = '22023';
    END IF;
    SELECT a.user_id, a.title, a.id
      INTO provider, context_title, listing_bigint
    FROM public.ads a
    WHERE a.id = tmp_bigint
      AND a.listing_surface = 'advertising';
    IF provider IS NULL THEN
      RAISE EXCEPTION 'advertising_not_found' USING ERRCODE = '22023';
    END IF;
    IF p_provider_id IS NOT NULL AND p_provider_id <> provider THEN
      RAISE EXCEPTION 'advertiser_mismatch' USING ERRCODE = '42501';
    END IF;
    ref_raw := listing_bigint::text;

  ELSIF cat = 'accommodation' THEN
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
      RAISE EXCEPTION 'accommodation_host_unavailable' USING ERRCODE = '22023';
    END;
    IF provider IS NULL THEN
      RAISE EXCEPTION 'accommodation_host_unavailable' USING ERRCODE = '22023';
    END IF;
    IF p_provider_id IS NOT NULL AND p_provider_id <> provider THEN
      RAISE EXCEPTION 'accommodation_host_mismatch' USING ERRCODE = '42501';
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

  IF cat = 'health' THEN
    ctx := ctx - 'body' - 'symptoms' - 'diagnosis' - 'notes' - 'message' - 'phi';
  END IF;

  LOOP
    SELECT * INTO conv
    FROM public.conversations c
    WHERE c.inbox_kind = 'market'
      AND c.market_category = cat
      AND COALESCE(c.is_group, false) = false
      AND (
        (
          cat = 'delivery'
          AND (
            (c.buyer_id = buyer_fixed AND c.seller_id = seller_fixed)
            OR (c.buyer_id = seller_fixed AND c.seller_id = buyer_fixed)
          )
        )
        OR (
          cat <> 'delivery'
          AND c.buyer_id = uid
          AND c.seller_id = provider
        )
      )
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
      CASE
        WHEN cat = 'delivery' AND c.buyer_id = buyer_fixed AND c.seller_id = seller_fixed THEN 0
        ELSE 1
      END,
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
        CASE WHEN cat = 'delivery' THEN buyer_fixed ELSE uid END,
        CASE WHEN cat = 'delivery' THEN seller_fixed ELSE provider END,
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
        (conv.id, conv.buyer_id, 'member'),
        (conv.id, conv.seller_id, 'member')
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
