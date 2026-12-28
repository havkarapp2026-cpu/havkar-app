"use strict";

/**
 * HAS-129 — E-invoice admin UI helpers + Ads Codice Destinatario / PEC collection.
 * Legal issuance stays DISABLED until accountant/Owner gates are armed.
 * TEST-ONLY XML export is never real-sendable (no live numbering, no SdI submit).
 * Does NOT touch supabase migrations. Degrades when HAS-126 DB schema is absent.
 */

const {
  buildFatturaPaXmlSample,
  validateFatturaPaXml,
  customerFromDoc,
  evaluateSdiPath,
  BOLLO_THRESHOLD_CENTS,
  BOLLO_AMOUNT_EUR
} = require("./havkar-finance-einvoice.cjs");
const {
  describeHas126DbSchemaStatus,
  describeSdiEsitoCatalog,
  buildConservazionePolicy
} = require("./havkar-fatturapa-issuance-ops.cjs");
const {
  REGIME_FORFETTARIO_CANDIDATE
} = require("./havkar-finance-tax-engine.cjs");
const {
  OFFICIAL_SDI_PEC,
  OWNER_PEC
} = require("./havkar-sdi-submission-ops.cjs");
const { normalizeCountry } = require("./havkar-ads-tax-sellability.cjs");
const {
  buildCustomerFiscalRouting
} = require("./havkar-giovanni-forfettario-policy.cjs");

const HAS129_VERSION = "has129-einvoice-ui-1";
const B2C_DEFAULT_CODICE_DESTINATARIO = "0000000";
const CODICE_DESTINATARIO_RE = /^[A-Za-z0-9]{7}$/;
const PEC_EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const CANDIDATE_TAX_POLICY = Object.freeze({
  regime_fiscale: REGIME_FORFETTARIO_CANDIDATE.fatturapa_regime_fiscale_candidate,
  natura: "N2.2",
  bollo_threshold_cents: BOLLO_THRESHOLD_CENTS,
  bollo_amount_eur: BOLLO_AMOUNT_EUR,
  footer: null,
  status: "candidate_pending_accountant_giovanni_fazio",
  note:
    "RF19 / Natura / Bollo / footer remain candidates — not final without written accountant approval."
});

function normalizeCustomerType(value) {
  const t = String(value || "")
    .trim()
    .toLowerCase();
  if (t === "b2b" || t === "business") return "b2b";
  if (t === "b2c" || t === "consumer" || t === "individual") return "b2c";
  return "";
}

