import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const billing = require("../lib/havkar-ads-billing.cjs");
const platform = require("../lib/havkar-ads-platform.cjs");
const modulePayments = require("../lib/havkar-module-payments.cjs");
const i18n = require("../havkar-ads-i18n.js");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_ads_basic_mock",
  STRIPE_ADS_PRICE_STANDARD: "price_ads_standard_mock",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_ads_professional_mock",
  STRIPE_ADS_PRICE_PREMIUM: "price_ads_premium_mock",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_ads_multi_mock",
  STRIPE_ADS_PRICE_GLOBAL: "price_ads_global_mock",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates"
};

test("Owner FINAL packages match mandated EUR tariffs and durations", () => {
  const byId = Object.fromEntries(
    billing.OWNER_FINAL_PACKAGES.map((p) => [p.id, p])
  );
  assert.equal(byId.basic.duration_days, 7);
  assert.equal(byId.basic.cents, 499);
  assert.equal(byId.standard.duration_days, 30);
  assert.equal(byId.standard.cents, 1499);
  assert.equal(byId.professional.cents, 2999);
  assert.equal(byId.premium.cents, 4999);
  assert.equal(byId.multi_country.cents, 9999);
  assert.equal(byId.global.cents, 19999);
  assert.equal(byId.enterprise.contractual_only, true);
  assert.equal(byId.enterprise.env_price, null);

  const payable = billing.OWNER_FINAL_PACKAGES.filter((p) => !p.contractual_only);
  assert.equal(payable.length, 6);
  for (const pkg of payable) {
    assert.ok(pkg.lookup_key.startsWith("havkar_ads_"));
    assert.ok(Array.isArray(pkg.features_en) && pkg.features_en.length >= 3);
    assert.match(pkg.features_en.join(" "), /No automatic renewal|exact/i);
  }
});

test("checkout stays OFF without Owner arm flags; auto-renew blocked", () => {
  const off = billing.readGates({});
  assert.equal(off.armed, false);
  assert.equal(off.auto_renew_enabled, false);
  assert.equal(off.automatic_tax_enabled, false);
  assert.equal(off.price_ids_configured_count, 0);

  const built = billing.buildCheckoutSessionParams({
    env: { ...PRICE_ENV },
    origin: "https://havkar.online",
    userId: "u1",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 9
  });
  assert.equal(built.ok, false);
  assert.equal(built.error, "ADS_CHECKOUT_OFF");
  assert.equal(built.charge_created, false);

  const billingMissing = billing.buildCheckoutSessionParams({
    env: {
      ...PRICE_ENV,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "false"
    },
    origin: "https://havkar.online",
    userId: "u1",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 9
  });
  assert.equal(billingMissing.ok, false);
  assert.equal(billingMissing.error, "ADS_CHECKOUT_OFF");

  const renewBlocked = billing.buildCheckoutSessionParams({
    env: {
      ...PRICE_ENV,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "true",
      HAVKAR_ADS_AUTO_RENEW_ENABLED: "true"
    },
    origin: "https://havkar.online",
    userId: "u1",
    packageId: "standard",
    adId: 1,
    paymentIntentId: 9,
    explicitRenewConsent: true
  });
  assert.equal(renewBlocked.ok, false);
  assert.equal(renewBlocked.error, "auto_renew_blocked");

  const enterprise = billing.buildCheckoutSessionParams({
    env: {
      ...PRICE_ENV,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "true"
    },
    origin: "https://havkar.online",
    userId: "u1",
    packageId: "enterprise",
    adId: 1,
    paymentIntentId: 9
  });
  assert.equal(enterprise.ok, false);
  assert.equal(enterprise.error, "enterprise_contractual_only");
});

test("armed EUR path builds one-time Checkout params with idempotency and tax OFF", () => {
  const env = {
    ...PRICE_ENV,
    HAVKAR_ADS_SALES_ENABLED: "true",
    HAVKAR_ADS_CHECKOUT_ENABLED: "true",
    HAVKAR_ADS_BILLING_ENABLED: "true",
    HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
    HAVKAR_ADS_AUTOMATIC_TAX: "false"
  };
  const gates = billing.readGates(env);
  assert.equal(gates.armed, true);
  assert.equal(gates.all_price_ids_present, true);
  assert.equal(gates.italy_tax_uncertain_keep_off, true);

  const built = billing.buildCheckoutSessionParams({
    env,
    origin: "https://havkar.online",
    userId: "user-1",
    customerEmail: "a@example.com",
    packageId: "premium",
    adId: 42,
    paymentIntentId: 77,
    customerCountry: "IT",
    customerType: "b2c"
  });
  assert.equal(built.ok, true);
  assert.equal(built.params.mode, "payment");
  assert.equal(built.params.line_items[0].price, "price_ads_premium_mock");
  assert.equal(built.params.metadata.havkar_flow, "ads_package");
  assert.equal(built.params.metadata.auto_renew, "false");
  assert.equal(built.params.metadata.duration_days, "30");
  assert.equal(built.params.metadata.customer_country, "IT");
  assert.equal(built.params.metadata.customer_type, "b2c");
  assert.equal(built.params.billing_address_collection, "required");
  assert.equal(built.params.automatic_tax, undefined);
  assert.ok(built.idempotencyKey.includes("ads_pkg_77_premium_42"));

  const matrix = platform.buildPaymentCapabilityMatrix(env);
  assert.equal(matrix.proven_payable_currency_count, 1);
  assert.deepEqual(matrix.proven_payable_currency_codes, ["eur"]);
  assert.equal(matrix.payable_xlm, false);
  assert.equal(matrix.tariff_checkout.checkout_allowed_now, true);
  assert.equal(matrix.tax_honesty.automatic_tax_enabled, false);
  assert.equal(matrix.tax_honesty.b2b_vat_id_collection, true);

  const methods = modulePayments.adsPaymentMethods(env);
  assert.equal(methods.proven_payable_currency_count, 1);
  assert.equal(methods.methods[0].charge_allowed_now, true);
  assert.equal(methods.methods[1].charge_allowed_now, false);
});

