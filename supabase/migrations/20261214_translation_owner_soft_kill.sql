-- Owner-controlled soft kill for paid Google Translation (DB-persisted).
-- Additive. Default OFF = translation works.
-- Only Primary Owner may flip via RPC (caller_is_owner).

CREATE TABLE IF NOT EXISTS public.translation_runtime_settings (
  setting_key text PRIMARY KEY,
  setting_value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL,
  CONSTRAINT translation_runtime_settings_key_len
    CHECK (char_length(setting_key) BETWEEN 1 AND 64),
  CONSTRAINT translation_runtime_settings_value_len
    CHECK (char_length(setting_value) BETWEEN 1 AND 200)
);

ALTER TABLE public.translation_runtime_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.translation_runtime_settings
  FROM PUBLIC, anon, authenticated;

INSERT INTO public.translation_runtime_settings (setting_key, setting_value)
VALUES ('soft_kill', '0')
ON CONFLICT (setting_key) DO NOTHING;

COMMENT ON TABLE public.translation_runtime_settings IS
  'Owner runtime flags for translation. soft_kill=1 disables Google-bound calls only.';

CREATE OR REPLACE FUNCTION public.havkar_translation_get_soft_kill()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_val text;
BEGIN
  SELECT s.setting_value
    INTO v_val
  FROM public.translation_runtime_settings s
  WHERE s.setting_key = 'soft_kill';

  RETURN coalesce(v_val, '0') = '1';
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_translation_get_soft_kill()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.havkar_translation_get_soft_kill()
  TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_translation_set_soft_kill(
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT havkar_private.caller_is_owner() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.translation_runtime_settings AS s (
    setting_key, setting_value, updated_at, updated_by
  ) VALUES (
    'soft_kill',
    CASE WHEN coalesce(p_enabled, false) THEN '1' ELSE '0' END,
    pg_catalog.now(),
    auth.uid()
  )
  ON CONFLICT (setting_key) DO UPDATE
  SET setting_value = EXCLUDED.setting_value,
      updated_at = pg_catalog.now(),
      updated_by = auth.uid();

  RETURN jsonb_build_object(
    'ok', true,
    'soft_kill', coalesce(p_enabled, false)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.havkar_translation_set_soft_kill(boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_translation_set_soft_kill(boolean)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.havkar_translation_set_soft_kill(boolean) IS
  'Primary Owner only. Soft-kill disables Google-bound translation; cache/original still served.';
