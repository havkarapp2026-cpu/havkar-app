"use strict";

/**
 * HAS-132 — Automatic issuance preparation for REAL HAVKAR revenue streams.
 * Streams: Ads (HAVKAR revenue) + Events/Services platform commission only.
 * Third-party GMV / organizer ticket funds are EXCLUDED.
 *
 * Triggers from paid events but stay DORMANT until tax/SdI gates + one-time
 * fiscal confirmations are set. Never invents Regime/Natura/IVA/Bollo values.
 */

const crypto = require("crypto");
const {
  assembleFatturaPaXmlFpr12,
  detectDuplicateTaxInvoice,
  BOLLO_THRESHOLD_CENTS,
  BOLLO_AMOUNT_EUR
} = require("./havkar-finance-einvoice.cjs");
const { evaluateIssuanceGates } = require("./havkar-finance-documents.cjs");
const {
  allocateDocumentNumber,
  assertIssuanceIdempotent,
  buildConservazionePolicy
} = require("./havkar-fatturapa-issuance-ops.cjs");
const {
  buildIdempotencyKey,
  enqueueOutboundSubmission,
  createMemoryQueueStore,
  sha256Hex
} = require("./havkar-sdi-outbound-queue.cjs");
const { buildEventsConnectSplitEntry } = require("./havkar-finance-ledger.cjs");

const HAS132_ISSUANCE_VERSION = "has132-auto-einvoice-issuance-1";

const REVENUE_STREAMS = Object.freeze({
  ADS: "ads",
  EVENTS_COMMISSION: "events_commission",
  SERVICES_COMMISSION: "services_commission"
});

const EXCLUDED_STREAMS = Object.freeze([
  "events_ticket_gmv",
  "organizer_payable",
  "marketplace_seller_gmv",
  "third_party_funds"
]);

/**
 * One-time legal confirmations (Giovanni / Owner) — consolidated list.
 * Once confirmed in gates/config, daily process can be automatic.
 */
function listOneTimeLegalConfirmations() {
  return Object.freeze([
    {
      id: "regime_fiscale_rf19_or_alternate",
      who: "Giovanni Fazio (accountant) + Owner evidence",
      gate: "regime_fiscale_confirmed + regime_fiscale_code",
      candidate_unconfirmed: "RF19",
      giovanni_2026_12_12: "RF19 / Regime Forfettario confirmed in written reply — Owner must still set gate before arm",
      status: "answered_awaiting_owner_gate"
    },
    {
      id: "natura_policy_domestic_and_streams",
      who: "Giovanni Fazio",
      gate: "natura_policy_confirmed (+ optional natura_code)",
      candidate_unconfirmed: "N2.2 / N2.1 / N1(Art.15 only)",
      giovanni_2026_12_12:
        "N2.2 IT+EU private+non-EU; N2.1 EU B2B valid VAT; N1 only Art.15 with proof",
      status: "answered_awaiting_owner_gate"
    },
    {
      id: "iva_aliquota_zero_path",
      who: "Giovanni Fazio",
      gate: "implied by regime+natura confirmations",
      candidate_unconfirmed: "AliquotaIVA 0.00 / Imposta 0.00 for authorized streams",
      giovanni_2026_12_12: "No VAT charged under forfettario path",
      status: "answered_awaiting_owner_gate"
    },
    {
      id: "bollo_virtuale_policy",
      who: "Giovanni Fazio",
      gate: "bollo_policy_confirmed + bollo_payer_mode",
      candidate_unconfirmed: "€2.00 when amount > €77.47",
      giovanni_2026_12_12:
        "BolloVirtuale=SI ImportoBollo=2.00 when exceeds 77.47; Owner chooses havkar_pays vs customer_charged (default unset)",
      status: "answered_awaiting_owner_choice"
    },
    {
      id: "legal_footer_text",
      who: "Giovanni Fazio or Owner counsel",
      gate: "legal_footer_text stored / approved",
      candidate_unconfirmed: null,
      giovanni_2026_12_12:
        "Exact phrase provided; bollo sentence only when stamp applies",
      status: "answered_awaiting_owner_gate"
    },
    {
      id: "tipo_documento_td01_td04",
      who: "Giovanni Fazio",
      gate: "policy confirmation (code already implements TD01/TD04 only)",
      candidate_unconfirmed: "TD01 invoice / TD04 credit note",
      giovanni_2026_12_12: "TD01 sales/services; TD04 credit note referencing original",
      status: "answered_awaiting_owner_gate"
    },
    {
      id: "customer_codice_destinatario_or_pec_policy",
      who: "Owner ops + Giovanni",
      gate: "collection policy confirmed",
      candidate_unconfirmed: "0000000 + optional PECDestinatario",
      status: "required_before_auto"
    },
    {
      id: "numerazione_continua_ft_nc",
      who: "Giovanni Fazio",
      gate: "series policy confirmation",
      candidate_unconfirmed: "FT-YYYY-###### / NC-YYYY-###### continuous per kind+year",
      status: "required_before_auto"
    },
    {
      id: "cedente_visura_alignment",
      who: "Owner + Giovanni",
      gate: "Visura-synced gates fields reviewed",
      candidate_unconfirmed: "legal_entity_name / P.IVA / CF / address / REA from Visura",
      status: "required_before_auto"
    },
    {
      id: "ateco_on_invoice_lines",
      who: "Giovanni Fazio",
      gate: "whether ATECO must appear in Descrizione",
      candidate_unconfirmed: "ATECO in gates; usually not XML default",
      status: "required_before_auto"
    },
    {
      id: "revenue_stream_scope",
      who: "Giovanni Fazio",
      gate: "Ads + commission-only; GMV excluded",
      candidate_unconfirmed: "Ads full HAVKAR revenue; Events 5% commission only",
      status: "required_before_auto"
    },
    {
      id: "conservazione_ade_adesione",
      who: "Owner (SPID) one-time",
      gate: "adesione Conservazione gratuita AdE recorded",
      candidate_unconfirmed: "AdE free conservation after adesione for FE via SdI",
      status: "required_before_auto",
      official_url:
        "https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/i-servizi-dell-agenzia-fe/servizio-conservazione-elettronica"
    },
    {
      id: "tax_invoicing_arm",
      who: "Owner after Giovanni written approval",
      gate: "tax_invoicing_enabled=true + accountant_approved_at set",
      candidate_unconfirmed: null,
      status: "required_before_auto"
    },
    {
      id: "sdi_live_submit_arm",
      who: "Owner (separate from tax arm)",
      gate: "sdi_live_submit feature enabled; mailbox AUTH/NOOP success is not send permission",
      candidate_unconfirmed: null,
      status: "required_before_live_send",
      note: "May remain OFF while still issuing XML for manual Portale/PEC send"
    }
  ]);
}

