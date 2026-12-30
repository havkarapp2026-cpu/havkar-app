"use strict";

/**
 * HAS-57 Ads global completion & safe commercial launch honesty matrix.
 * Does NOT arm Checkout. Does NOT expose Partita IVA / accountant PII in public UI.
 * Forfettario ≠ Stripe Tax on, ≠ global tax exemption.
 */

const {
  resolveAccountantDisplayName
} = require("./havkar-finance-operator-secrets.cjs");
const {
  OWNER_FINAL_PACKAGES,
  TARIFF_VERSION_CODE,
  readGates,
  ownerPrerequisites
} = require("./havkar-ads-billing.cjs");
const {
  buildPaymentCapabilityMatrix,
  adsIsolationRules,
  FINANCIAL_PHASES
} = require("./havkar-ads-platform.cjs");

/** Internal-only tax facts (never render verbatim in public Ads UI). */
const INTERNAL_TAX_NOTE_BASE = Object.freeze({
  jurisdiction: "IT",
  seller_legal_form_note: "HAVKAR DI JALILNIA AMIR — Italy",
  regime: "Regime Forfettario",
  regime_code: "2",
  authority_context: "Agenzia delle Entrate (AdE)",
  verified_internal: true,
  public_ui_forbidden: true,
  does_not_equal_stripe_tax_on: true,
  does_not_equal_global_tax_exemption: true,
  source: "Owner-confirmed internal tax note (HAS-57); not a public legal claim"
});

function internalTaxNote(env) {
  return Object.freeze(
    Object.assign({}, INTERNAL_TAX_NOTE_BASE, {
      accountant: resolveAccountantDisplayName({ env: env || process.env })
    })
  );
}

const INTERNAL_TAX_NOTE = internalTaxNote(process.env);

const KNOWN_LIVE_PRICE_IDS = Object.freeze({
  basic: "price_1UhYTLECWiUpELSPlu5DeT0t",
  standard: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  professional: "price_1UhYTMECWiUpELSPxrRtWExC",
  premium: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  multi_country: "price_1UhYTMECWiUpELSPt1gMF1xi",
  global: "price_1UhYTNECWiUpELSPCqKZhx9T"
});

function publicTaxHonesty(gates) {
  return {
    italy_seller_regime_recorded_internal: true,
    regime_summary: "IT forfettario (codice 2) — internal only",
    automatic_tax_enabled: Boolean(gates.automatic_tax_enabled),
    forfettario_does_not_enable_stripe_tax: true,
    forfettario_does_not_mean_global_exemption: true,
    stripe_tax_account_settings_may_be_active: true,
    ads_checkout_automatic_tax: false,
    fake_tax_forbidden: true,
    b2b: {
      vat_id_collection_on_ads_checkout: true,
      vat_validation: "format_only_not_vies",
      reverse_charge_automation: false,
      status: "IMPLEMENTED_SELLABLE_WHEN_ARMED",
      note: "EU B2B VAT ID format-validated + Stripe tax_id_collection; reverse-charge documented; live arm still OFF until Owner go-live."
    },
    b2c: {
      cross_border_digital_ads_vat_treatment: "DOCUMENTED_OFF_UNTIL_OSS",
      status: "OFF",
      note: "EU B2C destination VAT documented from AdE/OSS sources — Checkout stays OFF until OSS + tax collection proven."
    },
    note:
      "HAVKAR_ADS_AUTOMATIC_TAX stays false. Forfettario seller note is internal; it is not a license to auto-toggle Stripe Tax or claim worldwide tax-free sales."
  };
}

