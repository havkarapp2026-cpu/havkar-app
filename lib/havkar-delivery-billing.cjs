"use strict";

/**
 * HAVKAR Delivery subscriptions — Owner FINAL monthly EUR prices.
 * Stripe Billing infrastructure; checkout OFF until Owner arms flags + Price IDs.
 * Never invent fees. Tax transparent (exclusive) when automatic_tax armed.
 * Events Stripe Test ≠ Delivery Live. No charge without customer Checkout consent.
 */

const OWNER_FINAL_TIERS = Object.freeze([
  {
    id: "driver_light",
    role: "driver",
    label_en: "Light driver",
    eur_month: 9.99,
    cents: 999,
    vehicles_max: 1,
    drivers_max: 1,
    scope: "light_local",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_DRIVER_LIGHT",
    lookup_key: "havkar_delivery_driver_light_eur_month",
    product_name: "HAVKAR Delivery — Light driver"
  },
  {
    id: "driver_pro",
    role: "driver",
    label_en: "Professional driver",
    eur_month: 19.99,
    cents: 1999,
    vehicles_max: 2,
    drivers_max: 1,
    scope: "light_medium_local",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_DRIVER_PRO",
    lookup_key: "havkar_delivery_driver_pro_eur_month",
    product_name: "HAVKAR Delivery — Professional driver"
  },
  {
    id: "carrier_medium",
    role: "driver",
    label_en: "Medium haul",
    eur_month: 39.99,
    cents: 3999,
    vehicles_max: 3,
    drivers_max: 2,
    scope: "medium_regional",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_CARRIER_MEDIUM",
    lookup_key: "havkar_delivery_carrier_medium_eur_month",
    product_name: "HAVKAR Delivery — Medium haul"
  },
  {
    id: "carrier_heavy",
    role: "driver",
    label_en: "Heavy freight",
    eur_month: 69.99,
    cents: 6999,
    vehicles_max: 5,
    drivers_max: 3,
    scope: "heavy_licensed",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_CARRIER_HEAVY",
    lookup_key: "havkar_delivery_carrier_heavy_eur_month",
    product_name: "HAVKAR Delivery — Heavy freight"
  },
  {
    id: "company_small",
    role: "company",
    label_en: "Small company",
    eur_month: 99.99,
    cents: 9999,
    vehicles_max: 10,
    drivers_max: 10,
    scope: "fleet_small",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_COMPANY_SMALL",
    lookup_key: "havkar_delivery_company_small_eur_month",
    product_name: "HAVKAR Delivery — Small company"
  },
  {
    id: "company_medium",
    role: "company",
    label_en: "Medium company",
    eur_month: 199.99,
    cents: 19999,
    vehicles_max: 40,
    drivers_max: 40,
    scope: "fleet_medium",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_COMPANY_MEDIUM",
    lookup_key: "havkar_delivery_company_medium_eur_month",
    product_name: "HAVKAR Delivery — Medium company"
  },
  {
    id: "company_large",
    role: "company",
    label_en: "Large company",
    eur_month: 399.99,
    cents: 39999,
    vehicles_max: 200,
    drivers_max: 200,
    scope: "fleet_large",
    contractual_only: false,
    env_price: "STRIPE_DELIVERY_PRICE_COMPANY_LARGE",
    lookup_key: "havkar_delivery_company_large_eur_month",
    product_name: "HAVKAR Delivery — Large company"
  },
  {
    id: "enterprise",
    role: "company",
    label_en: "Enterprise",
    eur_month: null,
    cents: null,
    vehicles_max: null,
    drivers_max: null,
    scope: "contract",
    contractual_only: true,
    env_price: null,
    lookup_key: null,
    product_name: "HAVKAR Delivery — Enterprise (contractual)"
  }
]);

function flagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function tierById(tierId) {
  return OWNER_FINAL_TIERS.find((t) => t.id === tierId) || null;
}

function priceIdForTier(env, tier) {
  if (!tier || tier.contractual_only || !tier.env_price) return "";
  return String((env && env[tier.env_price]) || "").trim();
}