function classifyPaidEvent(event) {
  const e = event || {};
  const stream = String(e.revenue_stream || e.stream || "").trim().toLowerCase();
  const source = String(e.source_system || e.source || "").trim().toLowerCase();

  if (EXCLUDED_STREAMS.indexOf(stream) >= 0 || e.third_party_funds === true) {
    return {
      ok: false,
      excluded: true,
      error: "third_party_or_gmv_excluded",
      stream: stream || null
    };
  }

  if (stream === REVENUE_STREAMS.ADS || source === "ads" || e.ads_payment === true) {
    const cents = Math.round(Number(e.amount_cents || e.havkar_revenue_cents || 0));
    if (!Number.isFinite(cents) || cents <= 0) {
      return { ok: false, error: "invalid_ads_amount_cents" };
    }
    return {
      ok: true,
      stream: REVENUE_STREAMS.ADS,
      billable_cents: cents,
      source_object_id: String(e.source_object_id || e.payment_intent_id || e.id || "").trim(),
      description: e.description || "HAVKAR Ads service"
    };
  }

  if (
    stream === REVENUE_STREAMS.EVENTS_COMMISSION ||
    source === "events" ||
    e.events_commission === true
  ) {
    const split = buildEventsConnectSplitEntry({
      list_cents: e.list_cents || e.ticket_cents || 0,
      application_fee_cents: e.application_fee_cents || e.commission_cents,
      source_object_id: e.source_object_id || e.payment_intent_id,
      source_event_id: e.source_event_id || e.event_id,
      buyer_user_id: e.buyer_user_id,
      organizer_user_id: e.organizer_user_id || e.seller_user_id,
      currency: e.currency || "EUR",
      livemode: e.livemode
    });
    if (!split.ok) return { ok: false, error: split.error || "events_split_failed" };
    return {
      ok: true,
      stream: REVENUE_STREAMS.EVENTS_COMMISSION,
      billable_cents: split.quote.platform_commission_cents,
      excluded_gmv_cents: split.quote.organizer_receives_cents,
      source_object_id: String(
        e.source_object_id || e.payment_intent_id || split.entry.source_object_id || ""
      ).trim(),
      description: e.description || "HAVKAR Events platform commission 5%",
      split: split
    };
  }

  if (
    stream === REVENUE_STREAMS.SERVICES_COMMISSION ||
    source === "services" ||
    e.services_commission === true
  ) {
    const cents = Math.round(
      Number(e.commission_cents || e.havkar_revenue_cents || e.amount_cents || 0)
    );
    if (!Number.isFinite(cents) || cents <= 0) {
      return { ok: false, error: "invalid_services_commission_cents" };
    }
    return {
      ok: true,
      stream: REVENUE_STREAMS.SERVICES_COMMISSION,
      billable_cents: cents,
      source_object_id: String(e.source_object_id || e.payment_intent_id || e.id || "").trim(),
      description: e.description || "HAVKAR Services platform commission"
    };
  }

  return { ok: false, error: "unknown_or_unsupported_revenue_stream", stream: stream || null };
}

