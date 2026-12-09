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

/**
 * HAS-126 DB objects ship in-repo (HAS-128 restored migration).
 * Runtime still probes the live DB: absent objects → gated deferred error, never crash.
 * Production apply remains Owner-gated; Staging may apply first.
 */
const HAS126_DB_SCHEMA = Object.freeze({
  deferred: false,
  migration_in_repo: true,
  migration_filename: "20261209120000_has126_fatturapa_xsd_issuance.sql",
  staging_prereq_migration: "20261209115900_has128_finance_prereqs_if_missing.sql",
  backup_branch: "backup/has126-fatturapa-with-migration",
  objects: Object.freeze([
    "havkar_finance_document_sequences",
    "havkar_finance_allocate_document_number",
    "havkar_finance_sdi_receipt_events",
    "havkar_finance_conservazione_archive",
    "havkar_finance_docs_open_tax_source_uidx"
  ]),
  note:
    "In-memory allocateDocumentNumber / idempotency / esito catalog always work. DB RPC/tables available after migration apply on that environment. Tax/SdI live gates stay OFF."
});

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

function describeHas126DbSchemaStatus() {
  return Object.assign({}, HAS126_DB_SCHEMA, {
    sdi_live_submit: false,
    tax_invoicing_auto_enabled: false
  });
}

/**
 * Optional DB allocator. Without migration applied, returns a clear gated error
 * (never throws, never invents a number from a missing RPC).
 */
async function allocateDocumentNumberViaDb(db, kind, options) {
  const opts = options || {};
  if (!db || typeof db.rpc !== "function") {
    return {
      ok: false,
      error: "db_client_required",
      deferred: true,
      schema: describeHas126DbSchemaStatus()
    };
  }
  const year = Number(opts.year) || new Date().getUTCFullYear();
  try {
    const result = await db.rpc("havkar_finance_allocate_document_number", {
      p_document_kind: String(kind || "").trim(),
      p_year: year
    });
    if (result && result.error) {
      const msg = String(result.error.message || result.error || "");
      const missing =
        /could not find|does not exist|PGRST202|42883|42P01/i.test(msg) ||
        result.error.code === "PGRST202" ||
        result.error.code === "42883" ||
        result.error.code === "42P01";
      if (missing) {
        return {
          ok: false,
          error: "has126_db_schema_deferred",
          deferred: true,
          schema: describeHas126DbSchemaStatus(),
          detail: msg || null,
          fallback: "use_in_memory_allocateDocumentNumber_until_migration_applied"
        };
      }
      return {
        ok: false,
        error: "allocate_document_number_rpc_failed",
        deferred: false,
        detail: msg || null
      };
    }
    return {
      ok: true,
      deferred: false,
      data: result && result.data,
      note: "RPC present — Owner-applied migration detected"
    };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err || "");
    return {
      ok: false,
      error: "has126_db_schema_deferred_or_unreachable",
      deferred: true,
      schema: describeHas126DbSchemaStatus(),
      detail: msg,
      fallback: "use_in_memory_allocateDocumentNumber_until_migration_applied"
    };
  }
}

/**
 * Soft probe for HAS-126 tables. Missing relation → deferred status, not throw.
 */
async function probeHas126DbObjects(db) {
  const status = describeHas126DbSchemaStatus();
  if (!db || typeof db.from !== "function") {
    return {
      ok: false,
      present: false,
      deferred: true,
      error: "db_client_required",
      schema: status
    };
  }
  const tables = [
    "havkar_finance_document_sequences",
    "havkar_finance_sdi_receipt_events",
    "havkar_finance_conservazione_archive"
  ];
  const results = {};
  let anyMissing = false;
  for (const table of tables) {
    try {
      const q = await db.from(table).select("*").limit(1);
      if (q && q.error) {
        const msg = String(q.error.message || q.error || "");
        const missing =
          /does not exist|Could not find|PGRST205|42P01/i.test(msg) ||
          q.error.code === "42P01" ||
          q.error.code === "PGRST205";
        results[table] = { present: !missing, error: msg || null, missing: missing };
        if (missing) anyMissing = true;
      } else {
        results[table] = { present: true, error: null, missing: false };
      }
    } catch (err) {
      anyMissing = true;
      results[table] = {
        present: false,
        missing: true,
        error: err && err.message ? String(err.message) : String(err || "")
      };
    }
  }
  return {
    ok: !anyMissing,
    present: !anyMissing,
    deferred: anyMissing,
    tables: results,
    schema: status,
    sdi_live_submit: false
  };
}

/**
 * Allocate next continuous document number from an in-memory / DB sequence snapshot.
 * Caller persists `next_sequence` under a unique (kind, year) row.
 * Does not require HAS-126 migration — pure in-memory.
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
    db_schema: describeHas126DbSchemaStatus(),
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
  HAS126_DB_SCHEMA,
  SDI_ESITO_CODES,
  describeHas126DbSchemaStatus,
  allocateDocumentNumber,
  allocateDocumentNumberViaDb,
  probeHas126DbObjects,
  buildIssuanceIdempotencyKey,
  assertIssuanceIdempotent,
  buildConservazionePolicy,
  describeSdiEsitoCatalog,
  buildHas126CapabilitySnapshot
};
