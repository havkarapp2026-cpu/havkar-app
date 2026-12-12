-- Staging security harden: e2e scratch table must not be readable by anon/authenticated.
-- Production-safe: no-op when the scratch table does not exist.

DO $$
BEGIN
  IF to_regclass('public.messenger_dual_inbox_e2e_result') IS NULL THEN
    RAISE NOTICE 'messenger_dual_inbox_e2e_result absent — skip RLS harden';
    RETURN;
  END IF;

  EXECUTE 'ALTER TABLE public.messenger_dual_inbox_e2e_result ENABLE ROW LEVEL SECURITY';
  EXECUTE 'REVOKE ALL ON TABLE public.messenger_dual_inbox_e2e_result FROM PUBLIC';
  EXECUTE 'REVOKE ALL ON TABLE public.messenger_dual_inbox_e2e_result FROM anon';
  EXECUTE 'REVOKE ALL ON TABLE public.messenger_dual_inbox_e2e_result FROM authenticated';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_dual_inbox_e2e_result TO service_role';
END $$;
