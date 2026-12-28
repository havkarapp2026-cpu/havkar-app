"use strict";

/**
 * HAVKAR Ads Owner FINAL package pricing (EUR one-time).
 * Stripe Live catalog + gated Checkout. No auto-renew without explicit consent.
 * Italy Tax / automatic_tax OFF when uncertain. XLM OFF until separate Owner OK.
 * Never invent fees. Home 12 + other tile commissions untouched.
 */

const OWNER_FINAL_PACKAGES = Object.freeze([
  {
    id: "basic",
    sku: "BASIC",
    label_en: "Basic",
    label_fa: "پایه",
    duration_days: 7,
    eur: 4.99,
    cents: 499,
    contractual_only: false,
    env_price: "STRIPE_ADS_PRICE_BASIC",
    lookup_key: "havkar_ads_basic_7d_eur",
    product_name: "HAVKAR Ads — Basic 7 days",
    features_en: [
      "Exact 7-day publication window after payment",
      "Single listing in the Ads tile",
      "Standard placement (not featured)",
      "No automatic renewal"
    ],
    features_fa: [
      "پنجره انتشار دقیق ۷ روز پس از پرداخت",
      "یک آگهی در تایل Ads",
      "جایگاه استاندارد (نه ویژه)",
      "بدون تمدید خودکار"
    ],
    sort_order: 10
  },
  {
    id: "standard",
    sku: "STANDARD",
    label_en: "Standard",
    label_fa: "استاندارد",
    duration_days: 30,
    eur: 14.99,
    cents: 1499,
    contractual_only: false,
    env_price: "STRIPE_ADS_PRICE_STANDARD",
    lookup_key: "havkar_ads_standard_30d_eur",
    product_name: "HAVKAR Ads — Standard 30 days",
    features_en: [
      "Exact 30-day publication window after payment",
      "Single listing in the Ads tile",
      "Standard placement",
      "No automatic renewal without explicit consent"
    ],
    features_fa: [
      "پنجره انتشار دقیق ۳۰ روز پس از پرداخت",
      "یک آگهی در تایل Ads",
      "جایگاه استاندارد",
      "بدون تمدید خودکار بدون رضایت صریح"
    ],
    sort_order: 20
  },
  {
    id: "professional",
    sku: "PROFESSIONAL",
    label_en: "Professional",
    label_fa: "حرفه‌ای",
    duration_days: 30,
    eur: 29.99,
    cents: 2999,
    contractual_only: false,
    env_price: "STRIPE_ADS_PRICE_PROFESSIONAL",
    lookup_key: "havkar_ads_professional_30d_eur",
    product_name: "HAVKAR Ads — Professional 30 days",
    features_en: [
      "Exact 30-day publication window after payment",
      "Category-priority display within Ads filters when inventory exists",
      "No guaranteed #1 rank",
      "No automatic renewal without explicit consent"
    ],
    features_fa: [
      "پنجره انتشار دقیق ۳۰ روز پس از پرداخت",
      "اولویت دسته‌ای در فیلتر Ads وقتی موجودی هست",
      "بدون تضمین رتبهٔ اول",
      "بدون تمدید خودکار بدون رضایت صریح"
    ],
    sort_order: 30
  },
  {
    id: "premium",
    sku: "PREMIUM",
    label_en: "Premium",
    label_fa: "پریمیوم",
    duration_days: 30,
    eur: 49.99,
    cents: 4999,
    contractual_only: false,
    env_price: "STRIPE_ADS_PRICE_PREMIUM",
    lookup_key: "havkar_ads_premium_30d_eur",
    product_name: "HAVKAR Ads — Premium 30 days",
    features_en: [
      "Exact 30-day publication window after payment",
      "Featured placement eligibility inside Ads tile",
      "Does not invent impressions or fake reach",
      "No automatic renewal without explicit consent"
    ],
    features_fa: [
      "پنجره انتشار دقیق ۳۰ روز پس از پرداخت",
      "واجد شرایط جایگاه ویژه داخل تایل Ads",
      "بدون ساخت impression یا reach جعلی",
      "بدون تمدید خودکار بدون رضایت صریح"
    ],
    sort_order: 40
  },
  {
    id: "multi_country",
    sku: "MULTI_COUNTRY",
    label_en: "Multi-country",
    label_fa: "چندکشوری",
    duration_days: 30,
    eur: 99.99,
    cents: 9999,
    contractual_only: false,
    env_price: "STRIPE_ADS_PRICE_MULTI_COUNTRY",
    lookup_key: "havkar_ads_multi_country_30d_eur",
    product_name: "HAVKAR Ads — Multi-country 30 days",
    features_en: [
      "Exact 30-day publication window after payment",
      "Multi-country visibility tags for Ads filters",
      "Reach limited to countries the advertiser selects and that are supported",
      "No automatic renewal without explicit consent"
    ],
    features_fa: [
      "پنجره انتشار دقیق ۳۰ روز پس از پرداخت",
      "برچسب چندکشوری برای فیلتر Ads",
      "دسترسی فقط به کشورهای انتخاب‌شده و پشتیبانی‌شده",
      "بدون تمدید خودکار بدون رضایت صریح"
    ],
    sort_order: 50
  },
  {
    id: "global",
    sku: "GLOBAL",
    label_en: "Global",
    label_fa: "جهانی",
    duration_days: 30,
    eur: 199.99,
    cents: 19999,
    contractual_only: false,
    env_price: "STRIPE_ADS_PRICE_GLOBAL",
    lookup_key: "havkar_ads_global_30d_eur",
    product_name: "HAVKAR Ads — Global 30 days",
    features_en: [
      "Exact 30-day publication window after payment",
      "Global visibility tag inside Ads tile",
      "Does not claim worldwide paid media outside HAVKAR Ads",
      "No automatic renewal without explicit consent"
    ],
    features_fa: [
      "پنجره انتشار دقیق ۳۰ روز پس از پرداخت",
      "برچسب جهانی داخل تایل Ads",
      "بدون ادعای رسانهٔ پولی خارج از Ads HAVKAR",
      "بدون تمدید خودکار بدون رضایت صریح"
    ],
    sort_order: 60
  },
  {
    id: "enterprise",
    sku: "ENTERPRISE",
    label_en: "Enterprise",
    label_fa: "سازمانی",
    duration_days: null,
    eur: null,
    cents: null,
    contractual_only: true,
    env_price: null,
    lookup_key: null,
    product_name: "HAVKAR Ads — Enterprise (contractual)",
    features_en: [
      "Contractual only — no self-serve Stripe Price",
      "Custom duration and markets by Owner agreement",
      "Not payable through Ads Checkout"
    ],
    features_fa: [
      "فقط قراردادی — بدون Price خودخدمت Stripe",
      "مدت و بازار سفارشی با توافق Owner",
      "از طریق Checkout Ads قابل پرداخت نیست"
    ],
    sort_order: 70
  }
]);

