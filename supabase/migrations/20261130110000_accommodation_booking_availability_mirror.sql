-- Mirror holding/confirmed guest bookings into accommodation_availability blocks.
-- Scaffold only: havkar_private.accommodation_booking_enabled() stays false.
-- Does NOT arm live booking, payable currencies, publish, or guest charges.

CREATE OR REPLACE FUNCTION havkar_private.sync_booking_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d date;
BEGIN
  IF NEW.status IN (
    'quote_held',
    'awaiting_payment',
    'paid_pending_supplier',
    'confirmed'
  ) THEN
    d := NEW.check_in;
    WHILE d < NEW.check_out LOOP
      INSERT INTO public.accommodation_availability (property_id, stay_date, state)
      VALUES (NEW.property_id, d, 'blocked')
      ON CONFLICT (property_id, stay_date) DO UPDATE
        SET state = 'blocked';
      d := d + 1;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION havkar_private.sync_booking_availability()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION havkar_private.sync_booking_availability() TO service_role;

DROP TRIGGER IF EXISTS accommodation_guest_bookings_sync_availability
  ON public.accommodation_guest_bookings;

CREATE TRIGGER accommodation_guest_bookings_sync_availability
  AFTER INSERT OR UPDATE OF status, check_in, check_out, property_id
  ON public.accommodation_guest_bookings
  FOR EACH ROW
  EXECUTE FUNCTION havkar_private.sync_booking_availability();

COMMENT ON FUNCTION havkar_private.sync_booking_availability() IS
  'Scaffold: block availability days for holding/confirmed bookings. Live booking RPC remains false.';
