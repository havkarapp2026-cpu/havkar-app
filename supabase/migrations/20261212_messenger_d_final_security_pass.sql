-- Workstream E final pass after PR #402 (D): tighten leftover D tables.
-- Non-destructive: FORCE RLS + revoke destructive/direct-write grants where RPCs own writes.

-- ---------------------------------------------------------------------------
-- 1) FORCE RLS on invite / phones / polls (missed in prior re-audit)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_invite_tokens') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_invite_tokens FORCE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.messenger_user_phones') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_user_phones FORCE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.messenger_polls') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_polls FORCE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.messenger_poll_votes') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.messenger_poll_votes FORCE ROW LEVEL SECURITY';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2) Polls: SELECT only for authenticated; writes via havkar_create_poll / havkar_vote_poll
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_polls') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.messenger_polls FROM PUBLIC, anon;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
      ON TABLE public.messenger_polls FROM authenticated;
    GRANT SELECT ON TABLE public.messenger_polls TO authenticated;
    GRANT ALL ON TABLE public.messenger_polls TO service_role;
  END IF;
  IF to_regclass('public.messenger_poll_votes') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.messenger_poll_votes FROM PUBLIC, anon;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
      ON TABLE public.messenger_poll_votes FROM authenticated;
    GRANT SELECT ON TABLE public.messenger_poll_votes TO authenticated;
    GRANT ALL ON TABLE public.messenger_poll_votes TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3) Invite tokens: SELECT only (create/revoke via SECURITY DEFINER RPCs)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_invite_tokens') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.messenger_invite_tokens FROM PUBLIC, anon;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
      ON TABLE public.messenger_invite_tokens FROM authenticated;
    GRANT SELECT ON TABLE public.messenger_invite_tokens TO authenticated;
    GRANT ALL ON TABLE public.messenger_invite_tokens TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4) User phones: keep own CRUD policies; drop destructive grants
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.messenger_user_phones') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.messenger_user_phones FROM PUBLIC, anon;
    REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messenger_user_phones FROM authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messenger_user_phones TO authenticated;
    GRANT ALL ON TABLE public.messenger_user_phones TO service_role;
  END IF;
END $$;

COMMENT ON TABLE public.messenger_invite_tokens IS
  'Invite/QR token hashes only. Raw token never stored. Client SELECT own rows; mutate via RPC.';
COMMENT ON TABLE public.messenger_polls IS
  'Polls: member SELECT; create/vote via havkar_create_poll / havkar_vote_poll only.';
COMMENT ON TABLE public.messenger_user_phones IS
  'Owner-only phone hashes + optional e164. Never returned by match RPC. FORCE RLS.';
