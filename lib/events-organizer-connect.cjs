"use strict";

/**
 * Events organizer Stripe Connect helpers.
 * Reuses marketplace_seller_connect_accounts (same Express account as Buy&Sell/Hotels).
 * Does NOT create fake organizers.
 * HAS-76: destination_ready requires charges_enabled AND payouts_enabled.
 */

const {
  calculateEventsCommission
} = require("./events-commission-calc.cjs");
const { eventsOwnerMoneyOk } = require("./events-owner-authorization.cjs");

/** Live sell markets armed under HAS-76 conditional / limited activation. */
const EVENTS_ARMED_LIVE_CURRENCIES = ["eur"];
const EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES = ["IT"];

function summarizeOrganizerConnectRow(row) {
  if (!row || !row.stripe_account_id) {
    return {
      has_account: false,
      stripe_account_id: null,
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: false,
      onboarding_status: null,
      destination_ready: false,
      payout_ready: false,
      badges_alone_not_legal_kyc: true
    };
  }
  const charges = row.charges_enabled === true;
  const payouts = row.payouts_enabled === true;
  return {
    has_account: true,
    stripe_account_id: row.stripe_account_id,
    charges_enabled: charges,
    payouts_enabled: payouts,
    details_submitted: row.details_submitted === true,
    onboarding_status: row.onboarding_status || null,
    // HAS-76: sell eligibility needs charges + payout readiness
    destination_ready: charges === true && payouts === true,
    payout_ready: payouts === true,
    badges_alone_not_legal_kyc: true
  };
}

function isEventsArmedLiveCurrency(currency) {
  return (
    EVENTS_ARMED_LIVE_CURRENCIES.indexOf(
      String(currency || "").trim().toLowerCase()
    ) !== -1
  );
}

function eventsMarketEligible({ currency, organizerConnectCountry }) {
  const currencyOk = isEventsArmedLiveCurrency(currency || "eur");
  const country = String(organizerConnectCountry || "IT").trim().toUpperCase();
  const countryOk =
    !country ||
    EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES.indexOf(country) !== -1;
  return {
    ok: currencyOk && countryOk,
    currency_ok: currencyOk,
    country_ok: countryOk,
    armed_currencies: EVENTS_ARMED_LIVE_CURRENCIES.slice(),
    armed_organizer_connect_countries:
      EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES.slice()
  };
}

/**
 * Build Checkout Session params for Events destination charge when Connect ready.
 * Caller must still enforce live-payment gates; this is scaffolding only.
 */
function buildEventsDestinationCheckoutParams({
  ticketPriceEur,
  quantity,
  currency,
  connectedAccountId,
  eventTitle,
  eventLocation,
  customerEmail,
  successUrl,
  cancelUrl,
  metadata,
  paymentIntentMetadata
}) {
  const quote = calculateEventsCommission({
    ticketPriceEur,
    quantity
  });
  if (!quote.ok) {
    return { ok: false, error: quote.error, code: quote.code };
  }
  if (!connectedAccountId) {
    return {
      ok: false,
      code: "ORGANIZER_CONNECT_REQUIRED",
      error: "Organizer Stripe Connect with charges_enabled is required for paid Events settlement."
    };
  }

  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const unitCents = Math.round(Number(ticketPriceEur) * 100);
  const feeCents = quote.breakdown.application_fee_cents;

  return {
    ok: true,
    quote,
    sessionParams: {
      mode: "payment",
      customer_email: customerEmail || undefined,
      line_items: [
        {
          quantity: qty,
          price_data: {
            currency: String(currency || "eur").toLowerCase(),
            unit_amount: unitCents,
            product_data: {
              name: eventTitle || "HAVKAR Event Ticket",
              description: eventLocation
                ? `HAVKAR event ticket — ${eventLocation}`
                : "HAVKAR event ticket (organizer 5% platform fee; buyer separate fee 0%)"
            }
          }
        }
      ],
      payment_intent_data: {
        application_fee_amount: feeCents,
        transfer_data: {
          destination: connectedAccountId
        },
        metadata: Object.assign({}, paymentIntentMetadata || {}, {
          havkar_flow: "events",
          organizer_commission_bps: "500",
          buyer_fee_bps: "0",
          connected_account_id: String(connectedAccountId)
        })
      },
      metadata: Object.assign({}, metadata || {}, {
        havkar_flow: "events",
        organizer_commission_bps: "500",
        buyer_fee_bps: "0",
        connected_account_id: String(connectedAccountId)
      }),
      success_url: successUrl,
      cancel_url: cancelUrl
    }
  };
}