const TARIFF_VERSION_CODE = "ads-v2-owner-final";

function flagTrue(env, name) {
  return String((env && env[name]) || "")
    .trim()
    .toLowerCase() === "true";
}

function packageById(id) {
  const key = String(id || "")
    .trim()
    .toLowerCase();
  return (
    OWNER_FINAL_PACKAGES.find(
      (p) => p.id === key || String(p.sku).toLowerCase() === key
    ) || null
  );
}

function priceIdForPackage(env, pkg) {
  if (!pkg || pkg.contractual_only || !pkg.env_price) return "";
  return String((env && env[pkg.env_price]) || "").trim();
}

function readGates(env) {
  const e = env || process.env;
  const sales = flagTrue(e, "HAVKAR_ADS_SALES_ENABLED");
  const checkout = flagTrue(e, "HAVKAR_ADS_CHECKOUT_ENABLED");
  const billing = flagTrue(e, "HAVKAR_ADS_BILLING_ENABLED");
  const autoRenew = flagTrue(e, "HAVKAR_ADS_AUTO_RENEW_ENABLED");
  const automaticTax = flagTrue(e, "HAVKAR_ADS_AUTOMATIC_TAX");
  const stripeSecret = Boolean(String((e && e.STRIPE_SECRET_KEY) || "").trim());
  /* Prefer real-payments mode (trim/quotes + rk_live_/sk_live_). Never log the key. */
  let stripeMode = "missing";
  try {
    stripeMode = require("./real-payments.cjs").stripeSecretMode(e);
  } catch (_modeErr) {
    const raw = String((e && e.STRIPE_SECRET_KEY) || "").trim();
    if (/^sk_live_/.test(raw) || /^rk_live_/.test(raw)) stripeMode = "live";
    else if (/^sk_test_/.test(raw) || /^rk_test_/.test(raw)) stripeMode = "test";
    else if (raw) stripeMode = "unknown";
  }
  const liveKey = stripeMode === "live";
  const payable = OWNER_FINAL_PACKAGES.filter((p) => !p.contractual_only);
  const configured = payable.filter((p) => priceIdForPackage(e, p));
  return {
    sales_enabled: sales,
    checkout_enabled: checkout,
    billing_enabled: billing,
    auto_renew_enabled: autoRenew,
    automatic_tax_enabled: automaticTax,
    stripe_secret_configured: stripeSecret,
    stripe_live_key: liveKey,
    stripe_mode: stripeMode,
    price_ids_configured_count: configured.length,
    price_ids_required_count: payable.length,
    all_price_ids_present: configured.length === payable.length,
    any_price_id_present: configured.length > 0,
    owner_price_final: true,
    tariff_version_code: TARIFF_VERSION_CODE,
    xlm_armed: false,
    italy_tax_uncertain_keep_off: !automaticTax,
    armed:
      sales &&
      checkout &&
      billing &&
      stripeSecret &&
      configured.length > 0 &&
      !autoRenew
  };
}

