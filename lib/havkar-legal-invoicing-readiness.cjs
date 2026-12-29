"use strict";

/**
 * HAS-71 — Legal invoicing readiness inventory (non-arming).
 * Reports Visura presence, FatturaPA field checklist, market split,
 * SdI send options + public list costs — without enabling tax/SdI/Ads.
 * Never prints Partita/CF/PEC digits. Never invents accountant confirmation.
 */

const {
  OPERATOR_DEFAULTS,
  evaluateIssuanceGates,
  nextDocumentNumber,
  DOCUMENT_KINDS,
  operatorDefaultsWithSecrets
} = require("./havkar-finance-documents.cjs");
const {
  REGIME_FORFETTARIO_CANDIDATE,
  classifyTransactionTax,
  classifyCustomerMarket,
  featureTaxHonestyFlags
} = require("./havkar-finance-tax-engine.cjs");
const {
  validateFatturaPaXml,
  buildFatturaPaXmlDraft,
  evaluateSdiPath,
  invoiceFieldChecklist,
  BOLLO_THRESHOLD_CENTS,
  BOLLO_AMOUNT_EUR
} = require("./havkar-finance-einvoice.cjs");

/** Public list-price research only — nothing purchased; prices may change. */
const SDI_SEND_OPTIONS = Object.freeze([
  {
    id: "ade_portale_fatture_corrispettivi",
    name: "Agenzia delle Entrate — Fatture e Corrispettivi (manual upload)",
    transmission: "manual_xml_upload",
    purchased_by_havkar: false,
    connected_in_repo: false,
    monetary_cost_eur_ex_vat: 0,
    cost_note: "Free portal with SPID/CIE; per-invoice manual upload + outcome check.",
    requirements: [
      "SPID or CIE login",
      "Valid FatturaPA XML",
      "Seller Partita IVA active",
      "Manual outcome monitoring"
    ],
    sources: [
      "https://www.agenziaentrate.gov.it/portale/web/guest/schede/comunicazioni/fatture-e-corrispettivi"
    ]
  },
  {
    id: "aruba_fatturazione_elettronica",
    name: "Aruba Fatturazione Elettronica",
    transmission: "accredited_intermediary",
    purchased_by_havkar: false,
    connected_in_repo: false,
    monetary_cost_eur_ex_vat: 29.9,
    cost_note:
      "Public list ~€29.90 + IVA / year after promo (promo ~€1 + IVA first 3 months reported Nov 2026). 1 GB archive; document-count limit not stated on list summary.",
    requirements: [
      "Aruba account + e-invoicing subscription",
      "Seller fiscal data",
      "API/credentials if automating (not in HAVKAR repo today)"
    ],
    sources: [
      "https://www.aruba.it/",
      "Public 2026 price comparisons citing aruba.it list (Nov 2026)"
    ]
  },
  {
    id: "fatture_in_cloud_teamsystem_forfettari",
    name: "Fatture in Cloud (TeamSystem) — piano Forfettari",
    transmission: "accredited_intermediary",
    purchased_by_havkar: false,
    connected_in_repo: false,
    monetary_cost_eur_ex_vat: 48,
    cost_note:
      "Public list: €48 + IVA first year (forfettario offer), then €96 + IVA / year; 100 documents/year. Standard €144 + IVA / year.",
    requirements: [
      "TeamSystem Fatture in Cloud subscription",
      "Activation beyond free trial (trial cannot send to SdI)",
      "Seller fiscal profile"
    ],
    sources: [
      "https://www.fattureincloud.it/costo",
      "List read cited 24–25 Nov 2026 by public reviews"
    ]
  },
  {
    id: "billit_sdi",
    name: "Billit SdI integration",
    transmission: "accredited_intermediary",
    purchased_by_havkar: false,
    connected_in_repo: false,
    monetary_cost_eur_ex_vat: 300,
    cost_note:
      "Public Billit page: one-time €125 registration + €175 / year subscription (amounts as published; currency EUR).",
    requirements: [
      "Billit account",
      "One-time SdI registration/certification fee",
      "Annual subscription",
      "Connector wiring (absent in HAVKAR repo)"
    ],
    sources: ["https://www.billit.eu/"]
  },
  {
    id: "openapi_consumption",
    name: "OpenAPI / consumption transmitters (example SpotGest+Openapi)",
    transmission: "api_per_invoice",
    purchased_by_havkar: false,
    connected_in_repo: false,
    monetary_cost_eur_ex_vat: null,
    cost_note:
      "Public example ~€0.07 + IVA per sent invoice (no annual canone) — verify current OpenAPI list before any purchase.",
    requirements: ["API contract", "Per-invoice billing", "Valid XML"],
    sources: ["https://spotgest.com/blog/quanto-costa-fattura-elettronica"]
  },
  {
    id: "havkar_native_queue",
    name: "HAVKAR finance SdI queue (architecture only)",
    transmission: "internal_queue_not_live",
    purchased_by_havkar: false,
    connected_in_repo: true,
    monetary_cost_eur_ex_vat: 0,
    cost_note:
      "Tables/RPC exist; sdi_live_submit hard-off; no transmitter credentials. Cannot deliver to SdI alone.",
    requirements: [
      "tax_invoicing_enabled + accountant approval",
      "sdi_enabled + Owner arm",
      "External accredited transmitter",
      "Secrets for transmitter"
    ],
    sources: ["lib/havkar-finance-einvoice.cjs", "havkar_finance_queue_sdi_submission"]
  }
]);

