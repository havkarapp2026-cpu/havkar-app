"use strict";

/**
 * HAS-126 — Issuance ops: continuous numbering, idempotency, conservazione policy.
 * Does NOT arm tax/SdI live submit. Does NOT invent Visura/tax secrets.
 */

const crypto = require("crypto");
const {
  nextDocumentNumber,
  DOCUMENT_KINDS,
  describeDocumentNumberingPolicy
} = require("./havkar-finance-documents.cjs");
const { detectDuplicateTaxInvoice } = require("./havkar-finance-einvoice.cjs");

const CONSERVAZIONE_YEARS = 10;
const HAS126_VERSION = "has126-fatturapa-issuance-ops-1";

const SDI_ESITO_CODES = Object.freeze({
  RC: {
    code: "RC",
    label: "Ricevuta di consegna",
    lifecycle: "accepted",
    terminal: true
  },
  NS: {
    code: "NS",
    label: "Notifica di scarto",
    lifecycle: "needs_correction",
    terminal: false,
    requires_reissue: true
  },
  MC: {
    code: "MC",
    label: "Mancata consegna",
    lifecycle: "sent",
    terminal: false
  },
  NE: {
    code: "NE",
    label: "Notifica esito",
    lifecycle: "sent",
    terminal: false,
    customer_outcome: true
  },
  DT: {
    code: "DT",
    label: "Decorrenza termini",
    lifecycle: "sent",
    terminal: false
  },
  AT: {
    code: "AT",
    label: "Attestazione di trasmissione con impossibilità di recapito",
    lifecycle: "sent",
    terminal: false
  }
});

/**
 * Allocate next continuous document number from an in-memory / DB sequence snapshot.
 * Caller persists `next_sequence` under a unique (kind, year) row.
 */
function allocateDocumentNumber(state, kind, options) {
  const opts = options || {};
  const year = Number(opts.year) || new Date().getUTCFullYear();
  const k = String(kind || "").trim();
  if (DOCUMENT_KINDS.indexOf(k) < 0) {
    return { ok: false, error: "unsupported_document_kind", kind: k };
  }
  const snap = state || {};
  const key = k + ":" + year;
  const current = Number(snap[key] || snap.sequence || 0);
  if (!Number.isFinite(current) || current < 0) {
    return { ok: false, error: "invalid_sequence_state" };
  }
  const next = current + 1;
  if (next > 999999) {
    return { ok: false, error: "sequence_exhausted_for_year", year: year, kind: k };
  }
  const documentNumber = nextDocumentNumber(k, next, { year: year });
  const nextState = Object.assign({}, snap);
  nextState[key] = next;
  return {
    ok: true,
    document_number: documentNumber,
    kind: k,
    year: year,
    sequence: next,
    sequence_key: key,
    next_state: nextState,
    continuous: true,
    note: "Persist next_state atomically (DB unique kind+year) before issuing."
  };
}

/**
 * Idempotency key for tax invoice / credit note minting.
 * Same source + kind → same key; prevents duplicate open invoices.
 */
function buildIssuanceIdempotencyKey(input) {
  const i = input || {};
  const kind = String(i.document_kind || "tax_invoice").trim();
  const source = String(i.source_object_id || "").trim();
  if (!source) {
    return { ok: false, error: "source_object_id_required" };
  }
  const material = kind + "|" + source + "|" + String(i.series_year || "");
  const hash = crypto.createHash("sha256").update(material).digest("hex").slice(0, 32);
  return {
    ok: true,
    idempotency_key: "fatturapa:" + kind + ":" + hash,
    document_kind: kind,
    source_object_id: source
  };
}

/**
 * Combined duplicate + idempotency guard.
 */