function ownerPrerequisites(env) {
  const g = readGates(env);
  const missing = [];
  const blockers_for_safe_arm = [];
  const cleared_blockers = [];
  const tax = require("./havkar-ads-tax-sellability.cjs");
  const tax_policy = {
    seller_regime_internal: "IT_forfettario_codice_2",
    automatic_tax_must_stay_false: true,
    forfettario_equals_stripe_tax_on: false,
    forfettario_equals_global_tax_exemption: false,
    b2b_vat_id_collection: true,
    b2b_vat_validation: "format_only_not_vies",
    b2c_cross_border_treatment:
      "DOCUMENTED_EU_B2C_ORIGIN_UNDER_10K_OR_OSS_ELSE_OFF",
    customer_country_collected: true,
    customer_type_b2b_b2c_collected: true,
    fake_tax_forbidden: true,
    public_ui_exposes_regime_pii: false
  };

  if (!g.stripe_secret_configured) {
    missing.push("Bind STRIPE_SECRET_KEY (live) on Vercel Production.");
    blockers_for_safe_arm.push("stripe_secret_missing");
  }
  if (!g.all_price_ids_present) {
    missing.push(
      "Keep 6 Stripe Live one-time Prices bound on STRIPE_ADS_PRICE_* (do not recreate duplicates)."
    );
    blockers_for_safe_arm.push("price_ids_incomplete");
  }
  if (!g.sales_enabled) {
    missing.push("Set HAVKAR_ADS_SALES_ENABLED=true only after safe-launch blockers are cleared + Owner go-live.");
  }
  if (!g.checkout_enabled) {
    missing.push("Set HAVKAR_ADS_CHECKOUT_ENABLED=true only after safe-launch blockers are cleared + Owner go-live.");
  }
  if (!g.billing_enabled) {
    missing.push(
      "Set HAVKAR_ADS_BILLING_ENABLED=true only after safe-launch blockers are cleared so paid webhooks can publish."
    );
  }
  if (g.auto_renew_enabled) {
    blockers_for_safe_arm.push("auto_renew_must_stay_false_without_explicit_consent");
    missing.push(
      "HAVKAR_ADS_AUTO_RENEW_ENABLED must stay false — packages are exact-duration one-time."
    );
  }

  /* Forfettario policy: automatic tax stays OFF on purpose — enabling it is a hard blocker. */
  if (g.automatic_tax_enabled) {
    blockers_for_safe_arm.push("automatic_tax_must_stay_false_under_forfettario_policy");
    missing.push(
      "Turn HAVKAR_ADS_AUTOMATIC_TAX back to false — forfettario does not authorize Stripe Tax auto-toggle."
    );
  } else {
    missing.push(
      "Italy forfettario (codice 2) recorded internal only — keep HAVKAR_ADS_AUTOMATIC_TAX=false (not a global exemption)."
    );
  }

  /* HAS-58: B2B VAT ID collection implemented — former blocker cleared. */
  cleared_blockers.push("b2b_vat_id_collection_not_implemented");
  /* Cross-border B2C is documented OFF until OSS + tax collection — no longer "uncertain". */
  cleared_blockers.push("cross_border_b2c_digital_ads_tax_treatment_uncertain");
  cleared_blockers.push("eu_b2c_digital_ads_off_until_oss_and_tax_collection");
  cleared_blockers.push("non_eu_ads_off_while_tax_unclear");
  /* Test-mode Stripe proofs + HAS-59 Owner Live paid/refund evidence (no re-run). */
  cleared_blockers.push("ads_package_webhook_test_paid_e2e_unproven");
  cleared_blockers.push("ads_package_refund_test_e2e_unproven");
  cleared_blockers.push("ads_package_webhook_live_paid_e2e_unproven");
  cleared_blockers.push("ads_package_refund_live_e2e_unproven");
  cleared_blockers.push("live_customer_charge_unproven");
  cleared_blockers.push("ads_to_finance_ledger_receipt_bridge_absent");
  /* HAS-73: FatturaPA/SdI still blocked by exact legal preconditions — not vague. */
  blockers_for_safe_arm.push(
    "fatturapa_awaiting_ade_forfettario_protocol_natura_bollo_footer"
  );
  blockers_for_safe_arm.push("sdi_live_submit_off_ade_portale_requires_owner_spid");
  blockers_for_safe_arm.push("invoice_legal_footer_unconfirmed");
  blockers_for_safe_arm.push("xlm_requires_separate_owner_ok");
  blockers_for_safe_arm.push("non_eu_limited_to_matrix_supportable_countries");
  if (!g.armed) {
    blockers_for_safe_arm.push("owner_go_live_flags_off");
  } else {
    cleared_blockers.push("owner_go_live_flags_off");
  }

  missing.push("XLM Ads path stays OFF until separate Owner OK.");
  missing.push(
    "HAS-59 Live paid→publish→refund→unpublish evidence preserved (pi_3UhmkFECWiUpELSP0WgC9OGf / re_3UhmkFECWiUpELSP01doMl7g) — no new Owner paid experiment."
  );
  missing.push(
    "FatturaPA tax invoice / SdI LIVE stay OFF until AdE forfettario protocollo/ricevuta (or accountant RF19 confirm) + Natura + Bollo + footer + tax_invoicing arm — Stripe receipt/invoice PDF is technical only."
  );
  missing.push(
    "Free AdE Portale Fatture e Corrispettivi (€0) available after XML unlock. PEC mailbox AUTH/NOOP was owner-confirmed on 23 December 2026; that success is not permission to send. SdI LIVE submit stays OFF until tax gates and Giovanni Fazio written approval."
  );
  missing.push(
    "HAS-73: EU B2C Ads armed under art. 59c €10k origin threshold (Prod Ads turnover €9.98; prior year 0); Stripe Tax OFF; OSS not required under threshold."
  );
  missing.push(
    "HAS-73: Non-EU Ads limited — US B2C/B2B armed; GB/CH/AU/CA/AE/IR and unlisted ISO2 stay OFF pending registration/payment proof."
  );
  missing.push(
    "HAS-73: Preserve IT B2C/B2B + EU B2B + EU B2C(threshold) + US — XLM remains code-blocked."
  );

  const matrix = tax.buildSellabilityMatrix(env);
  const armablePaths = matrix.summary.armable_paths || [];
  const hardRemaining = blockers_for_safe_arm.filter(
    (id) =>
      id !== "non_eu_limited_to_matrix_supportable_countries" &&
      id !== "owner_go_live_flags_off"
  );
  /* Ready for Owner arm when catalog bound, auto-tax off, and armable sellability paths exist. */
  const catalogOk = g.all_price_ids_present && g.stripe_secret_configured && !g.auto_renew_enabled && !g.automatic_tax_enabled;
  const readyForPartialArmReview = Boolean(catalogOk && armablePaths.length > 0);
  const commercialArmed = Boolean(g.armed && catalogOk);
  const checkoutArmDecision = commercialArmed
    ? "PARTIAL_IT_EU_B2B_EU_B2C_THRESHOLD_US_ARMED"
    : readyForPartialArmReview
      ? "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US"
      : "OFF";

  return {
    ok: true,
    ready_for_owner_arm: readyForPartialArmReview,
    ready_for_partial_arm_review: readyForPartialArmReview,
    armable_paths_when_owner_arms: armablePaths,
    checkout_arm_decision: checkoutArmDecision,
    commercial_checkout_armed: commercialArmed,
    tax_invoice_sdi_armed: false,
    safe_commercial_launch: commercialArmed,
    missing,
    blockers_for_safe_arm,
    cleared_blockers,
    hard_remaining_for_live_charge: hardRemaining,
    tax_policy,
    gates: g,
    has72: {
      ledger_receipt_bridge: true,
      fatturapa_attempt_on_paid: true,
      fake_sdi_forbidden: true,
      rf19_not_invented: true
    },
    has73: {
      eu_b2c_threshold_origin: true,
      non_eu_us: true,
      sdi_ade_portale_ops: true,
      packages_preserved: 6
    }
  };
}