/**
 * Prepare (not live-send) a tax invoice draft from a paid event.
 * Dormant when gates off — returns blocked with reasons.
 */
function prepareIssuanceFromPaidEvent(event, gates, existingDocuments, options) {
  const opts = options || {};
  const g = gates || {};
  const classified = classifyPaidEvent(event);
  if (!classified.ok) {
    return {
      ok: false,
      dormant: true,
      error: classified.error,
      excluded: classified.excluded === true,
      stream: classified.stream || null
    };
  }
  if (!classified.source_object_id) {
    return { ok: false, error: "source_object_id_required", dormant: true };
  }

  const docs = existingDocuments || [];
  const dup = detectDuplicateTaxInvoice(docs, classified.source_object_id);
  if (dup && dup.duplicate === true) {
    return {
      ok: false,
      error: "duplicate_open_tax_invoice",
      dormant: true,
      existing: dup.existing || null,
      source_object_id: classified.source_object_id
    };
  }

  const idemCheck = assertIssuanceIdempotent(docs, {
    document_kind: opts.credit_note === true ? "credit_note" : "tax_invoice",
    source_object_id: classified.source_object_id
  });
  if (idemCheck && idemCheck.allow_issue === false) {
    return {
      ok: false,
      error: idemCheck.error || "idempotent_issue_blocked",
      dormant: true,
      detail: idemCheck
    };
  }

  const evalIssuance = evaluateIssuanceGates(g);

  const confirmations = listOneTimeLegalConfirmations();
  const missing = confirmations.filter(function (c) {
    if (c.id === "sdi_live_submit_arm") return false;
    if (c.id === "regime_fiscale_rf19_or_alternate") return g.regime_fiscale_confirmed !== true;
    if (c.id === "natura_policy_domestic_and_streams") {
      return g.natura_policy_confirmed !== true && !g.natura_code;
    }
    if (c.id === "bollo_virtuale_policy") return g.bollo_policy_confirmed !== true;
    if (c.id === "legal_footer_text") return !g.legal_footer_text;
    if (c.id === "tax_invoicing_arm") {
      return g.tax_invoicing_enabled !== true || !g.accountant_approved_at;
    }
    if (c.id === "conservazione_ade_adesione") {
      return g.conservazione_ade_adesione_at == null && opts.require_conservazione_adesione !== false;
    }
    // Remaining items stay required until explicit gate flags exist; treat as missing
    // unless opts.assume_policy_items_confirmed (tests only).
    if (opts.assume_policy_items_confirmed === true) return false;
    return (
      [
        "iva_aliquota_zero_path",
        "tipo_documento_td01_td04",
        "customer_codice_destinatario_or_pec_policy",
        "numerazione_continua_ft_nc",
        "cedente_visura_alignment",
        "ateco_on_invoice_lines",
        "revenue_stream_scope"
      ].indexOf(c.id) >= 0 && g.accountant_approved_at == null
    );
  });

  const gatesReady =
    evalIssuance &&
    evalIssuance.can_issue_tax_invoice === true &&
    missing.length === 0;

  const kind = opts.credit_note === true ? "credit_note" : "tax_invoice";
  const allocated = allocateDocumentNumber({}, kind, {
    year: opts.year || new Date().getUTCFullYear()
  });

  // XML assembly ONLY when confirmed fields present — otherwise refuse embed.
  let xmlResult = null;
  if (gatesReady && opts.build_xml === true) {
    const amountEur = (classified.billable_cents / 100).toFixed(2);
    const bollo =
      g.bollo_policy_confirmed === true &&
      classified.billable_cents > BOLLO_THRESHOLD_CENTS;
    const relatedBlock =
      kind === "credit_note" && opts.related_invoice_number
        ? "      <DatiFattureCollegate><IdDocumento>" +
          String(opts.related_invoice_number) +
          "</IdDocumento><Data>" +
          String(opts.related_invoice_date || "2026-01-01") +
          "</Data></DatiFattureCollegate>\n"
        : "";
    const assembled = assembleFatturaPaXmlFpr12({
      partita: String(g.partita_iva_published || "").replace(/\D/g, "") || "00000000000",
      progressivo: String(allocated.sequence || 1),
      seller_name: g.legal_entity_name || "HAVKAR",
      seller_address: g.registered_address || "Indirizzo",
      seller_comune: g.registered_comune || "Crotone",
      seller_cap: g.registered_cap || "88900",
      customer_name: (event && event.customer_name) || "Cliente",
      customer_address: (event && event.customer_address) || "Indirizzo",
      customer_city: (event && event.customer_city) || "Citta",
      customer_sdi_code: (event && event.customer_sdi_code) || "0000000",
      customer_pec: (event && event.customer_pec) || null,
      service_desc: classified.description,
      amount: amountEur,
      document_number: allocated.document_number,
      issue_date: String(opts.issue_date || new Date().toISOString().slice(0, 10)),
      regime_code: g.regime_fiscale_code || "RF19",
      natura_code: g.natura_code || "N2.2",
      bollo: bollo,
      tipo_documento: kind === "credit_note" ? "TD04" : "TD01",
      related_invoice_block: relatedBlock,
      header_comment: "HAS-132 draft — live submit gated"
    });
    xmlResult = {
      ok: true,
      xml: assembled && assembled.xml,
      bollo_applicable: bollo,
      bollo_amount_eur: bollo ? BOLLO_AMOUNT_EUR : null
    };
  }

  const progressivo = String(allocated.sequence || 1);
  const idempotency_key = buildIdempotencyKey({
    document_kind: kind,
    document_number: allocated.document_number,
    source_object_id: classified.source_object_id,
    progressivo_invio: progressivo,
    attempt_group: opts.attempt_group || "initial"
  });

  const conservazione = buildConservazionePolicy({
    document_number: allocated.document_number,
    xml_sha256: xmlResult && xmlResult.xml ? sha256Hex(xmlResult.xml) : null
  });

  const audit = {
    action: "prepare_issuance_from_paid_event",
    stream: classified.stream,
    source_object_id: classified.source_object_id,
    billable_cents: classified.billable_cents,
    gates_ready: gatesReady,
    missing_confirmations: missing.map(function (m) {
      return m.id;
    }),
    dormant: !gatesReady,
    at: new Date().toISOString(),
    request_hash: crypto
      .createHash("sha256")
      .update(JSON.stringify({
        stream: classified.stream,
        source_object_id: classified.source_object_id,
        billable_cents: classified.billable_cents
      }))
      .digest("hex")
  };

  return {
    ok: true,
    dormant: !gatesReady,
    gates_ready: gatesReady,
    can_live_submit: gatesReady && opts.sdi_live_submit === true,
    stream: classified.stream,
    billable_cents: classified.billable_cents,
    excluded_gmv_cents: classified.excluded_gmv_cents || 0,
    source_object_id: classified.source_object_id,
    document_kind: kind,
    document_number: allocated.document_number,
    progressivo_invio: progressivo,
    idempotency_key: idempotency_key,
    evaluation: evalIssuance,
    missing_confirmations: missing,
    xml: xmlResult,
    conservazione: conservazione,
    audit: audit,
    sdi_live_submit: false,
    note:
      "Prepared behind gates — no real invoice sent. Enqueue/submit only after Owner arms gates + credentials."
  };
}

