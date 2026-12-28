"use strict";

/**
 * HAS-61 Ads invoicing & tax compliance inventory.
 * Inspects real repo/integration paths only. Never invents SdI acceptance,
 * Partita IVA digits, legal footer wording, or accountant confirmations.
 * Does NOT arm public Checkout / AUTO_RENEW / AUTOMATIC_TAX.
 */

const {
  readGates,
  ownerPrerequisites,
  TARIFF_VERSION_CODE
} = require("./havkar-ads-billing.cjs");
const {
  forfettarioPolicy,
  buildSellabilityMatrix,
  OFFICIAL_SOURCES
} = require("./havkar-ads-tax-sellability.cjs");
const {
  OPERATOR_DEFAULTS,
  evaluateIssuanceGates
} = require("./havkar-finance-documents.cjs");
const {
  HAS59_LIVE_EVIDENCE
} = require("./havkar-ads-payment-blockers.cjs");

/** Stripe docs (verified): Stripe does not transmit legally compliant e-invoices alone. */
const STRIPE_EINVOICE_DOC = Object.freeze({
  title: "Stripe Electronic invoicing (e-invoicing)",
  url: "https://docs.stripe.com/invoicing/e-invoicing",
  quote:
    "Stripe Invoicing creates invoice records and exposes invoice data through our API and webhooks, but doesn't generate or transmit legally compliant e-invoice files on its own."
});

/**
 * Production finance gate snapshot inspected for HAS-61 (Supabase MCP execute_sql).
 * Booleans only — Partita IVA digits are never stored here.
 */
const PROD_FINANCE_GATES_INSPECTED = Object.freeze({
  inspected_at: "2026-12-02T00:20:00.000Z",
  project_ref: "gispovnciifgikvgpzck",
  tax_invoicing_enabled: false,
  sdi_enabled: false,
  accountant_approved_at_present: false,
  partita_iva_published_present: true,
  codice_fiscale_published_present: true,
  pec_published_present: true,
  ateco_primary_present: true,
  ateco_secondary_count: 6,
  aa9_12_option_present: true,
  aa9_12_owner_declared: true,
  regime_fiscale_confirmed: false,
  natura_policy_confirmed: false,
  bollo_policy_confirmed: false,
  sdi_submissions_total: 0,
  sdi_submissions_accepted: 0,
  notes:
    "HAS-91: Visura identity + AA9/12 option-2 forfettario Owner-declared synced (presence only here). regime/natura/bollo_confirmed stay false. tax_invoicing_enabled + sdi_enabled remain false until Giovanni/Owner arm. Digits/PII never echoed here."
});

/** HAS-59 Live Checkout Session inspection (Stripe livemode retrieve). */
const HAS59_STRIPE_SESSION_INSPECTED = Object.freeze({
  checkout_session: "cs_live_aglxianSzl11Btw4kJbvfm9tVsYOyLn1XMzVWhFJRbVhMogsklFr1TMK7F",
  payment_intent: "pi_3UhmkFECWiUpELSP0WgC9OGf",
  invoice: null,
  invoice_creation_enabled_on_that_session: false,
  customer_creation: "if_required",
  automatic_tax_enabled: false,
  note:
    "HAS-59 Session predated HAS-60 invoice_creation wiring; DB ad_package_payments.id=1 has stripe_invoice_id=null. Evidence preserved — no new charge."
});

function normalizeFinanceGates(raw) {
  const g = raw || {};
  const secondary = Array.isArray(g.ateco_secondary) ? g.ateco_secondary : [];
  return {
    tax_invoicing_enabled: g.tax_invoicing_enabled === true,
    sdi_enabled: g.sdi_enabled === true,
    accountant_approved_at_present: Boolean(g.accountant_approved_at),
    partita_iva_published_present: Boolean(
      String(g.partita_iva_published || "").trim()
    ),
    codice_fiscale_published_present: Boolean(
      String(g.codice_fiscale_published || "").trim()
    ),
    pec_published_present: Boolean(String(g.pec_published || "").trim()),
    ateco_primary_present: Boolean(String(g.ateco_primary || "").trim()),
    ateco_secondary_count: secondary.filter(Boolean).length,
    /* Never echo Partita/CF/PEC digits into Ads public reports. */
    partita_iva_digits_exposed: false,
    personal_fiscal_pii_exposed: false
  };
}

