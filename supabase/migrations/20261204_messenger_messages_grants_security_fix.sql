-- Staging security fix (Owner-final unify):
-- authenticated lacked INSERT on public.messages (send broken with 42501).
-- anon had unnecessary write-ish privileges on messenger tables.

GRANT SELECT, INSERT, UPDATE ON TABLE public.messages TO authenticated;
REVOKE DELETE ON TABLE public.messages FROM authenticated;
REVOKE DELETE ON TABLE public.messages FROM anon;
REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messages FROM anon;
REVOKE SELECT ON TABLE public.messages FROM anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.conversations FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.conversations TO authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, SELECT ON TABLE public.conversation_participants FROM anon;
