"use strict";

/**
 * HAS-164 / HAS-196 — Policy from accountant written replies:
 * - 2026-12-12 base Forfettario / RF19 matrix
 * - follow-up answers applied 2026-12-14 (EU without VIES → N2.2; Art.15 true
 *   intermediation; bollo Riaddebito; FX ECB/BdI; numbering; Intrastat; ceiling exits)
 *
 * IMPORTANT:
 * - Encodes accountant answers as software policy for Owner review samples.
 * - Does NOT arm tax_invoicing_enabled, sdi_enabled, or live numbering.
 * - Does NOT invent company fiscal IDs — reads only confirmed OPERATOR_DEFAULTS / gates.
 * - Bollo payer mode defaults to "unset" (safe / off for official issuing).
 * - Never records fake accountant approvals or SdI submissions.
 */

const {
  OPERATOR_DEFAULTS
} = require("./havkar-finance-documents.cjs");
const {
  resolveOwnerCodiceFiscale
} = require("./havkar-finance-operator-secrets.cjs");
const {
  isEuMember,
  normalizeCountry,
  normalizeCustomerType,
  validateEuVatId
} = require("./havkar-ads-tax-sellability.cjs");

const GIOVANNI_REPLY_DATE = "2026-12-12";
const GIOVANNI_FOLLOWUP_DATE = "2026-12-14";
const GIOVANNI_REPLY_ID = "accountant_written_reply_2026_12_12";
const GIOVANNI_FOLLOWUP_ID = "accountant_followup_answers_2026_12_14";

const REGIME = Object.freeze({
  name: "Regime Forfettario",
  law: "Legge 190/2014",
  fatturapa_code: "RF19",
  source: GIOVANNI_REPLY_ID,
  recorded_at: GIOVANNI_REPLY_DATE,
  followup_source: GIOVANNI_FOLLOWUP_ID,
  followup_at: GIOVANNI_FOLLOWUP_DATE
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
  customer_line_description: "Riaddebito imposta di bollo",
  customer_line_natura: "N2.2",
  customer_line_counts_as_revenue: true,
  note:
    "Owner must choose havkar_pays or customer_charged before official issuing; default unset keeps stamp charge OFF for live issuance. If charged to customer: line «Riaddebito imposta di bollo» Natura N2.2; collected stamp counts in HAVKAR revenue."
});