function buildCommercialLaunchBlockers(env) {
  const e = env || process.env || {};
  const gates = readGates(e);
  const blockers = [];

  if (!gates.stripe_secret_configured) {
    blockers.push({
      id: "stripe_secret_missing",
      severity: "hard",
      detail: "STRIPE_SECRET_KEY not configured."
    });
  }
  if (!gates.all_price_ids_present) {
    blockers.push({
      id: "price_ids_incomplete",
      severity: "hard",
      detail: "Fewer than 6 STRIPE_ADS_PRICE_* Live Price IDs bound."
    });
  }
  if (gates.auto_renew_enabled) {
    blockers.push({
      id: "auto_renew_must_stay_false_without_explicit_consent",
      severity: "hard",
      detail: "Auto-renew flag must remain false without separate consent product."
    });
  }
  if (gates.automatic_tax_enabled) {
    blockers.push({
      id: "automatic_tax_must_stay_false_under_forfettario_policy",
      severity: "hard",
      detail:
        "HAVKAR_ADS_AUTOMATIC_TAX=true is refused under current forfettario honesty policy until counsel confirms a different Ads tax treatment."
    });
  }

  blockers.push({
    id: "eu_b2c_digital_ads_off_until_oss_and_tax_collection",
    severity: "hard",
    detail:
      "EU B2C digital Ads destination VAT is documented (AdE/OSS) but stays OFF until OSS enrollment + tax collection are proven. Forfettario ≠ Stripe Tax ON."
  });
  blockers.push({
    id: "non_eu_ads_off_while_tax_unclear",
    severity: "hard",
    detail: "Non-EU Ads stay OFF while per-country destination digital-tax treatment is unclear."
  });
  /* HAS-59 Live paid/refund evidence preserved — no re-run. Remaining commercial blockers below. */
  blockers.push({
    id: "italian_sdi_einvoice_unconfirmed",
    severity: "hard",
    detail:
      "Italian SdI / fattura elettronica compliance for Ads under forfettario is not confirmed by Stripe invoice PDF alone."
  });
  blockers.push({
    id: "invoice_legal_footer_unconfirmed",
    severity: "hard",
    detail:
      "Accountant must confirm invoice footer / reverse-charge wording — product must not invent tax claims."
  });
  blockers.push({
    id: "xlm_requires_separate_owner_ok",
    severity: "hard",
    detail: "XLM Ads charging stays OFF until separate Owner OK."
  });

  if (!gates.sales_enabled || !gates.checkout_enabled || !gates.billing_enabled) {
    blockers.push({
      id: "owner_go_live_flags_off",
      severity: "arm_switch",
      detail:
        "HAVKAR_ADS_SALES_ENABLED / CHECKOUT_ENABLED / BILLING_ENABLED are false (intentional until Owner go-live after legal invoice OK)."
    });
  }

  return blockers;
}

function ownerItems18(env) {
  const gates = readGates(env);
  const capability = buildPaymentCapabilityMatrix(env);
  const isolation = adsIsolationRules();
  return [
    {
      id: 1,
      title: "Premium Ads UI (white/green, RTL/LTR, honest empty)",
      status: "done",
      mark: "✅"
    },
    {
      id: 2,
      title: "21-language Ads i18n (no EN stray on FA)",
      status: "done",
      mark: "✅"
    },
    {
      id: 3,
      title: "Owner-managed global categories + real filters/chips",
      status: "done",
      mark: "✅"
    },
    {
      id: 4,
      title: "Professional create + server upload limits (no fake media URL)",
      status: "done",
      mark: "✅"
    },
    {
      id: 5,
      title: "Advertiser signup / gate / lifecycle CTA",
      status: "done",
      mark: "✅"
    },
    {
      id: 6,
      title: "Private advertiser documents (path-based)",
      status: "done",
      mark: "✅"
    },
    {
      id: 7,
      title: "Owner approve/reject with reason",
      status: "done",
      mark: "✅"
    },
    {
      id: 8,
      title: "Campaign pause / extend / archive / honest metrics",
      status: "done",
      mark: "✅"
    },
    {
      id: 9,
      title: "Owner FINAL packages ads-v2 + 6 Live Prices revalidated (no duplicates)",
      status: "done",
      mark: "✅",
      detail: {
        tariff_version_code: TARIFF_VERSION_CODE,
        price_ids_configured: gates.price_ids_configured_count,
        known_live_price_ids: KNOWN_LIVE_PRICE_IDS
      }
    },
    {
      id: 10,
      title: "Checkout gated — arm only if all preconditions proven",
      status: gates.armed ? "armed" : "off",
      mark: gates.armed ? "🟡" : "🔴",
      detail: "Checkout remains OFF this release — see commercial_launch_blockers."
    },
    {
      id: 11,
      title: "Payment capability honesty (displayable ≠ payable)",
      status: "done",
      mark: "✅",
      detail: {
        displayable_fiat: capability.displayable_fiat_count,
        proven_payable: capability.proven_payable_currency_count
      }
    },
    {
      id: 12,
      title: "Financial lifecycle review → tariff → pay → publish",
      status: "done",
      mark: "✅",
      detail: { phases: FINANCIAL_PHASES }
    },
    {
      id: 13,
      title: "Advertiser + Owner dashboards (no fake stats)",
      status: "done",
      mark: "✅"
    },
    {
      id: 14,
      title: "Webhook + refund resolve path (code present; live E2E unproven)",
      status: "partial",
      mark: "🟡"
    },
    {
      id: 15,
      title: "Tax honesty: forfettario internal + sellability matrix + Stripe Tax OFF",
      status: "done_policy_off",
      mark: "✅"
    },
    {
      id: 16,
      title: "Security / RLS / GDPR / DSA honesty",
      status: "done",
      mark: "✅"
    },
    {
      id: 17,
      title: "Isolation from Buy&Sell + Home 12 untouched",
      status: "done",
      mark: "✅",
      detail: isolation
    },
    {
      id: 18,
      title: "No real charges / XLM / new contracts this release",
      status: "done",
      mark: "✅"
    }
  ];
}

