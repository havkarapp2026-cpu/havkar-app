-- Staging already applied MIME allowlist without the storage INSERT regex update.
-- Idempotent: recreate ai_attachments_insert_own to allow PDF/DOCX/TXT paths.

DROP POLICY IF EXISTS ai_attachments_insert_own ON storage.objects;

CREATE POLICY ai_attachments_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (bucket_id = 'ai-attachments'::text)
    AND ((SELECT auth.uid() AS uid) IS NOT NULL)
    AND (cardinality(storage.foldername(name)) = 1)
    AND (lower((storage.foldername(name))[1]) = lower(((SELECT auth.uid() AS uid))::text))
    AND (
      name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf|docx|txt)$'::text
    )
  );
