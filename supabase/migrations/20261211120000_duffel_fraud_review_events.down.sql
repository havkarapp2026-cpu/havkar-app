-- Rollback for 20261211120000_duffel_fraud_review_events.sql (Staging only).
-- Drops fraud review + idempotency tables and related policies/grants.
-- Safe when tables are empty or Owner accepts data loss for this feature.

DROP POLICY IF EXISTS duffel_order_guards_owner_select ON public.duffel_order_attempt_guards;
DROP POLICY IF EXISTS duffel_fraud_actions_owner_select ON public.duffel_fraud_review_actions;
DROP POLICY IF EXISTS duffel_fraud_events_owner_update ON public.duffel_fraud_review_events;
DROP POLICY IF EXISTS duffel_fraud_events_owner_select ON public.duffel_fraud_review_events;

DROP TABLE IF EXISTS public.duffel_fraud_review_actions;
DROP TABLE IF EXISTS public.duffel_order_attempt_guards;
DROP TABLE IF EXISTS public.duffel_fraud_review_events;
