-- Staging security harden: e2e scratch table must not be readable by anon/authenticated.
-- Applied on havkar-staging (keglioewbkgdabsizvys) via Owner-final unify delivery.

ALTER TABLE public.messenger_dual_inbox_e2e_result ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.messenger_dual_inbox_e2e_result FROM PUBLIC;
REVOKE ALL ON TABLE public.messenger_dual_inbox_e2e_result FROM anon;
REVOKE ALL ON TABLE public.messenger_dual_inbox_e2e_result FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_dual_inbox_e2e_result TO service_role;