function buildForfettarioLegalInvoiceFields() {
  return {
    seller_fields_verified_in_repo: [
      {
        field: "seller_legal_name",
        value: OPERATOR_DEFAULTS.legalEntityName,
        status: "verified_in_repo",
        source: "lib/havkar-finance-documents.cjs OPERATOR_DEFAULTS"
      },
      {
        field: "seller_registered_address",
        value: OPERATOR_DEFAULTS.registeredAddress,
        status: "verified_in_repo",
        source: "lib/havkar-finance-documents.cjs OPERATOR_DEFAULTS"
      },
      {
        field: "seller_rea",
        value: OPERATOR_DEFAULTS.reaNumber,
        status: "verified_in_repo",
        source: "lib/havkar-finance-documents.cjs OPERATOR_DEFAULTS"
      },
      {
        field: "seller_regime_internal",
        value: "Regime Forfettario · codice 2 · AA9/12 option 2",
        status: "owner_declared_aa9_12_not_accountant_confirmed",
        source:
          "HAS-91 Owner AA9/12 option-2 declaration + internal/italy-ads-forfettario-tax-note.md (not public UI; RF19 gated)"
      },
      {
        field: "seller_partita_iva",
        value: "REDACTED",
        status: "published_format_valid_11_checksum_redacted",
        source:
          "HAS-69/70/91: Operator Config + Official Visura Camerale 17/11/2026. Digits not echoed."
      },
      {
        field: "seller_codice_fiscale",
        value: "REDACTED",
        status: "visura_verified_format_valid_16_redacted_not_public",
        source:
          "HAS-70/91 Official Visura Camerale 17/11/2026 → finance gates + OPERATOR_DEFAULTS only (absent from public operator-config)."
      },
      {
        field: "seller_pec",
        value: "REDACTED",
        status: "visura_verified_pec_format_redacted",
        source:
          "HAS-70/91 Official Visura Camerale 17/11/2026 → gates + OPERATOR_DEFAULTS + public pecEmail."
      },
      {
        field: "seller_ateco_primary",
        value: OPERATOR_DEFAULTS.atecoPrimary,
        status: "visura_verified",
        source: "HAS-70/91 Official Visura Camerale 17/11/2026"
      },
      {
        field: "seller_ateco_secondary",
        value: Array.isArray(OPERATOR_DEFAULTS.atecoSecondary)
          ? OPERATOR_DEFAULTS.atecoSecondary.slice()
          : [],
        status: "visura_verified",
        source: "HAS-70 Official Visura Camerale 17/11/2026"
      }
    ],
    seller_fields_unknown_or_blocked: [
      {
        field: "fatturapa_regime_fiscale_code",
        status: "UNKNOWN_ACCOUNTANT_REQUIRED",
        detail:
          "FatturaPA RegimeFiscale code (e.g. whether RF19 applies) is NOT confirmed in-repo. Codice 2 in the internal note is the forfettario coefficient record — not asserted as FatturaPA RegimeFiscale."
      },
      {
        field: "natura_or_reverse_charge_code",
        status: "UNKNOWN_ACCOUNTANT_REQUIRED",
        detail:
          "No Natura / reverse-charge legal code is set on Ads Stripe invoice_data. Accountant must confirm before any customer-facing claim."
      },
      {
        field: "invoice_legal_footer_text",
        status: "UNKNOWN_ACCOUNTANT_REQUIRED",
        detail:
          "Checkout invoice_creation intentionally omits forfettario/reverse-charge footer until accountant wording is Owner-confirmed."
      },
      {
        field: "codice_destinatario_or_pec_for_b2b",
        status: "COLLECTED_IN_ADS_UI_STRIPE_METADATA",
        detail:
          "HAS-129: Ads Checkout collects Codice Destinatario (7 alphanumeric; B2C default 0000000 only) and/or customer PEC with server validation. Required for Italian B2B only; B2B outside Italy needs neither. Stored in Stripe session metadata until dedicated DB columns (no migration in HAS-129). Legal FatturaPA issuance remains DISABLED."
      }
    ],
    customer_fields_collected_for_ads: [
      {
        field: "customer_country",
        status: "implemented",
        source: "ad-view.html + buildCheckoutSessionParams"
      },
      {
        field: "customer_type_b2b_b2c",
        status: "implemented",
        source: "ad-view.html + evaluateSellability"
      },
      {
        field: "company_name_b2b",
        status: "implemented_required_for_b2b",
        source: "HAS-60 company_name gate"
      },
      {
        field: "vat_id_eu_b2b",
        status: "format_only_not_vies",
        source: "validateEuVatId + Stripe tax_id_collection"
      },
      {
        field: "billing_address",
        status: "implemented",
        source: "billing_address_collection=required"
      },
      {
        field: "codice_destinatario",
        status: "implemented_validated",
        source: "ad-view.html + normalizeAdsInvoiceRouting (HAS-129)"
      },
      {
        field: "customer_pec",
        status: "implemented_validated_optional_b2c",
        source: "ad-view.html + normalizeAdsInvoiceRouting (HAS-129)"
      }
    ],
    stripe_technical_invoice_fields_wired: [
      "invoice_creation.enabled=true (post-HAS-60 sellable paths)",
      "customer_creation=always",
      "invoice_data.description (package sku/duration/EUR)",
      "invoice_data.metadata (ad_id, package, country, type)",
      "tax_id_collection on B2B Sessions",
      "italian_sdi_claimed metadata=false"
    ],
    public_ui_forbidden: [
      "Do not show accountant PII",
      "Do not show forfettario as a customer tax claim",
      "Do not invent IVA lines or exemptions on Ads UI"
    ]
  };
}

