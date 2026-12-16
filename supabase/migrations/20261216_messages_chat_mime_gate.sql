-- Messages final: chat uploads may be photo or PDF only.
-- Market/listing paths on the same private bucket are unchanged.
-- Does not make the bucket public and does not weaken membership ACL.

DROP POLICY IF EXISTS marketplace_media_insert_own ON storage.objects;

CREATE POLICY marketplace_media_insert_own
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'marketplace-media'
  AND (SELECT auth.uid()) IS NOT NULL
  AND name LIKE (((SELECT auth.uid())::text) || '/%')
  AND POSITION('..' IN name) = 0
  AND (
    NOT (
      cardinality(storage.foldername(name)) >= 2
      AND (storage.foldername(name))[2] = 'chat'
    )
    OR (
      cardinality(storage.foldername(name)) >= 3
      AND (storage.foldername(name))[2] = 'chat'
      AND (storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND havkar_is_conversation_member(((storage.foldername(name))[3])::uuid)
      AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf')
    )
  )
);
