-- Let a signed-in provider delete only their own confidential health evidence.
-- Apply to Staging first. Do not apply to Production without explicit Owner approval.
-- This does not make the bucket public and does not grant admin or anonymous access.

DROP POLICY IF EXISTS "health_evidence_owner_delete_own" ON storage.objects;
CREATE POLICY "health_evidence_owner_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'health-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
