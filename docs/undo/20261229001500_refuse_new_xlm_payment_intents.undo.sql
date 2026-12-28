-- Undo for supabase/migrations/20261229001500_refuse_new_xlm_payment_intents.sql
--
-- Run only after Owner approval to reopen XLM quotes. After this runs, every
-- app build (including old Production deployments) can store XLM quotes again
-- whenever its own environment variables allow Mainnet collection.
-- Existing rows are not changed by this script.

DROP TRIGGER IF EXISTS havkar_refuse_new_xlm_payment_intent ON public.marketplace_payment_intents;
DROP FUNCTION IF EXISTS public.havkar_refuse_new_xlm_payment_intent();