function adsPackageCatalog(env) {
  const e = env || process.env;
  const gates = readGates(e);
  const packages = OWNER_FINAL_PACKAGES.map((pkg) => {
    const priceId = priceIdForPackage(e, pkg);
    const payable =
      !pkg.contractual_only &&
      Boolean(priceId) &&
      gates.sales_enabled &&
      gates.checkout_enabled &&
      gates.billing_enabled &&
      !gates.auto_renew_enabled;
    return {
      id: pkg.id,
      sku: pkg.sku,
      label_en: pkg.label_en,
      label_fa: pkg.label_fa,
      duration_days: pkg.duration_days,
      eur: pkg.eur,
      cents: pkg.cents,
      contractual_only: pkg.contractual_only,
      features_en: pkg.features_en,
      features_fa: pkg.features_fa,
      env_price: pkg.env_price,
      stripe_price_id_present: Boolean(priceId),
      stripe_price_id_bound: Boolean(priceId),
      payable: payable,
      checkout_available: payable,
      auto_renew: false,
      mode: "payment"
    };
  });
  return {
    ok: true,
    module: "ads",
    tariff_version_code: TARIFF_VERSION_CODE,
    currency: "EUR",
    packages,
    gates,
    honesty: {
      displayable_not_payable: true,
      no_auto_renew_without_consent: true,
      italy_tax_uncertain_off: !gates.automatic_tax_enabled,
      xlm_off: true,
      enterprise_contractual_only: true
    }
  };
}

function adsBillingStatus(env) {
  const catalog = adsPackageCatalog(env);
  const prereq = ownerPrerequisites(env);
  return {
    ok: true,
    action: "ads_billing_status",
    ...catalog,
    owner_prerequisites: prereq,
    charge_created: false,
    public_live_charging: Boolean(catalog.gates.armed),
    proven_payable_currency_count: catalog.gates.armed ? 1 : 0,
    proven_payable_currency_codes: catalog.gates.armed ? ["eur"] : []
  };
}

