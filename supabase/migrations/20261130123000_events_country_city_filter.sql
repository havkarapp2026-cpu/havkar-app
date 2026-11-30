-- HAVKAR Events: optional structured country/city for real filter matching.
-- Additive only. Free-text location remains the source of truth for display.
-- Older rows without these columns still match via location text in client filters.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS city text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'events_country_code_iso2'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_country_code_iso2
      CHECK (
        country_code IS NULL
        OR (
          char_length(btrim(country_code)) = 2
          AND country_code = upper(btrim(country_code))
          AND country_code ~ '^[A-Z]{2}$'
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.events.country_code IS
  'Optional ISO 3166-1 alpha-2. Used by explore filters; never invent if unknown.';
COMMENT ON COLUMN public.events.city IS
  'Optional city/locality for explore filters; complements free-text location.';
