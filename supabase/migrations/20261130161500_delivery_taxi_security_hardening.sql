-- HAS-51 security hardening after review:
-- 1) Scope notification dedupe per user (prevent cross-user squatting).
-- 2) Fleet vehicles: authenticated users may only write status=pending.

-- Notification dedupe: UNIQUE (user_id, dedupe_key)
ALTER TABLE public.delivery_notification_events
  DROP CONSTRAINT IF EXISTS delivery_notification_events_dedupe_unique;

DROP INDEX IF EXISTS delivery_notification_events_dedupe_unique;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_notification_events_user_dedupe_unique'
  ) THEN
    ALTER TABLE public.delivery_notification_events
      ADD CONSTRAINT delivery_notification_events_user_dedupe_unique
      UNIQUE (user_id, dedupe_key);
  END IF;
END $$;

COMMENT ON CONSTRAINT delivery_notification_events_user_dedupe_unique
  ON public.delivery_notification_events IS
  'Dedupe scoped per user — prevents cross-user notification squatting via global keys.';

-- Fleet: users cannot self-activate vehicles.
DROP POLICY IF EXISTS "delivery_fleet_vehicles_own" ON public.delivery_fleet_vehicles;

CREATE POLICY "delivery_fleet_vehicles_select_own"
  ON public.delivery_fleet_vehicles FOR SELECT TO authenticated
  USING (auth.uid() = company_user_id);

CREATE POLICY "delivery_fleet_vehicles_insert_pending"
  ON public.delivery_fleet_vehicles FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = company_user_id
    AND status = 'pending'
  );

CREATE POLICY "delivery_fleet_vehicles_update_pending_only"
  ON public.delivery_fleet_vehicles FOR UPDATE TO authenticated
  USING (auth.uid() = company_user_id AND status = 'pending')
  WITH CHECK (
    auth.uid() = company_user_id
    AND status = 'pending'
  );

CREATE POLICY "delivery_fleet_vehicles_delete_own"
  ON public.delivery_fleet_vehicles FOR DELETE TO authenticated
  USING (auth.uid() = company_user_id AND status = 'pending');

COMMENT ON TABLE public.delivery_fleet_vehicles IS
  'Company fleet roster. Authenticated writes locked to status=pending. active/suspended reserved for Owner service-role.';
