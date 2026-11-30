"use strict";

/**
 * Existing-infra host KYC readiness (no new paid Identity product).
 * Badges alone ≠ legal host KYC (Owner rule).
 * Only Stripe Connect Express provider-verified status
 * (details_submitted + charges_enabled or payouts_enabled) is the technical signal.
 * Onboarding is available from accommodation-manage (same Connect account as Buy&Sell).
 */

function evaluateHostKycReadiness({
  emailConfirmed = false,
  identityStatus = "not_started",
  badges = null,
  connect = null
} = {}) {
  const connectSafe = connect || {};
  const badgeSafe = badges || {};
  const connectCompleted =
    connectSafe.has_account === true &&
    connectSafe.details_submitted === true &&
    (connectSafe.charges_enabled === true || connectSafe.payouts_enabled === true);

  const badgePresent = Boolean(
    badgeSafe &&
      (badgeSafe.verified === true ||
        badgeSafe.identity_verified === true ||
        badgeSafe.status === "verified" ||
        (Array.isArray(badgeSafe.badges) && badgeSafe.badges.length > 0) ||
        (Array.isArray(badgeSafe) && badgeSafe.length > 0))
  );

  return {
    path: "existing_infra_only",
    stripe_identity_verification_sessions: false,
    app_level_kms: false,
    email_confirmed: emailConfirmed === true,
    operator_identity_status: identityStatus || "not_started",
    badges_present: badgePresent,
    badges_alone_not_legal_kyc: true,
    provider_verified_identity_required: true,
    accepted_provider_signal: "stripe_connect_express_completed",
    stripe_connect: {
      has_account: connectSafe.has_account === true,
      details_submitted: connectSafe.details_submitted === true,
      charges_enabled: connectSafe.charges_enabled === true,
      payouts_enabled: connectSafe.payouts_enabled === true,
      onboarding_status: connectSafe.onboarding_status || null
    },
    connect_kyc_completed_signal: connectCompleted,
    technical_kyc_ready: emailConfirmed === true && connectCompleted,
    legal_identity_verified_unlocked: false,
    note:
      "Complete Stripe Connect Express KYC from accommodation Property tools (or Buy&Sell — same account). Badges are display-only and insufficient. Operator identity_status=verified stays locked until Owner+counsel authorize the bridge.",
    host_next_steps: [
      "Confirm email on Supabase Auth",
      "Start Stripe Connect Express onboarding from accommodation-manage.html",
      "Submit ownership/CIN/activity-license evidence on accommodation-documents.html",
      "Wait for reviewer property decision — publish still OFF until Owner unlocks identity bridge"
    ]
  };
}

module.exports = {
  evaluateHostKycReadiness
};
