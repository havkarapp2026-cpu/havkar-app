-- Rollback for ticket sales stack tables created by 20261217090000.
-- Staging fraud tables that already existed before this release are kept.

DROP POLICY IF EXISTS ticket_flight_change_requests_own_select ON public.ticket_flight_change_requests;
DROP POLICY IF EXISTS ticket_flight_payments_own_select ON public.ticket_flight_payments;
DROP POLICY IF EXISTS ticket_flight_documents_own_select ON public.ticket_flight_documents;
DROP POLICY IF EXISTS ticket_flight_passengers_own_select ON public.ticket_flight_passengers;
DROP POLICY IF EXISTS ticket_flight_orders_own_select ON public.ticket_flight_orders;
DROP POLICY IF EXISTS ticket_flight_reconciliation_owner_select ON public.ticket_flight_reconciliation;

DROP TABLE IF EXISTS public.ticket_flight_change_requests;
DROP TABLE IF EXISTS public.ticket_flight_reconciliation;
DROP TABLE IF EXISTS public.ticket_flight_webhook_events;
DROP TABLE IF EXISTS public.ticket_flight_payments;
DROP TABLE IF EXISTS public.ticket_flight_documents;
DROP TABLE IF EXISTS public.ticket_flight_passengers;
DROP TABLE IF EXISTS public.ticket_flight_orders;
