-- HAS-55 security hardening: lock financial review columns; bound schedule extend;
-- public Ads visibility requires financial_phase publish (or NULL for legacy).

CREATE OR REPLACE FUNCTION public.enforce_ad_listing_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  normalized text;
  surface text;
  old_surface text;
  is_client boolean := (current_user = 'authenticated');
  is_admin boolean := false;
  allowed_ad_status text[] := ARRAY[
    'active', 'paused', 'ended', 'pending_review', 'rejected'
  ];
  owner_transition_ok boolean := false;
BEGIN
  BEGIN
    is_admin := COALESCE(havkar_private.caller_is_admin(), false);
  EXCEPTION
    WHEN undefined_function THEN
      is_admin := false;
  END;

  surface := pg_catalog.lower(pg_catalog.btrim(COALESCE(NEW.listing_surface, '')));
  IF surface NOT IN ('marketplace', 'advertising') THEN
    RAISE EXCEPTION 'invalid listing surface' USING ERRCODE = '23514';
  END IF;
  NEW.listing_surface := surface;

  IF TG_OP = 'UPDATE' THEN
    old_surface := pg_catalog.lower(pg_catalog.btrim(COALESCE(OLD.listing_surface, '')));

    IF surface IS DISTINCT FROM old_surface THEN
      IF is_client AND NOT is_admin THEN
        RAISE EXCEPTION 'listing_surface cannot be changed by owners'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF is_client AND NOT is_admin THEN
      IF NEW.moderation_notes IS DISTINCT FROM OLD.moderation_notes THEN
        RAISE EXCEPTION 'moderation_notes is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.reported_count IS DISTINCT FROM OLD.reported_count THEN
        RAISE EXCEPTION 'reported_count is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'ad ownership cannot be transferred by owners'
          USING ERRCODE = '42501';
      END IF;
      -- HAS-55: financial / review columns are Owner/admin only.
      IF NEW.financial_phase IS DISTINCT FROM OLD.financial_phase THEN
        RAISE EXCEPTION 'financial_phase is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
        RAISE EXCEPTION 'rejection_reason is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
        RAISE EXCEPTION 'reviewed_at is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by THEN
        RAISE EXCEPTION 'reviewed_by is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.tariff_item_id IS DISTINCT FROM OLD.tariff_item_id THEN
        RAISE EXCEPTION 'tariff_item_id is not owner-writable'
          USING ERRCODE = '42501';
      END IF;
      -- Bound schedule changes on advertising rows (unbounded extend blocked).
      IF surface = 'advertising'
         AND NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
        IF OLD.expires_at IS NOT NULL
           AND NEW.expires_at > (OLD.expires_at + interval '7 days') THEN
          RAISE EXCEPTION 'expires_at extension limited to 7 days per update'
            USING ERRCODE = '42501';
        END IF;
        IF OLD.expires_at IS NULL
           AND NEW.expires_at IS NOT NULL
           AND NEW.expires_at > (timezone('utc', now()) + interval '90 days') THEN
          RAISE EXCEPTION 'expires_at too far from now for direct owner update'
            USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;

  normalized := pg_catalog.lower(pg_catalog.btrim(COALESCE(NEW.status, '')));

  IF surface = 'advertising' THEN
    IF TG_OP = 'INSERT' THEN
      IF is_client
         AND NOT havkar_private.caller_is_approved_advertiser()
         AND NOT is_admin THEN
        RAISE EXCEPTION 'only approved business advertisers can publish ads'
          USING ERRCODE = '42501';
      END IF;
      IF normalized IN ('', 'pending_review', 'active') THEN
        NEW.status := CASE
          WHEN current_user = 'service_role' AND normalized = 'active' THEN 'active'
          ELSE 'pending_review'
        END;
      ELSIF normalized = ANY (allowed_ad_status) THEN
        IF is_client AND NOT is_admin THEN
          RAISE EXCEPTION 'new advertisements must enter pending_review'
            USING ERRCODE = '42501';
        END IF;
        NEW.status := normalized;
      ELSE
        RAISE EXCEPTION 'invalid advertisement status' USING ERRCODE = '23514';
      END IF;
      IF NEW.financial_phase IS NULL THEN
        NEW.financial_phase := 'review';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF is_client AND NOT is_admin THEN
          IF NEW.user_id IS DISTINCT FROM (SELECT auth.uid()) THEN
            RAISE EXCEPTION 'cannot change another advertiser ad' USING ERRCODE = '42501';
          END IF;

          owner_transition_ok := (
            (OLD.status = 'pending_review' AND normalized = 'ended')
            OR (OLD.status = 'active' AND normalized IN ('paused', 'ended'))
            OR (OLD.status = 'paused' AND normalized IN ('active', 'ended'))
          );

          IF NOT owner_transition_ok THEN
            RAISE EXCEPTION 'advertisement status transition not allowed'
              USING ERRCODE = '42501';
          END IF;
        END IF;

        IF normalized <> ALL (allowed_ad_status) THEN
          RAISE EXCEPTION 'invalid advertisement status' USING ERRCODE = '23514';
        END IF;
        NEW.status := normalized;
      END IF;
    END IF;

    IF NEW.starts_at IS NOT NULL AND NEW.expires_at IS NOT NULL
       AND NEW.expires_at <= NEW.starts_at THEN
      RAISE EXCEPTION 'expires_at must be after starts_at' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF normalized IN ('', 'draft') THEN
      NEW.status := 'draft';
    ELSIF normalized = 'active' THEN
      NEW.status := 'active';
    ELSE
      RAISE EXCEPTION 'marketplace listings must use status draft or active'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.video_path IS NOT NULL THEN
    IF NEW.user_id IS NULL
       OR position(NEW.user_id::text || '/' IN NEW.video_path) <> 1
       OR position('..' IN NEW.video_path) > 0
    THEN
      RAISE EXCEPTION 'listing video path is not owned by this user'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Bounded schedule extend RPC (max +7 days per call, owner only, advertising only).