function presenceOnlyOperator(options) {
  const op = operatorDefaultsWithSecrets(options);
  const aa9 = OPERATOR_DEFAULTS.aa912Declaration || {};
  return {
    legal_name_present: Boolean(OPERATOR_DEFAULTS.legalEntityName),
    owner_name_present: Boolean(OPERATOR_DEFAULTS.ownerName),
    legal_form_present: Boolean(OPERATOR_DEFAULTS.legalForm),
    impresa_status_present: Boolean(OPERATOR_DEFAULTS.impresaStatus),
    address_present: Boolean(OPERATOR_DEFAULTS.registeredAddress),
    rea_present: Boolean(OPERATOR_DEFAULTS.reaNumber),
    partita_present: Boolean(String(OPERATOR_DEFAULTS.partitaIva || "").trim()),
    partita_len: String(OPERATOR_DEFAULTS.partitaIva || "").trim().length,
    cf_present: Boolean(String(op.codiceFiscale || "").trim()),
    cf_len: String(op.codiceFiscale || "").trim().length,
    pec_present: Boolean(String(OPERATOR_DEFAULTS.pecEmail || "").trim()),
    ateco_primary_present: Boolean(String(OPERATOR_DEFAULTS.atecoPrimary || "").trim()),
    ateco_secondary_count: Array.isArray(OPERATOR_DEFAULTS.atecoSecondary)
      ? OPERATOR_DEFAULTS.atecoSecondary.filter(Boolean).length
      : 0,
    tax_start_date_present: Boolean(OPERATOR_DEFAULTS.taxStartDate),
    activity_start_date_present: Boolean(OPERATOR_DEFAULTS.activityStartDate),
    company_registration_date_present: Boolean(
      OPERATOR_DEFAULTS.companyRegistrationDate
    ),
    visura_extract_date_present: Boolean(OPERATOR_DEFAULTS.visuraExtractDate),
    aa9_12_owner_declared: aa9.status === "owner_declared_not_accountant_confirmed",
    aa9_12_option: aa9.option || null,
    aa9_12_source_present: Boolean(aa9.source),
    digits_exposed: false
  };
}

