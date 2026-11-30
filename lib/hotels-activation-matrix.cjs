"use strict";

/**
 * Evidence-only Hotels activation matrix (post-#305 commission apply).
 * Does NOT arm booking, payable currencies, identity verified, or public publish.
 * Owner rule: badges alone ≠ legal host KYC; counsel blanks keep publish/pay OFF.
 * Commission rates are Owner-confirmed (applied=true) for future eligible bookings only.
 */

const { hotelsPaymentMethods } = require("./havkar-module-payments.cjs");
const {
  hotelsCommissionProposal,
  hotelsCommissionAppliedNow
} = require("./hotels-commission-proposal.cjs");

function hotelsActivationMatrix(env = process.env, counts = {}) {
  const payments = hotelsPaymentMethods(env);
  const published = Number(counts.published_listings || 0);
  const approvedProperties = Number(counts.approved_properties || 0);
  const activeReviewers = Number(counts.active_reviewers || 0);
  const commission = hotelsCommissionProposal();

  return {
    ok: true,
    action: "hotels_activation_status",
    italy_country_rule: {
      publish_enabled: true,
      requires_cin: true,
      note: "Country gate only — does not publish listings by itself."
    },
    inventory: {
      published_listings: published,
      approved_properties: approvedProperties,
      active_reviewers: activeReviewers,
      fake_inventory: false
    },
    identityVerifiedAllowed: false,
    badges_alone_not_legal_kyc: true,
    stripe_identity_verification_sessions: false,
    app_level_kms: false,
    public_live_booking: false,
    hotel_guest_charges: false,
    payable_currency_count: 0,
    stripe_presentment_count: payments.stripe_presentment_count,
    xlm_display_only: true,
    capabilities: {
      property_reviewer_decide: {
        status: "ACTIVE",
        meaning:
          "Active accommodation_reviewers may approve/reject/suspend property files only via /api/accommodation-review.",
        does_not_unlock: ["identity_verified", "public_publish", "guest_booking", "charges"]
      },
      italy_public_publish: {
        status: "OFF",
        blockers: [
          "identityVerifiedAllowed() hardcoded false",
          "guard_operator rejects identity_status=verified",
          "listing_is_public requires operator identity_status=verified",
          "Approved sample property lacks legal evidence files + Connect KYC",
          "terms.html#accommodation counsel blanks (DSA/DAC7/IT tourism/VAT/liability) still unsigned",
          "Owner rule: badges alone ≠ legal host KYC — provider-verified identity required"
        ],
        owner_next:
          "1) Host uploads ownership/CIN/activity-license evidence. 2) Host completes Connect Express in accommodation-manage. 3) Counsel signs Hotels terms blanks. 4) Owner authorizes identity bridge + Italy publish."
      },
      host_identity_verified: {
        status: "OFF",
        blockers: [
          "DB cannot store identity_status=verified",
          "No Stripe Identity Verification Sessions product (paid) — intentionally unused",
          "Only Stripe Connect provider-verified KYC (details_submitted + charges/payouts) counts — badges insufficient"
        ],
        owner_next:
          "Accept Connect Express completed KYC as technical provider signal; unlock verified write path only after counsel + Owner written OK."
      },
      live_guest_booking: {
        status: "OFF",
        blockers: [
          "havkar_private.accommodation_booking_enabled() = false",
          "HAVKAR_HOTELS_LIVE_BOOKING_ENABLED not sufficient alone (hotels_book still NOT_ARMED)",
          "Anti-double-book EXCLUDE scaffolded on prod; live booking RPC still false",
          "Duffel Stays access denied on current token"
        ],
        owner_next:
          "After legal/PSP/security clearance, authorize booking RPC + env, then e2e."
      },
      cancel_refund_settlement: {
        status: "OFF",
        blockers: [
          "Confirmed/paid cancel requires refund workflow not armed",
          "Liability/refund counsel blanks remain",
          "Schema refund_status/settlement_status scaffolded but not charged"
        ],
        owner_next:
          "Counsel signs refund/liability; then arm settlement runbook before any live stay."
      },
      payable_currencies: {
        status: "OFF",
        payable_currency_count: 0,
        display_stripe_presentment_count: payments.stripe_presentment_count,
        display_xlm: true,
        psp_note:
          "133 codes are Stripe presentment/display catalog only. XLM is separate Stellar rail (display). Truly payable Hotels currencies today: 0.",
        blockers: [
          "payable_currency_count hardcoded 0",
          "charge_allowed_now false for stripe and xlm hotel methods",
          "Legal/security/PSP preconditions incomplete — Owner mandate keeps pay OFF"
        ],
        owner_next:
          "After legal/security clear, confirm which Stripe presentment currencies may become payable; XLM needs separate settlement destination proof."
      },
      hotels_commission: {
        status: "APPLIED_RATES",
        applied: hotelsCommissionAppliedNow(),
        host_commission_percent: commission.host_commission_percent,
        guest_commission_percent: commission.guest_commission_percent,
        owner_confirmation: commission.owner_confirmation,
        live_charges_still_off: true,
        owner_next:
          "Rates registered. Live settlement still requires legal/security/PSP + booking arm — not enabled by commission alone."
      },
      anti_double_book_schema: {
        status: "SCAFFOLDED_ON_PROD",
        meaning:
          "EXCLUDE overlap guard on accommodation_guest_bookings for holding/confirmed statuses. Availability mirror trigger scaffolds blocked days. Live booking RPC still false. Idempotency key unique when armed."
      },
      connect_live_refresh: {
        status: "ACTIVE",
        meaning:
          "hotels_owner_status can live-refresh Stripe Connect Express flags after manage ?connect=return (same marketplace_seller_connect_accounts as Buy&Sell). Badges alone ≠ KYC."
      },
      settlement_scaffold: {
        status: "SCAFFOLDED_OFF",
        meaning:
          "refund_status/settlement_status columns + hotels_settlement_scaffold honesty endpoint. Live refund/settlement runbook OFF."
      },
      counsel_gdpr_dsa_dac7_it_tourism: {
        status: "OFF",
        blockers: [
          "privacy.html / terms.html marked draft for counsel",
          "terms#accommodation blanks: DSA/DAC7, EU tourism cooling-off, intermediary licensing, VAT on accommodation commissions, liability matrix, DPIA specifics"
        ],
        owner_next: "Counsel review/sign; replace draft blanks; then re-evaluate publish/pay stages."
      }
    },
    payments_snapshot: {
      HOTELS_LIVE_BOOKING_OFF: true,
      hotel_guest_charges: false,
      payable_currency_count: 0,
      methods_charge_allowed_now: false,
      hotels_commission_applied: hotelsCommissionAppliedNow()
    }
  };
}

module.exports = {
  hotelsActivationMatrix
};
