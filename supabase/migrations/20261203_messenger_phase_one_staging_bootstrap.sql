-- STAGING-ONLY bootstrap so Dual-Inbox Preview can match PR #363 phase-one.
-- Additive. No DELETE of conversations/messages.
-- Do NOT apply to Production (Production already has phase-one via PR #363).

-- Message receipt / idempotency / translation columns used by phase-one RPCs.
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_message_id uuid,
  ADD COLUMN IF NOT EXISTS translated_text text,
  ADD COLUMN IF NOT EXISTS translation_target_lang text,
  ADD COLUMN IF NOT EXISTS translation_source_lang text;

CREATE UNIQUE INDEX IF NOT EXISTS messages_client_message_id_uidx
  ON public.messages (sender_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS messages_conversation_receipts_idx
  ON public.messages (conversation_id, delivered_at, read_at);

-- Ensure reaction allowlist helper exists for phase-one reaction policies.
CREATE OR REPLACE FUNCTION public.havkar_is_reaction_emoji(p_emoji text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_emoji IS NOT NULL
    AND char_length(btrim(p_emoji)) BETWEEN 1 AND 16
    AND p_emoji !~ '[[:cntrl:]]';
$$;

REVOKE ALL ON FUNCTION public.havkar_is_reaction_emoji(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_is_reaction_emoji(text) TO authenticated, service_role;

-- Align chat/marketplace media allowlist with Production so file permission E2E matches #363.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'video/mp4', 'video/webm',
  'audio/webm', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave',
  'application/pdf', 'text/plain', 'application/octet-stream'
]::text[],
    file_size_limit = 15728640
WHERE id = 'marketplace-media';