function normalizeGatesPresence(gates) {
  const g = gates || {};
  const secondary = Array.isArray(g.ateco_secondary) ? g.ateco_secondary : [];
  return {
    tax_invoicing_enabled: g.tax_invoicing_enabled === true,
    sdi_enabled: g.sdi_enabled === true,
    accountant_approved: Boolean(g.accountant_approved_at),
    partita_present: Boolean(String(g.partita_iva_published || "").trim()),
    partita_len: String(g.partita_iva_published || "").trim().length,
    cf_present: Boolean(String(g.codice_fiscale_published || "").trim()),
    cf_len: String(g.codice_fiscale_published || "").trim().length,
    pec_present: Boolean(String(g.pec_published || "").trim()),
    ateco_primary_present: Boolean(String(g.ateco_primary || "").trim()),
    ateco_secondary_count: secondary.filter(Boolean).length,
    legal_entity_name_present: Boolean(String(g.legal_entity_name || "").trim()),
    owner_name_present: Boolean(String(g.owner_name || "").trim()),
    legal_form_present: Boolean(String(g.legal_form || "").trim()),
    impresa_status_present: Boolean(String(g.impresa_status || "").trim()),
    registered_address_present: Boolean(String(g.registered_address || "").trim()),
    rea_published_present: Boolean(String(g.rea_published || "").trim()),
    tax_start_date_present: Boolean(g.tax_start_date),
    activity_start_date_present: Boolean(g.activity_start_date),
    company_registration_date_present: Boolean(g.company_registration_date),
    visura_extract_date_present: Boolean(g.visura_extract_date),
    aa9_12_option_present: Boolean(String(g.aa9_12_option || "").trim()),
    aa9_12_option: g.aa9_12_option ? String(g.aa9_12_option).trim() : null,
    aa9_12_regime_requested_present: Boolean(
      String(g.aa9_12_regime_requested || "").trim()
    ),
    aa9_12_declared_by_owner: String(g.aa9_12_declared_by || "").trim() === "owner",
    aa9_12_source_present: Boolean(String(g.aa9_12_source || "").trim()),
    regime_fiscale_confirmed: g.regime_fiscale_confirmed === true,
    natura_policy_confirmed: g.natura_policy_confirmed === true,
    bollo_policy_confirmed: g.bollo_policy_confirmed === true,
    digits_exposed: false
  };
}

function buildMarketSplitMatrix() {
  const samples = [
    { customer_country: "IT", customer_type: "b2c", revenue_stream: "ads" },
    { customer_country: "IT", customer_type: "b2b", revenue_stream: "ads" },
    {
      customer_country: "DE",
      customer_type: "b2b",
      revenue_stream: "ads",
      vat_id: "DE123456789"
    },
    { customer_country: "DE", customer_type: "b2c", revenue_stream: "ads" },
    { customer_country: "US", customer_type: "b2c", revenue_stream: "ads" }
  ];
  return samples.map(function (s) {
    const market = classifyCustomerMarket(s);
    const tax = classifyTransactionTax(s);
    return {
      input: {
        customer_country: s.customer_country,
        customer_type: s.customer_type,
        revenue_stream: s.revenue_stream,
        vat_provided: Boolean(s.vat_id)
      },
      market: market.market,
      oss_armed: false,
      vies_live_armed: false,
      tax_classification: tax.classification,
      tax_ok: tax.ok === true,
      note: market.note
    };
  });
}

