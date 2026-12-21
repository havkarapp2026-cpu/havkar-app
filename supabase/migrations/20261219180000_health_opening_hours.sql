-- Additive opening-hours columns for Doctors & Pharmacies.
-- No destructive changes. Apply to Staging first. Do not apply to Production
-- without explicit Owner approval.
-- Hours stay unpublished until a provider submits real data.
-- HAVKAR does not invent opening hours or 24-hour status.

ALTER TABLE public.health_providers
  ADD COLUMN IF NOT EXISTS opening_hours jsonb;

ALTER TABLE public.health_providers
  ADD COLUMN IF NOT EXISTS hours_timezone text;

COMMENT ON COLUMN public.health_providers.opening_hours IS
  'Provider-published opening hours only. Missing data means hours unknown; never invent 24h status.';

COMMENT ON COLUMN public.health_providers.hours_timezone IS
  'IANA timezone for opening_hours evaluation. Required before open-now can be confirmed.';
