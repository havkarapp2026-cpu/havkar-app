-- HAS-56 Owner FINAL Ads tariffs + payment lifecycle (after HAS-55 / #322).
-- Additive. Checkout remains gated by env flags. No unpaid publish. No auto-renew.
-- Enterprise contractual (no self-serve Price). Does not touch Home/other commissions.

-- 1) Extend tariff items with package metadata + Stripe Price binding column
ALTER TABLE public.ad_tariff_items
  ADD COLUMN IF NOT EXISTS package_id text,
  ADD COLUMN IF NOT EXISTS stripe_price_env text,
  ADD COLUMN IF NOT EXISTS stripe_price_id text,
  ADD COLUMN IF NOT EXISTS features_en text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS features_fa text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS contractual_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_renew_allowed boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.ad_tariff_items.auto_renew_allowed IS
  'Must stay false for Owner FINAL packages unless separate explicit-consent renew product is approved.';

-- 2) Retire draft seed; insert Owner FINAL approved version (checkout_enabled stays false until env arm)
UPDATE public.ad_tariff_versions
SET
  status = 'retired',
  checkout_enabled = false,
  notes = COALESCE(notes, '') || ' | Retired by ads-v2-owner-final',
  updated_at = timezone('utc', now())
WHERE version_code = 'ads-v1-draft'
  AND lower(status) <> 'retired';

INSERT INTO public.ad_tariff_versions (
  version_code, title, currency, status, checkout_enabled, notes, approved_at
)
VALUES (
  'ads-v2-owner-final',
  'HAVKAR Ads Owner FINAL tariffs (EUR)',
  'EUR',
  'approved',
  false,
  'Owner FINAL: BASIC 7d €4.99; STANDARD/PROFESSIONAL/PREMIUM/MULTI_COUNTRY/GLOBAL 30d €14.99/€29.99/€49.99/€99.99/€199.99; ENTERPRISE contractual. checkout_enabled=false until Stripe Price bind + Owner env arm. No auto-renew.',
  timezone('utc', now())
)
ON CONFLICT (version_code) DO UPDATE
SET
  title = EXCLUDED.title,
  currency = EXCLUDED.currency,
  status = 'approved',
  -- Never auto-open checkout from migration alone.
  checkout_enabled = false,
  notes = EXCLUDED.notes,
  approved_at = COALESCE(public.ad_tariff_versions.approved_at, timezone('utc', now())),
  updated_at = timezone('utc', now());

INSERT INTO public.ad_tariff_items (
  tariff_version_id, sku, package_id, label_en, label_fa,
  duration_days, amount_cents, currency, sort_order,
  stripe_price_env, features_en, features_fa, contractual_only, auto_renew_allowed, is_active
)
SELECT
  v.id,
  x.sku,
  x.package_id,
  x.label_en,
  x.label_fa,
  x.duration_days,
  x.amount_cents,
  'EUR',
  x.sort_order,
  x.stripe_price_env,
  x.features_en,
  x.features_fa,
  x.contractual_only,
  false,
  true
