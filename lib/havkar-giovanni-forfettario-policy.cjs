"use strict";

/**
 * HAS-164 — Policy encoded from Dott. Giovanni Fazio written reply dated 2026-12-12
 * (Regime Forfettario / Legge 190/2014 / RF19).
 *
 * IMPORTANT:
 * - Encodes accountant answers as software policy candidates for Owner review.
 * - Does NOT arm tax_invoicing_enabled, sdi_enabled, or live numbering.
 * - Does NOT invent company fiscal IDs — reads only confirmed OPERATOR_DEFAULTS / gates.
 * - Bollo payer mode defaults to "unset" (safe / off for official issuing).
 */

const {
  OPERATOR_DEFAULTS
} = require("./havkar-finance-documents.cjs");
const {
  isEuMember,
  normalizeCountry,
  normalizeCustomerType,
  validateEuVatId
} = require("./havkar-ads-tax-sellability.cjs");

const GIOVANNI_REPLY_DATE = "2026-12-12";
const GIOVANNI_REPLY_ID = "giovanni_fazio_written_reply_2026_12_12";

const REGIME = Object.freeze({
  name: "Regime Forfettario",
  law: "Legge 190/2014",
  fatturapa_code: "RF19",
  source: GIOVANNI_REPLY_ID,
  recorded_at: GIOVANNI_REPLY_DATE
});

const BOLLO = Object.freeze({
  threshold_eur: 77.47,
  threshold_cents: 7747,
  amount_eur: "2.00",
  amount_cents: 200,
  /* exceeds threshold (>) — equal to 77.47 does NOT trigger */
  rule: "apply_when_subject_amounts_exceed_77_47_eur",
  payer_modes: Object.freeze(["unset", "havkar_pays", "customer_charged"]),
  default_payer_mode: "unset",
  note:
    "Owner must choose havkar_pays or customer_charged before official issuing; default unset keeps stamp charge OFF for live issuance."
});

const FORFETTARIO_CEILING = Object.freeze({
  eur: 85000,
  cents: 8500000,
  warning_percents: Object.freeze([70, 80, 90, 100]),
  possible_2027_ceiling_eur: 100000,
  possible_2027_activated: false,
  note:
    "85.000 EUR confirmed by accountant. Possible 100.000 EUR ceiling in 2027 is NOT confirmed and must stay inactive."
});

const LEGAL_PHRASE_BASE =
  "Operazione effettuata ai sensi dell'art. 1, commi da 54 a 89, della Legge n. 190/2014 – Regime forfettario.";
const LEGAL_PHRASE_BOLLO =
  "Imposta di bollo assolta in modo virtuale ai sensi del D.M. 17 giugno 2014";

const NATURA = Object.freeze({
  N22: "N2.2",
  N21: "N2.1",
  N1: "N1"
});

const DOCUMENT_TYPES = Object.freeze({
  invoice: "TD01",
  credit_note: "TD04"
});

const FISCAL_CONNECTION_STATUS = Object.freeze({
  fatturapa_xml_infrastructure: "prepared_disabled",
  sdi_official_submission: "DISABLED",
  automatic_customer_send: "DISABLED",
  real_test_transactions: "DISABLED",
  official_invoice_number_issuance: "DISABLED",
  pec: {
    status: "configured_transport_probe_ok_not_armed",
    note:
      "Aruba PEC SMTP/IMAP probe reported OK on Preview (HAS-137 Owner report); live SdI send remains OFF."
  },
  vies: {
    status: "format_only",
    live_check: false,
    note: "Live VIES not armed; format validation only."
  },
  intrastat: {
    status: "data_fields_prepared_reporting_accountant",
    note:
      "Qualifying EU-business transactions collect Intrastat-required fields; legal registration/reporting periodicity is for the accountant."
  },
  conservazione_elettronica: {
    status: "ade_free_service_pending_owner_adesione",
    note:
      "Local XML archive prepared; AdE Conservazione gratuita adesione status not verified in portal this run."
  },
  foreign_pdf_email: {
    status: "DISABLED_until_official_activation",
    enabled: false
  }
});

/**
 * Exact legal phrase; bollo sentence only when stamp applies.
 */
function buildLegalPhrase(options) {
  const opts = options || {};
  const bolloApplies = opts.bollo_applies === true;
  if (bolloApplies) {
    return LEGAL_PHRASE_BASE + " " + LEGAL_PHRASE_BOLLO;
  }
  return LEGAL_PHRASE_BASE;
}

/**
 * Resolve Natura per Giovanni 2026-12-12 matrix.
 * N1 never assigned without Art.15 evidence + ticket in customer name.
 */
