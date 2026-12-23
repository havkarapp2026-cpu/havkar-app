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

  const remaining = [];
  if (!gates.armed) {
    remaining.push({
      id: "owner_go_live_flags_off",
      mark: "🔴",
      detail:
        "SALES/CHECKOUT/BILLING remain false until Owner final OK. AUTO_RENEW must stay false."
    });
  }
  const has73 = require("./havkar-has73-international-sales.cjs");
  const threshold = has73.evaluateOssThreshold();
  const euB2cCountries = has73.armedEuB2cCountries(e, threshold);
  const nonEuArmed = has73.armedNonEuCountries(e);
  const euB2cReady = euB2cCountries.length > 0;
  const nonEuReady = nonEuArmed.length > 0;

  remaining.push(
    {
      id: "fatturapa_awaiting_ade_forfettario_protocol_natura_bollo_footer",
      mark: "🔴",
      detail:
        "Missing AdE forfettario protocollo/ricevuta (AA9 request ≠ accession; Esito 03/11/2026 = Camera registration) + Natura/Bollo/footer confirms + tax_invoicing arm. Stripe receipt is technical only."
    },
    {
      id: "sdi_live_submit_off_ade_portale_requires_owner_spid",
      mark: "🔴",
      detail:
        "SdI LIVE submit OFF. Free AdE Portale path (€0). PEC mailbox AUTH/NOOP was owner-confirmed on 23 December 2026; that success is not permission to send. Tax gates and Giovanni Fazio written approval still block official send."
    },
    {
      id: "invoice_legal_footer_unconfirmed",
      mark: "🟡",
      detail:
        "Exact approved Italian legal footer text missing — product refuses to invent forfettario wording."
    },
    {
      id: "xlm_requires_separate_owner_ok",
      mark: "🔴",
      detail: "XLM Ads path stays OFF."
    },
    {
      id: "non_eu_limited_to_matrix_supportable_countries",
      mark: "🟡",
      detail:
        "Non-EU limited to matrix (US armed). GB/CH/AU/CA/AE/IR and unlisted ISO2 OFF — no global claim."
    }
  );

  const readyForOwnerArm =
    italyReady &&
    euB2bReady &&
    gates.all_price_ids_present &&
    !gates.automatic_tax_enabled &&
    !gates.auto_renew_enabled &&
    invoice.stripe_checkout_invoice_creation === true;
  const commercialArmed = Boolean(gates.armed && readyForOwnerArm);
  const safeCommercialLaunch = commercialArmed;
  const checkoutArmDecision = commercialArmed
    ? "PARTIAL_IT_EU_B2B_EU_B2C_THRESHOLD_US_ARMED"
    : readyForOwnerArm
      ? "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US"
      : "OFF";
  const verdict = commercialArmed
    ? "ADS_COMMERCIAL_PARTIAL_LIVE_IT_EU_B2B_EU_B2C_THRESHOLD_US_TAX_SDI_GATED"
    : "ADS_COMMERCIAL_READY_WHEN_OWNER_ARMS_CHECKOUT_OFF";

  return {
    ok: true,
    action: "ads_commercial_launch_readiness",
    version: "has73-ads-commercial-international-1",
    generated_at: new Date().toISOString(),
    verdict: verdict,
    status_mark: commercialArmed ? "🟡" : "🟡",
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
      note: commercialArmed
        ? "Domestic forfettario paths armed for Stripe Checkout (tax invoice/SdI still gated by exact legal preconditions)."
        : "Domestic forfettario paths documented; public Checkout still OFF."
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
    eu_b2c: {
      mark: euB2cReady ? "✅" : "🔴",
      sellable_when_armed: euB2cReady,
      countries_armed: euB2cCountries,
      threshold: threshold,
      tax_treatment: "origin_IT_forfettario_no_iva_under_art_59c",
      note: euB2cReady
        ? "HAS-73: EU B2C electronic Ads armed under €10k origin threshold (OSS not required under threshold)."
        : "EU B2C OFF — threshold fail or origin arm disabled."
    },
    non_eu: {
      mark: nonEuReady ? "✅" : "🔴",
      sellable_when_armed: nonEuReady,
      countries_armed: nonEuArmed,
      note: nonEuReady
        ? "HAS-73: Non-EU limited arm — US B2C/B2B only."
        : "Non-EU OFF."
    },
    tax_invoice: {
      mark: "🟡",
      ...invoice,
      eu_b2c: euB2cReady ? "ARMED_ORIGIN_THRESHOLD" : "OFF",
      non_eu: nonEuReady ? "US_ONLY" : "OFF",
      xlm: "OFF",
      ads_finance_bridge: true,
      sdi_accepted_never_faked: true
    },
    public_payment: {
      mark: commercialArmed ? "✅" : "🔴",
      sales_enabled: gates.sales_enabled,
      checkout_enabled: gates.checkout_enabled,
      billing_enabled: gates.billing_enabled,
      auto_renew_enabled: gates.auto_renew_enabled,
      automatic_tax_enabled: gates.automatic_tax_enabled,
      armed: gates.armed,
      note: commercialArmed
        ? "HAS-73: IT B2C/B2B + EU B2B + EU B2C(≤€10k origin) + US public Checkout armed. Other non-EU / XLM remain OFF."
        : "Do NOT arm without Owner final OK."
    },
    purchase_path: {
      advertiser_registration: "profile.html business_applications",
      owner_review: true,
      tariff_select: true,
      pay_collects_country_type_vat_company: true,
      stripe_checkout: "gated_by_owner_flags",
      webhook_paid_publish: "proven_has59",
      webhook_ledger_receipt_bridge: "has72",
      refund_unpublish: "proven_has59"
    },
    sellability_summary: sell.summary,
    payment_blockers_hard_ids: blockers.hard_blocker_ids,
    remaining_blockers: remaining,
    owner_prerequisites: prereq,
    checkout_arm_decision: checkoutArmDecision,
    safe_commercial_launch: safeCommercialLaunch,
    ready_for_owner_arm_review: readyForOwnerArm,
    live_charges_this_release: false,
    live_charge_arming_this_release: commercialArmed,
    real_xlm_transfers_this_release: false,
    owner_decisions_required: [
      "Owner: store AdE forfettario adesione protocollo/ricevuta (or accountant written RF19 confirm) then arm tax_invoicing + Natura/Bollo/footer.",
      "Owner: AdE Portale SPID login for free SdI XML upload after XML unlock (no paid SdI provider without Owner OK).",
      "XLM stays OFF until separate OK.",
      "Do not authorize Owner wallet paid Live tests / refunds unless separately requested."
    ],
    readiness: {
      TECHNICALLY_BUILT: true,
      PRODUCTION_DEPLOYED: null,
      ITALY_SELLABLE_WHEN_ARMED: italyReady,
      EU_B2B_SELLABLE_WHEN_ARMED: euB2bReady,
      EU_B2C_THRESHOLD_ARMED: euB2cReady,
      NON_EU_US_ARMED: nonEuReady,
      TAX_INVOICE: "PARTIAL_STRIPE_RECEIPT_PLUS_BRIDGE_SDI_LEGAL_PRECONDITIONS_GATED",
      PUBLIC_PAYMENT: commercialArmed,
      LIVE_HAS59_EVIDENCE_PRESERVED: true,
      SAFE_COMMERCIAL_LAUNCH: safeCommercialLaunch
    }
  };
}

module.exports = {
  adsCommercialLaunchReadiness
};
