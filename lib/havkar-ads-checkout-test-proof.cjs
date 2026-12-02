"use strict";

/**
 * HAS-58 Ads Checkout / webhook proofs — TEST MODE ONLY (sk_test_).
 * Proves signature gate pattern, idempotent paid→publish, refund→unpublish, failure.
 * Never creates live charges. Never arms Production Checkout flags.
 */

const crypto = require("crypto");
const {
  isAdsPackageEvent,
  applyVerifiedAdsPackageCheckout,
  applyVerifiedAdsPackageBillingEvent,
  buildCheckoutSessionParams
} = require("./havkar-ads-billing.cjs");

const CONFIRM_PHRASE = "ads_checkout_test_proof_sk_test_only";

function assertTestSecret(env) {
  const key = String((env && env.STRIPE_SECRET_KEY) || "").trim();
  if (!key) {
    return { ok: false, error: "stripe_secret_missing" };
  }
  if (!key.startsWith("sk_test_")) {
    return {
      ok: false,
      error: "live_secret_refused",
      detail:
        "Ads Checkout test-proof refuses non-test secrets. Use sk_test_ only — no live money."
    };
  }
  return { ok: true, mode: "sk_test" };
}

/** Mimic Stripe webhook signature construction (HMAC-SHA256 of `${t}.${payload}`). */
function signTestWebhookPayload(payload, secret, timestamp) {
  const t = String(timestamp || Math.floor(Date.now() / 1000));
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const signed = crypto
    .createHmac("sha256", String(secret || "whsec_test_ads_havkar"))
    .update(t + "." + body, "utf8")
    .digest("hex");
  return {
    header: "t=" + t + ",v1=" + signed,
    payload: body,
    verified_locally: true
  };
}

function verifyTestWebhookSignature(rawBody, header, secret) {
  const parts = String(header || "")
    .split(",")
    .map((p) => p.trim());
  const tPart = parts.find((p) => p.startsWith("t="));
  const v1Part = parts.find((p) => p.startsWith("v1="));
  if (!tPart || !v1Part) {
    return { ok: false, error: "signature_header_malformed" };
  }
  const t = tPart.slice(2);
  const expected = crypto
    .createHmac("sha256", String(secret || ""))
    .update(t + "." + rawBody, "utf8")
    .digest("hex");
  const given = v1Part.slice(3);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "signature_mismatch" };
  }
  return { ok: true, timestamp: Number(t) || null };
}

function makeMemorySupabase(seedIntent) {
  const state = {
    payments: {
      [seedIntent.id]: { ...seedIntent }
    },
    ads: {
      [seedIntent.ad_id]: {
        id: seedIntent.ad_id,
        status: "pending",
        financial_phase: "pay",
        listing_surface: "advertising"
      }
    },
    audits: []
  };
  return {
    state,
    from(table) {
      const self = {
        select() {
          return {
            eq(col, val) {
              return {
                maybeSingle: async () => {
                  if (table === "ad_package_payments") {
                    if (col === "id") {
                      return { data: state.payments[val] || null };
                    }
                    const row = Object.values(state.payments).find(
                      (r) => String(r[col]) === String(val)
                    );
                    return { data: row || null };
                  }
                  return { data: null };
                },
                in() {
                  return {
                    order() {
                      return {
                        limit: async () => ({ data: [] })
                      };
                    }
                  };
                },
                neq: async () => ({})
              };
            }
          };
        },
        update(payload) {
          return {
            eq(col, val) {
              const chain = {
                neq: async () => {
                  const row = state.payments[val];
                  if (row && table === "ad_package_payments") {
                    Object.assign(row, payload);
                  }
                  return {};
                },
                in: async (_c, statuses) => {
                  const row = state.payments[val];
                  if (
                    row &&
                    table === "ad_package_payments" &&
                    statuses.includes(String(row.status))
                  ) {
                    Object.assign(row, payload);
                  }
                  return {};
                },
                then: undefined
              };
              // Direct await path for ads update / payment update without neq
              const run = async () => {
                if (table === "ad_package_payments") {
                  const row =
                    col === "id"
                      ? state.payments[val]
                      : Object.values(state.payments).find(
                          (r) => String(r[col]) === String(val)
                        );
                  if (row) Object.assign(row, payload);
                }
                if (table === "ads" && state.ads[val]) {
                  Object.assign(state.ads[val], payload);
                }
                return {};
              };
              chain.eq = () => chain;
              // Support `.eq().eq()` for ads listing_surface filter
              const eq2 = (col2, val2) => {
                void col2;
                void val2;
                return {
                  then: (resolve, reject) => run().then(resolve, reject)
                };
              };
              return {
                neq: chain.neq,
                in: chain.in,
                eq: eq2,
                then: (resolve, reject) => run().then(resolve, reject)
              };
            }
          };
        },
        insert(payload) {
          if (table === "ad_audit_events") {
            state.audits.push(payload);
          }
          return Promise.resolve({});
        }
      };
      return self;
    }
  };
}