function buildAccountantDecisionsRequired() {
  return [
    {
      id: "sdi_obligation_for_ads_forfettario",
      mark: "🔴",
      decision:
        "Confirm whether Ads sales under forfettario require Italian SdI / fattura elettronica transmission (or when a Stripe PDF / payment receipt is legally sufficient)."
    },
    {
      id: "partita_iva_publish_and_gates",
      mark: "🟡",
      decision:
        "HAS-70: Official Visura synced Partita/REA/PEC/CF/ATECO into gates + OPERATOR_DEFAULTS (CF not public). Confirm whether tax_invoicing_enabled + accountant_approved_at may be armed for legal FatturaPA (SdI still separate)."
    },
    {
      id: "sdi_provider_or_intermediary",
      mark: "🔴",
      decision:
        "If SdI is required: choose and connect a legal e-invoice provider/intermediary (Stripe App Marketplace partner such as Billit, Italian SdI intermediary, or custom FatturaPA XML transmitter). None is connected in the current repo."
    },
    {
      id: "invoice_legal_footer_wording",
      mark: "🟡",
      decision:
        "Provide exact customer-facing footer / reverse-charge wording (IT B2C forfettario and EU B2B reverse charge). Product will not invent tax claims."
    },
    {
      id: "fatturapa_regime_and_natura_codes",
      mark: "🟡",
      decision:
        "Confirm FatturaPA RegimeFiscale and any Natura/esigibilità codes applicable to Ads digital services under forfettario."
    },
    {
      id: "vies_live_requirement",
      mark: "🟡",
      decision:
        "Confirm whether format-only EU VAT validation is sufficient for Ads EU B2B, or live VIES verification is mandatory before arming."
    },
    {
      id: "codice_destinatario_pec_collection",
      mark: "🟡",
      decision:
        "HAS-129 UI collects Codice Destinatario / PEC in Ads Checkout (validated). Accountant/Owner still confirm whether SdI B2B transmission requires both fields vs Codice-only, and when dedicated DB columns may be added."
    },
    {
      id: "oss_eu_b2c",
      mark: "🔴",
      decision:
        "EU B2C remains OFF until OSS enrollment + destination tax collection are Owner-proven (separate from HAS-61)."
    }
  ];
}

