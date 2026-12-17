-- Keep 2026-12-12 backup snapshots. Block client access. Do not delete rows.
ALTER TABLE public._backup_profiles_phone_20261212 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._backup_profiles_phone_20261212 FORCE ROW LEVEL SECURITY;
ALTER TABLE public._backup_messenger_notify_prefs_20261212 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._backup_messenger_notify_prefs_20261212 FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public._backup_profiles_phone_20261212 FROM PUBLIC;
REVOKE ALL ON TABLE public._backup_profiles_phone_20261212 FROM anon;
REVOKE ALL ON TABLE public._backup_profiles_phone_20261212 FROM authenticated;
REVOKE ALL ON TABLE public._backup_messenger_notify_prefs_20261212 FROM PUBLIC;
REVOKE ALL ON TABLE public._backup_messenger_notify_prefs_20261212 FROM anon;
REVOKE ALL ON TABLE public._backup_messenger_notify_prefs_20261212 FROM authenticated;

COMMENT ON TABLE public._backup_profiles_phone_20261212 IS 'Owner backup snapshot retained. Client roles have no access. RLS forced.';
COMMENT ON TABLE public._backup_messenger_notify_prefs_20261212 IS 'Owner backup snapshot retained. Client roles have no access. RLS forced.';
