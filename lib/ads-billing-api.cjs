"use strict";

/**
 * Ads Owner FINAL package HTTP actions.
 * Never charges when Owner gates are off. No card data on HAVKAR servers.
 */

const {
  adsBillingStatus,
  ownerPrerequisites,
  adsPackageCatalog,
  buildCheckoutSessionParams,
  registerStripeCatalog,
  packageById,
  TARIFF_VERSION_CODE
} = require("./havkar-ads-billing.cjs");
const {
  evaluateTariffCheckoutGate,
  buildPaymentCapabilityMatrix
} = require("./havkar-ads-platform.cjs");

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function isAdsBillingAction(action) {
  return (
    action === "ads_billing_status" ||
    action === "ads_package_catalog" ||
    action === "ads_package_owner_prerequisites" ||
    action === "ads_package_checkout" ||
    action === "ads_package_register_catalog" ||
    action === "ads_tariff_checkout_status" ||
    action === "ads_payment_capability" ||
    action === "ads_global_completion" ||
    action === "ads_sellability_matrix" ||
    action === "ads_payment_blockers_resolution" ||
    action === "ads_checkout_test_proof" ||
    action === "ads_evaluate_sellability"
  );
}

async function handleAdsBillingAction({
  action,
  req,
  res,
  body,
  env,
  authenticateUser,
  getStripe,
  getSupabaseAdmin,
  publicOrigin,
  isPrimaryHavkarOwner
}) {
  const e = env || process.env;

  if (action === "ads_billing_status") {
    return send(res, 200, adsBillingStatus(e));
  }

  if (action === "ads_package_catalog") {
    return send(res, 200, adsPackageCatalog(e));
  }

  if (action === "ads_global_completion") {
    const {
      adsGlobalCompletion
    } = require("./havkar-ads-global-completion.cjs");
    return send(res, 200, adsGlobalCompletion(e));
  }

  if (action === "ads_sellability_matrix") {
    const {
      buildSellabilityMatrix
    } = require("./havkar-ads-tax-sellability.cjs");
    return send(res, 200, buildSellabilityMatrix(e));
  }

  if (action === "ads_evaluate_sellability") {
    const {
      evaluateSellability
    } = require("./havkar-ads-tax-sellability.cjs");
    const result = evaluateSellability({
      country: body && (body.customer_country || body.country),
      customer_type: body && (body.customer_type || body.type),
      vat_id: body && (body.vat_id || body.vat || body.tax_id),
      env: e,
      liveGatesArmed: false
    });
    return send(res, result.ok ? 200 : 400, {
      action,
      charge_created: false,
      ...result
    });
  }

  if (action === "ads_payment_blockers_resolution") {
    const {
      adsPaymentBlockersResolution
    } = require("./havkar-ads-payment-blockers.cjs");
    return send(res, 200, adsPaymentBlockersResolution(e));
  }

  if (action === "ads_checkout_test_proof") {
    const {
      runAdsCheckoutTestProofs,
      CONFIRM_PHRASE
    } = require("./havkar-ads-checkout-test-proof.cjs");
    let preview = false;
    try {
      const { isPreviewRuntime } = require("./stripe-runtime.cjs");
      preview = Boolean(isPreviewRuntime(e));
    } catch (_previewErr) {
      preview = false;
    }
    /* Mirror Events Price-probe: Production requires Primary Owner; Preview may
       run with confirm phrase alone. Never accept body secret overrides on Production. */
    if (!preview) {
      if (typeof authenticateUser !== "function") {
        return send(res, 401, {
          ok: false,
          action,
          error: "Authentication required",
          charge_created: false,
          live_arming: false
        });
      }
      const auth = await authenticateUser(req);
      if (!auth.user) {
        return send(res, 401, {
          ok: false,
          action,
          error: auth.error || "Authentication required",
          charge_created: false,
          live_arming: false
        });
      }
      let isOwner = false;
      try {
        if (typeof isPrimaryHavkarOwner === "function") {
          isOwner = Boolean(await isPrimaryHavkarOwner(auth.user.id));
        }
      } catch (_ownerErr) {
        isOwner = false;
      }
      if (!isOwner) {
        return send(res, 403, {
          ok: false,
          action,
          error: "owner_required",
          charge_created: false,
          live_arming: false,
          note: "Primary Owner required for Ads checkout test-proof outside Preview."
        });
      }
    }
    if (String((body && body.confirm) || "") !== CONFIRM_PHRASE) {
      return send(res, 403, {
        ok: false,
        action,
        error: "confirm_phrase_required",
        charge_created: false,
        live_arming: false
      });
    }
    const proofEnv = { ...e };
    const overrideKey = String(
      (body && body.test_stripe_secret_key) || ""
    ).trim();
    if (overrideKey) {
      if (!preview) {
        return send(res, 403, {
          ok: false,
          action,
          error: "test_secret_override_forbidden_on_production",
          charge_created: false,
          live_arming: false
        });
      }
      if (!overrideKey.startsWith("sk_test_")) {
        return send(res, 403, {
          ok: false,
          action,
          error: "live_secret_refused",
          charge_created: false,
          live_arming: false
        });
      }
      proofEnv.STRIPE_SECRET_KEY = overrideKey;
    }
    const outcome = await runAdsCheckoutTestProofs({
      env: proofEnv,
      confirm: body && body.confirm
    });
    /* Do not echo confirm phrase on success responses. */
    if (outcome && outcome.confirm_phrase) delete outcome.confirm_phrase;
    return send(res, outcome.ok ? 200 : outcome.status || 403, outcome);
  }

  if (action === "ads_package_owner_prerequisites") {
    return send(res, 200, {
      ok: true,
      action,
      ...ownerPrerequisites(e),
      status_snapshot: adsBillingStatus(e)
    });
  }

  if (action === "ads_payment_capability") {
    return send(res, 200, buildPaymentCapabilityMatrix(e));
  }

  if (action === "ads_tariff_checkout_status") {
    const gates = adsBillingStatus(e).gates;
    const tariffVersion =
      (body && body.tariff_version) || {
        status: gates.all_price_ids_present ? "approved" : "draft",
        checkout_enabled: Boolean(gates.checkout_enabled && gates.sales_enabled)
      };
    const gate = evaluateTariffCheckoutGate(tariffVersion, e);
    return send(res, 200, {
      ...gate,
      tariff_version_code: TARIFF_VERSION_CODE,
      price_ids_configured_count: gates.price_ids_configured_count,
      armed: gates.armed,
      charge_created: false
    });
  }

  if (action === "ads_package_checkout") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, {
        ok: false,
        error: auth.error || "Authentication required",
        charge_created: false
      });
    }

    const packageId = String(
      (body && (body.package_id || body.package || body.sku)) || ""
    ).trim();
    const adId = Number(body && body.ad_id);
    const pkg = packageById(packageId);
    if (!pkg) {
      return send(res, 400, {
        ok: false,
        error: "unknown_package",
        charge_created: false
      });
    }
    if (pkg.contractual_only) {
      return send(res, 403, {
        ok: false,
        error: "enterprise_contractual_only",
        charge_created: false
      });
    }
    if (!Number.isSafeInteger(adId) || adId <= 0) {
      return send(res, 400, {
        ok: false,
        error: "valid_ad_id_required",
        charge_created: false
      });
    }

    let admin = null;
    try {
      admin = getSupabaseAdmin();
    } catch (_err) {
      return send(res, 503, {
        ok: false,
        error: "supabase_unavailable",
        charge_created: false
      });
    }

    const loaded = await admin
      .from("ads")
      .select("id,user_id,listing_surface,status,financial_phase")
      .eq("id", adId)
      .eq("listing_surface", "advertising")
      .maybeSingle();
    const ad = loaded && loaded.data;
    if (!ad || String(ad.user_id) !== String(auth.user.id)) {
      return send(res, 404, {
        ok: false,
        error: "advertisement_not_found",
        charge_created: false
      });
    }

    const phase = String(ad.financial_phase || "").toLowerCase();
    if (phase === "publish") {
      return send(res, 409, {
        ok: false,
        error: "already_published",
        charge_created: false
      });
    }
    if (!["tariff", "pay"].includes(phase)) {
      return send(res, 409, {
        ok: false,
        error: "ad_not_in_payable_phase",
        financial_phase: phase || null,
        charge_created: false,
        note: "Owner content approve must move the ad to tariff before payment."
      });
    }

    // Double-charge / parallel-session guard: refuse paid OR open intents.
    const prior = await admin
      .from("ad_package_payments")
      .select("id,status,stripe_session_id")
      .eq("ad_id", adId)
      .eq("package_id", pkg.id)
      .in("status", ["paid", "created", "checkout_open"])
      .order("id", { ascending: false })
      .limit(5);
    const priorRows = (prior && prior.data) || [];
    if (priorRows.some((r) => String(r.status) === "paid")) {
      return send(res, 409, {
        ok: false,
        error: "already_paid_package",
        charge_created: false,
        note: "No double charge — package already paid for this advertisement."
      });
    }
    const openIntent = priorRows.find((r) =>
      ["created", "checkout_open"].includes(String(r.status))
    );
    if (openIntent) {
      return send(res, 409, {
        ok: false,
        error: "checkout_already_open",
        charge_created: false,
        payment_intent_id: openIntent.id,
        stripe_session_id: openIntent.stripe_session_id || null,
        note: "An open Checkout intent already exists for this ad+package — refuse parallel Sessions."
      });
    }

    const customerCountry = String(
      (body && (body.customer_country || body.country)) || ""
    ).trim();
    const customerType = String(
      (body && (body.customer_type || body.type)) || ""
    ).trim();
    const vatId = String(
      (body && (body.vat_id || body.vat || body.tax_id)) || ""
    ).trim();

    const intentInsert = await admin
      .from("ad_package_payments")
      .insert({
        ad_id: adId,
        user_id: auth.user.id,
        package_id: pkg.id,
        sku: pkg.sku,
        amount_cents: pkg.cents,
        currency: "EUR",
        duration_days: pkg.duration_days,
        status: "created",
        auto_renew: false,
        tariff_version_code: TARIFF_VERSION_CODE,
        customer_country: customerCountry || null,
        customer_type: customerType || null,
        vat_id: vatId || null
      })
      .select("id")
      .single();

    if (intentInsert.error || !intentInsert.data) {
      return send(res, 500, {
        ok: false,
        error:
          (intentInsert.error && intentInsert.error.message) ||
          "could_not_create_payment_intent",
        charge_created: false
      });
    }

    await admin
      .from("ads")
      .update({ financial_phase: "pay" })
      .eq("id", adId)
      .eq("listing_surface", "advertising");

    const built = buildCheckoutSessionParams({
      env: e,
      origin: publicOrigin,
      userId: auth.user.id,
      customerEmail: auth.user.email || null,
      packageId: pkg.id,
      adId,
      paymentIntentId: intentInsert.data.id,
      explicitRenewConsent: Boolean(body && body.auto_renew),
      customerCountry,
      customerType,
      vatId: vatId || null
    });

    if (!built.ok) {
      await admin
        .from("ad_package_payments")
        .update({ status: "cancelled" })
        .eq("id", intentInsert.data.id);
      return send(res, built.status || 403, {
        ok: false,
        action,
        error: built.error,
        charge_created: false,
        owner_prerequisites: built.owner_prerequisites || ownerPrerequisites(e),
        note: built.note || null
      });
    }

    if (!String((e && e.STRIPE_SECRET_KEY) || "").trim()) {
      return send(res, 503, {
        ok: false,
        error: "stripe_not_configured",
        charge_created: false
      });
    }

    try {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.create(built.params, {
        idempotencyKey: built.idempotencyKey
      });
      await admin
        .from("ad_package_payments")
        .update({
          status: "checkout_open",
          stripe_session_id: session.id
        })
        .eq("id", intentInsert.data.id);

      return send(res, 200, {
        ok: true,
        action,
        checkout_url: session.url,
        session_id: session.id,
        mode: session.mode,
        package: built.package,
        price_eur: built.price_eur,
        payment_intent_id: intentInsert.data.id,
        charge_created: false,
        note:
          "Stripe Checkout Session created. Customer consents and pays on Stripe-hosted page. Exact duration; no auto-renew.",
        security: built.security
      });
    } catch (err) {
      await admin
        .from("ad_package_payments")
        .update({ status: "failed" })
        .eq("id", intentInsert.data.id);
      return send(res, 502, {
        ok: false,
        error: "stripe_checkout_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false
      });
    }
  }

  if (action === "ads_package_register_catalog") {
    /* Temporary Owner control-plane (same pattern as Delivery register_catalog).
       Flag must stay false except the brief Price-create window. Prefer Owner auth
       when a Bearer token is present; flag alone is allowed only while armed. */
    if (
      String((e && e.HAVKAR_ADS_REGISTER_CATALOG) || "")
        .toLowerCase() !== "true"
    ) {
      return send(res, 403, {
        ok: false,
        action,
        error: "register_catalog_flag_off",
        charge_created: false,
        note: "Set HAVKAR_ADS_REGISTER_CATALOG=true temporarily to create Stripe Products/Prices for Owner FINAL Ads packages."
      });
    }
    const authHeader =
      req &&
      req.headers &&
      (req.headers.authorization || req.headers.Authorization);
    if (authHeader && typeof authenticateUser === "function") {
      const auth = await authenticateUser(req);
      if (!auth.user) {
        return send(res, 401, {
          ok: false,
          error: auth.error || "Authentication required",
          charge_created: false
        });
      }
      let isOwner = false;
      try {
        if (typeof isPrimaryHavkarOwner === "function") {
          isOwner = Boolean(await isPrimaryHavkarOwner(auth.user.id));
        }
      } catch (_ownerErr) {
        isOwner = false;
      }
      if (!isOwner) {
        return send(res, 403, {
          ok: false,
          error: "owner_required",
          charge_created: false,
          note: "Bearer present but not primary Owner."
        });
      }
    }
    if (!String((e && e.STRIPE_SECRET_KEY) || "").trim()) {
      return send(res, 503, {
        ok: false,
        error: "stripe_not_configured",
        charge_created: false
      });
    }
    try {
      const stripe = getStripe();
      const outcome = await registerStripeCatalog({ stripe, env: e });
      return send(res, outcome.ok ? 200 : 502, outcome);
    } catch (err) {
      return send(res, 502, {
        ok: false,
        error: "register_catalog_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false
      });
    }
  }

  return null;
}

module.exports = {
  isAdsBillingAction,
  handleAdsBillingAction
};