const FORFETTARIO_CEILING = Object.freeze({
  eur: 85000,
  cents: 8500000,
  hard_exit_eur: 100000,
  hard_exit_cents: 10000000,
  warning_percents: Object.freeze([70, 80, 90, 100]),
  /* Do NOT activate a different 2027 ceiling without confirmed new law */
  possible_2027_ceiling_eur: null,
  possible_2027_activated: false,
  exit_rules: Object.freeze({
    over_85000_up_to_100000: "exit_regime_from_following_year",
    over_100000: "immediate_exit_per_rules"
  }),
  note:
    "Current Forfettario cap €85.000 (accountant). Over €85.000 up to €100.000 → exit next year. Over €100.000 → immediate exit. Do not change 2027 cap without confirmed new law."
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

const NUMBERING = Object.freeze({
  accountant_approved: true,
  pattern_invoice: "FT-YYYY-######",
  pattern_credit_note: "NC-YYYY-######",
  scope: "yearly_separate_series_per_document_kind",
  no_duplicates: true,
  keep_audit_records: true,
  live_issuance: "DISABLED_until_owner_arm",
  note:
    "Yearly separate series as accountant approved; no duplicates; keep records/audit. Official allocation stays OFF until Owner arms."
});

const INTRASTAT = Object.freeze({
  start_from: "first_eligible_invoice",
  threshold_eur: 50000,
  filing_deadline_day: 25,
  filing_deadline_note:
    "Deadline: 25th of the month after the reference period (monthly or quarterly per threshold / four previous quarters).",
  required_fields: Object.freeze([
    "vies_number",
    "country",
    "eur_amount",
    "invoice_number",
    "invoice_date",
    "cpa_code_6_digit",
    "service_mode",
    "payment_method",
    "payment_country"
  ]),
  note:
    "Record Intrastat data from the first eligible invoice (valid VIES EU B2B services). Legal filing remains accountant responsibility."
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
      "Aruba PEC SMTP/IMAP probe reported OK on Preview (HAS-137 Owner report); live SdI send remains OFF until accountant approves samples + PEC/VIES/Conservazione review."
  },
  vies: {
    status: "format_only_until_live_review",
    live_check: false,
    note:
      "Without valid VIES: treat EU business like regular customer (N2.2), no Intrastat. With valid VIES: N2.1. Live VIES still awaiting review before arm."
  },
  intrastat: INTRASTAT,
  conservazione_elettronica: {
    status: "ade_free_service_pending_owner_adesione",
    note:
      "Local XML archive prepared; AdE Conservazione gratuita adesione status not verified in portal this run."
  },
  foreign_pdf_email: {
    status: "DISABLED_until_official_activation",
    enabled: false
  },
  numbering: NUMBERING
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
 * True only when EU B2B VIES is explicitly confirmed valid.
 * Format-only VAT is NOT enough for N2.1 / Intrastat (Giovanni follow-up).
 */
function hasValidVies(input) {
  const i = input || {};
  if (i.vies_valid === true || i.vies_live_valid === true) return true;
  if (i.vies_status === "valid" || i.vies_check_status === "valid") return true;
  return false;
}

/**
 * Resolve Natura per Giovanni matrix (+ 2026-12-14 follow-up).
 * N1 never assigned without Art.15 true-intermediation evidence.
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
        art15: eligible,
        intrastat_eligible: false
      };
    }
    return {
      ok: true,
      natura_code: NATURA.N1,
      reason:
        "Art.15 true intermediation: supplier invoices customer directly; legal conditions met (Giovanni).",
      art15: eligible,
      intrastat_eligible: false
    };
  }

  if (lineKind === "bollo_customer_charged") {
    return {
      ok: true,
      natura_code: NATURA.N22,
      reason:
        "Riaddebito imposta di bollo charged to customer → N2.2; amount counts in revenue (Giovanni).",
      intrastat_eligible: false
    };
  }

  if (!country || !customerType) {
    return {
      ok: false,
      natura_code: null,
      blocked_reason: "customer_country_or_type_missing",
      intrastat_eligible: false
    };
  }

  /* Italian customers (private or company) → N2.2 */
  if (country === "IT") {
    return {
      ok: true,
      natura_code: NATURA.N22,
      reason:
        "HAVKAR services/commissions to Italian customers → N2.2 (Giovanni).",
      intrastat_eligible: false
    };
  }

  /* EU private individuals → N2.2 */
  if (isEuMember(country) && customerType === "b2c") {
    return {
      ok: true,
      natura_code: NATURA.N22,
      reason:
        "HAVKAR services/commissions to EU private individuals → N2.2 (Giovanni).",
      intrastat_eligible: false
    };
  }

  /* EU businesses: valid VIES → N2.1; otherwise treat like regular → N2.2, no Intrastat */
  if (isEuMember(country) && customerType === "b2b") {
    const vat = validateEuVatId(i.vat_id || i.customer_vat_id, country);
    const viesOk = hasValidVies(i);
    if (viesOk) {
      return {
        ok: true,
        natura_code: NATURA.N21,
        reason:
          "B2B-EU services with valid VIES → N2.1 (Giovanni follow-up).",
        vat_format: {
          validation_mode: vat.ok ? "format_ok" : "format_unchecked",
          vies_live_checked: i.vies_live_valid === true,
          vies_valid: true,
          normalized: (vat && (vat.normalized || vat.vat_id)) || null
        },
        intrastat_eligible: true
      };
    }
    return {
      ok: true,
      natura_code: NATURA.N22,
      reason:
        "EU business customer WITHOUT valid VIES → treated like regular customer, N2.2, no Intrastat (Giovanni follow-up).",
      vat_format: vat,
      vies_valid: false,
      intrastat_eligible: false
    };
  }

  /* Non-EU customers → N2.2 (other transactions by real nature / place of service) */
  return {
    ok: true,
    natura_code: NATURA.N22,
    reason:
      "HAVKAR services/commissions to non-EU customers → N2.2; classify by real nature and place of service (Giovanni).",
    intrastat_eligible: false
  };
}

/**
 * Art.15 only in true intermediation: supplier invoices customer directly + legal conditions.
 * Never invent legal text; never auto-assign N1.
 */
function evaluateArt15N1Eligibility(input) {
  const i = input || {};
  const missing = [];
  if (i.art15_conditions_met !== true) {
    missing.push("art15_conditions_met");
  }
  if (
    i.supplier_invoices_customer_directly !== true &&
    i.true_intermediation !== true
  ) {
    missing.push("supplier_invoices_customer_directly_or_true_intermediation");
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
      blocked_reason: "n1_requires_art15_true_intermediation_evidence",
      missing: missing,
      note:
        "Art.15 / N1 only when true intermediation (supplier invoices customer directly) and legal conditions met with stored proof. If HAVKAR transacts in its own name, whole amount is revenue."
    };
  }
  return {
    ok: true,
    natura_code: NATURA.N1,
    supplier_share_natura: NATURA.N1,
    havkar_commission_uses_proper_tax_code: true,
    proof_document_id: String(i.proof_document_id || i.receipt_storage_ref).trim()
  };
}

/**
 * Observed service models vs Art.15 conditions — report mismatches only; no invented legal text.
 */
function reportServiceModelMismatches() {
  return [
    {
      stream: "ads",
      observed_model:
        "HAVKAR sells digital Ads packages in its own name (full package price = HAVKAR revenue in finance ledger).",
      art15_fit: "not_applicable_own_name",
      mismatch:
        "Art.15 intermediation split must NOT be applied to Ads; whole amount is HAVKAR revenue.",
      source: "lib/havkar-finance-ledger.cjs + Ads checkout"
    },
    {
      stream: "events",
      observed_model:
        "UI states organizer platform fee 5% / buyer fee 0%; Stripe Connect path with application_fee candidate for HAVKAR commission; ticket GMV to organizer.",
      art15_fit: "commission_candidate_not_art15_ticket_reimbursement",
      mismatch:
        "Events 5% is platform commission, not documented Art.15 ticket reimbursement. Art.15 N1 must not be generalized here without separate accountant approval and supplier→customer invoicing proof.",
      source: "events.html fee honesty + finance ledger Events commission"
    },
    {
      stream: "services",
      observed_model:
        "Services UI: customer pays listed price; provider owes 10% platform commission; Stripe Connect Express.",
      art15_fit: "unclear_without_contract_clause",
      mismatch:
        "Public Services copy describes commission debt / Connect — not Art.15 reimbursement. Contracts/terms must match whether HAVKAR acts in own name (whole amount revenue) or true intermediation.",
      source: "services.html"
    },
    {
      stream: "tickets_travel",
      observed_model:
        "Partner checkout shows partner final price; HAVKAR does not advertise platform commission inside travel purchase; redirects to partners.",
      art15_fit: "not_proven_art15",
      mismatch:
        "No in-app Art.15 / supplier-invoices-customer documentation for travel. Do not label partner ticket amounts as Art.15 N1 without written model + proof.",
      source: "tickets.html revenue-about"
    },
    {
      stream: "marketplace_buysell",
      observed_model: "Marketplace fee referenced as 5% on Buy & Sell (separate from travel).",
      art15_fit: "platform_fee_not_art15",
      mismatch:
        "Marketplace 5% is not Art.15 intermediation with supplier invoicing customer for travel/tickets.",
      source: "tickets.html note + marketplace"
    },
    {
      stream: "delivery",
      observed_model:
        "Delivery request / driver jobs lifecycle in delivery.html (protected feature).",
      art15_fit: "not_inspected_as_art15",
      mismatch:
        "No Art.15 claim applied in tax engine for Delivery. Keep Delivery terms aligned with real model before any N1 use.",
      source: "delivery.html (inspect-before-edit; not rewritten)"
    }
  ];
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
      customer_line_description: BOLLO.customer_line_description,
      customer_line_natura: BOLLO.customer_line_natura,
      customer_line_is_havkar_income: BOLLO.customer_line_counts_as_revenue,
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
 * Forfettario ceiling progress + exit warnings (85k / 100k).
 */
function evaluateForfettarioCeiling(input) {
  const i = input || {};
  const ytdCents = Math.max(0, Number(i.ytd_havkar_income_cents || 0));
  const ceiling = FORFETTARIO_CEILING.cents;
  const hardExit = FORFETTARIO_CEILING.hard_exit_cents;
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

  let exitStatus = "within_cap";
  if (ytdCents > hardExit) {
    exitStatus = "immediate_exit_over_100000";
    warnings.push({
      percent: null,
      triggered: true,
      message:
        "YTD HAVKAR revenue over €100.000 — immediate Forfettario exit per rules (management warning)."
    });
  } else if (ytdCents > ceiling) {
    exitStatus = "exit_next_year_over_85000";
    warnings.push({
      percent: null,
      triggered: true,
      message:
        "YTD HAVKAR revenue over €85.000 and ≤ €100.000 — exit Forfettario from following year (management warning)."
    });
  }

  return {
    ceiling_eur: FORFETTARIO_CEILING.eur,
    ceiling_cents: ceiling,
    hard_exit_eur: FORFETTARIO_CEILING.hard_exit_eur,
    hard_exit_cents: hardExit,
    ytd_havkar_income_cents: ytdCents,
    ytd_havkar_income_eur: (ytdCents / 100).toFixed(2),
    percent_used: Math.round(pct * 100) / 100,
    warnings: warnings,
    over_ceiling: ytdCents > ceiling,
    over_hard_exit: ytdCents > hardExit,
    exit_status: exitStatus,
    exit_rules: FORFETTARIO_CEILING.exit_rules,
    ceiling_2027_100k_activated: false,
    note: FORFETTARIO_CEILING.note
  };
}

/**
 * FX → EUR method confirmed by accountant follow-up (ECB or Bank of Italy on payment date).
 */
function proposedTaxFxConversionMethod() {
  return Object.freeze({
    status: "accountant_confirmed_method_not_live_armed",
    method_id: "ecb_or_bank_of_italy_rate_on_payment_date",
    accountant_approved: true,
    steps: [
      "Record original_amount + transaction_currency on every allowed non-EUR payment.",
      "conversion_date / rate_date = payment settlement date.",
      "Use official ECB or Bank of Italy rate on that payment date.",
      "If payment date is a holiday / no rate: use last official rate of previous working day.",
      "FatturaPA XML issued in EUR only.",
      "Preserve original amount, currency, exchange rate, and rate date for audit.",
      "Forfettario base uses eur_equivalent_cents only — never invent rates."
    ],
    display_currencies_note:
      "133 display currencies + XLM remain display-only and must not be confused with real payment capability.",
    inactive_currencies: "must_stay_disabled",
    requires_giovanni_approval: false,
    note: "Method confirmed; live tax issuance still gated OFF."
  });
}

/**
 * Intrastat record shape from first eligible invoice (valid VIES EU B2B).
 */
function buildIntrastatRecord(input) {
  const i = input || {};
  const natura = resolveNaturaCode(i);
  if (!natura.intrastat_eligible) {
    return {
      ok: false,
      record: null,
      reason: "not_intrastat_eligible",
      natura: natura
    };
  }
  const missing = [];
  INTRASTAT.required_fields.forEach(function (f) {
    const keyMap = {
      vies_number: i.vies_number || i.vat_id || i.customer_vat_id,
      country: i.customer_country || i.country,
      eur_amount: i.eur_amount_cents != null ? i.eur_amount_cents : i.amount_cents,
      invoice_number: i.invoice_number || i.document_number,
      invoice_date: i.invoice_date || i.issue_date,
      cpa_code_6_digit: i.cpa_code_6_digit || i.cpa_code,
      service_mode: i.service_mode,
      payment_method: i.payment_method,
      payment_country: i.payment_country
    };
    if (keyMap[f] == null || String(keyMap[f]).trim() === "") {
      missing.push(f);
    }
  });
  const record = {
    vies_number: String(i.vies_number || i.vat_id || i.customer_vat_id || "").trim(),
    country: normalizeCountry(i.customer_country || i.country),
    eur_amount_cents: Math.round(
      Number(i.eur_amount_cents != null ? i.eur_amount_cents : i.amount_cents || 0)
    ),
    invoice_number: String(i.invoice_number || i.document_number || "").trim(),
    invoice_date: String(i.invoice_date || i.issue_date || "").trim(),
    cpa_code_6_digit: String(i.cpa_code_6_digit || i.cpa_code || "").trim(),
    service_mode: String(i.service_mode || "").trim(),
    payment_method: String(i.payment_method || "").trim(),
    payment_country: normalizeCountry(i.payment_country) || null,
    threshold_eur: INTRASTAT.threshold_eur,
    filing_deadline_day: INTRASTAT.filing_deadline_day,
    periodicity_rule:
      "monthly_or_quarterly_per_50000_eur_threshold_and_four_previous_quarters"
  };
  return {
    ok: missing.length === 0,
    missing: missing,
    record: record,
    start_from: INTRASTAT.start_from
  };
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
    } else if (kind === "havkar_own_name") {
      bucket = "havkar_real_income_own_name";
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
    own_name_rule:
      "If HAVKAR transacts in its own name, the whole amount is HAVKAR revenue (Giovanni).",
    generalization_forbidden_without_accountant:
      "Do NOT generalize Art.15 ticket+commission split to other sections without Giovanni approval.",
    service_model_mismatches: reportServiceModelMismatches()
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
  const cf = resolveOwnerCodiceFiscale({ gates: g, operator: OPERATOR_DEFAULTS });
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
    followup_id: GIOVANNI_FOLLOWUP_ID,
    followup_date: GIOVANNI_FOLLOWUP_DATE,
    regime: REGIME,
    natura: NATURA,
    bollo: BOLLO,
    document_types: DOCUMENT_TYPES,
    numbering: NUMBERING,
    forfettario_ceiling: FORFETTARIO_CEILING,
    fiscal_connection: FISCAL_CONNECTION_STATUS,
    legal_phrase_base: LEGAL_PHRASE_BASE,
    legal_phrase_bollo: LEGAL_PHRASE_BOLLO,
    company: company,
    tax_fx_conversion: proposedTaxFxConversionMethod(),
    service_model_mismatches: reportServiceModelMismatches(),
    official_issuing: {
      tax_invoicing_enabled: false,
      sdi_enabled: false,
      feature_flag: "OFF",
      note:
        "Keep official invoice issuing and SdI DISABLED until Giovanni approves the 9 sample files and PEC/VIES/Conservazione are reviewed. No fake approvals."
    },
    open_questions_for_accountant: listOpenQuestionsForAccountant()
  };
}

function listOpenQuestionsForAccountant() {
  /* Prior open questions closed by 2026-12-14 follow-up; remaining are activation blockers. */
  return [
    {
      id: "q_sample_pack_review",
      status: "awaiting_accountant",
      question:
        "Please review the 9 FAC-SIMILE PDF+XML samples (18 files) before any live arming. Never send samples to SdI."
    },
    {
      id: "q_pec_vies_conservazione_review",
      status: "awaiting_accountant",
      question:
        "Confirm PEC path, live VIES process, and Conservazione AdE adesione status before tax_invoicing_enabled."
    },
    {
      id: "q_bollo_payer_owner_choice",
      status: "awaiting_owner_after_accountant",
      question:
        "Owner must set bollo_payer_mode to havkar_pays or customer_charged (currently unset) before official issuing."
    },
    {
      id: "q_stream_contracts_alignment",
      status: "awaiting_accountant",
      question:
        "Confirm each HAVKAR stream contract matches own-name vs true intermediation (see service_model_mismatches). Do not invent legal clauses in software."
    }
  ];
}

module.exports = {
  GIOVANNI_REPLY_DATE,
  GIOVANNI_FOLLOWUP_DATE,
  GIOVANNI_REPLY_ID,
  GIOVANNI_FOLLOWUP_ID,
  REGIME,
  BOLLO,
  FORFETTARIO_CEILING,
  LEGAL_PHRASE_BASE,
  LEGAL_PHRASE_BOLLO,
  NATURA,
  DOCUMENT_TYPES,
  NUMBERING,
  INTRASTAT,
  FISCAL_CONNECTION_STATUS,
  buildLegalPhrase,
  hasValidVies,
  resolveNaturaCode,
  evaluateArt15N1Eligibility,
  evaluateBollo,
  evaluateForfettarioCeiling,
  proposedTaxFxConversionMethod,
  buildIntrastatRecord,
  buildCustomerFiscalRouting,
  classifyIncomeLines,
  reportServiceModelMismatches,
  resolveConfirmedCompanyIdentity,
  policySnapshot,
  listOpenQuestionsForAccountant
};