/**
 * Run in-process sk_test proofs for Ads package lifecycle helpers.
 * Does not call Stripe network APIs. Does not set Production arm flags.
 */
async function runAdsCheckoutTestProofs({ env, confirm } = {}) {
  const e = env || process.env || {};
  if (String(confirm || "") !== CONFIRM_PHRASE) {
    return {
      ok: false,
      status: 403,
      error: "confirm_phrase_required",
      charge_created: false,
      live_arming: false
    };
  }
  const secretGate = assertTestSecret(e);
  if (!secretGate.ok) {
    return {
      ok: false,
      status: 403,
      ...secretGate,
      charge_created: false,
      live_arming: false
    };
  }

  const proofs = [];
  const whsec = "whsec_test_ads_havkar_has58";
  const eventBody = {
    id: "evt_test_ads_has58",
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    data: {
      object: {
        id: "cs_test_ads_has58",
        object: "checkout.session",
        payment_status: "paid",
        payment_intent: "pi_test_ads_has58",
        metadata: {
          havkar_flow: "ads_package",
          ads_payment_intent_id: "101",
          ad_id: "55",
          duration_days: "7",
          package_id: "basic"
        }
      }
    }
  };
  const signed = signTestWebhookPayload(eventBody, whsec);
  const sig = verifyTestWebhookSignature(signed.payload, signed.header, whsec);
  proofs.push({
    id: "webhook_signature_hmac",
    passed: Boolean(sig.ok),
    detail: sig.ok
      ? "Local HMAC signature verify matched Stripe-style t.v1 header."
      : String(sig.error || "fail")
  });
  const bad = verifyTestWebhookSignature(signed.payload, signed.header, "whsec_wrong");
  proofs.push({
    id: "webhook_signature_rejects_bad_secret",
    passed: !bad.ok,
    detail: "Mismatched webhook secret is rejected."
  });

  proofs.push({
    id: "is_ads_package_event",
    passed: isAdsPackageEvent(eventBody) === true,
    detail: "havkar_flow=ads_package recognized."
  });

  // Checkout Session param builder with test gates + customer tax inputs
  const built = buildCheckoutSessionParams({
    env: {
      ...e,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "true",
      HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
      HAVKAR_ADS_AUTOMATIC_TAX: "false",
      STRIPE_ADS_PRICE_BASIC:
        e.STRIPE_ADS_PRICE_BASIC || "price_test_ads_basic"
    },
    origin: "https://havkar.online",
    userId: "user_test",
    customerEmail: "ads-test@example.com",
    packageId: "basic",
    adId: 55,
    paymentIntentId: 101,
    customerCountry: "IT",
    customerType: "b2c",
    vatId: null
  });
  proofs.push({
    id: "checkout_session_params_it_b2c",
    passed:
      built.ok === true &&
      built.params &&
      built.params.mode === "payment" &&
      built.params.metadata.havkar_flow === "ads_package" &&
      built.params.metadata.customer_country === "IT" &&
      built.params.metadata.customer_type === "b2c" &&
      built.params.automatic_tax === undefined &&
      Boolean(built.idempotencyKey),
    detail: built.ok
      ? "IT B2C Session params + idempotency; automatic_tax omitted."
      : String(built.error || "build_failed")
  });

  const euB2b = buildCheckoutSessionParams({
    env: {
      ...e,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "true",
      HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
      HAVKAR_ADS_AUTOMATIC_TAX: "false",
      STRIPE_ADS_PRICE_BASIC:
        e.STRIPE_ADS_PRICE_BASIC || "price_test_ads_basic"
    },
    origin: "https://havkar.online",
    userId: "user_test",
    packageId: "basic",
    adId: 55,
    paymentIntentId: 102,
    customerCountry: "DE",
    customerType: "b2b",
    vatId: "DE123456789",
    companyName: "Example GmbH"
  });
  proofs.push({
    id: "checkout_session_params_eu_b2b_vat",
    passed:
      euB2b.ok === true &&
      euB2b.params &&
      euB2b.params.tax_id_collection &&
      euB2b.params.tax_id_collection.enabled === true &&
      euB2b.params.billing_address_collection === "required" &&
      euB2b.params.customer_creation === "always" &&
      euB2b.params.invoice_creation &&
      euB2b.params.invoice_creation.enabled === true &&
      euB2b.security &&
      euB2b.security.italian_sdi_claimed === false,
    detail: euB2b.ok
      ? "EU B2B enables tax_id_collection + invoice_creation + required billing address (no SdI claim)."
      : String(euB2b.error || "build_failed")
  });

  const euB2cThreshold = buildCheckoutSessionParams({
    env: {
      ...e,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "true",
      STRIPE_ADS_PRICE_BASIC:
        e.STRIPE_ADS_PRICE_BASIC || "price_test_ads_basic"
    },
    origin: "https://havkar.online",
    userId: "user_test",
    packageId: "basic",
    adId: 55,
    paymentIntentId: 103,
    customerCountry: "DE",
    customerType: "b2c"
  });
  proofs.push({
    id: "eu_b2c_threshold_origin_allowed",
    passed: euB2cThreshold.ok === true,
    detail:
      "HAS-73: EU B2C digital Ads allowed under art. 59c €10k origin threshold (Stripe Tax OFF)."
  });
  const gbB2cOff = buildCheckoutSessionParams({
    env: {
      ...e,
      HAVKAR_ADS_SALES_ENABLED: "true",
      HAVKAR_ADS_CHECKOUT_ENABLED: "true",
      HAVKAR_ADS_BILLING_ENABLED: "true",
      STRIPE_ADS_PRICE_BASIC:
        e.STRIPE_ADS_PRICE_BASIC || "price_test_ads_basic"
    },
    origin: "https://havkar.online",
    userId: "user_test",
    packageId: "basic",
    adId: 55,
    paymentIntentId: 104,
    customerCountry: "GB",
    customerType: "b2c"
  });
  proofs.push({
    id: "gb_b2c_stays_off",
    passed: gbB2cOff.ok === false && gbB2cOff.error === "ADS_PATH_NOT_SELLABLE",
    detail: "HAS-73: GB B2C remains OFF — UK digital VAT registration missing."
  });

  // Paid → publish (idempotent)
  const sb = makeMemorySupabase({
    id: 101,
    status: "checkout_open",
    ad_id: 55,
    duration_days: 7,
    user_id: "user_test"
  });
  // Attach declared IT B2C + matching Stripe customer_details for publish path.
  eventBody.data.object.metadata.customer_country = "IT";
  eventBody.data.object.metadata.customer_type = "b2c";
  eventBody.data.object.customer_details = {
    address: { country: "IT" },
    tax_ids: []
  };
  const paid = await applyVerifiedAdsPackageCheckout({
    supabase: sb,
    session: eventBody.data.object,
    event: eventBody
  });
  proofs.push({
    id: "paid_publish",
    passed:
      paid.ok === true &&
      paid.charge_applied === true &&
      paid.published === true &&
      String(sb.state.ads[55].financial_phase) === "publish" &&
      String(sb.state.payments[101].status) === "paid",
    detail: "checkout.session.completed → intent paid + ad publish."
  });
  const dup = await applyVerifiedAdsPackageCheckout({
    supabase: sb,
    session: eventBody.data.object,
    event: eventBody
  });
  proofs.push({
    id: "paid_idempotent",
    passed: dup.duplicate === true && dup.charge_applied === false,
    detail: "Second paid event is idempotent (no double publish charge)."
  });

  const mismatchSession = {
    id: "cs_test_mismatch",
    payment_status: "paid",
    payment_intent: "pi_test_mismatch",
    metadata: {
      havkar_flow: "ads_package",
      ads_payment_intent_id: "101",
      ad_id: "55",
      duration_days: "7",
      package_id: "basic",
      customer_country: "IT",
      customer_type: "b2c"
    },
    customer_details: { address: { country: "DE" }, tax_ids: [] }
  };
  const mismatch = await applyVerifiedAdsPackageCheckout({
    supabase: sb,
    session: mismatchSession,
    event: { livemode: false }
  });
  proofs.push({
    id: "webhook_country_mismatch_refused",
    passed:
      mismatch.ok === false &&
      mismatch.error === "customer_country_mismatch" &&
      mismatch.charge_applied === false,
    detail: "Stripe billing country ≠ declared metadata → refuse publish."
  });

  const euB2cWebhook = await applyVerifiedAdsPackageCheckout({
    supabase: makeMemorySupabase({
      id: 401,
      status: "checkout_open",
      ad_id: 88,
      duration_days: 7,
      user_id: "user_test"
    }),
    session: {
      id: "cs_test_eu_b2c",
      payment_status: "paid",
      payment_intent: "pi_eu_b2c",
      metadata: {
        havkar_flow: "ads_package",
        ads_payment_intent_id: "401",
        ad_id: "88",
        duration_days: "7",
        package_id: "basic",
        customer_country: "DE",
        customer_type: "b2c"
      },
      customer_details: { address: { country: "DE" }, tax_ids: [] }
    },
    event: { livemode: false }
  });
  proofs.push({
    id: "webhook_eu_b2c_threshold_allowed",
    passed:
      euB2cWebhook.ok === true &&
      euB2cWebhook.charge_applied === true &&
      euB2cWebhook.published === true,
    detail: "HAS-73: EU B2C under threshold is sellable at webhook after paid Session."
  });
  const gbWebhook = await applyVerifiedAdsPackageCheckout({
    supabase: makeMemorySupabase({
      id: 402,
      status: "checkout_open",
      ad_id: 89,
      duration_days: 7,
      user_id: "user_test"
    }),
    session: {
      id: "cs_test_gb_b2c",
      payment_status: "paid",
      payment_intent: "pi_gb_b2c",
      metadata: {
        havkar_flow: "ads_package",
        ads_payment_intent_id: "402",
        ad_id: "89",
        duration_days: "7",
        package_id: "basic",
        customer_country: "GB",
        customer_type: "b2c"
      },
      customer_details: { address: { country: "GB" }, tax_ids: [] }
    },
    event: { livemode: false }
  });
  proofs.push({
    id: "webhook_gb_b2c_refused",
    passed:
      gbWebhook.ok === false &&
      gbWebhook.error === "ADS_PATH_NOT_SELLABLE_AT_WEBHOOK" &&
      gbWebhook.charge_applied === false,
    detail: "HAS-73: GB B2C remains unsellable at webhook (UK digital VAT registration missing)."
  });

  // Failure
  const sbFail = makeMemorySupabase({
    id: 201,
    status: "checkout_open",
    ad_id: 66,
    duration_days: 7,
    user_id: "user_test"
  });
  const failEvt = {
    type: "payment_intent.payment_failed",
    livemode: false,
    data: {
      object: {
        id: "pi_test_fail",
        metadata: {
          havkar_flow: "ads_package",
          ads_payment_intent_id: "201"
        }
      }
    }
  };
  const failed = await applyVerifiedAdsPackageBillingEvent({
    supabase: sbFail,
    event: failEvt
  });
  proofs.push({
    id: "payment_failed",
    passed:
      failed.failure_recorded === true &&
      String(sbFail.state.payments[201].status) === "failed",
    detail: "payment_intent.payment_failed marks intent failed."
  });

  // Refund → unpublish (resolve via PaymentIntent id)
  const sbRefund = makeMemorySupabase({
    id: 301,
    status: "paid",
    ad_id: 77,
    duration_days: 7,
    user_id: "user_test",
    stripe_payment_intent_id: "pi_test_refund_ads"
  });
  sbRefund.state.ads[77] = {
    id: 77,
    status: "active",
    financial_phase: "publish",
    listing_surface: "advertising"
  };
  const refundEvt = {
    type: "charge.refunded",
    livemode: false,
    data: {
      object: {
        id: "ch_test_refund",
        payment_intent: "pi_test_refund_ads",
        metadata: { havkar_flow: "ads_package" }
      }
    }
  };
  const refunded = await applyVerifiedAdsPackageBillingEvent({
    supabase: sbRefund,
    event: refundEvt
  });
  proofs.push({
    id: "refund_unpublish",
    passed:
      refunded.refund_recorded === true &&
      String(sbRefund.state.payments[301].status) === "refunded" &&
      String(sbRefund.state.ads[77].financial_phase) === "archived" &&
      String(sbRefund.state.ads[77].status) === "ended",
    detail: "charge.refunded resolves via PI → refunded + unpublish/archive."
  });

  const allPassed = proofs.every((p) => p.passed);
  return {
    ok: allPassed,
    action: "ads_checkout_test_proof",
    mode: "sk_test_only",
    charge_created: false,
    live_customer_charge: false,
    live_arming: false,
    production_checkout_remains_off: true,
    xlm_off: true,
    proofs,
    proven_ids: proofs.filter((p) => p.passed).map((p) => p.id),
    failed_ids: proofs.filter((p) => !p.passed).map((p) => p.id),
    note:
      "In-process sk_test proofs only. Does not hit Stripe network, does not set HAVKAR_ADS_* Production arm flags, and does not verify a live customer charge. Production requires Primary Owner auth."
  };
}

module.exports = {
  CONFIRM_PHRASE,
  assertTestSecret,
  signTestWebhookPayload,
  verifyTestWebhookSignature,
  runAdsCheckoutTestProofs
};
