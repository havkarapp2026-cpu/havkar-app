-- Hide private health columns from the public Data API.
-- Apply to Staging first. Do not apply to Production without explicit Owner approval.
-- Table-level SELECT makes every column readable, so public roles receive column grants only.
-- The health API uses the service role and is unchanged.

REVOKE SELECT ON TABLE public.health_providers FROM anon, authenticated;
GRANT SELECT (
  id,
  display_name,
  category_id,
  provider_kind,
  specialties,
  languages,
  country_code,
  region,
  city,
  address,
  latitude,
  longitude,
  license_status,
  license_jurisdiction,
  bio,
  website,
  accepts_insurance,
  accessibility_notes,
  self_reported_stats,
  publication_status,
  regulated,
  subscription_required,
  created_at,
  updated_at,
  opening_hours,
  hours_timezone
) ON public.health_providers TO anon, authenticated;

REVOKE SELECT ON TABLE public.health_reviews FROM anon, authenticated;
GRANT SELECT (
  id,
  provider_id,
  rating,
  review_text,
  verified_visit,
  publication_status,
  provider_reply,
  provider_replied_at,
  created_at,
  updated_at
) ON public.health_reviews TO anon, authenticated;