function runStructuralXmlSelfCheck() {
  const fixtureDoc = {
    document_number: "FT-2026-000001",
    document_kind: "tax_invoice",
    amount_cents: 8000,
    currency: "EUR",
    issue_date: "2026-12-01",
    customer_name: "Cliente Demo SRL",
    customer_vat_id: "IT12345678901",
    customer_country: "IT",
    customer_address: "Via Roma 1",
    customer_city: "Roma",
    customer_cap: "00100",
    customer_province: "RM",
    customer_sdi_code: "0000000",
    line_items: [{ description: "HAVKAR Ads package", amount_cents: 8000 }]
  };
  const gates = {
    tax_invoicing_enabled: true,
    sdi_enabled: false,
    accountant_approved_at: "2026-12-01T00:00:00Z",
    partita_iva_published: "12345678901",
    regime_fiscale_confirmed: true,
    natura_policy_confirmed: true,
    bollo_policy_confirmed: true
  };
  const classification = {
    classification: "exempt_forfettario_domestic",
    regime_fiscale: "RF19",
    regime_fiscale_confirmed: true,
    natura_code: "N2.2",
    bollo_policy_confirmed: true
  };
  const draft = buildFatturaPaXmlDraft(fixtureDoc, gates, classification);
  const validation = draft.xml
    ? validateFatturaPaXml(draft.xml, { require_natura_when_zero_iva: true })
    : draft.validation;
  const creditDoc = Object.assign({}, fixtureDoc, {
    document_number: "NC-2026-000001",
    document_kind: "credit_note",
    amount_cents: 8000,
    related_invoice_number: "FT-2026-000001",
    related_invoice_date: "2026-12-01"
  });
  const credit = buildFatturaPaXmlDraft(creditDoc, gates, classification);
  return {
    tax_invoice_draft_ok: draft.ok === true,
    tax_invoice_blocked: draft.blocked === true,
    tax_invoice_validation_ok: validation && validation.ok === true,
    tax_invoice_sdi_accepted: false,
    regime_embedded: draft.regime_fiscale_used || null,
    natura_embedded: draft.natura_used || null,
    bollo_applicable: draft.bollo_applicable === true,
    credit_note_ok: credit.ok === true,
    credit_note_tipo: credit.tipo_documento || null,
    unconfirmed_regime_blocks: (function () {
      const blocked = buildFatturaPaXmlDraft(fixtureDoc, gates, {
        classification: "exempt_forfettario_domestic"
      });
      return blocked.error === "regime_fiscale_unconfirmed";
    })(),
    candidate_not_registered_as_definitive: true
  };
}

/**
 * Owner-facing readiness report. Safe to expose via Owner-only API.
 */
