"use strict";

/**
 * HAS-60 Ads commercial launch readiness (Italy + EU B2B).
 * Preserves HAS-59 Live evidence — does NOT arm public Checkout or invent tax.
 */

const {
  OWNER_FINAL_PACKAGES,
  TARIFF_VERSION_CODE,
  readGates,
  ownerPrerequisites
} = require("./havkar-ads-billing.cjs");
const {
  buildSellabilityMatrix,
  forfettarioPolicy,
  OFFICIAL_SOURCES
} = require("./havkar-ads-tax-sellability.cjs");
const {
  adsPaymentBlockersResolution
} = require("./havkar-ads-payment-blockers.cjs");
const {
  KNOWN_LIVE_PRICE_IDS
} = require("./havkar-ads-global-completion.cjs");

function adsCommercialLaunchReadiness(env) {
  const e = env || process.env || {};
  const gates = readGates(e);
  const prereq = ownerPrerequisites(e);
  const sell = buildSellabilityMatrix(e);
  const policy = forfettarioPolicy(e);
  const blockers = adsPaymentBlockersResolution(e);
  const HAS59_LIVE_EVIDENCE = blockers.has59_live_evidence;

  const italyReady =
    sell.summary.armable_paths.includes("IT/b2c") &&
    sell.summary.armable_paths.includes("IT/b2b") &&
    policy.forfettario_preserved &&
    !policy.automatic_tax_enabled &&
    gates.all_price_ids_present;

  const euB2bReady =
    sell.b2b_vat_id_collection &&
    sell.b2b_vat_id_collection.implemented === true &&
    (sell.summary.armable_paths || []).some(
      (p) => p !== "IT/b2c" && p !== "IT/b2b" && String(p).endsWith("/b2b")
    );

  const invoice = {
    stripe_hosted_receipt: true,
    stripe_checkout_invoice_creation: true,
    customer_country_type_vat_collected: true,
    billing_address_required: true,
    b2b_company_name_collected: true,
    italian_sdi_einvoice: false,
    italian_sdi_einvoice_status: "UNCONFIRMED_BLOCKED",
    legal_invoice_provider_connected: false,
    finance_sdi_architecture_present: true,
    finance_sdi_live_transmission: false,
    forfettario_footer_on_customer_docs: false,
    forfettario_footer_status: "OWNER_ACCOUNTANT_WORDING_REQUIRED",
    has61_inventory_action: "ads_invoicing_tax_compliance",
    note:
      "Stripe receipt + post-payment invoice PDF are technical issuance paths. They are NOT claimed as Italian SdI/fattura elettronica compliance. HAS-61 inventory confirms finance SdI tables exist but gates/provider are OFF. Do not invent IVA lines or forfettario legal footer without Owner/accountant OK."
  };

  const remaining = [
    {
      id: "owner_go_live_flags_off",
      mark: "🔴",
      detail:
        "SALES/CHECKOUT/BILLING remain false until Owner final OK. AUTO_RENEW must stay false."
    },
    {
      id: "italian_sdi_einvoice_unconfirmed",
      mark: "🔴",
      detail:
        "Italian electronic invoicing (SdI / fattura elettronica) path not confirmed as satisfied by Stripe invoice PDF alone."
    },
    {
      id: "invoice_legal_footer_unconfirmed",
      mark: "🟡",
      detail:
        "Accountant must confirm any forfettario / reverse-charge wording on customer invoices. Product must not invent tax claims."
    },
    {
      id: "eu_b2c_digital_ads_off_until_oss_and_tax_collection",
      mark: "🔴",
      detail: "EU B2C stays OFF until OSS + tax collection proven."
    },
    {
      id: "non_eu_ads_off_while_tax_unclear",
      mark: "🔴",
      detail: "Non-EU stays OFF while destination digital tax unclear."
    },
    {
      id: "xlm_requires_separate_owner_ok",
      mark: "🔴",
      detail: "XLM Ads path stays OFF."
    },
    {
      id: "public_customer_charge_after_arm_unrun",
      mark: "🟡",
      detail:
        "HAS-59 Owner Live verify proved paid→publish→refund→unpublish. Public customer Checkout still intentionally OFF — no new paid experiment."
    }
  ];

  const safeCommercialLaunch = false;
  const readyForOwnerArm =
    italyReady &&
    euB2bReady &&
    gates.all_price_ids_present &&
    !gates.automatic_tax_enabled &&
    !gates.auto_renew_enabled &&
    !gates.armed &&
    invoice.stripe_checkout_invoice_creation === true;

  return {
    ok: true,
    action: "ads_commercial_launch_readiness",
    version: "has60-ads-commercial-launch-1",
    generated_at: new Date().toISOString(),
    verdict: "ADS_COMMERCIAL_READY_WHEN_OWNER_ARMS_IT_AND_EU_B2B_CHECKOUT_OFF",
    status_mark: "🟡",
    tariff_version_code: TARIFF_VERSION_CODE,
    has56_catalog_preserved: true,
    has59_live_evidence_preserved: true,
    has59_live_evidence: HAS59_LIVE_EVIDENCE,
    owner_price_ids: KNOWN_LIVE_PRICE_IDS,
    packages: OWNER_FINAL_PACKAGES.filter((p) => !p.contractual_only).map(
      (p) => ({
        id: p.id,
        sku: p.sku,
        eur: p.eur,
        duration_days: p.duration_days,
        auto_renew: false
      })
    ),
    gates,
    forfettario_policy: policy,
    official_tax_sources: OFFICIAL_SOURCES,
    italy: {
      mark: italyReady ? "✅" : "🔴",
      sellable_when_armed: italyReady,
      paths: ["IT/b2c", "IT/b2b"],
      automatic_tax: false,
      note: "Domestic forfettario paths documented; public Checkout still OFF."
    },
    eu_b2b: {
      mark: euB2bReady ? "✅" : "🔴",
      sellable_when_armed: euB2bReady,
      vat_format_validation: true,
      vies_live_claimed: false,
      stripe_tax_id_collection: true,
      reverse_charge_via_stripe_tax: false,
      note: "EU non-IT B2B armable-when-armed with format-valid VAT."
    },
    tax_invoice: {
      mark: "🟡",
      ...invoice,
      eu_b2c: "OFF",
      non_eu: "OFF",
      xlm: "OFF"
    },
    public_payment: {
      mark: "🔴",
      sales_enabled: gates.sales_enabled,
      checkout_enabled: gates.checkout_enabled,
      billing_enabled: gates.billing_enabled,
      auto_renew_enabled: gates.auto_renew_enabled,
      automatic_tax_enabled: gates.automatic_tax_enabled,
      armed: gates.armed,
      note: "Do NOT arm without Owner final OK."
    },
    purchase_path: {
      advertiser_registration: "profile.html business_applications",
      owner_review: true,
      tariff_select: true,
      pay_collects_country_type_vat_company: true,
      stripe_checkout: "gated_by_owner_flags",
      webhook_paid_publish: "proven_has59",
      refund_unpublish: "proven_has59"
    },
    sellability_summary: sell.summary,
    payment_blockers_hard_ids: blockers.hard_blocker_ids,
    remaining_blockers: remaining,
    owner_prerequisites: prereq,
    checkout_arm_decision: "OFF",
    safe_commercial_launch: safeCommercialLaunch,
    ready_for_owner_arm_review: readyForOwnerArm,
    live_charges_this_release: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    owner_decisions_required: [
      "Confirm Italian SdI / e-invoice obligation for Ads sales under forfettario (accountant).",
      "If SdI required: connect a legal e-invoice provider/intermediary (none connected in repo today).",
      "Confirm exact invoice footer / reverse-charge wording (accountant) — product will not invent tax claims.",
      "Confirm whether live VIES is required beyond format-only VAT validation.",
      "After technical + legal OK: arm SALES+CHECKOUT+BILLING together for IT + EU B2B only; keep AUTO_RENEW=false and AUTOMATIC_TAX=false.",
      "Keep EU B2C / Non-EU / XLM OFF until separate OK.",
      "Do not authorize new paid Live experiments unless separately requested."
    ],
    readiness: {
      TECHNICALLY_BUILT: true,
      PRODUCTION_DEPLOYED: null,
      ITALY_SELLABLE_WHEN_ARMED: italyReady,
      EU_B2B_SELLABLE_WHEN_ARMED: euB2bReady,
      TAX_INVOICE: "PARTIAL_STRIPE_RECEIPT_INVOICE_SDI_UNCONFIRMED",
      PUBLIC_PAYMENT: false,
      LIVE_HAS59_EVIDENCE_PRESERVED: true,
      SAFE_COMMERCIAL_LAUNCH: false
    }
  };
}

module.exports = {
  adsCommercialLaunchReadiness
};
