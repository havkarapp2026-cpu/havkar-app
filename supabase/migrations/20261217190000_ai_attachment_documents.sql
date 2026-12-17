-- Expand HAVKAR AI attachments to PDF, DOCX, and TXT while keeping the private bucket.
-- Does not change prices, request caps, spend caps, or payment collection.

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
