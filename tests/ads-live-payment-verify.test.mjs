import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const live = require("../lib/havkar-ads-live-payment-verify.cjs");
const billing = require("../lib/havkar-ads-billing.cjs");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_1UhYTLECWiUpELSPlu5DeT0t",
  STRIPE_ADS_PRICE_STANDARD: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_1UhYTMECWiUpELSPxrRtWExC",
  STRIPE_ADS_PRICE_PREMIUM: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_1UhYTMECWiUpELSPt1gMF1xi",
  STRIPE_ADS_PRICE_GLOBAL: "price_1UhYTNECWiUpELSPCqKZhx9T",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates",
  HAVKAR_ADS_SALES_ENABLED: "false",
  HAVKAR_ADS_CHECKOUT_ENABLED: "false",
  HAVKAR_ADS_BILLING_ENABLED: "false",
  HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
  HAVKAR_ADS_AUTOMATIC_TAX: "false"
};

test("HAS-59 preserves 6 Owner tariffs and BASIC ≤€4.99", () => {
  const payable = billing.OWNER_FINAL_PACKAGES.filter((p) => !p.contractual_only);
  assert.equal(payable.length, 6);
  const basic = live.basicPackage();
  assert.equal(basic.id, "basic");
  assert.equal(basic.cents, 499);
  assert.ok(basic.cents <= live.MAX_CENTS);
});

test("live verify readiness requires live secret + public checkout OFF", () => {
  const ready = live.liveVerifyReadiness(PRICE_ENV);
  assert.equal(ready.ok, true);
  assert.equal(ready.gates.armed, false);
  assert.equal(ready.gates.sales_enabled, false);
  assert.equal(ready.gates.checkout_enabled, false);
  assert.equal(ready.constraints.public_checkout_off, true);
  assert.equal(ready.constraints.auto_renew, false);
  assert.equal(ready.charge_created, false);

  const publicOn = live.liveVerifyReadiness({
    ...PRICE_ENV,
    HAVKAR_ADS_SALES_ENABLED: "true",
    HAVKAR_ADS_CHECKOUT_ENABLED: "true"
  });
  assert.equal(publicOn.ok, false);
  assert.ok(
    publicOn.blockers.includes("public_ads_checkout_must_stay_off_during_live_verify")
  );

  const testKey = live.liveVerifyReadiness({
    ...PRICE_ENV,
    STRIPE_SECRET_KEY: "sk_test_dummy"
  });
  assert.equal(testKey.ok, false);
  assert.ok(testKey.blockers.includes("stripe_secret_not_live_mode"));
});

test("buildLiveVerifyCheckoutSessionParams is Italy B2C BASIC only", () => {
  const built = live.buildLiveVerifyCheckoutSessionParams({
    env: PRICE_ENV,
    origin: "https://havkar.online",
    userId: "9b34b0bb-271a-49ee-aeb7-a9d28be06a06",
    customerEmail: "owner-personal-fixture@havkar.test",
    adId: 1001,
    paymentIntentId: 42
  });
  assert.equal(built.ok, true);
  assert.equal(built.params.mode, "payment");
  assert.equal(built.params.metadata.havkar_flow, "ads_package");
  assert.equal(built.params.metadata.ads_live_verify, "true");
  assert.equal(built.params.metadata.customer_country, "IT");
  assert.equal(built.params.metadata.customer_type, "b2c");
  assert.equal(built.params.metadata.auto_renew, "false");
  assert.equal(built.params.metadata.package_id, "basic");
  assert.equal(built.charge_created, false);
  assert.equal(built.security.public_checkout_off, true);
  assert.ok(!("automatic_tax" in built.params));
});

test("webhook billing gate allows live_verify when BILLING OFF", () => {
  const event = {
    livemode: true,
    type: "checkout.session.completed",
    data: {
      object: {
        metadata: {
          havkar_flow: "ads_package",
          ads_live_verify: "true"
        }
      }
    }
  };
  const allowed = live.adsBillingAllowedForEvent(
    { HAVKAR_ADS_BILLING_ENABLED: "false" },
    event
  );
  assert.equal(allowed.ok, true);
  assert.equal(allowed.reason, "owner_live_verify_oneshot");

  const blocked = live.adsBillingAllowedForEvent(
    { HAVKAR_ADS_BILLING_ENABLED: "false" },
    {
      livemode: true,
      type: "checkout.session.completed",
      data: { object: { metadata: { havkar_flow: "ads_package" } } }
    }
  );
  assert.equal(blocked.ok, false);
});

