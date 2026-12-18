-- Notes-to-self RPC inserts conversations.kind = 'notes'.
-- Existing check only allowed dm/group/channel/community_announce, so the insert failed.
-- Adds notes without removing the previous allowed kinds.
-- Staging already applied this. Production release must apply the same SQL.
-- Do not apply to Production until the Owner approves the final release.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'conversations_kind_check'
  ) THEN
    ALTER TABLE public.conversations DROP CONSTRAINT conversations_kind_check;
  END IF;
  ALTER TABLE public.conversations
    ADD CONSTRAINT conversations_kind_check
    CHECK (kind IS NULL OR kind IN ('dm', 'group', 'channel', 'community_announce', 'notes'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