function readGates(env) {
  const e = env || process.env;
  const sales = flagTrue(e, "HAVKAR_DELIVERY_SUB_SALES_ENABLED");
  const checkout = flagTrue(e, "HAVKAR_DELIVERY_SUB_CHECKOUT_ENABLED");
  const billing = flagTrue(e, "HAVKAR_DELIVERY_SUB_BILLING_ENABLED");
  const autoRenew = flagTrue(e, "HAVKAR_DELIVERY_SUB_AUTO_RENEW_ENABLED");
  const automaticTax = flagTrue(e, "HAVKAR_DELIVERY_SUB_AUTOMATIC_TAX");
  const portalReady = flagTrue(e, "HAVKAR_DELIVERY_SUB_PORTAL_READY");
  const stripeSecret = Boolean(String((e && e.STRIPE_SECRET_KEY) || "").trim());
  const payableTiers = OWNER_FINAL_TIERS.filter((t) => !t.contractual_only);
  const configuredPrices = payableTiers.filter((t) => priceIdForTier(e, t));
  const allPricesPresent = configuredPrices.length === payableTiers.length;
  const anyPricePresent = configuredPrices.length > 0;
  return {
    sales_enabled: sales,
    checkout_enabled: checkout,
    billing_enabled: billing,
    auto_renew_enabled: autoRenew,
    automatic_tax_enabled: automaticTax,
    portal_ready: portalReady,
    stripe_secret_configured: stripeSecret,
    price_ids_configured_count: configuredPrices.length,
    price_ids_required_count: payableTiers.length,
    all_price_ids_present: allPricesPresent,
    any_price_id_present: anyPricePresent,
    owner_price_approved: true,
    armed:
      sales &&
      checkout &&
      billing &&
      stripeSecret &&
      anyPricePresent
  };
}

function ownerPrerequisites(env) {
  const g = readGates(env);
  const missing = [];
  const blockers_for_safe_arm = [];
  if (!g.stripe_secret_configured) {
    missing.push("Bind STRIPE_SECRET_KEY on Vercel Production (live key for real sales).");
    blockers_for_safe_arm.push("stripe_secret_missing");
  }
  if (!g.all_price_ids_present) {
    missing.push(
      "Register Stripe Product/Price for each FINAL tier and bind STRIPE_DELIVERY_PRICE_* env vars (enterprise is contractual — no Price)."
    );
    blockers_for_safe_arm.push("price_ids_incomplete");
  }
  if (!g.sales_enabled) {
    missing.push("Set HAVKAR_DELIVERY_SUB_SALES_ENABLED=true after Owner go-live approval.");
  }
  if (!g.checkout_enabled) {
    missing.push("Set HAVKAR_DELIVERY_SUB_CHECKOUT_ENABLED=true to allow Checkout Sessions.");
  }
  if (!g.billing_enabled) {
    missing.push("Set HAVKAR_DELIVERY_SUB_BILLING_ENABLED=true so webhooks grant entitlement.");
  }
  if (!g.auto_renew_enabled) {
    missing.push(
      "Set HAVKAR_DELIVERY_SUB_AUTO_RENEW_ENABLED=true to allow renew (optional until first go-live)."
    );
  }
  if (!g.automatic_tax_enabled) {
    missing.push(
      "Optional/transparent tax: complete Stripe Tax head_office + set HAVKAR_DELIVERY_SUB_AUTOMATIC_TAX=true (tax exclusive; no invented fees)."
    );
    blockers_for_safe_arm.push(
      "stripe_tax_head_office_pending_keep_automatic_tax_false"
    );
  }
  if (!g.portal_ready) {
    missing.push(
      "Configure Stripe Customer Portal (cancel/update payment method) and set HAVKAR_DELIVERY_SUB_PORTAL_READY=true."
    );
    blockers_for_safe_arm.push("customer_portal_not_marked_ready");
  }
  missing.push(
    "Confirm supabase migration delivery_subscriptions (+ delivery_proofs) remains applied before first live subscriber."
  );
  missing.push(
    "Confirm stripe-webhook receives customer.subscription.* / invoice.* for Delivery metadata (Events Test ≠ Delivery Live)."
  );
  blockers_for_safe_arm.push(
    "live_delivery_subscription_webhook_entitlement_unproven_without_charge"
  );
  return {
    ready_for_owner_arm: g.stripe_secret_configured && g.any_price_id_present,
    armed: g.armed,
    missing,
    blockers_for_safe_arm,
    owner_price_approved: true,
    no_real_payment_in_unit_tests: true,
    events_stripe_test_not_delivery_live: true,
    safe_live_arm_recommended: false
  };
}