function adsInvoicingTaxCompliance(env, options) {
  const e = env || process.env || {};
  const opts = options || {};
  const gates = readGates(e);
  const prereq = ownerPrerequisites(e);
  const policy = forfettarioPolicy(e);
  const sell = buildSellabilityMatrix(e);

  const liveFinance = opts.finance_gates
    ? normalizeFinanceGates(opts.finance_gates)
    : null;
  const financeSnapshot = liveFinance || {
    tax_invoicing_enabled: PROD_FINANCE_GATES_INSPECTED.tax_invoicing_enabled,
    sdi_enabled: PROD_FINANCE_GATES_INSPECTED.sdi_enabled,
    accountant_approved_at_present:
      PROD_FINANCE_GATES_INSPECTED.accountant_approved_at_present,
    partita_iva_published_present:
      PROD_FINANCE_GATES_INSPECTED.partita_iva_published_present,
    codice_fiscale_published_present:
      PROD_FINANCE_GATES_INSPECTED.codice_fiscale_published_present,
    pec_published_present: PROD_FINANCE_GATES_INSPECTED.pec_published_present,
    ateco_primary_present: PROD_FINANCE_GATES_INSPECTED.ateco_primary_present,
    ateco_secondary_count: PROD_FINANCE_GATES_INSPECTED.ateco_secondary_count,
    partita_iva_digits_exposed: false,
    personal_fiscal_pii_exposed: false,
    source: "prod_inspection_constant"
  };
  if (liveFinance) financeSnapshot.source = "live_supabase_read";

  const issuanceEval = evaluateIssuanceGates(
    {
      tax_invoicing_enabled: financeSnapshot.tax_invoicing_enabled,
      sdi_enabled: financeSnapshot.sdi_enabled,
      accountant_approved_at: financeSnapshot.accountant_approved_at_present
        ? "present"
        : null,
      partita_iva_published: financeSnapshot.partita_iva_published_present
        ? "PUBLISHED_REDACTED"
        : ""
    },
    { partitaIva: "" }
  );

  const providers = {
    stripe_checkout_invoice_creation: {
      present: true,
      legal_sdi_claim: false,
      detail:
        "Ads Checkout sets invoice_creation.enabled for documented sellable paths (HAS-60). Technical PDF/receipt only."
    },
    stripe_hosted_receipt: {
      present: true,
      legal_sdi_claim: false
    },
    stripe_tax_automatic_tax_on_ads: {
      present: false,
      detail:
        "HAVKAR_ADS_AUTOMATIC_TAX stays false under forfettario honesty. Account Tax Settings may be active separately."
    },
    stripe_tax_settings_account_inspected: {
      status: "active",
      head_office_country: "IT",
      note:
        "Live GetTaxSettings status=active for HAVKAR account — does NOT enable Ads automatic_tax and is NOT SdI."
    },
    stripe_native_fatturapa_sdi_transmitter: {
      present: false,
      detail: STRIPE_EINVOICE_DOC.quote,
      source_url: STRIPE_EINVOICE_DOC.url
    },
    stripe_marketplace_einvoice_app_connected_in_repo: {
      present: false,
      examples_not_connected: ["Billit", "other Stripe App Marketplace e-invoicing apps"],
      detail: "No Billit/Aruba/TeamSystem/FattureInCloud connector found in repository code."
    },
    italian_sdi_intermediary_api_in_repo: {
      present: false,
      detail:
        "No Aruba, TeamSystem, FattureInCloud, or other SdI intermediary client/credentials path found."
    },
    havkar_finance_sdi_queue: {
      present: true,
      live_transmission: false,
      tables: [
        "havkar_finance_sdi_submissions",
        "havkar_finance_sdi_audit",
        "havkar_finance_issuance_gates"
      ],
      rpc: "havkar_finance_queue_sdi_submission",
      detail:
        "Architecture only. Queue stays blocked while tax_invoicing_enabled/sdi_enabled/accountant/partita gates are off. No FatturaPA XML builder in Ads path."
    },
    ads_to_finance_sdi_bridge: {
      present: true,
      live_sdi_submit: false,
      detail:
        "HAS-72: Ads paid webhooks post ledger + payment_receipt and attempt FatturaPA draft via gated builder. SdI LIVE submit stays OFF; never marks SdI accepted. Free AdE Portale requires Owner SPID."
    }
  };

  const sdiPath = {
    status: "BRIDGE_PRESENT_SDI_LIVE_OFF_NO_FAKE_ACCEPTANCE",
    mark: "🔴",
    italian_sdi_einvoice: false,
    fatturapa_xml_generator_in_repo: true,
    fatturapa_xml_generator_note:
      "HAS-66/71/72: FatturaPA XML draft builder + Ads→ledger/receipt/pending-tax bridge; RF19/Natura embed only when Giovanni-confirmed; SdI LIVE OFF.",
    live_sdi_connection: false,
    finance_gates: financeSnapshot,
    issuance_evaluation: {
      can_issue_tax_invoice: issuanceEval.can_issue_tax_invoice,
      can_queue_sdi: issuanceEval.can_queue_sdi,
      sdi_status: issuanceEval.sdi_status,
      reason: issuanceEval.reason
    },
    prod_inspection: PROD_FINANCE_GATES_INSPECTED,
    has59_session_inspection: HAS59_STRIPE_SESSION_INSPECTED,
    stripe_einvoice_doc: STRIPE_EINVOICE_DOC
  };

  const euVat = {
    format_validation_implemented: true,
    validation_mode: "format_only_not_vies",
    vies_live_claimed: false,
    vies_live_checked: false,
    stripe_tax_id_collection: true,
    reverse_charge_documented_for_eu_b2b: true,
    reverse_charge_via_stripe_tax: false,
    mark: "🟡",
    note:
      "EU B2B sellable-when-armed uses format-valid VAT + Stripe tax_id_collection. Live VIES is not claimed and needs accountant confirmation if required."
  };

  const remaining = [
    {
      id: "italian_sdi_einvoice_unconfirmed",
      mark: "🔴",
      detail: "No live SdI / FatturaPA transmission path for Ads."
    },
    {
      id: "invoice_legal_footer_unconfirmed",
      mark: "🟡",
      detail: "Accountant footer wording required."
    },
    {
      id: "owner_go_live_flags_off",
      mark: "🔴",
      detail: "SALES/CHECKOUT/BILLING remain false; AUTO_RENEW false."
    },
    {
      id: "eu_b2c_digital_ads_off_until_oss_and_tax_collection",
      mark: "🔴",
      detail: "EU B2C OFF."
    },
    {
      id: "non_eu_ads_off_while_tax_unclear",
      mark: "🔴",
      detail: "Non-EU OFF."
    },
    {
      id: "xlm_requires_separate_owner_ok",
      mark: "🔴",
      detail: "XLM OFF."
    }
  ];

  const publicPaymentOff = !gates.armed;
  const checkoutDecision = prereq.checkout_arm_decision || "OFF";
  const safeLaunch = prereq.safe_commercial_launch === true;
  const verdict = gates.armed
    ? "ADS_INVOICE_PARTIAL_STRIPE_TECHNICAL_BRIDGE_PRESENT_SDI_OFF_CHECKOUT_PARTIAL_HAS59_PRESERVED"
    : "ADS_INVOICE_PARTIAL_STRIPE_TECHNICAL_SDI_OFF_PUBLIC_CHECKOUT_OFF_HAS59_PRESERVED";

  return {
    ok: true,
    action: "ads_invoicing_tax_compliance",
    version: "has72-ads-invoicing-tax-1",
    generated_at: new Date().toISOString(),
    verdict,
    status_mark: "🟡",
    tariff_version_code: TARIFF_VERSION_CODE,
    has59_live_evidence_preserved: true,
    has59_live_evidence: HAS59_LIVE_EVIDENCE,
    live_charges_this_release: false,
    live_charge_arming_this_release: Boolean(gates.armed),
    sdi_path: sdiPath,
    providers,
    forfettario_legal_invoice_fields: buildForfettarioLegalInvoiceFields(),
    eu_b2b_vat_validation: euVat,
    forfettario_policy: policy,
    official_tax_sources: OFFICIAL_SOURCES,
    sellability_summary: sell.summary,
    gates,
    public_payment: {
      mark: publicPaymentOff ? "🔴" : "✅",
      sales_enabled: gates.sales_enabled,
      checkout_enabled: gates.checkout_enabled,
      billing_enabled: gates.billing_enabled,
      auto_renew_enabled: gates.auto_renew_enabled,
      automatic_tax_enabled: gates.automatic_tax_enabled,
      armed: gates.armed,
      note: gates.armed
        ? "HAS-72 partial arm: IT/EU B2B Checkout ON; AUTO_RENEW/TAX OFF; SdI OFF."
        : "Public Ads Checkout + AUTO_RENEW stay OFF."
    },
    accountant_decisions_required: buildAccountantDecisionsRequired(),
    remaining_blockers: remaining,
    owner_prerequisites: prereq,
    checkout_arm_decision: checkoutDecision,
    safe_commercial_launch: safeLaunch,
    readiness: {
      SDI_PATH: "BRIDGE_PRESENT_LIVE_OFF",
      LEGAL_INVOICE_PROVIDER: "NONE_CONNECTED_ADE_PORTALE_MANUAL",
      STRIPE_TECHNICAL_INVOICE: true,
      FORFETTARIO_FIELDS: "PARTIAL_UNKNOWNS_MARKED",
      EU_VAT_VALIDATION: "FORMAT_ONLY_NOT_VIES",
      PUBLIC_PAYMENT: Boolean(gates.armed),
      AUTO_RENEW: false,
      HAS59_PRESERVED: true,
      SAFE_COMMERCIAL_LAUNCH: safeLaunch
    }
  };
}

module.exports = {
  adsInvoicingTaxCompliance,
  PROD_FINANCE_GATES_INSPECTED,
  HAS59_STRIPE_SESSION_INSPECTED,
  STRIPE_EINVOICE_DOC,
  buildForfettarioLegalInvoiceFields,
  buildAccountantDecisionsRequired,
  normalizeFinanceGates
};