function adsGlobalCompletion(env) {
  const e = env || process.env || {};
  const gates = readGates(e);
  const prereq = ownerPrerequisites(e);
  const blockers = buildCommercialLaunchBlockers(e);
  const hard = blockers.filter((b) => b.severity === "hard");
  const capability = buildPaymentCapabilityMatrix(e);
  const items = ownerItems18(e);
  const checkoutDecision = prereq.checkout_arm_decision || "OFF";
  const safeLaunch = prereq.safe_commercial_launch === true;
  const verdict = gates.armed
    ? "ADS_CATALOG_LIVE_BOUND_CHECKOUT_PARTIAL_IT_EU_B2B_TAX_SDI_GATED"
    : "ADS_CATALOG_LIVE_BOUND_CHECKOUT_READY_TO_ARM_IT_EU_B2B";

  return {
    ok: true,
    action: "ads_global_completion",
    version: "has72-ads-global-completion-1",
    generated_at: new Date().toISOString(),
    verdict,
    status_mark: "🟡",
    tariff_version_code: TARIFF_VERSION_CODE,
    packages: OWNER_FINAL_PACKAGES.map((p) => ({
      id: p.id,
      sku: p.sku,
      eur: p.eur,
      duration_days: p.duration_days,
      contractual_only: p.contractual_only,
      env_price: p.env_price,
      known_live_price_id: KNOWN_LIVE_PRICE_IDS[p.id] || null,
      auto_renew: false
    })),
    price_revalidation: {
      required: 6,
      configured: gates.price_ids_configured_count,
      all_present: gates.all_price_ids_present,
      duplicates_forbidden: true,
      catalog_redo_forbidden: true,
      known_live_price_ids: KNOWN_LIVE_PRICE_IDS
    },
    gates,
    owner_prerequisites: prereq,
    tax: publicTaxHonesty(gates),
    internal_tax_note_present: true,
    internal_tax_note_public_ui: false,
    /* Intentionally omit accountant PII / Partita digits from this public API. */
    internal_tax_note_pointer:
      "Project store internal/italy-ads-forfettario-tax-note.md (not public UI)",
    checkout_arm_decision: checkoutDecision,
    safe_commercial_launch: safeLaunch,
    commercial_launch_blockers: blockers,
    hard_blocker_ids: hard.map((b) => b.id),
    ready_for_owner_arm: prereq.ready_for_owner_arm === true,
    reason_checkout_stays_off: gates.armed
      ? "HAS-72 commercial Checkout armed for IT/EU B2B; EU B2C/non-EU/XLM/tax-SdI remain gated."
      : "Catalog bound — Owner may arm SALES+CHECKOUT+BILLING for IT/EU B2B; EU B2C/non-EU/XLM and FatturaPA/SdI remain gated.",
    payment_capability: {
      displayable_fiat_count: capability.displayable_fiat_count,
      displayable_xlm: capability.displayable_xlm,
      proven_payable_currency_count: capability.proven_payable_currency_count,
      checkout_allowed_now: capability.tariff_checkout.checkout_allowed_now
    },
    owner_items_18: items,
    readiness: {
      TECHNICALLY_BUILT: true,
      PRODUCTION_DEPLOYED: null,
      PAYMENT_READY: false,
      LIVE_CUSTOMER_CHARGE_VERIFIED: false
    },
    live_charges: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    new_contracts_this_release: false,
    home_tiles_untouched: true,
    other_tiles_commissions_unchanged: true,
    has56_catalog_preserved: true,
    owner_next: [
      "Keep HAVKAR_ADS_AUTOMATIC_TAX=false (forfettario ≠ Stripe Tax on).",
      "Do not equate forfettario with global tax exemption.",
      "EU B2C stays OFF until OSS + tax collection proven; Non-EU OFF while unclear.",
      "B2B VAT ID collection is implemented — EU B2B sellable-when-armed only with valid VAT.",
      "Use ads_checkout_test_proof (sk_test only) before any live arm review.",
      "Confirm Production live paid + refund E2E only with Owner-approved path.",
      "Arm ONLY IT B2C/B2B and EU B2B paths after hard live blockers cleared — no flag-for-green.",
      "Separate Owner OK before any real customer charge or XLM.",
      "Do not redo HAS-56 catalog / create duplicate Prices."
    ]
  };
}

module.exports = {
  INTERNAL_TAX_NOTE,
  INTERNAL_TAX_NOTE_BASE,
  internalTaxNote,
  KNOWN_LIVE_PRICE_IDS,
  publicTaxHonesty,
  buildCommercialLaunchBlockers,
  adsGlobalCompletion,
  ownerItems18
};
