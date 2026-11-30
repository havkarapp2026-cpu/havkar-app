"use strict";

/**
 * Evidence-only Hotels activation matrix (post-#303).
 * Does NOT arm booking, payable currencies, identity verified, or public publish.
 * Owner rule: badges alone ≠ legal host KYC; counsel blanks keep stages OFF.
 */

const { hotelsPaymentMethods } = require("./havkar-module-payments.cjs");

function hotelsActivationMatrix(env = process.env, counts = {}) {
  const payments = hotelsPaymentMethods(env);
  const published = Number(counts.published_listings || 0);
  const approvedProperties = Number(counts.approved_properties || 0);
  const activeReviewers = Number(counts.active_reviewers || 0);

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
          "Owner rule: badges alone ≠ legal host KYC — Connect bridge not Owner-authorized in writing"
        ],
        owner_next:
          "1) Host uploads ownership/CIN/permit evidence. 2) Host completes Connect Express via buy-sell.html. 3) Counsel signs Hotels terms blanks. 4) Owner authorizes identity bridge + Italy publish."
      },
      host_identity_verified: {
        status: "OFF",
        blockers: [
          "DB cannot store identity_status=verified",
          "No Stripe Identity Verification Sessions product (paid) — intentionally unused",
          "Badges/Connect currently display-only in hotels_owner_status"
        ],
        owner_next:
          "Confirm legal KYC standard using existing Connect Express + Auth (not badges alone); then unlock verified write path under counsel."
      },
      live_guest_booking: {
        status: "OFF",
        blockers: [
          "havkar_private.accommodation_booking_enabled() = false",
          "HAVKAR_HOTELS_LIVE_BOOKING_ENABLED not sufficient alone (hotels_book still NOT_ARMED)",
          "No anti-double-book EXCLUDE proven for guest stays",
          "Duffel Stays access denied on current token"
        ],
        owner_next:
          "After legal/PSP/security clearance, authorize booking RPC + env + overlap locks, then e2e."
      },
      cancel_refund_settlement: {
        status: "OFF",
        blockers: [
          "Confirmed/paid cancel requires refund workflow not armed",
          "Hotels fee/commission/liability/refund terms not Owner-confirmed",
          "Schema refund_status/settlement_status scaffolded but not charged"
        ],
        owner_next:
          "Confirm Hotels fees, commission, liability, refund in writing; then arm settlement runbook before any live stay."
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
          "Fees/commission/refund terms not confirmed — Owner mandate keeps pay OFF"
        ],
        owner_next:
          "Confirm Hotels commercial terms + which Stripe presentment currencies may become payable; XLM guest pay needs separate settlement destination proof."
      },
      hotels_commission_proposal: {
        status: "PROPOSAL_ONLY",
        applied: false,
        host_commission_percent: 10,
        guest_commission_percent: 0,
        owner_next: "Explicit Owner OK required before applying 10%/0% to live Hotels settlement."
      },
      anti_double_book_schema: {
        status: "SCAFFOLDED",
        meaning:
          "EXCLUDE overlap guard on accommodation_guest_bookings for holding/confirmed statuses. Live booking RPC still false."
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
      methods_charge_allowed_now: false
    }
  };
}

module.exports = {
  hotelsActivationMatrix
};