function assertIssuanceIdempotent(existingDocs, input) {
  const i = input || {};
  const key = buildIssuanceIdempotencyKey(i);
  if (!key.ok) return { ok: false, allow_issue: false, error: key.error };

  const dup = detectDuplicateTaxInvoice(existingDocs, i.source_object_id);
  if (i.document_kind === "tax_invoice" && dup.duplicate) {
    return {
      ok: false,
      allow_issue: false,
      error: "duplicate_open_tax_invoice",
      idempotency_key: key.idempotency_key,
      duplicate: dup
    };
  }

  const list = Array.isArray(existingDocs) ? existingDocs : [];
  const sameKey = list.find(function (d) {
    const meta = (d && d.metadata) || {};
    return (
      d &&
      String(meta.issuance_idempotency_key || d.issuance_idempotency_key || "") ===
        key.idempotency_key &&
      String(d.status || "") !== "void"
    );
  });
  if (sameKey) {
    return {
      ok: true,
      allow_issue: false,
      idempotent_replay: true,
      idempotency_key: key.idempotency_key,
      existing_document_number: sameKey.document_number || null,
      existing_id: sameKey.id || null,
      note: "Return existing document — do not mint a second number."
    };
  }

  return {
    ok: true,
    allow_issue: true,
    idempotency_key: key.idempotency_key,
    duplicate: dup
  };
}

/**
 * Legal retention / conservazione policy (10 years).
 * Does NOT claim accredited conservazione sostitutiva provider unless configured.
 */
function buildConservazionePolicy(options) {
  const opts = options || {};
  const providerConfigured = opts.conservazione_provider_configured === true;
  return {
    version: HAS126_VERSION,
    retention_years: CONSERVAZIONE_YEARS,
    retention_basis:
      "Italian e-invoice retention obligation — keep FatturaPA XML + esiti for at least 10 years",
    stores: {
      finance_documents: true,
      sdi_submissions: true,
      sdi_receipt_events: true,
      xml_body_archive: true,
      pdf_internal_archive: true
    },
    accredited_conservazione_sostitutiva: {
      claimed: false,
      provider_configured: providerConfigured,
      note: providerConfigured
        ? "External provider flag set by Owner — verify contract separately"
        : "No paid third-party conservazione provider in HAVKAR code — local archive metadata only"
    },
    ade_free_conservazione_service: {
      covers_only_sdi_transited_invoices: true,
      requires_adesione_accordo: true,
      ade_stated_retention_years: 15,
      civil_commercial_retention_years_reference: 10,
      havkar_local_metadata_years: CONSERVAZIONE_YEARS,
      sources: [
        "https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/i-servizi-dell-agenzia-fe/servizio-conservazione-elettronica",
        "https://www.agenziaentrate.gov.it/portale/schede/comunicazioni/fatture-e-corrispettivi/faq-fe/risposte-alle-domande-piu-frequenti-categoria/registrazione-e-conservazione-delle-fatture"
      ],
      note:
        "AdE free Conservazione (after adesione) covers e-invoices issued/received via SdI; FAQ states AdE service currently only for FE via SdI. Owner portal adesione status is not verified from code."
    },
    never_auto_delete_tax_xml: true,
    sdi_live_submit: false
  };
}

function describeSdiEsitoCatalog() {
  return {
    codes: SDI_ESITO_CODES,
    implemented_registration: Object.keys(SDI_ESITO_CODES),
    note: "Owner registers real esiti only — agent never fabricates RC/NS."
  };
}

function buildHas126CapabilitySnapshot(gates) {
  const g = gates || {};
  return {
    version: HAS126_VERSION,
    xsd_official_fpr12: true,
    xsd_version: "1.2.3",
    sample_xml_safe_path: true,
    continuous_numbering: describeDocumentNumberingPolicy(),
    idempotency: true,
    duplicate_prevention: true,
    conservazione_years: CONSERVAZIONE_YEARS,
    esito_codes: Object.keys(SDI_ESITO_CODES),
    live_tax_invoice:
      g.tax_invoicing_enabled === true && Boolean(g.accountant_approved_at)
        ? "GATES_ARMED"
        : "NOT_LIVE",
    sdi_live_submit: false,
    invent_tax_secrets: false
  };
}

module.exports = {
  HAS126_VERSION,
  CONSERVAZIONE_YEARS,
  SDI_ESITO_CODES,
  allocateDocumentNumber,
  buildIssuanceIdempotencyKey,
  assertIssuanceIdempotent,
  buildConservazionePolicy,
  describeSdiEsitoCatalog,
  buildHas126CapabilitySnapshot
};