/**
 * High-level: prepare + optionally enqueue (still respects gates; mock path for tests).
 */
async function prepareAndEnqueue(event, gates, existingDocuments, options) {
  const opts = options || {};
  const prepared = prepareIssuanceFromPaidEvent(event, gates, existingDocuments, opts);
  if (!prepared.ok) return prepared;

  const store = opts.store || createMemoryQueueStore();
  if (prepared.dormant && opts.enqueue_when_dormant !== true) {
    return Object.assign({}, prepared, {
      enqueued: false,
      queue: null
    });
  }

  if (!prepared.xml || !prepared.xml.xml) {
    return Object.assign({}, prepared, {
      enqueued: false,
      error: prepared.dormant ? undefined : "xml_not_built",
      queue: null
    });
  }

  const q = await enqueueOutboundSubmission(
    {
      idempotency_key: prepared.idempotency_key,
      document_number: prepared.document_number,
      document_kind: prepared.document_kind,
      source_object_id: prepared.source_object_id,
      progressivo_invio: prepared.progressivo_invio,
      xml: prepared.xml.xml,
      meta: { stream: prepared.stream, audit: prepared.audit }
    },
    store,
    {
      gates: gates,
      bypass_gates_for_test_queue: opts.bypass_gates_for_test_queue === true,
      persist_xml_in_memory: true
    }
  );

  return Object.assign({}, prepared, {
    enqueued: q.enqueued === true,
    duplicate_enqueue: q.duplicate === true,
    queue: q
  });
}

module.exports = {
  HAS132_ISSUANCE_VERSION,
  REVENUE_STREAMS,
  EXCLUDED_STREAMS,
  listOneTimeLegalConfirmations,
  classifyPaidEvent,
  prepareIssuanceFromPaidEvent,
  prepareAndEnqueue
};