function buildCheckoutSessionParams({
  env,
  origin,
  userId,
  customerEmail,
  packageId,
  adId,
  paymentIntentId,
  explicitRenewConsent,
  customerCountry,
  customerType,
  vatId,
  companyName,
  codiceDestinatario,
  customerPec
}) {
  const e = env || process.env;
  const gates = readGates(e);
  const tax = require("./havkar-ads-tax-sellability.cjs");
  const pkg = packageById(packageId);
  if (!pkg) {
    return { ok: false, status: 400, error: "unknown_package", charge_created: false };
  }
  if (pkg.contractual_only) {
    return {
      ok: false,
      status: 403,
      error: "enterprise_contractual_only",
      charge_created: false,
      note: "Enterprise is contractual — no self-serve Checkout."
    };
  }
  if (gates.auto_renew_enabled || explicitRenewConsent === true) {
    return {
      ok: false,
      status: 403,
      error: "auto_renew_blocked",
      charge_created: false,
      note: "Ads packages are exact-duration one-time. Auto-renew requires separate Owner OK + explicit consent UX (not armed)."
    };
  }
  if (!gates.sales_enabled || !gates.checkout_enabled || !gates.billing_enabled) {
    return {
      ok: false,
      status: 403,
      error: "ADS_CHECKOUT_OFF",
      charge_created: false,
      owner_prerequisites: ownerPrerequisites(e),
      note: "Ads Checkout OFF until Owner arms sales+checkout+billing flags after Price bind (billing required so paid webhooks can publish)."
    };
  }
  if (gates.automatic_tax_enabled) {
    return {
      ok: false,
      status: 403,
      error: "automatic_tax_must_stay_false_under_forfettario_policy",
      charge_created: false,
      note: "Forfettario policy refuses Ads automatic_tax ON."
    };
  }

  const sell = tax.evaluateSellability({
    country: customerCountry,
    customer_type: customerType,
    vat_id: vatId,
    env: e,
    liveGatesArmed: true
  });
  if (!sell.ok || !sell.sellable_when_armed) {
    return {
      ok: false,
      status: sell.error === "customer_country_required" || sell.error === "customer_type_required"
        ? 400
        : 403,
      error: sell.error || "ADS_PATH_NOT_SELLABLE",
      charge_created: false,
      sellability: sell,
      note:
        "Ads Checkout refuses paths that are not documented-sellable (EU B2C / unclear non-EU stay OFF; EU B2B needs valid VAT ID)."
    };
  }

  const priceId = priceIdForPackage(e, pkg);
  if (!priceId) {
    return {
      ok: false,
      status: 503,
      error: "price_id_missing",
      charge_created: false,
      env_price: pkg.env_price
    };
  }
  if (!adId || !paymentIntentId || !userId) {
    return {
      ok: false,
      status: 400,
      error: "ad_id_intent_user_required",
      charge_created: false
    };
  }
  const base = String(origin || "https://havkar.online").replace(/\/$/, "");
  const country = tax.normalizeCountry(customerCountry);
  const ctype = tax.normalizeCustomerType(customerType);
  const company = String(companyName || "")
    .trim()
    .slice(0, 180);
  if (ctype === "b2b" && company.length < 2) {
    return {
      ok: false,
      status: 400,
      error: "company_name_required_for_b2b",
      charge_created: false,
      note: "EU/IT B2B Ads Checkout requires the customer legal / business name for invoice + tax ID collection."
    };
  }
  const {
    normalizeAdsInvoiceRouting
  } = require("./havkar-has129-einvoice-ui.cjs");
  const routing = normalizeAdsInvoiceRouting({
    customer_type: ctype,
    customer_country: country,
    codice_destinatario: codiceDestinatario,
    customer_pec: customerPec
  });
  if (!routing.ok) {
    return {
      ok: false,
      status: 400,
      error: routing.error || "invalid_sdi_routing_fields",
      charge_created: false,
      audit: routing.audit || null,
      note:
        "Codice Destinatario (7 alphanumeric; B2C default 0000000 only) and/or customer PEC required for Italian B2B. Values are validated server-side; not logged as PII."
    };
  }
  const vatNormalized =
    sell.vat && sell.vat.vat_id_normalized
      ? String(sell.vat.vat_id_normalized)
      : vatId
        ? String(vatId).trim().toUpperCase().replace(/[\s.\-]/g, "")
        : "";
  const params = {
    mode: "payment",
    success_url:
      base +
      "/ad-view.html?id=" +
      encodeURIComponent(String(adId)) +
      "&ads_pay=success",
    cancel_url:
      base +
      "/ad-view.html?id=" +
      encodeURIComponent(String(adId)) +
      "&ads_pay=cancel",
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: String(userId),
    billing_address_collection: "required",
    /* Persist Customer so invoice PDF + tax IDs attach after payment. */
    customer_creation: "always",
    invoice_creation: {
      enabled: true,
      invoice_data: {
        description:
          "HAVKAR Ads package " +
          String(pkg.sku) +
          " — " +
          String(pkg.duration_days) +
          " day(s) · EUR " +
          String(pkg.eur),
        metadata: {
          havkar_flow: "ads_package",
          ad_id: String(adId),
          ads_payment_intent_id: String(paymentIntentId),
          package_id: pkg.id,
          customer_country: country,
          customer_type: ctype,
          tariff_version: TARIFF_VERSION_CODE,
          customer_sdi_code: routing.codice_destinatario,
          customer_pec_present: routing.customer_pec ? "true" : "false",
          italian_sdi_claimed: "false",
          legal_issuance_enabled: "false"
        }
        /* Intentionally no forfettario/reverse-charge footer — accountant wording required. */
      }
    },
    metadata: {
      havkar_flow: "ads_package",
      ad_id: String(adId),
      ads_payment_intent_id: String(paymentIntentId),
      package_id: pkg.id,
      sku: pkg.sku,
      duration_days: String(pkg.duration_days),
      auto_renew: "false",
      tariff_version: TARIFF_VERSION_CODE,
      customer_country: country,
      customer_type: ctype,
      tax_status: String(sell.tax_status || ""),
      vat_id_provided: sell.vat && sell.vat.validated ? "true" : "false",
      company_name: company || "",
      invoice_creation: "true",
      italian_sdi_claimed: "false",
      legal_issuance_enabled: "false",
      customer_sdi_code: routing.codice_destinatario,
      customer_pec: routing.customer_pec || "",
      customer_pec_present: routing.customer_pec ? "true" : "false"
    },
    payment_intent_data: {
      metadata: {
        havkar_flow: "ads_package",
        ad_id: String(adId),
        ads_payment_intent_id: String(paymentIntentId),
        package_id: pkg.id,
        customer_country: country,
        customer_type: ctype,
        company_name: company || "",
        customer_sdi_code: routing.codice_destinatario,
        customer_pec: routing.customer_pec || "",
        legal_issuance_enabled: "false",
        italian_sdi_claimed: "false"
      }
    }
  };
  if (vatNormalized) {
    params.metadata.vat_id = vatNormalized;
    params.payment_intent_data.metadata.vat_id = vatNormalized;
  }
  if (customerEmail) params.customer_email = customerEmail;
  // B2B: collect business tax ID on Stripe-hosted Checkout (format-validated upstream for EU).
  if (ctype === "b2b" || sell.tax_id_collection) {
    params.tax_id_collection = { enabled: true };
    if (ctype === "b2b" && country !== "IT") {
      params.tax_id_collection.required = "if_supported";
    }
  }
  // Italy/Ads Tax honesty: forfettario preserved → automatic_tax stays OFF (never set here).
  return {
    ok: true,
    params,
    package: pkg,
    price_eur: pkg.eur,
    sellability: sell,
    company_name: company || null,
    invoice_routing: {
      codice_destinatario: routing.codice_destinatario,
      customer_pec_present: Boolean(routing.customer_pec),
      policy: routing.policy,
      storage: routing.storage,
      legal_issuance_enabled: false
    },
    idempotencyKey:
      "ads_pkg_" +
      String(paymentIntentId) +
      "_" +
      pkg.id +
      "_" +
      String(adId),
    security: {
      mode: "payment",
      auto_renew: false,
      automatic_tax: false,
      billing_address_collection: "required",
      customer_creation: "always",
      tax_id_collection: Boolean(params.tax_id_collection && params.tax_id_collection.enabled),
      invoice_creation: true,
      receipts: "Stripe-hosted",
      italian_sdi_claimed: false,
      legal_issuance_enabled: false,
      fx: "Stripe presentment when customer currency differs; list price EUR",
      idempotency: true,
      forfettario_preserved: true,
      no_pii_in_server_logs: true
    }
  };
}