function resolveNaturaCode(input) {
  const i = input || {};
  const country = normalizeCountry(i.customer_country);
  const customerType = normalizeCustomerType(i.customer_type);
  const lineKind = String(i.line_kind || i.amount_kind || "havkar_service").trim();

  if (lineKind === "art15_reimbursement" || lineKind === "ticket_reimbursement") {
    const eligible = evaluateArt15N1Eligibility(i);
    if (!eligible.ok) {
      return {
        ok: false,
        natura_code: null,
        blocked_reason: eligible.blocked_reason,
        art15: eligible
      };
    }
    return {
      ok: true,
      natura_code: NATURA.N1,
      reason:
        "Art.15 documented reimbursement with ticket issued in customer name (Giovanni 2026-12-12).",
      art15: eligible
    };
  }

  if (!country || !customerType) {
    return {
      ok: false,
      natura_code: null,
      blocked_reason: "customer_country_or_type_missing"
    };
  }

  /* Italian customers (private or company) → N2.2 */
  if (country === "IT") {
    return {
      ok: true,
      natura_code: NATURA.N22,
      reason:
        "HAVKAR services/commissions to Italian customers → N2.2 (Giovanni 2026-12-12)."
    };
  }

  /* EU private individuals → N2.2 */
  if (isEuMember(country) && customerType === "b2c") {
    return {
      ok: true,
      natura_code: NATURA.N22,
      reason:
        "HAVKAR services/commissions to EU private individuals → N2.2 (Giovanni 2026-12-12)."
    };
  }

  /* EU businesses with valid EU VAT → N2.1 */
  if (isEuMember(country) && customerType === "b2b") {
    const vat = validateEuVatId(i.vat_id || i.customer_vat_id, country);
    if (!vat.ok || !vat.validated) {
      return {
        ok: false,
        natura_code: null,
        blocked_reason: "eu_b2b_requires_valid_eu_vat_for_n21",
        vat_format: vat,
        question_for_accountant:
          "EU B2B without format-valid VAT: block invoice, or fall back to N2.2 / other treatment?"
      };
    }
    return {
      ok: true,
      natura_code: NATURA.N21,
      reason:
        "Qualifying services/commissions to EU businesses with valid EU VAT → N2.1 (Giovanni 2026-12-12).",
      vat_format: {
        validation_mode: "format_only_not_vies",
        vies_live_checked: false,
        normalized: vat.normalized || vat.vat_id || null
      }
    };
  }

  /* Non-EU customers → N2.2 */
  return {
    ok: true,
    natura_code: NATURA.N22,
    reason:
      "HAVKAR services/commissions to non-EU customers → N2.2 (Giovanni 2026-12-12)."
  };
}

/**
 * N1 only with explicit evidence — never auto-assign.
 */
function evaluateArt15N1Eligibility(input) {
  const i = input || {};
  const missing = [];
  if (i.art15_conditions_met !== true) {
    missing.push("art15_conditions_met");
  }
  if (i.ticket_issued_in_customer_name !== true) {
    missing.push("ticket_issued_in_customer_name");
  }
  if (!String(i.proof_document_id || i.receipt_storage_ref || "").trim()) {
    missing.push("proof_document_id_or_receipt_storage_ref");
  }
  if (missing.length) {
    return {
      ok: false,
      natura_code: null,
      blocked_reason: "n1_requires_art15_evidence",
      missing: missing,
      note:
        "NEVER assign N1 without Art.15 conditions met AND ticket issued in customer's name AND stored proof."
    };
  }
  return {
    ok: true,
    natura_code: NATURA.N1,
    proof_document_id: String(i.proof_document_id || i.receipt_storage_ref).trim()
  };
}

/**
 * Bollo decision: exceeds 77.47 EUR of amounts subject to the rule.
 * payer_mode default unset → official issuing must not charge/apply until Owner chooses.
 */