CREATE OR REPLACE FUNCTION public.extend_advertisement_schedule(
  p_ad_id bigint,
  p_days integer DEFAULT 7
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  days integer := LEAST(GREATEST(COALESCE(p_days, 7), 1), 7);
  base_ts timestamptz;
  next_ts timestamptz;
  row_user uuid;
  row_surface text;
  row_status text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT user_id, listing_surface, status, COALESCE(expires_at, timezone('utc', now()))
    INTO row_user, row_surface, row_status, base_ts
  FROM public.ads
  WHERE id = p_ad_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'advertisement not found' USING ERRCODE = 'P0002';
  END IF;
  IF row_user IS DISTINCT FROM uid AND NOT COALESCE(havkar_private.caller_is_admin(), false) THEN
    RAISE EXCEPTION 'not advertisement owner' USING ERRCODE = '42501';
  END IF;
  IF lower(COALESCE(row_surface, '')) <> 'advertising' THEN
    RAISE EXCEPTION 'not an advertisement' USING ERRCODE = '23514';
  END IF;
  IF lower(COALESCE(row_status, '')) NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'only active or paused ads can be extended'
      USING ERRCODE = '42501';
  END IF;

  next_ts := base_ts + make_interval(days => days);

  UPDATE public.ads
  SET expires_at = next_ts
  WHERE id = p_ad_id;

  INSERT INTO public.ad_audit_events (ad_id, actor_id, action, meta)
  VALUES (
    p_ad_id,
    uid,
    'extend_schedule',
    jsonb_build_object('days', days, 'expires_at', next_ts)
  );

  RETURN next_ts;
END;
$$;

REVOKE ALL ON FUNCTION public.extend_advertisement_schedule(bigint, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_advertisement_schedule(bigint, integer)
  TO authenticated;

-- Archive helper sets financial_phase via SECURITY DEFINER (owners cannot write it directly).
CREATE OR REPLACE FUNCTION public.archive_advertisement(p_ad_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  row_user uuid;
  row_surface text;
  camp_id bigint;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT user_id, listing_surface, campaign_id
    INTO row_user, row_surface, camp_id
  FROM public.ads
  WHERE id = p_ad_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'advertisement not found' USING ERRCODE = 'P0002';
  END IF;
  IF row_user IS DISTINCT FROM uid AND NOT COALESCE(havkar_private.caller_is_admin(), false) THEN
    RAISE EXCEPTION 'not advertisement owner' USING ERRCODE = '42501';
  END IF;
  IF lower(COALESCE(row_surface, '')) <> 'advertising' THEN
    RAISE EXCEPTION 'not an advertisement' USING ERRCODE = '23514';
  END IF;

  UPDATE public.ads
  SET status = 'ended',
      financial_phase = 'archived'
  WHERE id = p_ad_id;

  IF camp_id IS NOT NULL THEN
    UPDATE public.ad_campaigns
    SET status = 'archived',
        updated_at = timezone('utc', now())
    WHERE id = camp_id
      AND user_id = uid;
  END IF;

  INSERT INTO public.ad_audit_events (ad_id, actor_id, action, meta)
  VALUES (p_ad_id, uid, 'archive', '{}'::jsonb);

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_advertisement(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_advertisement(bigint) TO authenticated;

-- Tighten public advertising SELECT: legacy NULL phase still visible; archived/rejected hidden.
DROP POLICY IF EXISTS ads_public_select_advertising_scheduled ON public.ads;
CREATE POLICY ads_public_select_advertising_scheduled
ON public.ads
FOR SELECT
TO anon, authenticated
USING (
  listing_surface = 'advertising'
  AND lower(COALESCE(status, '')) = 'active'
  AND (starts_at IS NULL OR starts_at <= timezone('utc', now()))
  AND (expires_at IS NULL OR expires_at > timezone('utc', now()))
  AND (
    financial_phase IS NULL
    OR lower(financial_phase) = 'publish'
  )
);
