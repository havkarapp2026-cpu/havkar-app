"use strict";

/**
 * Events ticketing legal/counsel honesty (HAS-76).
 * NEVER invent counsel sign-off. Preliminary technical/legal checks may complete
 * while counsel_confirmed stays false until a real signed artifact exists.
 */

const EVENTS_TICKETING_COUNSEL_BLANKS = [
  "Merchant-of-record vs disclosed-agent classification for paid event tickets",
  "Consumer cooling-off mapping for dated leisure / entertainment tickets (IT Consumer Code / Directive 2011/83/EU)",
  "Refund / no-show / postponement / force-majeure matrix and who funds chargebacks",
  "VAT / e-invoicing on tickets and on the 5% platform commission; who invoices whom",
  "Local entertainment / public-event licensing duties of organizers vs platform",
  "DSA / illegal content reporting for event listings; minors / age-restricted events",
  "Privacy DPIA specifics for ticket QR, check-in logs, and attendee data beyond current RLS draft",
  "Crypto-payment (XLM) treatment for ticketing / MiCA",
  "Governing law, venue, and final limitation of liability after live arming"
];

/**
 * Exact missing artifact required for FULL (non-limited) commercial counsel closure.
 */
const COUNSEL_MISSING_ARTIFACT =
  "Signed counsel confirmation closing terms.html#events-ticketing blanks (consumer/refund/tax/ticketing/VAT/MoR/cooling-off). No unsigned draft counts.";

function eventsLegalReviewState(env) {
  const e = env || process.env || {};
  // Explicit env may close counsel only when a real signed pack is recorded by Owner/counsel ops.
  // Default remains open. Never auto-flip from code alone.
  const counselConfirmed =
    String(e.HAVKAR_EVENTS_COUNSEL_CONFIRMED || "").trim().toLowerCase() ===
    "true";

  return {
    status: counselConfirmed ? "closed" : "open",
    counsel_confirmed: counselConfirmed === true,
    legal_review_open: counselConfirmed !== true,
    pack_prepared: true,
    terms_anchor: "terms.html#events-ticketing",
    preliminary_tech_legal_checks_complete: true,
    preliminary_checks: {
      terms_anchor_present: true,
      commission_5_0_documented: true,
      connect_kyc_no_bypass_documented: true,
      refund_request_only_documented: true,
      xlm_separate_rail_documented: true,
      fake_counsel_forbidden: true
    },
    counsel_blanks_open: counselConfirmed
      ? []
      : EVENTS_TICKETING_COUNSEL_BLANKS.slice(),
    missing_artifact: counselConfirmed ? null : COUNSEL_MISSING_ARTIFACT,
    honesty: counselConfirmed
      ? "Counsel confirmed via HAVKAR_EVENTS_COUNSEL_CONFIRMED=true (Owner/counsel ops)."
      : "Pack prepared; preliminary technical/legal checks complete; counsel_confirmed=false — not claimed signed."
  };
}

module.exports = {
  EVENTS_TICKETING_COUNSEL_BLANKS,
  COUNSEL_MISSING_ARTIFACT,
  eventsLegalReviewState
};
