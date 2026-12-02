"use strict";

/**
 * HAS-77 Events tax / invoice honesty.
 * Uses registered HAVKAR operator identity fields (from env or defaults matching
 * public havkar-operator-config.js Visura sync). Never invents VAT/OSS.
 * Never claims SdI live submit. Separates ticket GMV from 5% commission.
 * Preserves existing finance hard-off gates.
 */

const OPERATOR_DEFAULTS = {
  legalEntityName: "HAVKAR DI JALILNIA AMIR",
  legalForm: "impresa_individuale",
  registeredAddress:
    "VIA FRANCESCO ANTONIO LUCIFERO 40, 88900 CROTONE (KR), ITALIA",
  registeredCountry: "IT",
  partitaIva: "04086440791",
  reaNumber: "KR-234170",
  pecEmail: "amirjalilnia@pec.it",
  atecoPrimary: "63.91.00"
};

function envOr(env, key, fallback) {
  const v = env && env[key] != null ? String(env[key]).trim() : "";
  return v || fallback;
}

function envFlagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

/**
 * Snapshot for API / report honesty. Does not submit to SdI.
 */
function eventsTaxInvoiceHonesty(env) {
  const e = env || process.env || {};
  const taxInvoicingEnabled = envFlagTrue(e, "HAVKAR_TAX_INVOICING_ENABLED");
  const sdiEnabled = envFlagTrue(e, "HAVKAR_SDI_ENABLED");
  const sdiLiveSubmit = envFlagTrue(e, "HAVKAR_SDI_LIVE_SUBMIT");
  const regimeConfirmed = envFlagTrue(e, "HAVKAR_REGIME_FISCALE_CONFIRMED");
  const ossClaimed = envFlagTrue(e, "HAVKAR_EVENTS_OSS_ENROLLED");
  const stripeTaxEvents = envFlagTrue(e, "HAVKAR_EVENTS_STRIPE_TAX");

  const operator = {
    legal_entity_name: envOr(
      e,
      "HAVKAR_LEGAL_ENTITY_NAME",
      OPERATOR_DEFAULTS.legalEntityName
    ),
    legal_form: envOr(e, "HAVKAR_LEGAL_FORM", OPERATOR_DEFAULTS.legalForm),
    registered_address: envOr(
      e,
      "HAVKAR_REGISTERED_ADDRESS",
      OPERATOR_DEFAULTS.registeredAddress
    ),
    registered_country: envOr(
      e,
      "HAVKAR_REGISTERED_COUNTRY",
      OPERATOR_DEFAULTS.registeredCountry
    ),
    partita_iva: envOr(e, "HAVKAR_PARTITA_IVA", OPERATOR_DEFAULTS.partitaIva),
    rea_number: envOr(e, "HAVKAR_REA_NUMBER", OPERATOR_DEFAULTS.reaNumber),
    pec_email: envOr(e, "HAVKAR_PEC_EMAIL", OPERATOR_DEFAULTS.pecEmail),
    ateco_primary: envOr(
      e,
      "HAVKAR_ATECO_PRIMARY",
      OPERATOR_DEFAULTS.atecoPrimary
    ),
    // CF intentionally not published in public honesty payloads
    codice_fiscale_published: false
  };

  const whoInvoices = {
    ticket_buyer_invoice_issuer: "organizer",
    ticket_gmv_is_havkar_revenue: false,
    havkar_issues_for: "platform_commission_5pct_only_when_tax_invoicing_armed",
    havkar_revenue_stream: "events_application_fee_5pct",
    buyer_separate_fee_percent: 0,
    organizer_commission_percent: 5,
    note:
      "Ticket GMV = organizer payable / flow-through. HAVKAR revenue = Connect application_fee 5% only. No invented who-invoices-whom beyond this contractual split."
  };

  const gates = {
    tax_invoicing_enabled: taxInvoicingEnabled,
    sdi_enabled: sdiEnabled,
    sdi_live_submit: sdiLiveSubmit,
    regime_fiscale_confirmed: regimeConfirmed,
    oss_enrolled_claimed: ossClaimed,
    stripe_tax_events_enabled: stripeTaxEvents,
    fake_sdi_submit_forbidden: true,
    invent_vat_oss_forbidden: true
  };

  const blockers = [];
  if (!taxInvoicingEnabled) blockers.push("tax_invoicing_enabled_false");
  if (!sdiEnabled) blockers.push("sdi_enabled_false");
  if (!sdiLiveSubmit) blockers.push("sdi_live_submit_false");
  if (!regimeConfirmed) blockers.push("regime_fiscale_unconfirmed");
  if (ossClaimed !== true) blockers.push("events_oss_not_enrolled");
  if (!stripeTaxEvents) blockers.push("events_stripe_tax_off");

  return {
    ok: true,
    action: "events_tax_invoice_honesty",
    version: "events-has77-tax-1",
    operator,
    who_invoices: whoInvoices,
    finance_ledger_rule: {
      ticket_gmv_account_role: "organizer_payable",
      commission_account_role: "platform_revenue",
      preserved_modules: [
        "owner_finance",
        "fatturapa_draft_infra",
        "ads_tax_hard_off_gates"
      ]
    },
    italian_framework_references: [
      "DPR 633/1972 (IVA) — reference only; no invented ruling",
      "D.Lgs. 127/2015 (electronic invoicing / FatturaPA·SdI context)",
      "Council Directive 2006/112/EC — no OSS enrollment claimed",
      "HAS-71/HAS-73 finance gates: tax/SdI hard-off until proven"
    ],
    gates,
    sdi_status: sdiLiveSubmit
      ? "LIVE_SUBMIT_FLAG_TRUE_VERIFY_TRANSMITTER"
      : "NOT_LIVE",
    vat_oss_status: ossClaimed ? "CLAIMED_VERIFY" : "NOT_ASSERTED",
    blockers,
    honesty:
      "HAS-77: Registered operator identity used. Ticket GMV ≠ HAVKAR revenue. Commission 5% only. No fake SdI submit. No invented VAT/OSS. Existing finance reports preserved."
  };
}

module.exports = {
  OPERATOR_DEFAULTS,
  eventsTaxInvoiceHonesty
};
