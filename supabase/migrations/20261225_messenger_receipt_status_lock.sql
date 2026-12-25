-- Lock receipt columns so a signed-in client cannot forge delivered/read status.
-- Receipt RPCs are SECURITY DEFINER and run as postgres, so legitimate marks still work.
-- Staging/Preview only until an owner-approved Production release.

CREATE OR REPLACE FUNCTION public.havkar_lock_message_receipt_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' AND (
    NEW.read_at IS DISTINCT FROM OLD.read_at
    OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
    OR NEW.is_read IS DISTINCT FROM OLD.is_read
  ) THEN
    RAISE EXCEPTION 'message_status_locked'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_lock_message_receipt_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_messages_lock_receipt_columns ON public.messages;
CREATE TRIGGER trg_messages_lock_receipt_columns
  BEFORE UPDATE OF delivered_at, read_at, is_read
  ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.havkar_lock_message_receipt_columns();

COMMENT ON FUNCTION public.havkar_lock_message_receipt_columns() IS
  'Blocks direct client updates of delivered_at, read_at, and is_read. Status changes must use receipt RPCs.';