test("stripe_live_key uses real-payments mode (rk_live_ counts)", () => {
  const gates = billing.readGates({
    ...PRICE_ENV,
    STRIPE_SECRET_KEY: "rk_live_dummy_restricted"
  });
  assert.equal(gates.stripe_live_key, true);
  assert.equal(gates.stripe_mode, "live");
});

test("API + HTML + webhook wire HAS-59 live verify", () => {
  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  const webhook = fs.readFileSync(path.join(root, "api/stripe-webhook.js"), "utf8");
  const route = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );
  const html = fs.readFileSync(
    path.join(root, "owner-ads-live-verify.html"),
    "utf8"
  );
  const migration = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261130220000_ads_live_verify_oneshot.sql"
    ),
    "utf8"
  );
  const authSep = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261201080000_ads_live_verify_owner_auth_sep.sql"
    ),
    "utf8"
  );
  const liveSrc = fs.readFileSync(
    path.join(root, "lib/havkar-ads-live-payment-verify.cjs"),
    "utf8"
  );
  assert.match(api, /ads_live_payment_verify_prepare/);
  assert.match(api, /ads_live_payment_verify_refund/);
  assert.match(api, /ads_has59_refund_once/);
  assert.match(api, /OWNER_AUTHORIZED_HAS59_REFUND_PI_3UhmkFECWiUpELSP0WgC9OGf/);
  assert.match(api, /pi_3UhmkFECWiUpELSP0WgC9OGf/);
  assert.match(api, /interactive_card_entry_required/);
  assert.match(api, /purpose:\s*liveVerify\.PURPOSE/);
  assert.match(api, /cardPaymentsAllowed/);
  assert.match(api, /\.eq\("purpose",\s*liveVerify\.PURPOSE\)/);
  assert.match(api, /isPrimaryHavkarOwner/);
  assert.match(api, /authenticateUser/);
  assert.match(api, /owner_required/);
  assert.match(webhook, /adsBillingAllowedForEvent/);
  assert.match(route, /ads_live_payment_verify_status/);
  assert.match(html, /ADS_LIVE_VERIFY_ITALY_BASIC_ONCE/);
  assert.match(html, /ADS_LIVE_VERIFY_FULL_REFUND_ONCE/);
  assert.match(html, /publishableKey\s*\|\|\s*\w*\.?anonKey/);
  assert.match(html, /login\.html\?next=/);
  assert.match(html, /LOGIN_NEXT\s*=\s*"\/owner-ads-live-verify\.html"/);
  assert.doesNotMatch(html, /if\s*\(\s*!c\.url\s*\|\|\s*!c\.anonKey\s*\)/);
  assert.doesNotMatch(html, /sk_live_|sk_test_|whsec_/);
  assert.match(migration, /ad_package_payments_live_verify_oneshot_uidx/);
  assert.match(migration, /has59_italy_basic_live_verify/);
  assert.match(authSep, /IF is_client THEN/);
  assert.match(authSep, /caller_is_approved_advertiser/);
  assert.match(authSep, /REVOKE ALL ON FUNCTION havkar_private\.caller_is_approved_advertiser/);
  assert.doesNotMatch(
    authSep,
    /GRANT EXECUTE ON FUNCTION havkar_private\.caller_is_approved_advertiser\(\)\s+TO[^;]*service_role/
  );
  assert.doesNotMatch(
    authSep,
    /GRANT EXECUTE ON FUNCTION havkar_private\.caller_is_approved_advertiser\(\)\s+TO[^;]*anon/
  );
  assert.match(liveSrc, /status:\s*"pending_review"/);
  assert.doesNotMatch(liveSrc, /status:\s*"pending"/);
});

test("prepare/refund refuse without Owner auth wiring", () => {
  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  const prepareBlock = api.slice(
    api.indexOf("ads_live_payment_verify_prepare"),
    api.indexOf("/* prepare */")
  );
  assert.match(prepareBlock, /Authentication required/);
  assert.match(prepareBlock, /owner_required/);
  assert.match(prepareBlock, /isPrimaryHavkarOwner/);
});

