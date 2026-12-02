"use strict";

/**
 * Events ticketing legal/counsel honesty (HAS-76 + HAS-77).
 * NEVER invent counsel sign-off. Operational contract + official-law citations
 * may be published while counsel_confirmed stays false until a real signed artifact exists.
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

/** Layers documented in terms.html#events-ticketing (HAS-77). Not counsel sign-off. */
const EVENTS_CONTRACT_LAYERS = {
  definitive_law_cited: [
    "Regulation (EU) 2022/2065 DSA",
    "Directive 2011/83/EU Art. 16(l)",
    "D.Lgs. 206/2005 Codice del Consumo",
    "Regulation (EU) 2016/679 GDPR",
    "Regulation (EC) No 593/2008 Rome I",
    "Council Directive 2006/112/EC (VAT frame — no OSS claim)",
    "DPR 633/1972 (IVA frame — no invented ruling)",
    "D.Lgs. 127/2015 electronic invoicing context (SdI live OFF)"
  ],
  contractual_owner_decisions: [
    "HAVKAR intermediary / organizer produces the event",
    "Limited Live EUR/IT Connect-eligible only",
    "5% organizer commission / 0% buyer separate fee",
    "Ticket GMV organizer-invoices; HAVKAR commission-only revenue",
    "Refunds request-only; no auto Stripe refund",
    "Platform–organizer B2B tooling: Italian law / Crotone venue (consumer mandatory rules reserved)"
  ],
  counsel_needed: EVENTS_TICKETING_COUNSEL_BLANKS.slice()
};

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
    has77_operational_contract_published: true,
    terms_anchor: "terms.html#events-ticketing",
    preliminary_tech_legal_checks_complete: true,
    preliminary_checks: {
      terms_anchor_present: true,
      commission_5_0_documented: true,
      connect_kyc_no_bypass_documented: true,
      refund_request_only_documented: true,
      xlm_separate_rail_documented: true,
      limited_live_payment_reality_documented: true,
      official_law_sources_cited: true,
      tax_gmv_vs_commission_documented: true,
      fake_counsel_forbidden: true,
      fake_sdi_forbidden: true
    },
    layers: {
      definitive_law_cited: EVENTS_CONTRACT_LAYERS.definitive_law_cited.slice(),
      contractual_owner_decisions:
        EVENTS_CONTRACT_LAYERS.contractual_owner_decisions.slice(),
      counsel_needed: counselConfirmed
        ? []
        : EVENTS_CONTRACT_LAYERS.counsel_needed.slice()
    },
    counsel_blanks_open: counselConfirmed
      ? []
      : EVENTS_TICKETING_COUNSEL_BLANKS.slice(),
    missing_artifact: counselConfirmed ? null : COUNSEL_MISSING_ARTIFACT,
    honesty: counselConfirmed
      ? "Counsel confirmed via HAVKAR_EVENTS_COUNSEL_CONFIRMED=true (Owner/counsel ops)."
      : "HAS-77 operational contract + official sources published; layers separated; counsel_confirmed=false — not claimed signed."
  };
}

module.exports = {
  EVENTS_TICKETING_COUNSEL_BLANKS,
  EVENTS_CONTRACT_LAYERS,
  COUNSEL_MISSING_ARTIFACT,
  eventsLegalReviewState
};