FROM public.ad_tariff_versions v
CROSS JOIN (
  VALUES
    (
      'BASIC', 'basic', 'Basic', 'پایه', 7, 499, 10,
      'STRIPE_ADS_PRICE_BASIC',
      ARRAY[
        'Exact 7-day publication window after payment',
        'Single listing in the Ads tile',
        'Standard placement (not featured)',
        'No automatic renewal'
      ]::text[],
      ARRAY[
        'پنجره انتشار دقیق ۷ روز پس از پرداخت',
        'یک آگهی در تایل Ads',
        'جایگاه استاندارد (نه ویژه)',
        'بدون تمدید خودکار'
      ]::text[],
      false
    ),
    (
      'STANDARD', 'standard', 'Standard', 'استاندارد', 30, 1499, 20,
      'STRIPE_ADS_PRICE_STANDARD',
      ARRAY[
        'Exact 30-day publication window after payment',
        'Single listing in the Ads tile',
        'Standard placement',
        'No automatic renewal without explicit consent'
      ]::text[],
      ARRAY[
        'پنجره انتشار دقیق ۳۰ روز پس از پرداخت',
        'یک آگهی در تایل Ads',
        'جایگاه استاندارد',
        'بدون تمدید خودکار بدون رضایت صریح'
      ]::text[],
      false
    ),
    (
      'PROFESSIONAL', 'professional', 'Professional', 'حرفه‌ای', 30, 2999, 30,
      'STRIPE_ADS_PRICE_PROFESSIONAL',
      ARRAY[
        'Exact 30-day publication window after payment',
        'Category-priority display within Ads filters when inventory exists',
        'No guaranteed #1 rank',
        'No automatic renewal without explicit consent'
      ]::text[],
      ARRAY[
        'پنجره انتشار دقیق ۳۰ روز پس از پرداخت',
        'اولویت دسته‌ای در فیلتر Ads وقتی موجودی هست',
        'بدون تضمین رتبهٔ اول',
        'بدون تمدید خودکار بدون رضایت صریح'
      ]::text[],
      false
    ),
    (
      'PREMIUM', 'premium', 'Premium', 'پریمیوم', 30, 4999, 40,
      'STRIPE_ADS_PRICE_PREMIUM',
      ARRAY[
        'Exact 30-day publication window after payment',
        'Featured placement eligibility inside Ads tile',
        'Does not invent impressions or fake reach',
        'No automatic renewal without explicit consent'
      ]::text[],
      ARRAY[
        'پنجره انتشار دقیق ۳۰ روز پس از پرداخت',
        'واجد شرایط جایگاه ویژه داخل تایل Ads',
        'بدون ساخت impression یا reach جعلی',
        'بدون تمدید خودکار بدون رضایت صریح'
      ]::text[],
      false
    ),
    (
      'MULTI_COUNTRY', 'multi_country', 'Multi-country', 'چندکشوری', 30, 9999, 50,
      'STRIPE_ADS_PRICE_MULTI_COUNTRY',
      ARRAY[
        'Exact 30-day publication window after payment',
        'Multi-country visibility tags for Ads filters',
        'Reach limited to countries the advertiser selects and that are supported',
        'No automatic renewal without explicit consent'
      ]::text[],
      ARRAY[
        'پنجره انتشار دقیق ۳۰ روز پس از پرداخت',
        'برچسب چندکشوری برای فیلتر Ads',
        'دسترسی فقط به کشورهای انتخاب‌شده و پشتیبانی‌شده',
        'بدون تمدید خودکار بدون رضایت صریح'
      ]::text[],
      false
    ),
    (
      'GLOBAL', 'global', 'Global', 'جهانی', 30, 19999, 60,
      'STRIPE_ADS_PRICE_GLOBAL',
      ARRAY[
        'Exact 30-day publication window after payment',
        'Global visibility tag inside Ads tile',
        'Does not claim worldwide paid media outside HAVKAR Ads',
        'No automatic renewal without explicit consent'
      ]::text[],
      ARRAY[
        'پنجره انتشار دقیق ۳۰ روز پس از پرداخت',
        'برچسب جهانی داخل تایل Ads',
        'بدون ادعای رسانهٔ پولی خارج از Ads HAVKAR',
        'بدون تمدید خودکار بدون رضایت صریح'
      ]::text[],
      false
    ),
    (
      'ENTERPRISE', 'enterprise', 'Enterprise', 'سازمانی', 30, 0, 70,
      NULL,
      ARRAY[
        'Contractual only — no self-serve Stripe Price',
        'Custom duration and markets by Owner agreement',
        'Not payable through Ads Checkout'
      ]::text[],
      ARRAY[
        'فقط قراردادی — بدون Price خودخدمت Stripe',
        'مدت و بازار سفارشی با توافق Owner',
        'از طریق Checkout Ads قابل پرداخت نیست'
      ]::text[],
      true
    )
) AS x(
  sku, package_id, label_en, label_fa, duration_days, amount_cents, sort_order,
  stripe_price_env, features_en, features_fa, contractual_only
)
WHERE v.version_code = 'ads-v2-owner-final'
ON CONFLICT (tariff_version_id, sku) DO UPDATE
SET
  package_id = EXCLUDED.package_id,
  label_en = EXCLUDED.label_en,
  label_fa = EXCLUDED.label_fa,
  duration_days = EXCLUDED.duration_days,
  amount_cents = EXCLUDED.amount_cents,
  currency = 'EUR',
  sort_order = EXCLUDED.sort_order,
  stripe_price_env = EXCLUDED.stripe_price_env,
  features_en = EXCLUDED.features_en,
  features_fa = EXCLUDED.features_fa,
  contractual_only = EXCLUDED.contractual_only,
  auto_renew_allowed = false,
  is_active = true;

