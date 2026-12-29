import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  marketplaceCardSplit,
  buildRecipientAccountV2CreateBody,
  buildMarketplaceDestinationCheckoutParams,
  connectAccountFlagsFromV2
} = require("../lib/marketplace-connect.cjs");

test("marketplace 2% buyer + 3% seller routes 5% application fee on destination charge", () => {
  const split = marketplaceCardSplit(100);
  assert.equal(split.buyer_pays_eur, 102);
  assert.equal(split.seller_receives_eur, 97);
  assert.equal(split.platform_commission_eur, 5);
  assert.equal(split.buyer_pays_cents, 10200);
  assert.equal(split.application_fee_cents, 500);
  assert.equal(split.charge_pattern, "destination");
});

test("Accounts v2 recipient body requests express + application responsibilities", () => {
  const body = buildRecipientAccountV2CreateBody({
    email: "seller@example.com",
    country: "IT"
  });
  assert.equal(body.dashboard, "express");
  assert.equal(body.identity.country, "it");
  assert.equal(body.defaults.responsibilities.fees_collector, "application");
  assert.equal(body.defaults.responsibilities.losses_collector, "application");
  assert.equal(
    body.configuration.recipient.capabilities.stripe_balance.stripe_transfers
      .requested,
    true
  );
  assert.ok(body.include.includes("configuration.recipient"));
  assert.equal(body.metadata.havkar_flow, "marketplace_connect");
  assert.equal(body.metadata.havkar_business_url, "https://havkar.online");
  const ownerBody = buildRecipientAccountV2CreateBody({
    email: "owner-personal-fixture@havkar.test",
    displayName: "HAVKAR Owner seller",
    extraMetadata: { havkar_primary_owner: "true" }
  });
  assert.equal(ownerBody.metadata.havkar_primary_owner, "true");
  assert.equal(ownerBody.display_name, "HAVKAR Owner seller");
});

test("connectAccountFlagsFromV2 reads transfer capability status", () => {
  const flags = connectAccountFlagsFromV2({
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { status: "pending" }
          }
        }
      }
    },
    requirements: { summary: { minimum_deadline: "2026-01-01" } }
  });
  assert.equal(flags.charges_enabled, false);
  assert.equal(flags.transfer_capability_status, "pending");
});

test("v1 Express fallback body requests card_payments + transfers", () => {
  const {
    buildExpressAccountV1CreateBody,
    isAccountsV2PermissionError,
    createMarketplaceConnectAccount
  } = require("../lib/marketplace-connect.cjs");
  const body = buildExpressAccountV1CreateBody({
    email: "seller@example.com",
    country: "IT",
    displayName: "Seller",
    extraMetadata: { havkar_primary_owner: "true" }
  });
  assert.equal(body.type, undefined);
  assert.equal(body.controller.stripe_dashboard.type, "express");
  assert.equal(body.controller.fees.payer, "application");
  assert.equal(body.controller.losses.payments, "stripe");
  assert.equal(body.controller.requirement_collection, "stripe");
  assert.equal(body.country, "IT");
  assert.equal(body.capabilities.card_payments.requested, true);
  assert.equal(body.capabilities.transfers.requested, true);
  assert.equal(body.metadata.havkar_account_api, "v1_express");
  assert.equal(body.metadata.havkar_primary_owner, "true");
  assert.equal(
    isAccountsV2PermissionError({
      message:
        "Permission denied. This key lacks access to Accounts v2. You can edit permissions at https://dashboard.stripe.com/"
    }),
    true
  );
});

test("retrieveMarketplaceConnectAccount falls back to v1 when v2 permission denied", async () => {
  const { retrieveMarketplaceConnectAccount, connectOnboardingStatusFromAccount, sanitizeConnectRequirements } =
    require("../lib/marketplace-connect.cjs");
  const stripe = {
    v2: {
      core: {
        accounts: {
          retrieve: async () => {
            throw new Error(
              "Permission denied. This key lacks access to Accounts v2."
            );
          }
        }
      }
    },
    accounts: {
      retrieve: async (id) => {
        assert.equal(id, "acct_owner_live");
        return {
          id,
          charges_enabled: true,
          payouts_enabled: false,
          details_submitted: true,
          capabilities: { card_payments: "active", transfers: "active" },
          requirements: {
            currently_due: [],
            pending_verification: ["interv_x.sanctions_review.support"],
            disabled_reason: "other"
          },
          future_requirements: { currently_due: [] }
        };
      }
    }
  };
  const retrieved = await retrieveMarketplaceConnectAccount(
    stripe,
    "acct_owner_live"
  );
  assert.equal(retrieved.api, "v1");
  assert.equal(retrieved.account.charges_enabled, true);
  const flags = {
    charges_enabled: true,
    payouts_enabled: false,
    details_submitted: true
  };
  assert.equal(
    connectOnboardingStatusFromAccount(retrieved.account, flags),
    "pending_verification"
  );
  const safe = sanitizeConnectRequirements(retrieved.account);
  assert.deepEqual(safe.pending_verification, ["sanctions_review.support"]);
  assert.equal(safe.disabled_reason, "other");
  assert.equal(safe.charges_enabled, true);
  assert.equal(safe.payouts_enabled, false);
});

test("createMarketplaceConnectAccount falls back to v1 when v2 permission denied", async () => {
  const { createMarketplaceConnectAccount } = require("../lib/marketplace-connect.cjs");
  const stripe = {
    v2: {
      core: {
        accounts: {
          create: async () => {
            const err = new Error(
              "Permission denied. This key lacks access to Accounts v2."
            );
            throw err;
          }
        }
      }
    },
    accounts: {
      create: async (body) => {
        assert.equal(body.type, undefined);
        assert.equal(body.controller.stripe_dashboard.type, "express");
        assert.equal(body.controller.losses.payments, "stripe");
        return { id: "acct_v1_express_test", controller: body.controller };
      }
    }
  };
  const result = await createMarketplaceConnectAccount(stripe, {
    email: "owner@example.com",
    displayName: "HAVKAR Owner seller"
  });
  assert.equal(result.api, "v1_express");
  assert.equal(result.id, "acct_v1_express_test");
});

test("destination Checkout params keep fee routing server-side", () => {
  const split = marketplaceCardSplit(40);
  const params = buildMarketplaceDestinationCheckoutParams({
    split,
    connectedAccountId: "acct_test_seller",
    listingTitle: "Bike",
    successUrl: "https://havkar.online/ok",
    cancelUrl: "https://havkar.online/cancel"
  });
  assert.equal(params.line_items[0].price_data.unit_amount, 4080);
  assert.equal(params.payment_intent_data.application_fee_amount, 200);
  assert.equal(
    params.payment_intent_data.transfer_data.destination,
    "acct_test_seller"
  );
  assert.equal(params.metadata.havkar_flow, "marketplace");
});
