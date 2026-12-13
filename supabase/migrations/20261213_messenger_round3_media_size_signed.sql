-- Round 3 item 5: align marketplace-media size with client 8MB soft limit.
-- Additive. No DROP TABLE / no DELETE of user objects.
-- Signed URL TTL is enforced client-side (1h + refresh-on-open); Storage
-- createSignedUrl expiry is not a DB column.

UPDATE storage.buckets
SET file_size_limit = 8388608  -- 8 MiB
WHERE id = 'marketplace-media';

COMMENT ON TABLE public.messages IS
  'Messenger plaintext messages at rest (TLS in transit + RLS). NOT end-to-end encrypted. Chat media uses private marketplace-media with membership RLS; signed URLs are short-lived and refreshed on open. Do not claim E2EE without an audited protocol enabled.';