function evaluateBollo(input) {
  const i = input || {};
  const subjectCents = Number(
    i.subject_amount_cents != null
      ? i.subject_amount_cents
      : i.amount_cents != null
        ? i.amount_cents
        : 0
  );
  const exceeds = subjectCents > BOLLO.threshold_cents;
  const payerMode = String(
    i.bollo_payer_mode || i.payer_mode || BOLLO.default_payer_mode
  ).trim();
  const allowed = BOLLO.payer_modes.indexOf(payerMode) >= 0;
  const mode = allowed ? payerMode : BOLLO.default_payer_mode;

  if (!exceeds) {
    return {
      applies: false,
      bollo_virtuale: false,
      importo_bollo: null,
      threshold_cents: BOLLO.threshold_cents,
      subject_amount_cents: subjectCents,
      payer_mode: mode,
      charge_customer_line: false,
      havkar_cost: false,
      official_ready: mode !== "unset"
    };
  }

  if (mode === "unset") {
    return {
      applies: true,
      bollo_virtuale: true,
      importo_bollo: BOLLO.amount_eur,
      importo_bollo_cents: BOLLO.amount_cents,
      threshold_cents: BOLLO.threshold_cents,
      subject_amount_cents: subjectCents,
      payer_mode: "unset",
      charge_customer_line: false,
      havkar_cost: false,
      official_ready: false,
      note:
        "Stamp rule triggers (>€77.47) but payer mode unset — Owner must choose before official issuing."
    };
  }

  if (mode === "customer_charged") {
    return {
      applies: true,
      bollo_virtuale: true,
      importo_bollo: BOLLO.amount_eur,
      importo_bollo_cents: BOLLO.amount_cents,
      threshold_cents: BOLLO.threshold_cents,
      subject_amount_cents: subjectCents,
      payer_mode: "customer_charged",
      charge_customer_line: true,
      customer_line_natura: NATURA.N22,
      customer_line_is_havkar_income: true,
      havkar_cost: false,
      official_ready: true
    };
  }

  /* havkar_pays */
  return {
    applies: true,
    bollo_virtuale: true,
    importo_bollo: BOLLO.amount_eur,
    importo_bollo_cents: BOLLO.amount_cents,
    threshold_cents: BOLLO.threshold_cents,
    subject_amount_cents: subjectCents,
    payer_mode: "havkar_pays",
    charge_customer_line: false,
    havkar_cost: true,
    official_ready: true
  };
}

/**
 * Forfettario ceiling progress + warnings (85k). 100k/2027 stays inactive.
 */
function evaluateForfettarioCeiling(input) {
  const i = input || {};
  const ytdCents = Math.max(0, Number(i.ytd_havkar_income_cents || 0));
  const ceiling = FORFETTARIO_CEILING.cents;
  const pct = ceiling > 0 ? (ytdCents / ceiling) * 100 : 0;
  const warnings = [];
  FORFETTARIO_CEILING.warning_percents.forEach(function (w) {
    if (pct >= w) {
      warnings.push({
        percent: w,
        triggered: true,
        message: "Forfettario ceiling " + w + "% reached (of €85.000)"
      });
    }
  });
  return {
    ceiling_eur: FORFETTARIO_CEILING.eur,
    ceiling_cents: ceiling,
    ytd_havkar_income_cents: ytdCents,
    ytd_havkar_income_eur: (ytdCents / 100).toFixed(2),
    percent_used: Math.round(pct * 100) / 100,
    warnings: warnings,
    over_ceiling: ytdCents > ceiling,
    ceiling_2027_100k_activated: false,
    note: FORFETTARIO_CEILING.note
  };
}

/**
 * Proposed FX → EUR method for accountant approval (not auto-armed).
 */
function proposedTaxFxConversionMethod() {
  return Object.freeze({
    status: "proposed_awaiting_accountant_approval",
    method_id: "ecb_or_processor_settlement_rate_on_payment_date",
    steps: [
      "Record original_amount + transaction_currency on every allowed non-EUR payment.",
      "Record conversion_date = UTC calendar date of payment settlement.",
      "Prefer Stripe/processor settlement FX when the charge settled in EUR via the processor.",
      "Otherwise use ECB euro foreign exchange reference rate for conversion_date (or prior business day if unavailable).",
      "Store exchange_rate, rate_source, eur_equivalent_cents immutably with the ledger row.",
      "Tax/forfettario base uses eur_equivalent_cents only — never invent rates."
    ],
    display_currencies_note:
      "133 display currencies + XLM remain display-only and must not be confused with real payment capability.",
    inactive_currencies: "must_stay_disabled",
    requires_giovanni_approval: true
  });
}

/**
 * Customer destination fields for FatturaPA (IT vs foreign).
 */