function isAdsPackageEvent(event) {
  if (!event || !event.type) return false;
  const obj = event.data && event.data.object;
  const meta = (obj && obj.metadata) || {};
  if (String(meta.havkar_flow || "") === "ads_package") return true;
  if (
    event.type === "checkout.session.completed" &&
    String(meta.havkar_flow || "") === "ads_package"
  ) {
    return true;
  }
  if (
    (event.type === "charge.refunded" ||
      event.type === "charge.dispute.created" ||
      event.type === "payment_intent.payment_failed") &&
    String(meta.havkar_flow || "") === "ads_package"
  ) {
    return true;
  }
  return false;
}

async function applyVerifiedAdsPackageCheckout({ supabase, session, event }) {
  const meta = (session && session.metadata) || {};
  const intentId = Number(meta.ads_payment_intent_id);
  const adId = Number(meta.ad_id);
  const durationDays = Number(meta.duration_days) || 0;
  if (!Number.isSafeInteger(intentId) || intentId <= 0) {
    return { ok: false, error: "missing_intent", charge_applied: false };
  }
  if (session.payment_status && session.payment_status !== "paid") {
    return { ok: true, skipped: true, reason: "not_paid", charge_applied: false };
  }

  /* HAS-58: reconcile Stripe-collected billing country vs declared metadata;
     refuse publish when sellability would be OFF for the Stripe country. */
  const tax = require("./havkar-ads-tax-sellability.cjs");
  const details = (session && session.customer_details) || {};
  const stripeCountry = tax.normalizeCountry(
    details.address && details.address.country
  );
  const declaredCountry = tax.normalizeCountry(meta.customer_country);
  const declaredType = tax.normalizeCustomerType(meta.customer_type);
  if (
    stripeCountry &&
    declaredCountry &&
    stripeCountry !== declaredCountry
  ) {
    return {
      ok: false,
      error: "customer_country_mismatch",
      charge_applied: false,
      published: false,
      stripe_country: stripeCountry,
      declared_country: declaredCountry
    };
  }
  const countryForSell = stripeCountry || declaredCountry;
  const typeForSell = declaredType;
  if (countryForSell && typeForSell) {
    let vatFromSession = meta.vat_id || null;
    const taxIds = details.tax_ids || [];
    if ((!vatFromSession || !String(vatFromSession).trim()) && taxIds.length) {
      const first = taxIds[0];
      vatFromSession =
        (first && (first.value || first.tax_id || first.id)) || null;
    }
    const sell = tax.evaluateSellability({
      country: countryForSell,
      customer_type: typeForSell,
      vat_id: vatFromSession,
      env: process.env,
      liveGatesArmed: true
    });
    if (!sell.ok || !sell.sellable_when_armed) {
      return {
        ok: false,
        error: "ADS_PATH_NOT_SELLABLE_AT_WEBHOOK",
        charge_applied: false,
        published: false,
        sellability: {
          tax_status: sell.tax_status,
          country: countryForSell,
          customer_type: typeForSell
        }
      };
    }
  }

  const { data: existing } = await supabase
    .from("ad_package_payments")
    .select("id,status,ad_id,duration_days,user_id")
    .eq("id", intentId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "intent_not_found", charge_applied: false };
  }
  if (String(existing.status) === "paid") {
    return { ok: true, duplicate: true, charge_applied: false };
  }

  const days =
    Number(existing.duration_days) > 0
      ? Number(existing.duration_days)
      : durationDays;
  const starts = new Date();
  const ends = new Date(starts.getTime() + days * 86400000);

  const stripeCustomerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer && session.customer.id
        ? session.customer.id
        : null;
  const stripeInvoiceId =
    typeof session.invoice === "string"
      ? session.invoice
      : session.invoice && session.invoice.id
        ? session.invoice.id
        : null;
  const invoicePdf =
    session.invoice && typeof session.invoice === "object"
      ? session.invoice.invoice_pdf || null
      : null;
  const companyFromMeta = String(meta.company_name || "").trim() || null;
  let vatPersist = null;
  if (meta.vat_id) vatPersist = String(meta.vat_id).trim();
  else if (details.tax_ids && details.tax_ids.length) {
    const first = details.tax_ids[0];
    vatPersist = String((first && (first.value || first.tax_id)) || "").trim() || null;
  }

  await supabase
    .from("ad_package_payments")
    .update({
      status: "paid",
      paid_at: starts.toISOString(),
      stripe_session_id: session.id,
      stripe_payment_intent_id:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent && session.payment_intent.id
            ? session.payment_intent.id
            : null,
      livemode: Boolean(event && event.livemode),
      stripe_customer_id: stripeCustomerId,
      stripe_invoice_id: stripeInvoiceId,
      invoice_pdf: invoicePdf,
      company_name: companyFromMeta,
      vat_id: vatPersist || undefined,
      customer_country: countryForSell || undefined,
      customer_type: typeForSell || undefined
    })
    .eq("id", intentId)
    .neq("status", "paid");

  const publishAdId = Number(existing.ad_id) || adId;
  if (Number.isSafeInteger(publishAdId) && publishAdId > 0) {
    await supabase
      .from("ads")
      .update({
        status: "active",
        financial_phase: "publish",
        starts_at: starts.toISOString(),
        expires_at: ends.toISOString()
      })
      .eq("id", publishAdId)
      .eq("listing_surface", "advertising");

    await supabase.from("ad_audit_events").insert({
      ad_id: publishAdId,
      actor_id: existing.user_id || null,
      action: "package_paid_publish",
      meta: {
        intent_id: intentId,
        session_id: session.id,
        duration_days: days,
        package_id: meta.package_id || null
      }
    });
  }

  return {
    ok: true,
    charge_applied: true,
    published: true,
    ad_id: publishAdId,
    duration_days: days,
    expires_at: ends.toISOString()
  };
}

