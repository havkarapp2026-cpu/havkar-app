import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);

const {
  deliverySubscriptionHonesty,
  isDeliverySubscriptionEvent,
  applyVerifiedBillingEvent,
  buildCheckoutSessionParams,
  readGates,
  OWNER_FINAL_TIERS
} = require("../lib/havkar-delivery-billing.cjs");

function fakeSupabase(store) {
  return {
    from(table) {
      assert.equal(table, "delivery_subscriptions");
      return {
        upsert(row) {
          store.last = row;
          return {
            select() {
              return {
                async maybeSingle() {
                  return { data: row, error: null };
                }
              };
            }
          };
        }
      };
    }
  };
}

const billingOn = {
  HAVKAR_DELIVERY_SUB_BILLING_ENABLED: "true",
  STRIPE_DELIVERY_PRICE_DRIVER_LIGHT: "price_light_mock"
};

describe("HAS-48 Delivery Stripe catalog webhooks + tax honesty", () => {
  it("tax honesty: exclusive, no invented fees, Events Test ≠ Delivery Live", () => {
    const honesty = deliverySubscriptionHonesty({});
    assert.equal(honesty.tax_transparent, true);
    assert.equal(honesty.tax_behavior, "exclusive");
    assert.equal(honesty.invented_fees_forbidden, true);
    assert.equal(honesty.events_stripe_test_not_delivery_live, true);
    assert.equal(honesty.never_charge_without_customer_consent, true);
    assert.equal(honesty.paid_subscriptions_armed, false);
    assert.equal(honesty.stripe_checkout_armed, false);
  });

  it("auto-renew honesty: armed only when Owner flag set; checkout still gated separately", () => {
    const off = readGates({});
    assert.equal(off.auto_renew_enabled, false);
    assert.equal(off.armed, false);
    const on = readGates({
      STRIPE_SECRET_KEY: "sk_test_x",
      STRIPE_DELIVERY_PRICE_DRIVER_LIGHT: "price_x",
      HAVKAR_DELIVERY_SUB_SALES_ENABLED: "true",
      HAVKAR_DELIVERY_SUB_CHECKOUT_ENABLED: "true",
      HAVKAR_DELIVERY_SUB_BILLING_ENABLED: "true",
      HAVKAR_DELIVERY_SUB_AUTO_RENEW_ENABLED: "true"
    });
    assert.equal(on.auto_renew_enabled, true);
    assert.equal(on.armed, true);
  });

  it("recognizes renew / cancel / fail subscription webhook shapes", () => {
    const renew = {
      type: "invoice.paid",
      data: {
        object: {
          subscription: "sub_1",
          customer: "cus_1",
          subscription_details: {
            metadata: {
              havkar_flow: "delivery_subscription",
              havkar_user_id: "u1",
              havkar_tier: "driver_light"
            }
          }
        }
      }
    };
    const fail = {
      type: "invoice.payment_failed",
      data: {
        object: {
          subscription: "sub_1",
          customer: "cus_1",
          subscription_details: {
            metadata: {
              havkar_flow: "delivery_subscription",
              havkar_user_id: "u1",
              havkar_tier: "driver_light"
            }
          }
        }
      }
    };
    const cancel = {
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_1",
          customer: "cus_1",
          status: "canceled",
          metadata: {
            havkar_flow: "delivery_subscription",
            havkar_user_id: "u1",
            havkar_tier: "driver_light"
          }
        }
      }
    };
    const unrelated = {
      type: "invoice.paid",
      data: { object: { metadata: { havkar_flow: "events_test" } } }
    };
    assert.equal(isDeliverySubscriptionEvent(renew), true);
    assert.equal(isDeliverySubscriptionEvent(fail), true);
    assert.equal(isDeliverySubscriptionEvent(cancel), true);
    assert.equal(isDeliverySubscriptionEvent(unrelated), false);
  });

  it("renew (invoice.paid) upserts active without creating a charge", async () => {
    const store = {};
    const outcome = await applyVerifiedBillingEvent({
      supabase: fakeSupabase(store),
      env: billingOn,
      event: {
        type: "invoice.paid",
        livemode: false,
        data: {
          object: {
            subscription: "sub_renew",
            customer: "cus_1",
            subscription_details: {
              metadata: {
                havkar_flow: "delivery_subscription",
                havkar_user_id: "user-renew",
                havkar_tier: "driver_light"
              }
            },
            lines: { data: [{ period: { end: 1900000000 } }] }
          }
        }
      }
    });
    assert.equal(outcome.ok, true);
    assert.equal(outcome.event_type, "invoice.paid");
    assert.equal(store.last.status, "active");
    assert.equal(store.last.user_id, "user-renew");
    assert.equal(store.last.stripe_price_id, "price_light_mock");
    assert.equal(outcome.events_test_not_delivery_live, true);
  });

  it("fail (invoice.payment_failed) marks past_due", async () => {
    const store = {};
    const outcome = await applyVerifiedBillingEvent({
      supabase: fakeSupabase(store),
      env: billingOn,
      event: {
        type: "invoice.payment_failed",
        livemode: false,
        data: {
          object: {
            subscription: "sub_fail",
            customer: "cus_1",
            subscription_details: {
              metadata: {
                havkar_flow: "delivery_subscription",
                havkar_user_id: "user-fail",
                havkar_tier: "driver_light"
              }
            }
          }
        }
      }
    });
    assert.equal(outcome.ok, true);
    assert.equal(store.last.status, "past_due");
    assert.equal(outcome.event_type, "invoice.payment_failed");
  });

  it("cancel (customer.subscription.deleted) marks canceled", async () => {
    const store = {};
    const outcome = await applyVerifiedBillingEvent({
      supabase: fakeSupabase(store),
      env: billingOn,
      event: {
        type: "customer.subscription.deleted",
        livemode: false,
        data: {
          object: {
            id: "sub_cancel",
            customer: "cus_1",
            status: "canceled",
            cancel_at_period_end: false,
            metadata: {
              havkar_flow: "delivery_subscription",
              havkar_user_id: "user-cancel",
              havkar_tier: "driver_light"
            }
          }
        }
      }
    });
    assert.equal(outcome.ok, true);
    assert.equal(store.last.status, "canceled");
    assert.equal(outcome.event_type, "customer.subscription.deleted");
  });

  it("billing off blocks webhook entitlement writes", async () => {
    const store = {};
    const outcome = await applyVerifiedBillingEvent({
      supabase: fakeSupabase(store),
      env: {},
      event: {
        type: "invoice.paid",
        data: {
          object: {
            subscription: "sub_x",
            subscription_details: {
              metadata: { havkar_flow: "delivery_subscription", havkar_user_id: "u" }
            }
          }
        }
      }
    });
    assert.equal(outcome.ok, false);
    assert.equal(outcome.error, "delivery_subscription_billing_off");
    assert.equal(store.last, undefined);
  });

  it("Checkout stays unarmed without Owner sales/checkout/billing flags even with all seven prices", () => {
    const env = {
      STRIPE_SECRET_KEY: "sk_test_x"
    };
    for (const t of OWNER_FINAL_TIERS) {
      if (t.env_price) env[t.env_price] = "price_" + t.id;
    }
    assert.equal(readGates(env).all_price_ids_present, true);
    assert.equal(readGates(env).armed, false);
    const built = buildCheckoutSessionParams({
      env,
      origin: "https://havkar.online",
      userId: "u1",
      tierId: "driver_light"
    });
    assert.equal(built.ok, false);
    assert.equal(built.charge_created, false);
    assert.equal(built.error, "delivery_subscription_not_armed");
  });
});