test("webhook helpers recognize ads_package and ignore double paid", async () => {
  assert.equal(
    billing.isAdsPackageEvent({
      type: "checkout.session.completed",
      data: { object: { metadata: { havkar_flow: "ads_package" } } }
    }),
    true
  );
  assert.equal(
    billing.isAdsPackageEvent({
      type: "checkout.session.completed",
      data: { object: { metadata: { havkar_flow: "ad_boost" } } }
    }),
    false
  );

  const updates = [];
  const supabase = {
    from(table) {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => ({
                  data: {
                    id: 1,
                    status: "paid",
                    ad_id: 9,
                    duration_days: 30,
                    user_id: "u"
                  }
                })
              };
            }
          };
        },
        update(payload) {
          updates.push({ table, payload });
          return {
            eq() {
              return { neq: async () => ({}) };
            }
          };
        },
        insert() {
          return Promise.resolve({});
        }
      };
    }
  };
  const dup = await billing.applyVerifiedAdsPackageCheckout({
    supabase,
    session: {
      id: "cs_test",
      payment_status: "paid",
      metadata: { ads_payment_intent_id: "1", ad_id: "9", duration_days: "30" }
    },
    event: { livemode: true }
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.charge_applied, false);
});

test("Ads i18n covers FA keys and 21-lang packs without EN stray on FA", () => {
  const langs = i18n.LANGS || Object.keys(i18n.STRINGS);
  assert.ok(langs.includes("fa"));
  assert.ok(langs.includes("it"));
  assert.ok(langs.length >= 21);
  assert.equal(i18n.STRINGS.fa.clear_all, "پاک کردن همه");
  assert.equal(i18n.STRINGS.fa.no_ads_found, "هیچ تبلیغی پیدا نشد");
  assert.match(i18n.STRINGS.fa.pkg_basic, /پایه|Basic/i);
  assert.doesNotMatch(i18n.STRINGS.fa.clear_all, /^Clear all$/);
  assert.doesNotMatch(i18n.STRINGS.fa.checkout_off, /^Checkout/);
  assert.match(i18n.STRINGS.fa.no_auto_renew, /تمدید|خودکار/);
});

test("repo wiring preserves Home 12 and Ads billing files", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const tiles = index.match(/class="menu-item"/g) || [];
  assert.equal(tiles.length, 12);

  const migration = fs.readFileSync(
    path.join(root, "supabase/migrations/20261130190000_ads_owner_final_pricing.sql"),
    "utf8"
  );
  assert.match(migration, /ads-v2-owner-final/);
  assert.match(migration, /ad_package_payments/);
  assert.match(migration, /checkout_enabled = false/);
  assert.match(migration, /auto_renew boolean NOT NULL DEFAULT false/);
  assert.match(migration, /financial_phase = CASE[\s\S]*'tariff'/);
  assert.doesNotMatch(migration, /DELETE FROM public\.ads/i);

  const checkout = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );
  assert.match(checkout, /isAdsBillingRequest/);
  assert.match(checkout, /ads_package_checkout/);
  assert.match(checkout, /ads-billing-api\.cjs/);

  const webhook = fs.readFileSync(path.join(root, "api/stripe-webhook.js"), "utf8");
  assert.match(webhook, /isAdsPackageEvent/);
  /* HAS-59: billing gate via adsBillingAllowedForEvent (public BILLING or live_verify). */
  assert.match(webhook, /adsBillingAllowedForEvent|HAVKAR_ADS_BILLING_ENABLED/);
  assert.match(webhook, /ads_package/);

  const adsHtml = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  assert.match(adsHtml, /ads_package_catalog|ads_billing_status/);
  assert.match(adsHtml, /havkar-ads-i18n\.js/);
});
