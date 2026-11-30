import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);

const {
  OWNER_FINAL_TIERS,
  readGates,
  ownerPrerequisites,
  deliverySubscriptionHonesty,
  buildCheckoutSessionParams,
  buildPortalSessionParams,
  deliveryBillingStatus
} = require("../lib/havkar-delivery-billing.cjs");

/** Required livemode webhook events for Delivery subscription entitlement (no charge in this test). */
const REQUIRED_LIVE_WEBHOOK_EVENTS = Object.freeze([
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed"
]);

const SEVEN_PRICE_ENV = Object.freeze({
  STRIPE_SECRET_KEY: "sk_live_mock_for_gate_read_only",
  STRIPE_DELIVERY_PRICE_DRIVER_LIGHT: "price_1UhVjdECWiUpELSPYxS9FSYr",
  STRIPE_DELIVERY_PRICE_DRIVER_PRO: "price_1UhVjeECWiUpELSPsvEmgFrp",
  STRIPE_DELIVERY_PRICE_CARRIER_MEDIUM: "price_1UhVjeECWiUpELSPznpKWzKB",
  STRIPE_DELIVERY_PRICE_CARRIER_HEAVY: "price_1UhVjfECWiUpELSPUgBgfia3",
  STRIPE_DELIVERY_PRICE_COMPANY_SMALL: "price_1UhVjfECWiUpELSPn6AtAPSl",
  STRIPE_DELIVERY_PRICE_COMPANY_MEDIUM: "price_1UhVjgECWiUpELSPwmm6Usul",
  STRIPE_DELIVERY_PRICE_COMPANY_LARGE: "price_1UhVjgECWiUpELSPWanfvTRV"
});

describe("HAS-50 Delivery subscriptions safe live activation", () => {
  it("keeps exactly 7 payable Owner FINAL price env keys with no duplicates", () => {
    const payable = OWNER_FINAL_TIERS.filter((t) => !t.contractual_only);
    assert.equal(payable.length, 7);
    const envKeys = payable.map((t) => t.env_price);
    assert.equal(new Set(envKeys).size, 7);
    const ids = payable.map((t) => SEVEN_PRICE_ENV[t.env_price]);
    assert.equal(ids.every(Boolean), true);
    assert.equal(new Set(ids).size, 7, "Price IDs must be unique");
  });

  it("portal can be ready while Sales/Checkout/Billing/Auto-renew stay OFF", () => {
    const gates = readGates({
      ...SEVEN_PRICE_ENV,
      HAVKAR_DELIVERY_SUB_PORTAL_READY: "true",
      HAVKAR_DELIVERY_SUB_AUTOMATIC_TAX: "false",
      HAVKAR_DELIVERY_SUB_SALES_ENABLED: "false",
      HAVKAR_DELIVERY_SUB_CHECKOUT_ENABLED: "false",
      HAVKAR_DELIVERY_SUB_BILLING_ENABLED: "false",
      HAVKAR_DELIVERY_SUB_AUTO_RENEW_ENABLED: "false"
    });
    assert.equal(gates.portal_ready, true);
    assert.equal(gates.automatic_tax_enabled, false);
    assert.equal(gates.sales_enabled, false);
    assert.equal(gates.checkout_enabled, false);
    assert.equal(gates.billing_enabled, false);
    assert.equal(gates.auto_renew_enabled, false);
    assert.equal(gates.all_price_ids_present, true);
    assert.equal(gates.armed, false);
  });

  it("Checkout refuses charge while unarmed even with 7 prices + portal ready", () => {
    const built = buildCheckoutSessionParams({
      env: {
        ...SEVEN_PRICE_ENV,
        HAVKAR_DELIVERY_SUB_PORTAL_READY: "true"
      },
      origin: "https://havkar.online",
      userId: "00000000-0000-4000-8000-000000000001",
      customerEmail: "driver@example.com",
      tierId: "driver_light"
    });
    assert.equal(built.ok, false);
    assert.equal(built.charge_created, false);
    assert.equal(built.error, "delivery_subscription_not_armed");
  });

  it("Portal session stays gated until sales + portal_ready", () => {
    const off = buildPortalSessionParams({
      env: { ...SEVEN_PRICE_ENV, HAVKAR_DELIVERY_SUB_PORTAL_READY: "true" },
      origin: "https://havkar.online",
      customerId: "cus_test"
    });
    assert.equal(off.ok, false);
    assert.equal(off.error, "delivery_subscription_portal_not_ready");

    const on = buildPortalSessionParams({
      env: {
        ...SEVEN_PRICE_ENV,
        HAVKAR_DELIVERY_SUB_SALES_ENABLED: "true",
        HAVKAR_DELIVERY_SUB_PORTAL_READY: "true"
      },
      origin: "https://havkar.online",
      customerId: "cus_test"
    });
    assert.equal(on.ok, true);
    assert.match(on.params.return_url, /delivery\.html/);
  });

  it("tax honesty + consent: exclusive, no invented fees, Events Test ≠ Delivery Live", () => {
    const honesty = deliverySubscriptionHonesty(SEVEN_PRICE_ENV);
    assert.equal(honesty.tax_behavior, "exclusive");
    assert.equal(honesty.invented_fees_forbidden, true);
    assert.equal(honesty.never_charge_without_customer_consent, true);
    assert.equal(honesty.events_stripe_test_not_delivery_live, true);
    assert.equal(honesty.paid_subscriptions_armed, false);
    assert.equal(honesty.customer_requires_subscription_for_search_or_request, false);
  });

  it("safe-arm prerequisites expose blockers and refuse recommended arm without live Delivery webhook proof", () => {
    const prereq = ownerPrerequisites({
      ...SEVEN_PRICE_ENV,
      HAVKAR_DELIVERY_SUB_PORTAL_READY: "true"
    });
    assert.equal(prereq.ready_for_owner_arm, true);
    assert.equal(prereq.armed, false);
    assert.equal(prereq.safe_live_arm_recommended, false);
    assert.equal(
      prereq.blockers_for_safe_arm.includes(
        "live_delivery_subscription_webhook_entitlement_unproven_without_charge"
      ),
      true
    );
    assert.equal(
      prereq.blockers_for_safe_arm.includes(
        "stripe_tax_head_office_pending_keep_automatic_tax_false"
      ),
      true
    );
  });

  it("documents required live webhook events without creating a charge", () => {
    assert.equal(REQUIRED_LIVE_WEBHOOK_EVENTS.length, 5);
    assert.equal(REQUIRED_LIVE_WEBHOOK_EVENTS.includes("invoice.paid"), true);
    assert.equal(REQUIRED_LIVE_WEBHOOK_EVENTS.includes("invoice.payment_failed"), true);
    assert.equal(
      REQUIRED_LIVE_WEBHOOK_EVENTS.includes("customer.subscription.deleted"),
      true
    );
  });

  it("status version is HAS-50 and remains unarmed with catalog-only env", () => {
    const status = deliveryBillingStatus(SEVEN_PRICE_ENV);
    assert.equal(status.version, "has50-delivery-subs-live-activation-1");
    assert.equal(status.armed, false);
    assert.equal(status.gates.price_ids_configured_count, 7);
  });
});