function deliverySubscriptionCatalog(env) {
  const e = env || process.env;
  const gates = readGates(e);
  return OWNER_FINAL_TIERS.map((t) => {
    const priceId = priceIdForTier(e, t);
    const payable =
      !t.contractual_only &&
      gates.armed &&
      Boolean(priceId);
    return {
      id: t.id,
      role: t.role,
      label_en: t.label_en,
      eur_month: t.eur_month,
      cents: t.cents,
      vehicles_max: t.vehicles_max,
      drivers_max: t.drivers_max,
      scope: t.scope,
      contractual_only: t.contractual_only,
      status: t.contractual_only
        ? "contractual_only"
        : "owner_final_price",
      owner_price_approved: true,
      stripe_price_id_present: Boolean(priceId),
      stripe_price_env: t.env_price,
      payable: payable,
      checkout_available: payable && gates.checkout_enabled,
      tax_behavior: "exclusive",
      invented_fees_forbidden: true
    };
  });
}

function deliverySubscriptionHonesty(env) {
  const gates = readGates(env);
  return {
    customer_requires_subscription_for_search_or_request: false,
    paid_subscriptions_armed: gates.armed,
    owner_price_approved: true,
    stripe_checkout_armed: gates.armed && gates.checkout_enabled,
    tax_transparent: true,
    tax_behavior: "exclusive",
    invented_fees_forbidden: true,
    events_stripe_test_not_delivery_live: true,
    never_charge_without_customer_consent: true,
    tiers: deliverySubscriptionCatalog(env)
  };
}

function deliveryBillingStatus(env) {
  const gates = readGates(env);
  const prereq = ownerPrerequisites(env);
  return {
    ok: true,
    action: "delivery_subscription_status",
    version: "has50-delivery-subs-live-activation-1",
    owner_price_approved: true,
    currency: "EUR",
    interval: "month",
    armed: gates.armed,
    user_chargeable: gates.armed && gates.auto_renew_enabled,
    sales_enabled: gates.sales_enabled,
    checkout_enabled: gates.checkout_enabled,
    billing_enabled: gates.billing_enabled,
    auto_renew_enabled: gates.auto_renew_enabled,
    automatic_tax_enabled: gates.automatic_tax_enabled,
    portal_ready: gates.portal_ready,
    gates: gates,
    tiers: deliverySubscriptionCatalog(env),
    owner_prerequisites: prereq,
    security: {
      pci: "Stripe Checkout hosted — card data never hits HAVKAR servers",
      consent: "Customer must complete Stripe Checkout; no silent charges",
      webhook_entitlement_only: true
    },
    message: gates.armed
      ? "Delivery subscription Checkout is armed for configured Price IDs. Customers still consent on Stripe-hosted Checkout. Enterprise remains contractual."
      : "Owner FINAL EUR prices registered. Sales/checkout remain OFF until Owner binds Price IDs and arms HAVKAR_DELIVERY_SUB_* flags. No silent charges."
  };
}