async function applyVerifiedAdsPackageBillingEvent({ supabase, event }) {
  const type = String(event.type || "");
  const obj = event.data && event.data.object;
  const meta = (obj && obj.metadata) || {};
  const intentId = Number(meta.ads_payment_intent_id);

  if (type === "payment_intent.payment_failed") {
    if (Number.isSafeInteger(intentId) && intentId > 0) {
      await supabase
        .from("ad_package_payments")
        .update({ status: "failed" })
        .eq("id", intentId)
        .in("status", ["created", "checkout_open"]);
    }
    return { ok: true, failure_recorded: true, charge_applied: false };
  }

  if (type === "charge.refunded") {
    let row = null;
    if (Number.isSafeInteger(intentId) && intentId > 0) {
      const loaded = await supabase
        .from("ad_package_payments")
        .select("id,ad_id,status")
        .eq("id", intentId)
        .maybeSingle();
      row = loaded && loaded.data;
    }
    // Charge metadata may omit ads_payment_intent_id — resolve via PI / session.
    if (!row) {
      const piId =
        typeof obj.payment_intent === "string"
          ? obj.payment_intent
          : obj.payment_intent && obj.payment_intent.id
            ? obj.payment_intent.id
            : String(meta.ads_payment_intent_stripe || "");
      if (piId) {
        const byPi = await supabase
          .from("ad_package_payments")
          .select("id,ad_id,status")
          .eq("stripe_payment_intent_id", piId)
          .maybeSingle();
        row = byPi && byPi.data;
      }
    }
    if (!row && obj.checkout_session) {
      const sessionId =
        typeof obj.checkout_session === "string"
          ? obj.checkout_session
          : obj.checkout_session.id;
      if (sessionId) {
        const bySession = await supabase
          .from("ad_package_payments")
          .select("id,ad_id,status")
          .eq("stripe_session_id", sessionId)
          .maybeSingle();
        row = bySession && bySession.data;
      }
    }
    if (row) {
      await supabase
        .from("ad_package_payments")
        .update({ status: "refunded" })
        .eq("id", row.id);
      if (row.ad_id) {
        await supabase
          .from("ads")
          .update({
            status: "ended",
            financial_phase: "archived"
          })
          .eq("id", row.ad_id)
          .eq("listing_surface", "advertising");
      }
      return { ok: true, refund_recorded: true, charge_applied: false };
    }
    return {
      ok: true,
      refund_recorded: false,
      unresolved_refund: true,
      charge_applied: false
    };
  }

  return { ok: true, ignored: true, charge_applied: false };
}

