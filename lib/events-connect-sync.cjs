"use strict";

/**
 * Live-refresh Stripe Connect Express flags for Events organizers.
 * Same marketplace_seller_connect_accounts row as Buy&Sell/Hotels.
 * Badges alone ≠ legal KYC — only provider-verified Connect counts.
 * Does NOT fake KYC, invent organizers, or arm live ticket charges.
 */

const {
  summarizeOrganizerConnectRow
} = require("./events-organizer-connect.cjs");

function shouldSyncEventsConnect(connectRow, opts = {}) {
  if (!connectRow || !connectRow.stripe_account_id) return false;
  if (opts.force === true) return true;
  if (opts.syncRequested === true) return true;
  if (connectRow.charges_enabled !== true) return true;
  if (connectRow.details_submitted !== true) return true;
  return false;
}

function eventsConnectSnapshot(row, extras = {}) {
  const base = summarizeOrganizerConnectRow(row);
  return Object.assign({}, base, {
    stripe_synced: extras.stripe_synced === true,
    badges_alone_not_legal_kyc: true,
    legal_kyc_bypass_forbidden: true,
    fake_organizers_forbidden: true
  }, extras.stripe_requirements
    ? { stripe_requirements: extras.stripe_requirements }
    : {}, extras.stripe_sync_api
    ? { stripe_sync_api: extras.stripe_sync_api }
    : {}, extras.stripe_sync_error
    ? { stripe_sync_error: true }
    : {});
}

/**
 * Optionally retrieve Stripe account and patch DB flags for the organizer.
 */
async function refreshEventsConnectAccount({
  admin,
  stripe,
  userId,
  connectRow,
  syncRequested,
  retrieveMarketplaceConnectAccount,
  connectAccountFlagsFromV2,
  connectOnboardingStatusFromAccount,
  sanitizeConnectRequirements
}) {
  const base = eventsConnectSnapshot(connectRow);
  if (
    !shouldSyncEventsConnect(connectRow, { syncRequested }) ||
    !stripe ||
    !connectRow ||
    !connectRow.stripe_account_id
  ) {
    return { connect: base, synced: false };
  }

  try {
    const retrieved = await retrieveMarketplaceConnectAccount(
      stripe,
      connectRow.stripe_account_id
    );
    const remote = retrieved.account || {};
    const flags = connectAccountFlagsFromV2(remote);
    const onboardingStatus = connectOnboardingStatusFromAccount(remote, flags);
    const patch = {
      charges_enabled: flags.charges_enabled === true,
      payouts_enabled: flags.payouts_enabled === true,
      details_submitted: flags.details_submitted === true,
      onboarding_status: onboardingStatus,
      updated_at: new Date().toISOString()
    };
    const updated = await admin
      .from("marketplace_seller_connect_accounts")
      .update(patch)
      .eq("user_id", userId)
      .eq("stripe_account_id", connectRow.stripe_account_id)
      .select(
        "stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
      )
      .maybeSingle();
    const row =
      !updated.error && updated.data
        ? updated.data
        : Object.assign({}, connectRow, patch);
    return {
      connect: eventsConnectSnapshot(row, {
        stripe_synced: true,
        stripe_sync_api: retrieved.api,
        stripe_requirements: sanitizeConnectRequirements
          ? sanitizeConnectRequirements(remote)
          : undefined
      }),
      synced: true
    };
  } catch (_syncErr) {
    return {
      connect: eventsConnectSnapshot(connectRow, {
        stripe_synced: false,
        stripe_sync_error: true
      }),
      synced: false
    };
  }
}

module.exports = {
  shouldSyncEventsConnect,
  eventsConnectSnapshot,
  refreshEventsConnectAccount
};
