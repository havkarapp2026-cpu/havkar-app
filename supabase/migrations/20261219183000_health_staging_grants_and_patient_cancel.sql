-- Document the Staging-only health Data API grants and patient cancel policy.
-- Apply to Staging first. Do not apply to Production without explicit Owner approval.
-- This file does not create a health reviewer role or change Owner-only license review.
-- anon is not granted INSERT, UPDATE, or DELETE.
-- RLS stays the row filter; these grants only allow the listed roles to reach the tables.

GRANT SELECT ON TABLE public.health_providers TO anon;
GRANT SELECT ON TABLE public.health_availability_slots TO anon;
GRANT SELECT ON TABLE public.health_reviews TO anon;

GRANT SELECT, INSERT, UPDATE ON TABLE public.health_providers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.health_appointments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.health_availability_slots TO authenticated;
GRANT SELECT, INSERT ON TABLE public.health_messages TO authenticated;
GRANT SELECT, INSERT ON TABLE public.health_license_audits TO authenticated;
GRANT SELECT ON TABLE public.health_provider_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.health_reviews TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_providers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_appointments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_availability_slots TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_messages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_license_audits TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_provider_subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_reviews TO service_role;

DROP POLICY IF EXISTS "health_appointments_patient_cancel" ON public.health_appointments;
CREATE POLICY "health_appointments_patient_cancel"
  ON public.health_appointments
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = patient_user_id)
  WITH CHECK (
    (SELECT auth.uid()) = patient_user_id
    AND status = 'cancelled'
  );