function buildCheckoutSessionParams({
  env,
  origin,
  userId,
  customerEmail,
  customerId,
  tierId
}) {
  const gates = readGates(env);
  if (!gates.armed) {
    return {
      ok: false,
      error: "delivery_subscription_not_armed",
      status: 403,
      charge_created: false,
      owner_prerequisites: ownerPrerequisites(env)
    };
  }
  if (!userId) {
    return { ok: false, error: "sign_in_required", status: 401, charge_created: false };
  }
  const tier = tierById(tierId);
  if (!tier) {
    return { ok: false, error: "unknown_tier", status: 400, charge_created: false };
  }
  if (tier.contractual_only) {
    return {
      ok: false,
      error: "enterprise_contractual_only",
      status: 400,
      charge_created: false,
      note: "Enterprise is contractual only — no self-serve Checkout."
    };
  }
  const priceId = priceIdForTier(env, tier);
  if (!priceId) {
    return {
      ok: false,
      error: "stripe_price_missing_for_tier",
      status: 503,
      charge_created: false,
      tier: tier.id,
      env_price: tier.env_price
    };
  }

  const base = String(origin || "https://havkar.online").replace(/\/$/, "");
  const successUrl =
    base +
    "/delivery.html?delivery_sub=success&tier=" +
    encodeURIComponent(tier.id) +
    "&session_id={CHECKOUT_SESSION_ID}#panel-subscriptions";
  const cancelUrl =
    base +
    "/delivery.html?delivery_sub=cancelled&tier=" +
    encodeURIComponent(tier.id) +
    "#panel-subscriptions";

  const params = {
    mode: "subscription",
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: String(userId),
    line_items: [{ price: priceId, quantity: 1 }],
    subscription_data: {
      metadata: {
        havkar_flow: "delivery_subscription",
        havkar_purpose: "delivery_subscription",
        havkar_tier: tier.id,
        havkar_user_id: String(userId),
        price_eur: String(tier.eur_month)
      }
    },
    metadata: {
      havkar_flow: "delivery_subscription",
      havkar_purpose: "delivery_subscription",
      havkar_tier: tier.id,
      havkar_user_id: String(userId),
      price_eur: String(tier.eur_month)
    },
    allow_promotion_codes: false,
    billing_address_collection: "required",
    payment_method_collection: "always"
  };

  if (customerId) params.customer = customerId;
  else if (customerEmail) {
    params.customer_email = customerEmail;
    params.customer_creation = "always";
  }

  if (gates.automatic_tax_enabled) {
    params.automatic_tax = { enabled: true };
    params.customer_update = { address: "auto", name: "auto" };
  }

  params.metadata.auto_renew_armed = gates.auto_renew_enabled ? "true" : "false";
  params.subscription_data.metadata.auto_renew_armed = gates.auto_renew_enabled
    ? "true"
    : "false";

  return {
    ok: true,
    params,
    tier: tier.id,
    price_eur: tier.eur_month,
    idempotencyKey:
      "havkar-delivery-sub-" +
      String(tier.id) +
      "-" +
      String(userId) +
      "-" +
      new Date().toISOString().slice(0, 13),
    security: {
      pci: "Stripe Checkout hosted — card data never hits HAVKAR servers",
      auth: "Bearer session required",
      consent: "Customer completes Checkout on Stripe; no silent charge",
      webhook_entitlement_only: true
    }
  };
}

function buildPortalSessionParams({ env, origin, customerId }) {
  const gates = readGates(env);
  if (!gates.sales_enabled || !gates.portal_ready) {
    return {
      ok: false,
      error: "delivery_subscription_portal_not_ready",
      status: 403,
      owner_prerequisites: ownerPrerequisites(env)
    };
  }
  if (!customerId) {
    return { ok: false, error: "stripe_customer_required", status: 400 };
  }
  const base = String(origin || "https://havkar.online").replace(/\/$/, "");
  return {
    ok: true,
    params: {
      customer: customerId,
      return_url: base + "/delivery.html?delivery_sub=portal_return#panel-subscriptions"
    }
  };
}

function billingPurpose(object) {
  const meta = (object && object.metadata) || {};
  if (meta.havkar_purpose) return String(meta.havkar_purpose);
  if (meta.havkar_flow === "delivery_subscription") return "delivery_subscription";
  if (object && object.subscription_details && object.subscription_details.metadata) {
    const m = object.subscription_details.metadata;
    if (m.havkar_purpose) return String(m.havkar_purpose);
    if (m.havkar_flow === "delivery_subscription") return "delivery_subscription";
  }
  return "";
}

function isDeliverySubscriptionEvent(event) {
  const type = event && event.type;
  const object = event && event.data && event.data.object;
  const purpose = billingPurpose(object);
  if (type === "checkout.session.completed") {
    return (
      purpose === "delivery_subscription" ||
      (object &&
        object.metadata &&
        object.metadata.havkar_flow === "delivery_subscription")
    );
  }
  return (
    purpose === "delivery_subscription" &&
    (type === "invoice.paid" ||
      type === "invoice.payment_failed" ||
      type === "customer.subscription.updated" ||
      type === "customer.subscription.deleted" ||
      type === "customer.subscription.trial_will_end")
  );
}

function normalizeSubscriptionRow({
  userId,
  customerId,
  subscriptionId,
  status,
  priceId,
  tierId,
  currentPeriodEnd,
  cancelAtPeriodEnd,
  livemode
}) {
  return {
    user_id: userId,
    tier_id: tierId || null,
    stripe_customer_id: customerId || null,
    stripe_subscription_id: subscriptionId || null,
    stripe_price_id: priceId || null,
    status: status || "incomplete",
    current_period_end: currentPeriodEnd
      ? typeof currentPeriodEnd === "number"
        ? new Date(currentPeriodEnd * 1000).toISOString()
        : currentPeriodEnd
      : null,
    cancel_at_period_end: Boolean(cancelAtPeriodEnd),
    livemode: livemode === true,
    updated_at: new Date().toISOString()
  };
}

