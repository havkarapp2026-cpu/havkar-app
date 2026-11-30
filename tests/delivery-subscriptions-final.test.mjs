import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");

const {
  deliveryGlobalCompletion,
  deliveryPaymentMethods
} = require("../lib/havkar-delivery-global-completion.cjs");
const {
  OWNER_FINAL_TIERS,
  deliverySubscriptionHonesty,
  deliveryBillingStatus,
  buildCheckoutSessionParams,
  registerStripeCatalog,
  readGates
} = require("../lib/havkar-delivery-billing.cjs");
const { mapCapabilities } = require("../lib/havkar-delivery-global.cjs");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("HAS-46 Delivery subscriptions final", () => {
  it("registers Owner FINAL EUR prices and keeps checkout off by default", () => {
    const honesty = deliverySubscriptionHonesty({});
    assert.equal(honesty.owner_price_approved, true);
    assert.equal(honesty.paid_subscriptions_armed, false);
    assert.equal(honesty.customer_requires_subscription_for_search_or_request, false);
    assert.equal(honesty.invented_fees_forbidden, true);
    assert.equal(honesty.tax_behavior, "exclusive");
    assert.equal(OWNER_FINAL_TIERS.length, 8);
    const byId = Object.fromEntries(OWNER_FINAL_TIERS.map((t) => [t.id, t]));
    assert.equal(byId.driver_light.eur_month, 9.99);
    assert.equal(byId.driver_pro.eur_month, 19.99);
    assert.equal(byId.carrier_medium.eur_month, 39.99);
    assert.equal(byId.carrier_heavy.eur_month, 69.99);
    assert.equal(byId.company_small.eur_month, 99.99);
    assert.equal(byId.company_medium.eur_month, 199.99);
    assert.equal(byId.company_large.eur_month, 399.99);
    assert.equal(byId.enterprise.contractual_only, true);
    assert.equal(byId.enterprise.eur_month, null);
  });

  it("does not create checkout when unarmed", () => {
    const built = buildCheckoutSessionParams({
      env: {},
      origin: "https://havkar.online",
      userId: "user-1",
      tierId: "driver_light"
    });
    assert.equal(built.ok, false);
    assert.equal(built.charge_created, false);
    assert.equal(built.error, "delivery_subscription_not_armed");
  });

  it("builds subscription checkout only when gates + price id present", () => {
    const env = {
      STRIPE_SECRET_KEY: "sk_test_x",
      STRIPE_DELIVERY_PRICE_DRIVER_LIGHT: "price_light_test",
      HAVKAR_DELIVERY_SUB_SALES_ENABLED: "true",
      HAVKAR_DELIVERY_SUB_CHECKOUT_ENABLED: "true",
      HAVKAR_DELIVERY_SUB_BILLING_ENABLED: "true",
      HAVKAR_DELIVERY_SUB_AUTO_RENEW_ENABLED: "true"
    };
    assert.equal(readGates(env).armed, true);
    const built = buildCheckoutSessionParams({
      env,
      origin: "https://havkar.online",
      userId: "user-1",
      customerEmail: "a@example.com",
      tierId: "driver_light"
    });
    assert.equal(built.ok, true);
    assert.equal(built.params.mode, "subscription");
    assert.equal(built.params.line_items[0].price, "price_light_test");
    assert.equal(built.params.metadata.havkar_flow, "delivery_subscription");
    assert.equal(built.price_eur, 9.99);

    const enterprise = buildCheckoutSessionParams({
      env,
      origin: "https://havkar.online",
      userId: "user-1",
      tierId: "enterprise"
    });
    assert.equal(enterprise.ok, false);
    assert.equal(enterprise.error, "enterprise_contractual_only");
  });

  it("keeps mission payable at zero and marks owner prices approved", () => {
    const completion = deliveryGlobalCompletion({
      HAVKAR_TOMTOM_API_KEY: "test-key"
    });
    assert.equal(completion.owner_subscription_prices_approved, true);
    assert.equal(completion.paid_subscriptions_armed, false);
    assert.equal(completion.payments.payable.total, 0);
    assert.equal(completion.live_charges, false);
    assert.equal(completion.real_xlm_transfers_this_release, false);
    assert.equal(completion.home_tiles_untouched, true);
    assert.equal(completion.map.truck_routing.available, true);
    assert.equal(completion.tracking.consent_required, true);
    assert.match(String(completion.tracking.provider), /device_gps/);

    const methods = deliveryPaymentMethods({});
    assert.equal(methods.charge_allowed_now, false);
    assert.equal(methods.owner_subscription_prices_approved, true);
    assert.equal(methods.events_test_not_delivery_live, true);
  });

  it("TomTom key enables truck routing honesty without inventing coords", () => {
    const map = mapCapabilities({ HAVKAR_TOMTOM_API_KEY: "abc" });
    assert.equal(map.truck_routing.available, true);
    assert.equal(map.truck_routing.provider, "tomtom_truck");
    assert.match(String(map.truck_routing.reason), /no new paid buy/i);
    const off = mapCapabilities({});
    assert.equal(off.truck_routing.available, false);
  });

  it("register catalog skips contractual and never invents fees", async () => {
    const calls = [];
    const fakeStripe = {
      prices: {
        list: async () => ({ data: [] }),
        update: async () => ({})
      },
      products: {
        create: async (params) => {
          calls.push(params);
          return {
            id: "prod_x",
            default_price: "price_" + params.metadata.havkar_tier
          };
        }
      }
    };
    const outcome = await registerStripeCatalog({ stripe: fakeStripe, env: {} });
    assert.equal(outcome.charge_created, false);
    assert.equal(outcome.invented_fees, false);
    assert.equal(outcome.tax_behavior, "exclusive");
    assert.equal(calls.length, 7);
    assert.ok(calls.every((c) => c.default_price_data.tax_behavior === "exclusive"));
    assert.ok(outcome.results.some((r) => r.tier === "enterprise" && r.skipped));
  });

  it("UI, API wiring, migration, and legal draft exist", () => {
    const page = read("delivery.html");
    assert.match(page, /id="hkProofForm"/);
    assert.match(page, /id="hkTrackingGrantBtn"/);
    assert.match(page, /Owner FINAL monthly EUR/);
    assert.doesNotMatch(page, /history\.html/);

    const js = read("havkar-delivery-global.js");
    assert.match(js, /delivery_subscription_checkout/);
    assert.match(js, /delivery_tracking_consent/);
    assert.match(js, /delivery-proofs/);

    const api = read("api/create-event-checkout.js");
    assert.match(api, /delivery_subscription_checkout/);
    assert.match(api, /delivery-billing-api\.cjs/);

    const wh = read("api/stripe-webhook.js");
    assert.match(wh, /isDeliverySubscriptionEvent/);
    assert.match(wh, /HAVKAR_DELIVERY_SUB_BILLING_ENABLED/);

    const migration = read(
      "supabase/migrations/20261130150000_delivery_subscriptions_and_proofs.sql"
    );
    assert.match(migration, /delivery_subscriptions/);
    assert.match(migration, /delivery_proofs/);
    assert.match(migration, /delivery-proofs/);

    const terms = read("terms.html");
    assert.match(terms, /Owner-approved FINAL monthly EUR tiers/);
    assert.match(terms, /Events Stripe Test/);

    const home = read("index.html");
    const tiles = home.match(/class="[^"]*menu-item[^"]*"/g) || [];
    assert.equal(tiles.length, 12);

    const status = deliveryBillingStatus({});
    assert.equal(status.owner_price_approved, true);
    assert.equal(status.armed, false);
  });
});
