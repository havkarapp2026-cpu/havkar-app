-- Expand HAVKAR AI attachments to PDF, DOCX, and TXT while keeping the private bucket.
-- Does not change prices, request caps, spend caps, or payment collection.
-- Also expand storage INSERT path regex (images-only was blocking document uploads).

UPDATE storage.buckets
SET
  file_size_limit = 4194304,
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ]::text[]
WHERE id = 'ai-attachments';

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

-- Inspection RPC previously rejected non-image extensions, blocking PDF/DOCX/TXT model use.
CREATE OR REPLACE FUNCTION public.record_ai_attachment_inspection(
  p_user_id uuid,
  p_path text,
  p_status text,
  p_byte_count integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_updated integer := 0;
BEGIN
  IF p_user_id IS NULL OR p_status NOT IN ('clean', 'rejected') THEN
    RETURN FALSE;
  END IF;
  IF p_byte_count IS NULL OR p_byte_count < 1 OR p_byte_count > 4194304 THEN
    RETURN FALSE;
  END IF;
  IF p_path IS NULL OR p_path !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf|docx|txt)$' THEN
    RETURN FALSE;
  END IF;
  IF lower(pg_catalog.split_part(p_path, '/', 1)) <> lower(p_user_id::text) THEN
    RETURN FALSE;
  END IF;
  PERFORM pg_catalog.set_config('row_security', 'off', true);
  UPDATE public.ai_file_reviews
  SET scan_status = p_status,
      inspected_at = pg_catalog.clock_timestamp(),
      byte_count = p_byte_count
  WHERE path = p_path
    AND user_id = p_user_id
    AND bucket_id = 'ai-attachments'
    AND lower(pg_catalog.split_part(path, '/', 1)) = lower(p_user_id::text)
    AND scan_status IN ('unscanned', 'clean', 'rejected');
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$function$;