async function upsertSubscription(supabase, row) {
  if (!supabase || !row || !row.user_id) {
    return { ok: false, error: "upsert_requires_user" };
  }
  const { data, error } = await supabase
    .from("delivery_subscriptions")
    .upsert(row, { onConflict: "user_id" })
    .select(
      "user_id,tier_id,status,stripe_subscription_id,cancel_at_period_end,current_period_end"
    )
    .maybeSingle();
  if (error) {
    return {
      ok: false,
      error: error.message || "upsert_failed",
      migration_pending: /delivery_subscriptions|schema cache|relation/i.test(
        String(error.message || "")
      )
    };
  }
  return { ok: true, subscription: data };
}

async function applyVerifiedCheckoutSession({ supabase, event, session, env }) {
  const gates = readGates(env);
  if (!gates.billing_enabled) {
    return { ok: false, error: "delivery_subscription_billing_off", activate: false };
  }
  if (!session || session.mode !== "subscription") {
    return { ok: false, error: "not_subscription_session", activate: false };
  }
  const userId =
    (session.metadata && session.metadata.havkar_user_id) ||
    session.client_reference_id;
  if (!userId) return { ok: false, error: "missing_user", activate: false };

  const tierId =
    (session.metadata && session.metadata.havkar_tier) ||
    (session.subscription &&
      session.subscription.metadata &&
      session.subscription.metadata.havkar_tier) ||
    null;

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription && session.subscription.id;
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer && session.customer.id;

  const tier = tierById(tierId);
  const priceId = tier ? priceIdForTier(env, tier) : null;

  const row = normalizeSubscriptionRow({
    userId: String(userId),
    customerId,
    subscriptionId,
    status: "active",
    priceId,
    tierId,
    livemode: event && event.livemode === true
  });
  if (session.subscription && typeof session.subscription === "object") {
    row.status = session.subscription.status || row.status;
    row.current_period_end = session.subscription.current_period_end
      ? new Date(session.subscription.current_period_end * 1000).toISOString()
      : row.current_period_end;
    row.cancel_at_period_end = Boolean(session.subscription.cancel_at_period_end);
  }

  const saved = await upsertSubscription(supabase, row);
  return {
    ok: saved.ok,
    activate: saved.ok,
    delivery_subscription: true,
    ...saved,
    events_test_not_delivery_live: true
  };
}

async function applyVerifiedBillingEvent({ supabase, event, env }) {
  const gates = readGates(env);
  if (!gates.billing_enabled) {
    return { ok: false, error: "delivery_subscription_billing_off" };
  }
  if (!isDeliverySubscriptionEvent(event)) {
    return { ok: false, error: "not_delivery_subscription_event" };
  }
  const type = event.type;
  const object = event.data && event.data.object;
  if (!object) return { ok: false, error: "missing_object" };

  let subscription = object;
  if (type === "invoice.paid" || type === "invoice.payment_failed") {
    subscription = {
      id: typeof object.subscription === "string" ? object.subscription : null,
      customer: object.customer,
      status: type === "invoice.paid" ? "active" : "past_due",
      metadata:
        object.subscription_details && object.subscription_details.metadata
          ? object.subscription_details.metadata
          : object.metadata || {},
      current_period_end:
        object.lines && object.lines.data && object.lines.data[0]
          ? object.lines.data[0].period && object.lines.data[0].period.end
          : null,
      cancel_at_period_end: false
    };
  }

  const userId =
    (subscription.metadata && subscription.metadata.havkar_user_id) ||
    (object.metadata && object.metadata.havkar_user_id);
  if (!userId) {
    return {
      ok: false,
      error: "missing_user_on_subscription",
      note: "Lookup by customer may be needed later."
    };
  }

  let status = subscription.status || "active";
  if (type === "customer.subscription.deleted") status = "canceled";
  if (type === "invoice.payment_failed") status = "past_due";

  const tierId =
    (subscription.metadata && subscription.metadata.havkar_tier) ||
    (object.metadata && object.metadata.havkar_tier) ||
    null;
  const tier = tierById(tierId);

  const row = normalizeSubscriptionRow({
    userId: String(userId),
    customerId:
      typeof subscription.customer === "string"
        ? subscription.customer
        : subscription.customer && subscription.customer.id,
    subscriptionId: subscription.id,
    status,
    priceId: tier ? priceIdForTier(env, tier) : null,
    tierId,
    currentPeriodEnd: subscription.current_period_end,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    livemode: event.livemode === true
  });

  const saved = await upsertSubscription(supabase, row);
  return {
    ok: saved.ok,
    delivery_subscription: true,
    event_type: type,
    ...saved,
    events_test_not_delivery_live: true
  };
}

