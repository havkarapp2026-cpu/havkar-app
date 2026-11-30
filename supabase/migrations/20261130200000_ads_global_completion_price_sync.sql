-- HAS-57: Sync known Live Stripe Price IDs onto ads-v2-owner-final items.
-- Does NOT create Stripe Products/Prices. Does NOT enable checkout.
-- Preserves HAS-56 Owner FINAL packages. Auto-renew stays false.

BEGIN;

UPDATE public.ad_tariff_items AS i
SET stripe_price_id = v.price_id
FROM (
  VALUES
    ('basic', 'price_1UhYTLECWiUpELSPlu5DeT0t'),
    ('standard', 'price_1UhYTLECWiUpELSPsOxRVzoJ'),
    ('professional', 'price_1UhYTMECWiUpELSPxrRtWExC'),
    ('premium', 'price_1UhYTMECWiUpELSPuc3NaxCZ'),
    ('multi_country', 'price_1UhYTMECWiUpELSPt1gMF1xi'),
    ('global', 'price_1UhYTNECWiUpELSPCqKZhx9T')
) AS v(package_id, price_id)
WHERE
  i.tariff_version_id = (
    SELECT id FROM public.ad_tariff_versions WHERE version_code = 'ads-v2-owner-final' LIMIT 1
  )
  AND i.package_id = v.package_id
  AND COALESCE(i.contractual_only, false) = false
  AND COALESCE(i.auto_renew_allowed, false) = false;

-- Keep commercial launch gated.
UPDATE public.ad_tariff_versions
SET
  checkout_enabled = false,
  updated_at = timezone('utc', now())
WHERE version_code = 'ads-v2-owner-final';

-- Ensure no accidental auto-renew on Owner FINAL packages.
UPDATE public.ad_tariff_items AS i
SET auto_renew_allowed = false
WHERE
  i.tariff_version_id = (
    SELECT id FROM public.ad_tariff_versions WHERE version_code = 'ads-v2-owner-final' LIMIT 1
  )
  AND i.auto_renew_allowed IS DISTINCT FROM false;

COMMIT;
