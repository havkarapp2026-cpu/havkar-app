-- Refuse new Stellar XLM quotes at the database, whatever build writes them.
--
-- Why: every HAVKAR build, including old Production deployments that still
-- answer on their own vercel.app address, stores an unpaid XLM quote in
-- public.marketplace_payment_intents before the buyer is shown a destination,
-- memo and amount. With this trigger in place no new quote can be stored, so
-- no build can hand out payment instructions. Environment variables on those
-- old deployments keep the values they were built with, so this does not
-- depend on them.
--
-- What stays possible:
-- * Existing rows can still be read and updated (settlement, expiry, refund
--   recording) so a payment that already happened can still be completed.
-- * Card tables, balances and every other table are not touched.
--
-- NOT APPLIED by this file alone to Production. Apply only after Owner approval.
-- Undo: docs/undo/20261229001500_refuse_new_xlm_payment_intents.undo.sql

CREATE OR REPLACE FUNCTION public.havkar_refuse_new_xlm_payment_intent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'XLM_QUOTES_REFUSED: new Stellar payment quotes are refused by the HAVKAR database. No payment was requested or taken.'
    USING ERRCODE = '42501';
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_refuse_new_xlm_payment_intent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS havkar_refuse_new_xlm_payment_intent ON public.marketplace_payment_intents;

CREATE TRIGGER havkar_refuse_new_xlm_payment_intent
  BEFORE INSERT ON public.marketplace_payment_intents
  FOR EACH ROW
  EXECUTE FUNCTION public.havkar_refuse_new_xlm_payment_intent();

COMMENT ON TRIGGER havkar_refuse_new_xlm_payment_intent ON public.marketplace_payment_intents IS
  'Owner XLM stop. Refuses new XLM quotes from every app build. Existing rows stay readable and updatable. Remove with the undo script after Owner approval.';