-- 3) Package payment intents (idempotent; double-charge guard)
CREATE TABLE IF NOT EXISTS public.ad_package_payments (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  ad_id bigint NOT NULL REFERENCES public.ads (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  package_id text NOT NULL,
  sku text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL DEFAULT 'EUR',
  duration_days integer NOT NULL CHECK (duration_days > 0 AND duration_days <= 3650),
  status text NOT NULL DEFAULT 'created'
    CHECK (lower(status) = ANY (ARRAY[
      'created','checkout_open','paid','failed','cancelled','refunded'
    ])),
  auto_renew boolean NOT NULL DEFAULT false,
  tariff_version_code text NOT NULL DEFAULT 'ads-v2-owner-final',
  stripe_session_id text,
  stripe_payment_intent_id text,
  livemode boolean,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ad_package_payments_no_auto_renew CHECK (auto_renew = false)
);

CREATE UNIQUE INDEX IF NOT EXISTS ad_package_payments_paid_unique
  ON public.ad_package_payments (ad_id, package_id)
  WHERE lower(status) = 'paid';

CREATE INDEX IF NOT EXISTS ad_package_payments_user_idx
  ON public.ad_package_payments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ad_package_payments_session_idx
  ON public.ad_package_payments (stripe_session_id)
  WHERE stripe_session_id IS NOT NULL;

ALTER TABLE public.ad_package_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_package_payments_owner_select ON public.ad_package_payments;
CREATE POLICY ad_package_payments_owner_select
ON public.ad_package_payments
FOR SELECT
TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR havkar_private.caller_is_admin()
);

DROP POLICY IF EXISTS ad_package_payments_no_client_write ON public.ad_package_payments;
CREATE POLICY ad_package_payments_no_client_write
ON public.ad_package_payments
FOR INSERT
TO authenticated
WITH CHECK (false);

DROP POLICY IF EXISTS ad_package_payments_no_client_update ON public.ad_package_payments;
CREATE POLICY ad_package_payments_no_client_update
ON public.ad_package_payments
FOR UPDATE
TO authenticated
USING (false);

REVOKE ALL ON TABLE public.ad_package_payments FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.ad_package_payments TO authenticated;
GRANT ALL ON TABLE public.ad_package_payments TO service_role;