function buildCustomerFiscalRouting(input) {
  const i = input || {};
  const country = normalizeCountry(i.customer_country) || "IT";
  const customerType = normalizeCustomerType(i.customer_type);
  const isIt = country === "IT";
  const foreign = !isIt;

  let sdiCode = String(i.sdi_code || i.codice_destinatario || "").trim();
  let pec = String(i.pec || "").trim();
  let xmlCap = String(i.postal_code || i.cap || "").trim();
  let city = String(i.city || "").trim();
  const realForeignPostal = String(i.real_postal_code || i.foreign_postal_code || "").trim();

  if (isIt) {
    if (customerType === "b2c") {
      sdiCode = sdiCode || "0000000";
    } else if (customerType === "b2b") {
      if (!sdiCode && !pec) {
        return {
          ok: false,
          blocked_reason: "it_b2b_requires_7char_sdi_or_pec"
        };
      }
      if (sdiCode && sdiCode.length !== 7) {
        return {
          ok: false,
          blocked_reason: "it_b2b_sdi_code_must_be_7_chars"
        };
      }
    }
  } else {
    sdiCode = "XXXXXXX";
    xmlCap = "00000";
    if (realForeignPostal && city && city.indexOf(realForeignPostal) < 0) {
      city = city + " (" + realForeignPostal + ")";
    }
  }

  return {
    ok: true,
    country: country,
    foreign: foreign,
    codice_destinatario: sdiCode || (isIt ? "0000000" : "XXXXXXX"),
    pec: pec || null,
    xml_cap: xmlCap || (isIt ? "" : "00000"),
    city_for_xml: city,
    invoice_email: String(i.invoice_email || i.email || "").trim() || null,
    foreign_identifier: foreign
      ? String(i.foreign_customer_id || i.vat_id || i.fiscal_code || "").trim() ||
        null
      : null,
    auto_pdf_email_foreign:
      FISCAL_CONNECTION_STATUS.foreign_pdf_email.enabled === true
  };
}

/**
 * Separate HAVKAR real income vs customer-owned / Art.15 flow-through.
 * Ticket+commission example is NOT generalized without accountant approval.
 */
function classifyIncomeLines(input) {
  const i = input || {};
  const lines = Array.isArray(i.lines) ? i.lines : [];
  const classified = [];
  let havkarIncomeCents = 0;
  let art15Cents = 0;
  let customerOwnedCents = 0;

  lines.forEach(function (raw, idx) {
    const line = raw || {};
    const amountCents = Math.round(Number(line.amount_cents || 0));
    const kind = String(line.line_kind || "havkar_service");
    let bucket = "havkar_real_income";
    let isHavkar = true;

    if (kind === "art15_reimbursement" || kind === "ticket_reimbursement") {
      bucket = "art15_customer_owned";
      isHavkar = false;
      art15Cents += amountCents;
      customerOwnedCents += amountCents;
    } else if (kind === "customer_owned_flow_through") {
      bucket = "customer_owned_flow_through";
      isHavkar = false;
      customerOwnedCents += amountCents;
    } else if (kind === "bollo_customer_charged") {
      bucket = "havkar_real_income_bollo";
      isHavkar = true;
      havkarIncomeCents += amountCents;
    } else {
      havkarIncomeCents += amountCents;
    }

    const natura = resolveNaturaCode(
      Object.assign({}, i, line, {
        line_kind: kind,
        amount_kind: kind
      })
    );

    classified.push({
      line_number: idx + 1,
      description: String(line.description || ""),
      amount_cents: amountCents,
      line_kind: kind,
      income_bucket: bucket,
      is_havkar_real_income: isHavkar,
      natura: natura
    });
  });

  return {
    lines: classified,
    havkar_real_income_cents: havkarIncomeCents,
    art15_amounts_cents: art15Cents,
    customer_owned_received_cents: customerOwnedCents,
    generalization_forbidden_without_accountant:
      "Do NOT generalize Art.15 ticket+commission split to other sections without Giovanni approval."
  };
}

/**
 * Company identity from confirmed repo/gates defaults — never invent missing IDs.
 */
