"use strict";

/**
 * Delivery subscription HTTP actions.
 * Never charges when Owner gates are off. No card data on HAVKAR servers.
 */

const {
  deliveryBillingStatus,
  ownerPrerequisites,
  buildCheckoutSessionParams,
  buildPortalSessionParams,
  loadEntitlement,
  registerStripeCatalog
} = require("./havkar-delivery-billing.cjs");

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

async function handleDeliveryBillingAction({
  action,
  req,
  res,
  body,
  env,
  authenticateUser,
  getStripe,
  getSupabaseAdmin,
  publicOrigin
}) {
  const e = env || process.env;

  if (
    action === "delivery_subscription_status" ||
    action === "delivery_billing_status"
  ) {
    return send(res, 200, deliveryBillingStatus(e));
  }

  if (action === "delivery_subscription_owner_prerequisites") {
    return send(res, 200, {
      ok: true,
      action,
      ...ownerPrerequisites(e),
      status_snapshot: deliveryBillingStatus(e)
    });
  }

  if (action === "delivery_subscription_entitlement") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, { ok: false, error: auth.error || "Authentication required" });
    }
    let admin = null;
    try {
      admin = getSupabaseAdmin();
    } catch (_err) {
      return send(res, 503, { ok: false, error: "supabase_unavailable" });
    }
    const ent = await loadEntitlement(admin, auth.user.id);
    return send(res, ent.ok ? 200 : 503, {
      action,
      ...ent,
      status_snapshot: deliveryBillingStatus(e)
    });
  }

  if (action === "delivery_subscription_checkout") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, {
        ok: false,
        error: auth.error || "Authentication required",
        charge_created: false
      });
    }
    const tierId = String((body && (body.tier_id || body.tier)) || "").trim();
    const built = buildCheckoutSessionParams({
      env: e,
      origin: publicOrigin,
      userId: auth.user.id,
      customerEmail: auth.user.email || null,
      tierId
    });
    if (!built.ok) {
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
      return send(res, 200, {
        ok: true,
        action,
        checkout_url: session.url,
        session_id: session.id,
        mode: session.mode,
        tier: built.tier,
        price_eur: built.price_eur,
        charge_created: false,
        note:
          "Stripe Checkout Session created. Customer consents and pays on Stripe-hosted page. No card data on HAVKAR.",
        security: built.security
      });
    } catch (err) {
      return send(res, 502, {
        ok: false,
        error: "stripe_checkout_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false
      });
    }
  }

  if (action === "delivery_subscription_portal") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, { ok: false, error: auth.error || "Authentication required" });
    }
    let admin = null;
    try {
      admin = getSupabaseAdmin();
    } catch (_err) {
      return send(res, 503, { ok: false, error: "supabase_unavailable" });
    }
    const ent = await loadEntitlement(admin, auth.user.id);
    const customerId =
      ent.subscription && ent.subscription.stripe_customer_id
        ? ent.subscription.stripe_customer_id
        : null;
    const built = buildPortalSessionParams({
      env: e,
      origin: publicOrigin,
      customerId
    });
    if (!built.ok) {
      return send(res, built.status || 403, {
        ok: false,
        action,
        error: built.error,
        owner_prerequisites: built.owner_prerequisites || ownerPrerequisites(e),
        entitlement: ent
      });
    }
    try {
      const stripe = getStripe();
      const portal = await stripe.billingPortal.sessions.create(built.params);
      return send(res, 200, {
        ok: true,
        action,
        portal_url: portal.url,
        note: "Stripe Customer Portal for cancel / payment method / invoices."
      });
    } catch (err) {
      return send(res, 502, {
        ok: false,
        error: "stripe_portal_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200)
      });
    }
  }

  if (action === "delivery_subscription_register_catalog") {
    /* Owner-gated server-side Product/Price registration. Never creates charges. */
    if (String((e && e.HAVKAR_DELIVERY_SUB_REGISTER_CATALOG) || "").toLowerCase() !== "true") {
      return send(res, 403, {
        ok: false,
        action,
        error: "register_catalog_flag_off",
        charge_created: false,
        note: "Set HAVKAR_DELIVERY_SUB_REGISTER_CATALOG=true temporarily to create Stripe Products/Prices for Owner FINAL tiers."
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
  handleDeliveryBillingAction
};
