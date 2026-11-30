"use strict";

/**
 * Italy publish readiness checklist for one property (evidence-only).
 * Does not publish. Does not unlock identityVerifiedAllowed.
 */

function hotelsPublishReadiness(input = {}) {
  const property = input.property || {};
  const address = input.address || {};
  const cin = input.cin || {};
  const evidenceTypes = Array.isArray(input.evidence_types) ? input.evidence_types : [];
  const kyc = input.kyc || {};
  const listing = input.listing || {};

  const requiredEvidence = [
    "ownership_record",
    "management_mandate",
    "cin_record",
    "local_permit",
    "activity_license",
    "safety_declaration"
  ];
  const hasRequiredEvidence = evidenceTypes.some(function (t) {
    return requiredEvidence.indexOf(t) !== -1;
  });

  const checks = {
    italy_address:
      String(address.country_code || "") === "IT" &&
      Boolean(address.city) &&
      Boolean(address.street) &&
      Boolean(address.street_number),
    cin_15:
      String(cin.credential_type || "") === "cin" &&
      Number(cin.cin_len || String(cin.credential_value || "").length) === 15,
    property_approved: String(property.property_status || "") === "approved",
    required_legal_evidence: hasRequiredEvidence,
    host_email_confirmed: kyc.email_confirmed === true,
    connect_kyc_completed_signal: kyc.connect_kyc_completed_signal === true,
    operator_identity_verified_db:
      String(kyc.operator_identity_status || "") === "verified",
    listing_published: String(listing.publication_status || "") === "published",
    country_rule_publish_enabled: input.italy_publish_enabled === true,
    identityVerifiedAllowed_runtime: false,
    counsel_terms_confirmed: false,
    // Owner officially confirmed 10%/0% after #305 — finance settings only; not publish unlock
    hotels_commission_owner_ok: true
  };

  const missing = [];
  if (!checks.italy_address) missing.push("Italian address (city/street/number)");
  if (!checks.cin_15) missing.push("CIN credential (15 chars)");
  if (!checks.property_approved) missing.push("Reviewer property approval");
  if (!checks.required_legal_evidence) {
    missing.push(
      "At least one ownership/CIN/permit/license/safety evidence file"
    );
  }
  if (!checks.host_email_confirmed) missing.push("Confirmed host email");
  if (!checks.connect_kyc_completed_signal) {
    missing.push(
      "Stripe Connect Express KYC completed (accommodation-manage or Buy&Sell — same account)"
    );
  }
  if (!checks.operator_identity_verified_db) {
    missing.push(
      "Operator identity_status=verified (DB locked until Owner+counsel bridge)"
    );
  }
  if (!checks.identityVerifiedAllowed_runtime) {
    missing.push("identityVerifiedAllowed() runtime unlock (Owner)");
  }
  if (!checks.counsel_terms_confirmed) {
    missing.push("Counsel-signed Hotels terms (DSA/DAC7/IT tourism/liability)");
  }
  // hotels_commission_owner_ok is true after Owner official confirmation — not a publish blocker

  const { isHotelsTestFixture } = require("./hotels-test-fixture.cjs");
  const testFixture = isHotelsTestFixture({
    display_name: property.display_name || listing.title,
    operator_email: input.operator_email || kyc.operator_email
  });
  if (testFixture) {
    missing.unshift(
      "TEST FIXTURE — never publicly publish; not a real host file"
    );
  }
  checks.test_fixture_block = testFixture === true;

  const canPublishNow = false; // hard: legal/KYC unlocks not proven

  return {
    ok: true,
    action: "hotels_publish_readiness",
    property_id: property.id || null,
    can_publish_now: canPublishNow,
    is_test_fixture: testFixture === true,
    checks: checks,
    missing_for_italy_publish: missing,
    evidence_present: evidenceTypes,
    italy_legal_docs_expected: [
      "CIN string + cin_record upload",
      "Ownership record or management mandate",
      "Local/tourism permit and/or activity license as applicable",
      "Safety declaration when required by comune/category",
      "Tax ID / Partita IVA evidence for business hosts (counsel)"
    ],
    approvals_expected: [
      "HAVKAR reviewer property decision = approved",
      "Owner+counsel identity bridge using Connect Express provider-verified KYC (badges insufficient)",
      "Owner+counsel publish arm for Italy intermediary listing"
    ],
    note:
      "Checklist only. Public publish stays OFF until every missing item is cleared with Owner+counsel authorization."
  };
}

module.exports = {
  hotelsPublishReadiness
};