function eventsPaidPathDecision({
  cardGateAllowed,
  organizerConnect,
  provenPayableCurrencyCount,
  legalReviewOpen,
  ownerMoneyOk,
  marketEligible
}) {
  const connectReady =
    organizerConnect && organizerConnect.destination_ready === true;
  const proven = Number(provenPayableCurrencyCount) > 0;
  // HAS-76 Owner money OK is given; callers may still force false explicitly.
  const moneyOk =
    ownerMoneyOk === false
      ? false
      : ownerMoneyOk === true || eventsOwnerMoneyOk();
  const marketOk = marketEligible !== false;
  const blockers = [];
  if (!cardGateAllowed) blockers.push("REAL_PAYMENTS_PAUSED_OR_TEST_ONLY");
  if (!connectReady) blockers.push("ORGANIZER_CONNECT_NOT_CHARGES_ENABLED");
  if (!proven) blockers.push("proven_payable_currency_count_0");
  if (!moneyOk) blockers.push("OWNER_MONEY_OK_REQUIRED");
  if (!marketOk) blockers.push("EVENTS_MARKET_NOT_ARMED");
  if (legalReviewOpen !== false) {
    blockers.push("event_ticketing_commercial_legal_review_open");
  }

  const limitedMet =
    cardGateAllowed === true &&
    connectReady === true &&
    proven === true &&
    moneyOk === true &&
    marketOk === true;

  // Full counsel-closed arming (all markets policy later) still requires legal closed.
  const fullMet = limitedMet === true && legalReviewOpen === false;

  // HAS-76: Owner-authorized CONDITIONAL / LIMITED Live for eligible organizers+markets
  // while counsel remains open. Full commercial counsel closure is a separate artifact.
  const armLive = limitedMet === true;
  const liveMode = fullMet
    ? "full_counsel_closed"
    : limitedMet
      ? "limited_counsel_pending"
      : "off";

  return {
    arm_live_charge: armLive,
    live_mode: liveMode,
    charge_allowed_now: armLive,
    limited_live: limitedMet === true && fullMet !== true,
    full_live: fullMet === true,
    free_ticket_path: "armed_when_authenticated",
    paid_stripe_path: armLive
      ? limitedMet && !fullMet
        ? "armed_limited_destination_connect_5pct_eur"
        : "armed_destination_connect_5pct"
      : "blocked_until_owner_conditions",
    blockers: armLive
      ? blockers.filter(function (b) {
          // Counsel open is named as limitation, not a hard stop for limited Live.
          return b !== "event_ticketing_commercial_legal_review_open";
        }).concat(
          fullMet
            ? []
            : ["limited_live_counsel_artifact_still_required_for_full_closure"]
        )
      : blockers,
    counsel_open_named: legalReviewOpen !== false,
    note:
      "HAS-76 conditional Live: eligible Connect organizer (charges_enabled+payouts_enabled) + Owner money OK + armed markets (EUR/IT). Counsel blanks remain open for FULL closure — never faked."
  };
}

module.exports = {
  summarizeOrganizerConnectRow,
  buildEventsDestinationCheckoutParams,
  eventsPaidPathDecision,
  eventsMarketEligible,
  isEventsArmedLiveCurrency,
  EVENTS_ARMED_LIVE_CURRENCIES,
  EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES
};