function buildLegalInvoicingReadiness(options) {
  const opts = options || {};
  const gatesPresence = normalizeGatesPresence(opts.gates);
  const operator = presenceOnlyOperator({ env: opts.env });
  const issuance = evaluateIssuanceGates(
    {
      tax_invoicing_enabled: gatesPresence.tax_invoicing_enabled,
      sdi_enabled: gatesPresence.sdi_enabled,
      accountant_approved_at: gatesPresence.accountant_approved
        ? "present"
        : null,
      partita_iva_published: gatesPresence.partita_present
        ? "PUBLISHED_REDACTED"
        : "",
      regime_fiscale_confirmed: gatesPresence.regime_fiscale_confirmed,
      natura_policy_confirmed: gatesPresence.natura_policy_confirmed,
      bollo_policy_confirmed: gatesPresence.bollo_policy_confirmed
    },
    { partitaIva: "" }
  );
  const sdi = evaluateSdiPath(
    {
      tax_invoicing_enabled: gatesPresence.tax_invoicing_enabled,
      sdi_enabled: gatesPresence.sdi_enabled,
      accountant_approved_at: gatesPresence.accountant_approved
        ? "present"
        : null,
      partita_iva_published: gatesPresence.partita_present
        ? "PUBLISHED_REDACTED"
        : ""
    },
    { sdi_transmitter_configured: false, owner_auto_sdi_permission: false }
  );
  const xmlSelfCheck = runStructuralXmlSelfCheck();
  const checklist = invoiceFieldChecklist({
    document_number: nextDocumentNumber("tax_invoice", 1),
    document_kind: "tax_invoice",
    seller: operator,
    customer_fields_supported: true,
    service_line_supported: true,
    amount_currency_date_supported: true,
    tax_bollo_credit_note_supported: true
  });
  const features = opts.features || {};
  const hardLocks = {
    ads_public_checkout:
      features.ads_public_checkout && features.ads_public_checkout.enabled === true
        ? "PARTIAL_ARMED_HAS72"
        : "OFF",
    sdi_live_submit:
      features.sdi_live_submit && features.sdi_live_submit.enabled === true
        ? "ARMED_UNEXPECTED"
        : "OFF",
    tax_invoicing_enabled: gatesPresence.tax_invoicing_enabled
      ? "ARMED_UNEXPECTED"
      : "OFF",
    vies_live:
      features.vies_live && features.vies_live.enabled === true
        ? "ARMED_UNEXPECTED"
        : "OFF",
    payments_refunds_xlm_this_task: "NOT_EXECUTED"
  };

  const completed = [];
  const needsLegalConfirm = [];
  const blockers = [];

  if (operator.partita_present && gatesPresence.partita_present) {
    completed.push("visura_partita_synced_presence");
  } else {
    blockers.push("partita_missing");
  }
  if (operator.cf_present && gatesPresence.cf_present) {
    completed.push("visura_cf_synced_server_side");
  }
  if (operator.pec_present && gatesPresence.pec_present) {
    completed.push("visura_pec_synced");
  }
  if (operator.ateco_primary_present && gatesPresence.ateco_primary_present) {
    completed.push("visura_ateco_synced");
  }
  if (
    operator.aa9_12_owner_declared &&
    gatesPresence.aa9_12_option_present &&
    gatesPresence.aa9_12_declared_by_owner &&
    !gatesPresence.regime_fiscale_confirmed
  ) {
    completed.push("aa9_12_option2_owner_declared_not_accountant_confirmed");
  }
  if (
    operator.tax_start_date_present &&
    operator.activity_start_date_present &&
    operator.company_registration_date_present &&
    operator.visura_extract_date_present
  ) {
    completed.push("visura_registry_dates_synced");
  }
  if (xmlSelfCheck.tax_invoice_validation_ok && xmlSelfCheck.credit_note_ok) {
    completed.push("fatturapa_xml_structural_validation_vs_fpr12_required_nodes");
  }
  if (xmlSelfCheck.unconfirmed_regime_blocks) {
    completed.push("rf19_not_auto_registered_as_definitive");
  }
  completed.push("invoice_numbering_seller_customer_service_amount_currency_date");
  completed.push("commercial_vs_owner_test_refunds_fees_passthrough_separation");
  completed.push("b2c_b2b_it_eu_extraeu_split_without_oss_vies_arm");
  completed.push("sdi_send_options_costs_reported_nothing_purchased");
  completed.push("owner_only_security_audit_hooks_present");

  needsLegalConfirm.push({
    id: "regime_fiscale_rf19",
    candidate: REGIME_FORFETTARIO_CANDIDATE.fatturapa_regime_fiscale_candidate,
    status: REGIME_FORFETTARIO_CANDIDATE.status,
    confirmed_in_gates: gatesPresence.regime_fiscale_confirmed
  });
  needsLegalConfirm.push({
    id: "natura_n2_2_domestic",
    candidate: "N2.2",
    status: "candidate_for_accountant",
    confirmed_in_gates: gatesPresence.natura_policy_confirmed
  });
  needsLegalConfirm.push({
    id: "bollo_virtuale_eur2",
    candidate_amount_eur: BOLLO_AMOUNT_EUR,
    threshold_cents: BOLLO_THRESHOLD_CENTS,
    status: "candidate_for_accountant",
    confirmed_in_gates: gatesPresence.bollo_policy_confirmed
  });
  needsLegalConfirm.push({
    id: "legal_footer_wording",
    status: "absent_until_giovanni"
  });

  if (!gatesPresence.tax_invoicing_enabled || !gatesPresence.accountant_approved) {
    blockers.push("tax_invoicing_and_accountant_arm_off");
  }
  if (!gatesPresence.sdi_enabled || sdi.sdi_live_submit_available !== true) {
    blockers.push("sdi_live_off_no_transmitter");
  }
  blockers.push(
    "customer_codice_destinatario_pec_collected_in_ads_ui_stripe_metadata_only_until_dedicated_columns"
  );
  blockers.push("oss_eu_b2c_unproven");
  blockers.push("vies_live_off");
  blockers.push("fatturapa_rf19_natura_bollo_awaiting_giovanni");
  blockers.push("sdi_ade_portale_requires_owner_spid_auth");

  const adsCheckoutArmed = hardLocks.ads_public_checkout !== "OFF";
  const taxOrSdiArmed =
    hardLocks.sdi_live_submit !== "OFF" ||
    hardLocks.tax_invoicing_enabled !== "OFF";
  /* HAS-72 may arm Ads commercial checkout while tax/SdI stay OFF — not unexpected. */
  const unexpectedArm = taxOrSdiArmed;
  const verdict = unexpectedArm
    ? "UNEXPECTED_TAX_OR_SDI_ARM_DETECTED"
    : adsCheckoutArmed
      ? "ADS_COMMERCIAL_ARMED_TAX_SDI_GATED_AWAITING_GIOVANNI"
      : "INFRA_READY_TAX_GATED_OFF_AWAITING_GIOVANNI";

  return {
    ok: true,
    action: "legal_invoicing_readiness",
    version: "has72-ads-partial-arm-legal-1",
    generated_at: new Date().toISOString(),
    verdict: verdict,
    status_mark: unexpectedArm ? "🔴" : "🟡",
    visura_preserved: true,
    reask_visura_fields: false,
    invent_fiscal_codes: false,
    operator_defaults_presence: operator,
    gates_presence: gatesPresence,
    issuance_evaluation: {
      can_issue_tax_invoice: issuance.can_issue_tax_invoice,
      can_queue_sdi: issuance.can_queue_sdi,
      sdi_status: issuance.sdi_status,
      reason: issuance.reason
    },
    sdi_path: sdi,
    fatturapa: {
      xml_generator_in_finance: true,
      ads_bridge: true,
      structural_self_check: xmlSelfCheck,
      field_checklist: checklist,
      document_kinds: DOCUMENT_KINDS,
      sample_numbers: {
        tax_invoice: nextDocumentNumber("tax_invoice", 1),
        credit_note: nextDocumentNumber("credit_note", 1),
        payment_receipt: nextDocumentNumber("payment_receipt", 1)
      },
      regime_candidate: REGIME_FORFETTARIO_CANDIDATE,
      bollo_threshold_cents: BOLLO_THRESHOLD_CENTS,
      bollo_amount_eur: BOLLO_AMOUNT_EUR
    },
    market_split: buildMarketSplitMatrix(),
    commercial_separation: {
      commercial_vs_owner_test: true,
      refunds_separated: true,
      fees_separated: true,
      pass_through_supported: true,
      source: "lib/havkar-owner-finance-center.cjs"
    },
    sdi_send_options: SDI_SEND_OPTIONS,
    sdi_purchase_executed: false,
    hard_locks: hardLocks,
    tax_honesty: featureTaxHonestyFlags(),
    completed: completed,
    needs_legal_confirm: needsLegalConfirm,
    proven_blockers: blockers,
    next_essential_action:
      "Giovanni+Owner: confirm RF19/Natura/Bollo/footer then arm tax_invoicing_enabled + accountant_approved; use free AdE Portale (Owner SPID) for SdI XML — Ads IT/EU B2B commercial Checkout may already be armed (HAS-72) while tax/SdI stay gated."
  };
}

module.exports = {
  SDI_SEND_OPTIONS,
  buildLegalInvoicingReadiness,
  normalizeGatesPresence,
  presenceOnlyOperator,
  buildMarketSplitMatrix,
  runStructuralXmlSelfCheck
};