function resolveConfirmedCompanyIdentity(gates) {
  const g = gates || {};
  const missing = [];
  const legalName = String(
    g.legal_entity_name || OPERATOR_DEFAULTS.legalEntityName || ""
  ).trim();
  const address = String(
    g.registered_address || OPERATOR_DEFAULTS.registeredAddress || ""
  ).trim();
  const rea = String(g.rea_published || OPERATOR_DEFAULTS.reaNumber || "").trim();
  const partita = String(
    g.partita_iva_published || OPERATOR_DEFAULTS.partitaIva || ""
  ).trim();
  const cf = String(
    g.codice_fiscale_published || OPERATOR_DEFAULTS.codiceFiscale || ""
  ).trim();
  const pec = String(g.pec_published || OPERATOR_DEFAULTS.pecEmail || "").trim();

  if (!legalName) missing.push("legal_entity_name");
  if (!address) missing.push("registered_address");
  if (!rea) missing.push("rea_registration_number");
  if (!partita) missing.push("partita_iva");
  if (!cf) missing.push("codice_fiscale");
  if (!pec) missing.push("pec_email");

  return {
    ok: missing.length === 0,
    missing_for_owner: missing,
    company: {
      legal_name: legalName || null,
      owner_name: String(g.owner_name || OPERATOR_DEFAULTS.ownerName || "").trim() || null,
      legal_form: String(g.legal_form || OPERATOR_DEFAULTS.legalForm || "").trim() || null,
      registered_address: address || null,
      rea: rea || null,
      partita_iva: partita || null,
      codice_fiscale: cf || null,
      pec: pec || null,
      regime: REGIME,
      source: "OPERATOR_DEFAULTS_and_or_havkar_finance_issuance_gates"
    },
    note:
      missing.length
        ? "Owner must supply missing fields via gates/settings — do not hard-code fakes."
        : "Confirmed Visura-aligned defaults present in repo/gates."
  };
}

function policySnapshot(gates) {
  const company = resolveConfirmedCompanyIdentity(gates);
  return {
    policy_id: GIOVANNI_REPLY_ID,
    reply_date: GIOVANNI_REPLY_DATE,
    regime: REGIME,
    natura: NATURA,
    bollo: BOLLO,
    document_types: DOCUMENT_TYPES,
    forfettario_ceiling: FORFETTARIO_CEILING,
    fiscal_connection: FISCAL_CONNECTION_STATUS,
    legal_phrase_base: LEGAL_PHRASE_BASE,
    legal_phrase_bollo: LEGAL_PHRASE_BOLLO,
    company: company,
    tax_fx_conversion: proposedTaxFxConversionMethod(),
    official_issuing: {
      tax_invoicing_enabled: false,
      sdi_enabled: false,
      feature_flag: "OFF",
      note: "Keep official invoice issuing disabled until Giovanni approves arm + Owner sets gates."
    },
    open_questions_for_accountant: listOpenQuestionsForAccountant()
  };
}

function listOpenQuestionsForAccountant() {
  return [
    {
      id: "q_eu_b2b_invalid_vat",
      question:
        "Per clienti UE B2B senza Partita IVA UE valida (formato/VIES): bloccare la fattura, usare N2.2, o altro trattamento?"
    },
    {
      id: "q_art15_scope",
      question:
        "Confermate che la regola Art.15 (biglietto a nome del cliente + prova) vale SOLO per rimborsi documentati tipo volo/treno e non va generalizzata ad altri stream HAVKAR?"
    },
    {
      id: "q_bollo_equal_7747",
      question:
        "Confermate soglia strettamente superiore a €77,47 (importo = 77,47 → niente bollo)?"
    },
    {
      id: "q_fx_method",
      question:
        "Approvate il metodo di conversione proposto (tasso settlement processore oppure riferimento BCE alla data di settlement) per base imponibile forfettario in EUR?"
    },
    {
      id: "q_numerazione_series",
      question:
        "Serie FT-YYYY-###### / NC-YYYY-###### (una sequenza indipendente per anno e tipo) è accettabile?"
    },
    {
      id: "q_intrastat_periodicity",
      question:
        "Quale periodicità Intrastat (se dovuta) e soglie applicabili alle commissioni/servizi UE B2B di HAVKAR?"
    },
    {
      id: "q_ceiling_2027",
      question:
        "Il possibile tetto €100.000 nel 2027 resta NON confermato — non attivarlo. Confermate che fino a comunicazione diversa resta €85.000?"
    },
    {
      id: "q_arm_checklist",
      question:
        "Elenco checklist scritto per armare tax_invoicing_enabled con sdi_live_submit ancora OFF (dopo adesione Conservazione AdE e scelta bollo payer)?"
    }
  ];
}

module.exports = {
  GIOVANNI_REPLY_DATE,
  GIOVANNI_REPLY_ID,
  REGIME,
  BOLLO,
  FORFETTARIO_CEILING,
  LEGAL_PHRASE_BASE,
  LEGAL_PHRASE_BOLLO,
  NATURA,
  DOCUMENT_TYPES,
  FISCAL_CONNECTION_STATUS,
  buildLegalPhrase,
  resolveNaturaCode,
  evaluateArt15N1Eligibility,
  evaluateBollo,
  evaluateForfettarioCeiling,
  proposedTaxFxConversionMethod,
  buildCustomerFiscalRouting,
  classifyIncomeLines,
  resolveConfirmedCompanyIdentity,
  policySnapshot,
  listOpenQuestionsForAccountant
};