/**
 * Idempotent Stripe Live Product/Price registration via lookup_key.
 * Never creates charges. One-time prices only (no recurring).
 */
async function registerStripeCatalog({ stripe, env }) {
  const results = [];
  for (const pkg of OWNER_FINAL_PACKAGES) {
    if (pkg.contractual_only) {
      results.push({
        package: pkg.id,
        ok: true,
        skipped: true,
        contractual_only: true,
        charge_created: false
      });
      continue;
    }
    const existingEnv = priceIdForPackage(env, pkg);
    if (existingEnv) {
      results.push({
        package: pkg.id,
        ok: true,
        skipped: true,
        price_id: existingEnv,
        env_price: pkg.env_price,
        note: "env_already_bound",
        charge_created: false
      });
      continue;
    }
    try {
      let priceId = null;
      try {
        const found = await stripe.prices.list({
          lookup_keys: [pkg.lookup_key],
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
          name: pkg.product_name,
          description:
            "Owner FINAL Ads package EUR " +
            pkg.eur +
            " / " +
            pkg.duration_days +
            "d one-time. Exact duration. No auto-renew. Checkout gated.",
          metadata: {
            havkar_flow: "ads_package",
            havkar_package: pkg.id,
            havkar_sku: pkg.sku,
            havkar_eur: String(pkg.eur),
            duration_days: String(pkg.duration_days),
            owner_price_final: "true",
            auto_renew: "false"
          },
          default_price_data: {
            currency: "eur",
            unit_amount: pkg.cents,
            tax_behavior: "exclusive",
            metadata: {
              havkar_flow: "ads_package",
              havkar_package: pkg.id,
              lookup_key: pkg.lookup_key,
              duration_days: String(pkg.duration_days)
            }
          }
        });
        priceId = product.default_price;
        if (priceId && typeof priceId === "object") priceId = priceId.id;
        if (priceId) {
          try {
            await stripe.prices.update(priceId, {
              lookup_key: pkg.lookup_key,
              transfer_lookup_key: true
            });
          } catch (_lk) {
            /* non-fatal */
          }
        }
      }
      results.push({
        package: pkg.id,
        ok: true,
        price_id: priceId,
        env_price: pkg.env_price,
        eur: pkg.eur,
        duration_days: pkg.duration_days,
        tax_behavior: "exclusive",
        mode: "one_time",
        charge_created: false
      });
    } catch (err) {
      results.push({
        package: pkg.id,
        ok: false,
        error: String((err && err.message) || "register_failed").slice(0, 200),
        charge_created: false
      });
    }
  }
  return {
    ok: results.every((r) => r.ok || r.skipped),
    action: "ads_package_register_catalog",
    charge_created: false,
    invented_fees: false,
    tax_behavior: "exclusive",
    automatic_tax_on_checkout: false,
    italy_tax_uncertain_off: true,
    results
  };
}

module.exports = {
  OWNER_FINAL_PACKAGES,
  TARIFF_VERSION_CODE,
  readGates,
  ownerPrerequisites,
  adsPackageCatalog,
  adsBillingStatus,
  buildCheckoutSessionParams,
  isAdsPackageEvent,
  applyVerifiedAdsPackageCheckout,
  applyVerifiedAdsPackageBillingEvent,
  registerStripeCatalog,
  packageById,
  priceIdForPackage
};
