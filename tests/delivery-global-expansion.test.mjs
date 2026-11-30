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
  VEHICLE_CATALOG,
  SUBSCRIPTION_TIER_PROPOSALS,
  mapCapabilities,
  deliverySubscriptionHonesty
} = require("../lib/havkar-delivery-global.cjs");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("HAS-44 Delivery global expansion (preserved after HAS-46)", () => {
  it("preserves core Delivery flows and adds hub assets", () => {
    const page = read("delivery.html");
    assert.match(page, /id="deliveryForm"/);
    assert.match(page, /id="activeDeliveries"/);
    assert.match(page, /id="recentDeliveries"/);
    assert.match(page, /id="driverWorkspace"/);
    assert.match(page, /id="driverModal"/);
    assert.match(page, /Cancel Request|cancelDeliveryRequest/);
    assert.match(page, /havkar-delivery-global\.css/);
    assert.match(page, /havkar-delivery-global\.js/);
    assert.match(page, /id="hkDeliveryHub"/);
    assert.match(page, /id="hkWaypointList"/);
    assert.match(page, /id="hkCompanyForm"/);
    assert.match(page, /id="hkSubscriptionTiers"/);
    assert.match(page, /--primary:\s*#1b5e20/);
    assert.doesNotMatch(page, /history\.html/);
  });

  it("does not invent payable currencies; subscriptions default unarmed", () => {
    const completion = deliveryGlobalCompletion({
      HAVKAR_REAL_PAYMENTS_ENABLED: "true",
      HAVKAR_STRIPE_LIVE_ENABLED: "true",
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: "true",
      HAVKAR_TOMTOM_API_KEY: "test-key"
    });
    assert.equal(completion.ok, true);
    assert.equal(completion.home_tiles_untouched, true);
    assert.equal(completion.payments.payable.total, 0);
    assert.equal(completion.payments.refundable.total, 0);
    assert.equal(completion.payments.settleable.total, 0);
    assert.equal(completion.payments.displayable.fiat, 133);
    assert.equal(completion.payments.displayable.xlm, 1);
    assert.equal(completion.paid_subscriptions_armed, false);
    assert.equal(completion.owner_subscription_prices_approved, true);
    assert.equal(completion.live_charges, false);
    assert.equal(completion.real_xlm_transfers_this_release, false);
    assert.equal(completion.map.truck_routing.available, true);
    assert.equal(completion.tracking.consent_required, true);

    const methods = deliveryPaymentMethods({});
    assert.equal(methods.charge_allowed_now, false);
    assert.equal(methods.payable_currency_count, 0);
    assert.equal(methods.subscriptions_armed, false);
  });

  it("keeps subscription tiers as Owner FINAL prices (checkout still gated)", () => {
    const honesty = deliverySubscriptionHonesty();
    assert.equal(honesty.paid_subscriptions_armed, false);
    assert.equal(honesty.owner_price_approved, true);
    assert.equal(honesty.customer_requires_subscription_for_search_or_request, false);
    assert.equal(SUBSCRIPTION_TIER_PROPOSALS.length, 8);
    honesty.tiers.forEach((t) => {
      assert.equal(t.payable, false);
      if (t.contractual_only) {
        assert.equal(t.status, "contractual_only");
      } else {
        assert.equal(t.status, "owner_final_price");
      }
    });
  });

  it("catalog marks heavy/passenger/multimodal non-operational", () => {
    assert.ok(VEHICLE_CATALOG.length >= 20);
    const truck = VEHICLE_CATALOG.find((v) => v.id === "truck");
    assert.equal(truck.operational, false);
    const bike = VEHICLE_CATALOG.find((v) => v.id === "bicycle");
    assert.equal(bike.operational, true);
    const passenger = VEHICLE_CATALOG.filter((v) => v.class === "passenger");
    assert.ok(passenger.every((v) => v.operational === false));
  });

  it("TomTom key enables truck routing provider honesty", () => {
    const map = mapCapabilities({ HAVKAR_TOMTOM_API_KEY: "abc" });
    assert.equal(map.car_routing.available, true);
    assert.equal(map.truck_routing.available, true);
    assert.match(String(map.truck_routing.reason), /no new paid buy|TomTom/i);
  });

  it("API wiring and legal draft exist", () => {
    const api = read("api/create-event-checkout.js");
    assert.match(api, /delivery_global_completion/);
    assert.match(api, /delivery_payment_methods/);
    assert.match(api, /havkar-delivery-global-completion\.cjs/);
    const terms = read("terms.html");
    assert.match(terms, /id="delivery-logistics"/);
    const migration = read(
      "supabase/migrations/20261130140000_delivery_global_expansion.sql"
    );
    assert.match(migration, /delivery_waypoints/);
    assert.match(migration, /delivery_company_applications/);
    assert.match(migration, /delivery_tracking_consent/);
  });

  it("Home tile count remains twelve in index", () => {
    const home = read("index.html");
    const tiles = home.match(/class="[^"]*menu-item[^"]*"/g) || [];
    assert.equal(tiles.length, 12);
  });
});
