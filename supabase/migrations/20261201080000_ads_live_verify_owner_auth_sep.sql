-- HAS-69 / HAS-59: separate Owner/service_role Ads Live verify seeding from
-- advertiser entitlement. Postgres still resolves EXECUTE on functions named
-- inside a flat `IF a AND NOT fn()` even when `a` is false, so service_role
-- inserts failed with: permission denied for function caller_is_approved_advertiser.
-- Nested IF keeps the advertiser check only for authenticated clients.
-- No PUBLIC/anon grants. No new EXECUTE for service_role.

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
      -- Nested IF: service_role / non-client paths must NOT resolve
      -- caller_is_approved_advertiser (Owner Live verify uses service_role).
      IF is_client THEN
        IF NOT havkar_private.caller_is_approved_advertiser()
           AND NOT is_admin THEN
          RAISE EXCEPTION 'only approved business advertisers can publish ads'
            USING ERRCODE = '42501';
        END IF;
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

-- Keep advertiser helper locked: authenticated only (no anon / PUBLIC / service_role).
REVOKE ALL ON FUNCTION havkar_private.caller_is_approved_advertiser()
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION havkar_private.caller_is_approved_advertiser()
  TO authenticated;
