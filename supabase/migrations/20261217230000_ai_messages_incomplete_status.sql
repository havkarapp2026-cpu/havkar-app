-- Allow UI "incomplete" truncated replies to persist on the server.
-- Frontend also maps incomplete → interrupted for older environments.
ALTER TABLE public.ai_messages
  DROP CONSTRAINT IF EXISTS ai_messages_status;

ALTER TABLE public.ai_messages
  ADD CONSTRAINT ai_messages_status
  CHECK (status = ANY (ARRAY[
    'complete'::text,
    'interrupted'::text,
    'incomplete'::text,
    'error'::text
  ]));