function isEntitledStatus(status) {
  return status === "active" || status === "trialing" || status === "past_due";
}

async function loadEntitlement(supabase, userId) {
  if (!supabase || !userId) {
    return {
      ok: false,
      entitled: false,
      error: "sign_in_required"
    };
  }
  const { data, error } = await supabase
    .from("delivery_subscriptions")
    .select(
      "status,tier_id,stripe_customer_id,stripe_subscription_id,cancel_at_period_end,current_period_end"
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    return {
      ok: false,
      entitled: false,
      error: error.message,
      migration_pending: /delivery_subscriptions|schema cache|relation/i.test(
        String(error.message || "")
      )
    };
  }
  const entitled = Boolean(data && isEntitledStatus(data.status));
  return {
    ok: true,
    entitled,
    subscription: data || null,
    customer_requires_subscription_for_search_or_request: false
  };
}

/**
 * Server-side Product/Price registration for Owner FINAL tiers.
 * Creates Stripe products with exclusive tax_behavior. Does NOT create charges.
 * Idempotent via lookup_key on prices when supported by caller.
 */
async function registerStripeCatalog({ stripe, env }) {
  if (!stripe) {
    return { ok: false, error: "stripe_client_required", charge_created: false };
  }
  const results = [];
  for (const tier of OWNER_FINAL_TIERS) {
    if (tier.contractual_only) {
      results.push({
        tier: tier.id,
        skipped: true,
        reason: "contractual_only"
      });
      continue;
    }
    const existingEnv = priceIdForTier(env, tier);
    if (existingEnv) {
      results.push({
        tier: tier.id,
        skipped: true,
        reason: "env_price_already_bound",
        price_id: existingEnv,
        env_price: tier.env_price
      });
      continue;
    }
    try {
      let priceId = null;
      try {
        const found = await stripe.prices.list({
          lookup_keys: [tier.lookup_key],
          limit: 1
        });
        if (found && found.data && found.data[0]) {
          priceId = found.data[0].id;
        }
      } catch (_lookupErr) {
        /* lookup optional */
      }
      if (!priceId) {
        const product = await stripe.products.create({
          name: tier.product_name,
          description:
            "Owner FINAL monthly EUR " +
            tier.eur_month +
            ". Delivery subscription. Checkout gated until Owner arms flags.",
          metadata: {
            havkar_flow: "delivery_subscription",
            havkar_tier: tier.id,
            havkar_eur: String(tier.eur_month),
            owner_price_final: "true"
          },
          default_price_data: {
            currency: "eur",
            unit_amount: tier.cents,
            tax_behavior: "exclusive",
            recurring: { interval: "month" },
            metadata: {
              havkar_flow: "delivery_subscription",
              havkar_tier: tier.id,
              lookup_key: tier.lookup_key
            }
          }
        });
        priceId = product.default_price;
        if (priceId && typeof priceId === "object") priceId = priceId.id;
        if (priceId) {
          try {
            await stripe.prices.update(priceId, {
              lookup_key: tier.lookup_key,
              transfer_lookup_key: true
            });
          } catch (_lk) {
            /* non-fatal */
          }
        }
      }
      results.push({
        tier: tier.id,
        ok: true,
        price_id: priceId,
        env_price: tier.env_price,
        eur_month: tier.eur_month,
        tax_behavior: "exclusive",
        charge_created: false
      });
    } catch (err) {
      results.push({
        tier: tier.id,
        ok: false,
        error: String((err && err.message) || "register_failed").slice(0, 200),
        charge_created: false
      });
    }
  }
  return {
    ok: results.every((r) => r.ok || r.skipped),
    action: "delivery_subscription_register_catalog",
    charge_created: false,
    invented_fees: false,
    tax_behavior: "exclusive",
    results
  };
}

module.exports = {
  OWNER_FINAL_TIERS,
  readGates,
  ownerPrerequisites,
  deliverySubscriptionCatalog,
  deliverySubscriptionHonesty,
  deliveryBillingStatus,
  buildCheckoutSessionParams,
  buildPortalSessionParams,
  isDeliverySubscriptionEvent,
  applyVerifiedCheckoutSession,
  applyVerifiedBillingEvent,
  loadEntitlement,
  upsertSubscription,
  registerStripeCatalog,
  tierById,
  priceIdForTier
};