function normalizeCodiceDestinatario(value) {
  return String(value == null ? "" : value)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function normalizePec(value) {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase();
}

/**
 * Codice Destinatario: exactly 7 alphanumeric chars.
 * B2C candidate policy: only default 0000000 is accepted.
 */
function validateCodiceDestinatario(raw, options) {
  const opts = options || {};
  const customerType = normalizeCustomerType(opts.customer_type || opts.customerType);
  const code = normalizeCodiceDestinatario(raw);
  if (!code) {
    if (customerType === "b2c") {
      return {
        ok: true,
        code: B2C_DEFAULT_CODICE_DESTINATARIO,
        normalized: B2C_DEFAULT_CODICE_DESTINATARIO,
        defaulted: true,
        policy: "b2c_default_0000000"
      };
    }
    /* B2B may omit Codice when PEC is supplied — routing layer enforces OR. */
    return {
      ok: true,
      code: "",
      normalized: "",
      empty: true,
      policy: "b2b_codice_optional_if_pec"
    };
  }
  if (code.length !== 7 || !CODICE_DESTINATARIO_RE.test(code)) {
    return {
      ok: false,
      error: "codice_destinatario_invalid_format",
      code: code.slice(0, 7),
      normalized: code.slice(0, 7),
      note: "Must be exactly 7 alphanumeric characters"
    };
  }
  if (customerType === "b2c" && code !== B2C_DEFAULT_CODICE_DESTINATARIO) {
    return {
      ok: false,
      error: "b2c_codice_must_be_0000000",
      code: code,
      normalized: code,
      policy: "b2c_default_0000000_only"
    };
  }
  return {
    ok: true,
    code: code,
    normalized: code,
    defaulted: false,
    policy:
      customerType === "b2c"
        ? "b2c_default_0000000"
        : "b2b_seven_char_alphanumeric"
  };
}

function validateCustomerPec(raw, options) {
  const opts = options || {};
  const pec = normalizePec(raw);
  const required = opts.required === true;
  if (!pec) {
    return {
      ok: !required,
      pec: "",
      normalized: "",
      error: required ? "customer_pec_required" : null
    };
  }
  if (pec.length > 256 || !PEC_EMAIL_RE.test(pec)) {
    return {
      ok: false,
      pec: pec,
      normalized: pec,
      error: "customer_pec_invalid_format"
    };
  }
  /* SdI transmitter mailbox is never a customer destinatario. */
  if (/@pec\.fatturapa\.it$/i.test(pec)) {
    return {
      ok: false,
      pec: pec,
      normalized: pec,
      error: "customer_pec_must_not_be_sdi_mailbox"
    };
  }
  return { ok: true, pec: pec, normalized: pec, error: null };
}

function routeForeignBusiness(country, pecRaw) {
  const pec = validateCustomerPec(pecRaw, { required: false });
  if (!pec.ok) {
    return {
      ok: false,
      error: pec.error,
      customer_type: "b2b",
      codice_destinatario: "",
      customer_pec: "",
      audit: {
        codice_present: false,
        pec_present: true,
        codice_ok: true,
        pec_ok: false
      }
    };
  }
  const fiscal = buildCustomerFiscalRouting({
    customer_country: country,
    customer_type: "b2b",
    pec: pec.normalized
  });
  return {
    ok: true,
    customer_type: "b2b",
    codice_destinatario: fiscal.codice_destinatario,
    customer_pec: pec.normalized || "",
    codice_defaulted: true,
    policy: "b2b_outside_italy_no_codice_or_pec",
    storage: "stripe_session_metadata_until_dedicated_columns",
    legal_issuance_enabled: false,
    sdi_live_submit: false,
    audit: {
      codice_present: true,
      pec_present: Boolean(pec.normalized),
      codice_ok: true,
      pec_ok: true,
      codice_is_b2c_default: false
    }
  };
}

/**
 * Resolve Ads invoice routing fields before Checkout.
 * B2C → Codice 0000000; PEC optional.
 * B2B in Italy → Codice Destinatario and/or PEC required (at least one valid).
 * B2B outside Italy → neither is required; the accountant policy fixes the code.
 * A missing or unrecognised country keeps the Italian requirement.
 * VAT ID and company name are enforced by evaluateSellability / Checkout params.
 */
function normalizeAdsInvoiceRouting(input) {
  const src = input || {};
  const customerType = normalizeCustomerType(
    src.customer_type || src.customerType
  );
  if (!customerType) {
    return {
      ok: false,
      error: "customer_type_required",
      customer_type: "",
      codice_destinatario: "",
      customer_pec: "",
      audit: { codice_present: false, pec_present: false }
    };
  }

  const country = normalizeCountry(src.customer_country || src.country);
  if (customerType === "b2b" && country && country !== "IT") {
    return routeForeignBusiness(country, src.customer_pec || src.pec || "");
  }

  let codiceRaw = src.codice_destinatario || src.customer_sdi_code || src.sdi_code;
  if (customerType === "b2c") {
    codiceRaw = B2C_DEFAULT_CODICE_DESTINATARIO;
  }
  const codice = validateCodiceDestinatario(codiceRaw, {
    customer_type: customerType
  });
  const pec = validateCustomerPec(src.customer_pec || src.pec || "", {
    required: false
  });

  if (!codice.ok) {
    return {
      ok: false,
      error: codice.error,
      customer_type: customerType,
      codice_destinatario: codice.normalized || "",
      customer_pec: "",
      audit: {
        codice_present: Boolean(codice.normalized),
        pec_present: Boolean(pec.normalized),
        codice_ok: false,
        pec_ok: pec.ok
      }
    };
  }
  if (!pec.ok) {
    return {
      ok: false,
      error: pec.error,
      customer_type: customerType,
      codice_destinatario: codice.normalized,
      customer_pec: "",
      audit: {
        codice_present: true,
        pec_present: Boolean(pec.normalized),
        codice_ok: true,
        pec_ok: false
      }
    };
  }

  if (customerType === "b2b") {
    const hasCodice = Boolean(codice.normalized) && codice.empty !== true;
    const hasPec = Boolean(pec.normalized);
    if (!hasCodice && !hasPec) {
      return {
        ok: false,
        error: "b2b_requires_codice_destinatario_or_pec",
        customer_type: customerType,
        codice_destinatario: "",
        customer_pec: "",
        audit: {
          codice_present: false,
          pec_present: false,
          codice_ok: true,
          pec_ok: true
        }
      };
    }
  }

  const resolvedCodice =
    customerType === "b2c"
      ? B2C_DEFAULT_CODICE_DESTINATARIO
      : codice.normalized ||
        (pec.normalized ? B2C_DEFAULT_CODICE_DESTINATARIO : "");

  return {
    ok: true,
    customer_type: customerType,
    codice_destinatario: resolvedCodice,
    customer_pec: pec.normalized || "",
    codice_defaulted: codice.defaulted === true || (!codice.normalized && Boolean(pec.normalized)),
    policy: codice.policy,
    storage: "stripe_session_metadata_until_dedicated_columns",
    legal_issuance_enabled: false,
    sdi_live_submit: false,
    audit: {
      codice_present: Boolean(resolvedCodice),
      pec_present: Boolean(pec.normalized),
      codice_ok: true,
      pec_ok: true,
      codice_is_b2c_default:
        resolvedCodice === B2C_DEFAULT_CODICE_DESTINATARIO
    }
  };
}

/**
 * Strip / mask PII for logs, audits, and non-owner responses.
 * Never return full PEC or Codice Destinatario in audit detail.
 */
function redactCustomerInvoicePii(input) {
  const src = input && typeof input === "object" ? input : {};
  const out = {};
  Object.keys(src).forEach(function (key) {
    const k = String(key);
    const lower = k.toLowerCase();
    if (
      lower.indexOf("pec") >= 0 ||
      lower.indexOf("codice") >= 0 ||
      lower.indexOf("sdi_code") >= 0 ||
      lower.indexOf("destinatario") >= 0 ||
      lower === "vat_id" ||
      lower === "customer_vat" ||
      lower === "fiscal_code" ||
      lower === "customer_fiscal_code"
    ) {
      const raw = src[k];
      out[k + "_present"] = Boolean(raw && String(raw).trim());
      out[k + "_len"] = raw == null ? 0 : String(raw).trim().length;
      return;
    }
    out[k] = src[k];
  });
  out.pii_redacted = true;
  return out;
}

function buildLegalIssuanceDisabledBanner(gates) {
  const g = gates || {};
  return {
    legal_issuance_enabled: false,
    tax_gates_off: true,
    tax_invoicing_enabled: g.tax_invoicing_enabled === true,
    sdi_enabled: g.sdi_enabled === true,
    regime_fiscale_confirmed: g.regime_fiscale_confirmed === true,
    natura_policy_confirmed: g.natura_policy_confirmed === true,
    bollo_policy_confirmed: g.bollo_policy_confirmed === true,
    accountant_approved_at: g.accountant_approved_at || null,
    sdi_live_submit: false,
    banner_fa:
      "صدور قانونی فاکتور الکترونیکی خاموش است · دروازه‌های مالیاتی OFF · بدون ارسال SdI · RF19/Natura/Bollo/footer فقط کاندید تا تأیید Giovanni Fazio",
    banner_en:
      "Legal e-invoice issuance DISABLED · tax gates OFF · no SdI send · RF19/Natura/Bollo/footer remain candidates pending accountant Giovanni Fazio",
    candidate_policy: CANDIDATE_TAX_POLICY
  };
}

function buildInvoiceDraftView(doc, gates, options) {
  const opts = options || {};
  const d = doc || {};
  const g = gates || {};
  const customer = customerFromDoc(d);
  const sdi = evaluateSdiPath(g, opts);
  const banner = buildLegalIssuanceDisabledBanner(g);
  return {
    ok: true,
    view: "invoice_draft",
    document_id: d.id || null,
    document_number: d.document_number || null,
    document_kind: d.document_kind || null,
    invoice_status: d.invoice_status || d.status || null,
    sdi_status: d.sdi_status || "not_applicable",
    amount_cents: d.amount_cents != null ? Number(d.amount_cents) : null,
    currency: d.currency || "EUR",
    issue_date: d.issue_date || null,
    internal_pdf_not_sdi: d.internal_pdf_not_sdi !== false,
    sdi_ready: d.sdi_ready === true,
    sdi_submitted: d.sdi_submitted === true,
    customer_summary: {
      name_present: Boolean(customer.name),
      email_present: Boolean(customer.email),
      country: customer.country || null,
      codice_destinatario_present: Boolean(customer.sdi_code),
      pec_present: Boolean(customer.pec),
      /* Never expose raw PII in draft view JSON used by UI panels. */
      codice_destinatario_masked: customer.sdi_code
        ? String(customer.sdi_code).slice(0, 2) + "*****"
        : null,
      pec_masked: customer.pec
        ? String(customer.pec).replace(/(^.).*(@.*$)/, "$1***$2")
        : null
    },
    legal_issuance: banner,
    sdi_path: {
      status: sdi.status,
      auto_sdi_allowed: false,
      live_submit: false,
      fakes_accept: false
    },
    candidate_tax: CANDIDATE_TAX_POLICY,
    db_schema: describeHas126DbSchemaStatus(),
    note:
      "Draft view only — not a live tax invoice. Gates OFF until Owner/accountant arm."
  };
}

function buildSubmissionStatusView(doc, receiptRows, options) {
  const opts = options || {};
  const d = doc || {};
  const schema = describeHas126DbSchemaStatus();
  const rows = Array.isArray(receiptRows) ? receiptRows : [];
  const deferred =
    opts.schema_deferred === true ||
    opts.error === "has126_db_schema_deferred" ||
    schema.deferred === true;
  return {
    ok: true,
    document_id: d.id || null,
    invoice_status: d.invoice_status || d.status || null,
    sdi_status: d.sdi_status || "not_applicable",
    lifecycle_allowed: [
      "ready",
      "pending_send",
      "sent",
      "accepted",
      "rejected",
      "needs_correction"
    ],
    history: rows.map(function (r) {
      return {
        code: r && (r.esito_code || r.code) || null,
        lifecycle: r && r.lifecycle || null,
        recorded_at: r && (r.recorded_at || r.created_at) || null,
        source: r && r.source || "owner_manual"
      };
    }),
    history_count: rows.length,
    schema_deferred: deferred,
    schema_error: deferred ? "has126_db_schema_deferred" : null,
    esito_catalog: describeSdiEsitoCatalog(),
    legal_issuance_enabled: false,
    sdi_live_submit: false,
    note: deferred
      ? "Submission history tables absent on this DB — UI degrades gracefully (has126_db_schema_deferred)."
      : "Owner-recorded esiti only — no fake acceptance."
  };
}

/**
 * Downloadable TEST-ONLY XML package for future manual practice.
 * Never uses live numbering, never marks submittable, never embeds real Visura as live.
 */
function buildTestOnlyXmlExport(options) {
  const opts = options || {};
  const sample = buildFatturaPaXmlSample({
    amount_cents: opts.amount_cents != null ? opts.amount_cents : 1000,
    with_bollo: opts.with_bollo === true,
    validate_xsd: opts.validate_xsd !== false,
    document_number: opts.document_number || "TEST-ONLY-FT-0",
    issue_date: opts.issue_date || "2026-12-09",
    description:
      opts.description ||
      "HAVKAR TEST-ONLY e-invoice export — NOT for SdI / AdE submission"
  });
  const structural =
    sample.validation ||
    validateFatturaPaXml(sample.xml, { require_natura_when_zero_iva: true });
  const filename =
    "havkar-fatturapa-TEST-ONLY-" +
    String(opts.suffix || Date.now()).replace(/[^A-Za-z0-9_-]/g, "") +
    ".xml";
  return {
    ok: sample.ok === true,
    test_only: true,
    sample_only: true,
    never_for_sdi: true,
    non_submittable: true,
    real_numbering: false,
    legal_issuance_enabled: false,
    sdi_live_submit: false,
    tax_gates_respected: true,
    candidate_tax_not_final: true,
    candidate_policy: CANDIDATE_TAX_POLICY,
    filename: filename,
    content_type: "application/xml; charset=utf-8",
    content_disposition:
      'attachment; filename="' +
      filename +
      '"; filename*=UTF-8\'\'havkar-fatturapa-TEST-ONLY.xml',
    xml: sample.xml,
    validation: structural,
    xsd_validation: sample.xsd_validation || null,
    parties_are_fictional: true,
    banner:
      "TEST-ONLY / NON-SUBMITTABLE — fictional parties — no real numbering — tax gates OFF — do not send to SdI",
    conservazione: buildConservazionePolicy({ accredited: false }),
    owner_pec_manual_path: {
      from: OWNER_PEC,
      to_first: OFFICIAL_SDI_PEC.first_send_address,
      auto_send: false
    }
  };
}

function buildHas129UiStatus(gates, options) {
  const g = gates || {};
  const opts = options || {};
  const banner = buildLegalIssuanceDisabledBanner(g);
  const schema = describeHas126DbSchemaStatus();
  return {
    ok: true,
    version: HAS129_VERSION,
    action: "has129_einvoice_ui",
    legal_issuance: banner,
    ui: {
      invoice_draft_view: true,
      xml_view: true,
      xml_test_only_export: true,
      submission_status: true,
      submission_history: true,
      history_degrades_when_schema_absent: true,
      ads_codice_destinatario_collection: true,
      ads_customer_pec_collection: true,
      multilingual: true
    },
    ads_routing_policy: {
      b2c_default_codice: B2C_DEFAULT_CODICE_DESTINATARIO,
      b2c_codice_only_0000000: true,
      b2b_requires_codice_or_pec: true,
      b2b_codice_or_pec_countries: ["IT"],
      codice_format: "7_alphanumeric",
      pec_format: "email",
      storage: "stripe_session_metadata_until_dedicated_columns",
      no_pii_in_logs: true,
      rls_owner_or_self_select_on_payments: true
    },
    db_schema: schema,
    schema_deferred: schema.deferred === true,
    sdi: {
      live_submit: false,
      owner_pec: OWNER_PEC,
      official_first: OFFICIAL_SDI_PEC.first_send_address,
      auto_send: false
    },
    candidate_tax: CANDIDATE_TAX_POLICY,
    production_changes: false,
    migration_touched: false,
    real_invoice: false,
    paid_service: false,
    note:
      opts.note ||
      "HAS-129 UI: draft/XML/status/history + Ads routing fields. Legal issuance remains DISABLED."
  };
}

module.exports = {
  HAS129_VERSION,
  B2C_DEFAULT_CODICE_DESTINATARIO,
  CODICE_DESTINATARIO_RE,
  PEC_EMAIL_RE,
  CANDIDATE_TAX_POLICY,
  normalizeCustomerType,
  normalizeCodiceDestinatario,
  normalizePec,
  validateCodiceDestinatario,
  validateCustomerPec,
  normalizeAdsInvoiceRouting,
  redactCustomerInvoicePii,
  buildLegalIssuanceDisabledBanner,
  buildInvoiceDraftView,
  buildSubmissionStatusView,
  buildTestOnlyXmlExport,
  buildHas129UiStatus
};