test("Stripe hosted checkout URL helper never accepts HAVKAR return URLs", () => {
  assert.equal(
    live.isStripeHostedCheckoutUrl(
      "https://checkout.stripe.com/c/pay/cs_live_example"
    ),
    true
  );
  assert.equal(
    live.isStripeHostedCheckoutUrl(
      "https://havkar.online/owner-ads-live-verify.html?status=success&session_id=cs_live_x"
    ),
    false
  );
  assert.equal(
    live.isStripeHostedCheckoutUrl(
      "https://havkar.online/owner-ads-live-verify.html?status=cancelled"
    ),
    false
  );
  assert.equal(live.isStripeHostedCheckoutUrl("https://checkout.stripe.com/"), false);
  assert.equal(live.isStripeHostedCheckoutUrl("#"), false);
  assert.equal(live.isCheckoutSessionId("cs_live_aglxianSzl11Btw4kJbvfm9tVsYOyLn1XMzVWhFJRbVhMogsklFr1TMK7F"), true);
  assert.equal(live.isCheckoutSessionId("pi_live_x"), false);
});

test("resolveExistingLiveVerifyCheckout reuses open session.url and replaces expired", async () => {
  const openSession = {
    id: "cs_live_open123456789012345678901234567890",
    status: "open",
    payment_status: "unpaid",
    livemode: true,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    url: "https://checkout.stripe.com/c/pay/cs_live_open123456789012345678901234567890",
    success_url:
      "https://havkar.online/owner-ads-live-verify.html?status=success&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: "https://havkar.online/owner-ads-live-verify.html?status=cancelled",
    metadata: {
      ads_live_verify: "true",
      purpose: live.PURPOSE,
      havkar_flow: "ads_package"
    }
  };
  const expiredSession = {
    ...openSession,
    id: "cs_live_exp1234567890123456789012345678901",
    status: "expired",
    expires_at: Math.floor(Date.now() / 1000) - 10,
    url: null
  };

  const cancelled = [];
  const admin = {
    from() {
      return {
        update() {
          return {
            eq() {
              return {
                in(_col, _vals) {
                  cancelled.push("cancelled");
                  return Promise.resolve({ error: null });
                }
              };
            }
          };
        }
      };
    }
  };

  const stripeReuse = {
    checkout: {
      sessions: {
        retrieve: async () => openSession,
        expire: async () => {
          throw new Error("should_not_expire_open_reusable");
        }
      }
    }
  };
  const reused = await live.resolveExistingLiveVerifyCheckout({
    stripe: stripeReuse,
    admin,
    paymentId: 1,
    stripeSessionId: openSession.id
  });
  assert.equal(reused.action, "reuse");
  assert.equal(reused.checkout_url, openSession.url);
  assert.equal(live.isStripeHostedCheckoutUrl(reused.checkout_url), true);
  assert.notEqual(reused.checkout_url, openSession.success_url);
  assert.notEqual(reused.checkout_url, openSession.cancel_url);

  const stripeExpire = {
    checkout: {
      sessions: {
        retrieve: async () => expiredSession,
        expire: async () => ({ id: expiredSession.id, status: "expired" })
      }
    }
  };
  const replaced = await live.resolveExistingLiveVerifyCheckout({
    stripe: stripeExpire,
    admin,
    paymentId: 2,
    stripeSessionId: expiredSession.id
  });
  assert.equal(replaced.action, "replace");
  assert.ok(cancelled.includes("cancelled"));
});

test("API prepare rehydrates open session and HTML guards Stripe-only pay link", () => {
  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  const html = fs.readFileSync(
    path.join(root, "owner-ads-live-verify.html"),
    "utf8"
  );
  assert.match(api, /resolveExistingLiveVerifyCheckout/);
  assert.match(api, /reused_existing_session:\s*true/);
  assert.match(api, /isStripeHostedCheckoutUrl/);
  assert.match(api, /stripe_checkout_url_invalid/);
  assert.match(html, /isStripeHostedCheckoutUrl/);
  assert.match(html, /checkout\.stripe\.com/);
  assert.match(html, /payBox/);
  assert.match(html, /max-width:\s*1100px/);
  assert.doesNotMatch(html, /id="pay"[^>]*href="#"/);
  assert.match(html, /about:blank/);
});
