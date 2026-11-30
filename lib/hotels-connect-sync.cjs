"use strict";

/**
 * Live-refresh Stripe Connect Express flags for Hotels hosts.
 * Same marketplace_seller_connect_accounts row as Buy&Sell.
 * Badges alone ≠ legal KYC — only provider-verified Connect counts.
 * Does NOT unlock identityVerified, publish, or guest charges.
 */

function shouldSyncHotelsConnect(connectRow, opts = {}) {
  if (!connectRow || !connectRow.stripe_account_id) return false;
  if (opts.force === true) return true;
  if (opts.syncRequested === true) return true;
  if (connectRow.charges_enabled !== true) return true;
  if (connectRow.details_submitted !== true) return true;
  return false;
}

function connectSnapshotFromRow(row, extras = {}) {
  if (!row) {
    return {
      has_account: false,
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: false,
      onboarding_status: null,
      stripe_account_present: false,
      stripe_synced: false,
      badges_alone_not_legal_kyc: true
    };
  }
  return Object.assign(
    {
      has_account: true,
      charges_enabled: row.charges_enabled === true,
      payouts_enabled: row.payouts_enabled === true,
      details_submitted: row.details_submitted === true,
      onboarding_status: row.onboarding_status || null,
      stripe_account_present: Boolean(row.stripe_account_id),
      stripe_synced: extras.stripe_synced === true,
      badges_alone_not_legal_kyc: true
    },
    extras.stripe_requirements
      ? { stripe_requirements: extras.stripe_requirements }
      : {},
    extras.stripe_sync_api ? { stripe_sync_api: extras.stripe_sync_api } : {}
  );
}

/**
 * Optionally retrieve Stripe account and patch DB flags.
 * Returns { connectAccount, synced }.
 */
async function refreshHotelsConnectAccount({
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
  const base = connectSnapshotFromRow(connectRow);
  if (
    !shouldSyncHotelsConnect(connectRow, { syncRequested }) ||
    !stripe ||
    !connectRow ||
    !connectRow.stripe_account_id
  ) {
    return { connectAccount: base, synced: false };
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
      connectAccount: connectSnapshotFromRow(row, {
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
      connectAccount: Object.assign({}, base, {
        stripe_synced: false,
        stripe_sync_error: true
      }),
      synced: false
    };
  }
}

module.exports = {
  shouldSyncHotelsConnect,
  connectSnapshotFromRow,
  refreshHotelsConnectAccount
};