-- 4) Owner content review → tariff (NOT publish). Publish only after paid webhook.
CREATE OR REPLACE FUNCTION public.owner_review_advertisement(
  p_ad_id bigint,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  decision text := lower(btrim(COALESCE(p_decision, '')));
  reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
  IF NOT COALESCE(havkar_private.caller_is_admin(), false) THEN
    RAISE EXCEPTION 'admin required' USING ERRCODE = '42501';
  END IF;
  IF decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'invalid decision' USING ERRCODE = '23514';
  END IF;
  IF decision = 'reject' AND (reason IS NULL OR char_length(reason) < 3) THEN
    RAISE EXCEPTION 'rejection reason required' USING ERRCODE = '23514';
  END IF;

  UPDATE public.ads
  SET
    -- Content approve moves to tariff/pay; unpaid ads must NOT become public publish.
    status = CASE
      WHEN decision = 'approve' THEN 'pending_review'
      ELSE 'rejected'
    END,
    financial_phase = CASE
      WHEN decision = 'approve' THEN 'tariff'
      ELSE 'rejected'
    END,
    rejection_reason = CASE WHEN decision = 'reject' THEN reason ELSE NULL END,
    reviewed_at = timezone('utc', now()),
    reviewed_by = (SELECT auth.uid()),
    moderation_notes = CASE
      WHEN decision = 'reject' THEN reason
      ELSE moderation_notes
    END
  WHERE id = p_ad_id
    AND listing_surface = 'advertising';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'advertisement not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.ad_audit_events (ad_id, actor_id, action, meta)
  VALUES (
    p_ad_id,
    (SELECT auth.uid()),
    'owner_review_' || decision,
    jsonb_build_object(
      'reason', reason,
      'financial_phase', CASE WHEN decision = 'approve' THEN 'tariff' ELSE 'rejected' END,
      'unpaid_publish_blocked', true
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_review_advertisement(bigint, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_review_advertisement(bigint, text, text)
  TO authenticated;

-- 5) Advertiser selects package (sets tariff_item_id via SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.select_advertisement_package(
  p_ad_id bigint,
  p_package_sku text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  row_user uuid;
  row_surface text;
  row_phase text;
  item_id bigint;
  item_contractual boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT user_id, listing_surface, financial_phase
    INTO row_user, row_surface, row_phase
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
  IF lower(COALESCE(row_phase, '')) NOT IN ('tariff', 'pay', 'review') THEN
    RAISE EXCEPTION 'advertisement not in tariff/pay phase' USING ERRCODE = '42501';
  END IF;

  SELECT i.id, i.contractual_only
    INTO item_id, item_contractual
  FROM public.ad_tariff_items i
  JOIN public.ad_tariff_versions v ON v.id = i.tariff_version_id
  WHERE v.version_code = 'ads-v2-owner-final'
    AND lower(v.status) = 'approved'
    AND upper(i.sku) = upper(btrim(COALESCE(p_package_sku, '')))
    AND i.is_active = true
  LIMIT 1;

  IF item_id IS NULL THEN
    RAISE EXCEPTION 'package not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(item_contractual, false) THEN
    RAISE EXCEPTION 'enterprise contractual only' USING ERRCODE = '42501';
  END IF;

  -- Block unpaid publish: selecting package keeps phase at tariff (pay opens via Checkout API).
  UPDATE public.ads
  SET tariff_item_id = item_id,
      financial_phase = 'tariff'
  WHERE id = p_ad_id;

  INSERT INTO public.ad_audit_events (ad_id, actor_id, action, meta)
  VALUES (
    p_ad_id,
    uid,
    'select_package',
    jsonb_build_object('sku', upper(btrim(p_package_sku)), 'tariff_item_id', item_id)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.select_advertisement_package(bigint, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.select_advertisement_package(bigint, text)
  TO authenticated;

-- 6) Owner helper: toggle version checkout_enabled only when approved (still needs env flags)
CREATE OR REPLACE FUNCTION public.owner_set_ads_tariff_checkout(
  p_version_code text,
  p_enabled boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT COALESCE(havkar_private.caller_is_admin(), false) THEN
    RAISE EXCEPTION 'admin required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.ad_tariff_versions
  SET
    checkout_enabled = COALESCE(p_enabled, false),
    updated_at = timezone('utc', now())
  WHERE version_code = btrim(COALESCE(p_version_code, ''))
    AND lower(status) = 'approved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'approved tariff version not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.ad_audit_events (ad_id, actor_id, action, meta)
  VALUES (
    NULL,
    (SELECT auth.uid()),
    'owner_set_ads_tariff_checkout',
    jsonb_build_object(
      'version_code', p_version_code,
      'checkout_enabled', COALESCE(p_enabled, false)
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_set_ads_tariff_checkout(text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_set_ads_tariff_checkout(text, boolean)
  TO authenticated;

COMMENT ON TABLE public.ad_package_payments IS
  'Ads package Checkout intents. Publish only after paid webhook. auto_renew always false.';
