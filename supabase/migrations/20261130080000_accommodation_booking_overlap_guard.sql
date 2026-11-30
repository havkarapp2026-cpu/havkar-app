-- Anti-double-book + refund/settlement scaffold for Hotels guest bookings.
-- Does NOT enable havkar_private.accommodation_booking_enabled() (stays false).
-- Does NOT set live guest charges or apply Hotels commission rates.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public.accommodation_guest_bookings
  ADD COLUMN IF NOT EXISTS room_id uuid
    REFERENCES public.accommodation_rooms (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS units_reserved integer NOT NULL DEFAULT 1
    CHECK (units_reserved BETWEEN 1 AND 10),
  ADD COLUMN IF NOT EXISTS refund_status text
    CHECK (
      refund_status IS NULL
      OR refund_status IN (
        'not_required',
        'pending_review',
        'processing',
        'succeeded',
        'failed',
        'blocked_until_owner_terms'
      )
    ),
  ADD COLUMN IF NOT EXISTS settlement_status text
    CHECK (
      settlement_status IS NULL
      OR settlement_status IN (
        'not_started',
        'held',
        'released_to_host',
        'reversed',
        'blocked_until_owner_terms'
      )
    ),
  ADD COLUMN IF NOT EXISTS host_commission_bps integer
    CHECK (host_commission_bps IS NULL OR host_commission_bps BETWEEN 0 AND 10000),
  ADD COLUMN IF NOT EXISTS guest_commission_bps integer
    CHECK (guest_commission_bps IS NULL OR guest_commission_bps BETWEEN 0 AND 10000);

ALTER TABLE public.accommodation_guest_bookings
  ADD COLUMN IF NOT EXISTS stay_range daterange
    GENERATED ALWAYS AS (daterange(check_in, check_out, '[)')) STORED;

ALTER TABLE public.accommodation_guest_bookings
  ADD COLUMN IF NOT EXISTS room_key uuid
    GENERATED ALWAYS AS (
      COALESCE(room_id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) STORED;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'accommodation_guest_bookings_no_overlap'
  ) THEN
    ALTER TABLE public.accommodation_guest_bookings
      ADD CONSTRAINT accommodation_guest_bookings_no_overlap
      EXCLUDE USING gist (
        property_id WITH =,
        room_key WITH =,
        stay_range WITH &&
      )
      WHERE (
        status IN (
          'quote_held',
          'awaiting_payment',
          'paid_pending_supplier',
          'confirmed'
        )
      );
  END IF;
END
$$;

COMMENT ON CONSTRAINT accommodation_guest_bookings_no_overlap
  ON public.accommodation_guest_bookings IS
  'Anti-double-book scaffold. Live booking RPC remains false until Owner+legal+PSP arming.';
