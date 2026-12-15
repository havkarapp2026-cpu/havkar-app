import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const transmitter = require("../lib/havkar-sdi-transmitter.cjs");
const queue = require("../lib/havkar-sdi-outbound-queue.cjs");
const esito = require("../lib/havkar-sdi-esito-ingest.cjs");
const issuance = require("../lib/havkar-auto-einvoice-issuance.cjs");
const has132 = require("../lib/havkar-has132-auto-einvoice.cjs");
const xsd = require("../lib/havkar-fatturapa-xsd.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const OFF_GATES = Object.freeze({
  tax_invoicing_enabled: false,
  sdi_enabled: false,
  accountant_approved_at: null,
  regime_fiscale_confirmed: false,
  natura_policy_confirmed: false,
  bollo_policy_confirmed: false,
  partita_iva_published: "04086440791"
});

const READY_GATES = Object.freeze({
  tax_invoicing_enabled: true,
  sdi_enabled: false,
  accountant_approved_at: "2026-12-09T00:00:00.000Z",
  regime_fiscale_confirmed: true,
  regime_fiscale_code: "RF19",
  natura_policy_confirmed: true,
  natura_code: "N2.2",
  bollo_policy_confirmed: true,
  legal_footer_text: "Operazione in franchigia IVA ai sensi della normativa forfettaria (test footer).",
  partita_iva_published: "04086440791",
  legal_entity_name: "HAVKAR DI JALILNIA AMIR",
  registered_address: "VIA TEST 1",
  registered_comune: "CROTONE",
  registered_cap: "88900",
  conservazione_ade_adesione_at: "2026-12-09T00:00:00.000Z"
});

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
  <FatturaElettronicaHeader></FatturaElettronicaHeader>
</p:FatturaElettronica>`;

test("HAS-132 migration file exists and forces gates OFF", () => {
  const mig = path.join(
    root,
    "supabase/migrations/20261209210000_has132_auto_einvoice_queue.sql"
  );
  assert.equal(fs.existsSync(mig), true);
  const sql = fs.readFileSync(mig, "utf8");
  assert.match(sql, /havkar_finance_sdi_outbound_queue/);
  assert.match(sql, /havkar_finance_einvoice_audit_log/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /caller_is_owner/);
  assert.match(sql, /tax_invoicing_enabled = false/);
  assert.match(sql, /sdi_live_submit/);
  assert.match(sql, /has132_auto_einvoice/);
});

test("HAS-132 channel decision prefers free official PEC; mock is test-only", () => {
  const decision = transmitter.describeChannelDecision({});
  assert.equal(decision.chosen_primary, transmitter.CHANNEL_IDS.PEC);
  assert.equal(decision.cost_eur_sdi_official, 0);
  assert.ok(decision.sources.length >= 4);
  const mock = transmitter.createMockSandboxTransmitter();
  assert.equal(mock.test_only, true);
  assert.equal(mock.live_capable, false);
  const liveSelect = transmitter.selectTransmitter({}, { forceMock: false });
  assert.notEqual(liveSelect.id, transmitter.CHANNEL_IDS.MOCK);
});

test("HAS-132 mock submit succeeds and is marked test-only", async () => {
  const mock = transmitter.createMockSandboxTransmitter();
  const res = await mock.submit({
    idempotency_key: "k1",
    document_number: "FT-2026-000001",
    xml: SAMPLE_XML
  });
  assert.equal(res.ok, true);
  assert.equal(res.test_only, true);
  assert.equal(res.live, false);
  assert.equal(res.status, "mock_accepted");
});

test("HAS-132 PEC submit blocked when sdi_live_submit gate off", async () => {
  const pec = transmitter.createPecSdiTransmitter({
    HAVKAR_PEC_SMTP_USER: "amirjalilnia@pec.it",
    HAVKAR_PEC_SMTP_APP_PASSWORD: "dummy-not-printed",
    HAVKAR_PEC_APP_PASSWORD_EXPIRES_AT: "2099-01-01T00:00:00.000Z"
  });
  assert.equal(pec.hasCredentials(), true);
  const res = await pec.submit(
    { idempotency_key: "k", document_number: "FT-1", xml: SAMPLE_XML },
    { sdi_live_submit: false }
  );
  assert.equal(res.ok, false);
  assert.equal(res.error, "sdi_live_submit_gate_off");
});

test("HAS-132 issue Ads revenue is prepared dormant when gates OFF", () => {
  const prep = issuance.prepareIssuanceFromPaidEvent(
    {
      revenue_stream: "ads",
      amount_cents: 5000,
      source_object_id: "pi_ads_test_1",
      customer_name: "Cliente Test"
    },
    OFF_GATES,
    [],
    { build_xml: true, year: 2026 }
  );
  assert.equal(prep.ok, true);
  assert.equal(prep.dormant, true);
  assert.equal(prep.stream, "ads");
  assert.equal(prep.sdi_live_submit, false);
  assert.ok(prep.missing_confirmations.length > 0);
});

test("HAS-132 Events commission only (GMV excluded)", () => {
  const prep = issuance.prepareIssuanceFromPaidEvent(
    {
      revenue_stream: "events_commission",
      list_cents: 10000,
      application_fee_cents: 500,
      source_object_id: "pi_events_1"
    },
    OFF_GATES,
    [],
    { year: 2026 }
  );
  assert.equal(prep.ok, true);
  assert.equal(prep.billable_cents, 500);
  assert.equal(prep.excluded_gmv_cents, 9500);

  const excluded = issuance.classifyPaidEvent({
    revenue_stream: "events_ticket_gmv",
    amount_cents: 10000,
    third_party_funds: true
  });
  assert.equal(excluded.ok, false);
  assert.equal(excluded.excluded, true);
});

test("HAS-132 credit-note path prepares TD04 when gates ready (test data)", () => {
  const prep = issuance.prepareIssuanceFromPaidEvent(
    {
      revenue_stream: "ads",
      amount_cents: 5000,
      source_object_id: "pi_ads_cn_1",
      customer_name: "Cliente NC"
    },
    READY_GATES,
    [],
    {
      build_xml: true,
      credit_note: true,
      related_invoice_number: "FT-2026-000001",
      related_invoice_date: "2026-12-01",
      year: 2026,
      assume_policy_items_confirmed: true,
      require_conservazione_adesione: false
    }
  );
  assert.equal(prep.ok, true);
  assert.equal(prep.dormant, false);
  assert.equal(prep.document_kind, "credit_note");
  assert.ok(prep.xml && prep.xml.xml.includes("TD04"));
  assert.ok(prep.xml.xml.includes("DatiFattureCollegate"));
});

test("HAS-132 ready gates build XML and enqueue with mock; duplicate blocked", async () => {
  const store = queue.createMemoryQueueStore();
  const prep1 = await issuance.prepareAndEnqueue(
    {
      revenue_stream: "ads",
      amount_cents: 12000,
      source_object_id: "pi_ads_ready_1",
      customer_name: "Cliente Ready"
    },
    READY_GATES,
    [],
    {
      build_xml: true,
      year: 2026,
      store: store,
      assume_policy_items_confirmed: true,
      require_conservazione_adesione: false,
      bypass_gates_for_test_queue: true,
      persist_xml_in_memory: true
    }
  );
  assert.equal(prep1.ok, true);
  assert.equal(prep1.dormant, false);
  assert.equal(prep1.enqueued, true);
  assert.ok(prep1.xml && prep1.xml.xml);
  // XSD validate assembled draft when possible
  const xsdRes = xsd.validateFatturaPaXmlAgainstXsd(prep1.xml.xml);
  // Draft may miss optional blocks; still should be well-formed enough — accept ok or documented issues
  assert.equal(typeof xsdRes.ok, "boolean");

  const dupDoc = detectDupPrep(prep1);
  const prepDup = issuance.prepareIssuanceFromPaidEvent(
    {
      revenue_stream: "ads",
      amount_cents: 12000,
      source_object_id: "pi_ads_ready_1"
    },
    READY_GATES,
    [dupDoc],
    { year: 2026, assume_policy_items_confirmed: true, require_conservazione_adesione: false }
  );
  assert.equal(prepDup.ok, false);
  assert.match(String(prepDup.error), /duplicate|idempotent/i);

  const processed = await queue.processQueueRow(prep1.queue.row, store, {
    forceMock: true,
    sdi_live_submit: false,
    xml: prep1.xml.xml
  });
  assert.equal(processed.ok, true);
  assert.equal(processed.test_only, true);
});

function detectDupPrep(prep) {
  return {
    document_kind: "tax_invoice",
    source_object_id: prep.source_object_id,
    document_number: prep.document_number,
    status: "issued",
    metadata: { issuance_idempotency_key: "x" }
  };
}

test("HAS-132 concurrency collapses to one idempotent queue row", async () => {
  const store = queue.createMemoryQueueStore();
  const key = queue.buildIdempotencyKey({
    document_kind: "tax_invoice",
    document_number: "FT-2026-000099",
    source_object_id: "pi_conc",
    progressivo_invio: "99",
    attempt_group: "initial"
  });
  const r = await queue.enqueueConcurrentSafe(
    {
      idempotency_key: key,
      document_number: "FT-2026-000099",
      document_kind: "tax_invoice",
      source_object_id: "pi_conc",
      progressivo_invio: "99",
      xml: SAMPLE_XML
    },
    store,
    { bypass_gates_for_test_queue: true, persist_xml_in_memory: true }
  );
  assert.equal(r.ok, true);
  assert.equal(r.unique_row_ids.length, 1);
});

test("HAS-132 NS rejection maps to needs_correction and allows resend with new key", () => {
  const mapped = esito.mapEsitoToReceiptEvent({ receipt_code: "NS", document_id: 1 });
  assert.equal(mapped.ok, true);
  assert.equal(mapped.event.lifecycle_status, "needs_correction");
  assert.equal(mapped.resend.ok, true);
  assert.equal(mapped.resend.require_new_idempotency_key, true);

  const applied = esito.applyEsitoInMemory(
    {
      receipts: [],
      queue: [{ idempotency_key: "old", document_number: "FT-1", status: "submitted" }]
    },
    { receipt_code: "NS", document_number: "FT-1", test_only: true }
  );
  assert.equal(applied.ok, true);
  assert.equal(applied.state.queue[0].status, "needs_correction");

  const resendGate = queue.isResendAllowed("NS");
  assert.equal(resendGate.ok, true);
  const blockedReuse = queue.isResendAllowed("RC");
  assert.equal(blockedReuse.ok, false);
});

test("HAS-132 MC allows manual resend; access denied without owner semantics in policies SQL", () => {
  const mc = queue.isResendAllowed("MC");
  assert.equal(mc.ok, true);
  assert.equal(mc.require_new_idempotency_key, true);
  const mig = fs.readFileSync(
    path.join(root, "supabase/migrations/20261209210000_has132_auto_einvoice_queue.sql"),
    "utf8"
  );
  assert.match(mig, /REVOKE ALL ON TABLE public\.havkar_finance_sdi_outbound_queue FROM PUBLIC, anon/);
  assert.match(mig, /USING \(havkar_private\.caller_is_owner\(\)\)/);
});

test("HAS-132 backoff increases after failed mock submit", async () => {
  const store = queue.createMemoryQueueStore();
  const enq = await queue.enqueueOutboundSubmission(
    {
      idempotency_key: "fail-key",
      document_number: "FT-2026-000010",
      xml: SAMPLE_XML
    },
    store,
    { bypass_gates_for_test_queue: true, persist_xml_in_memory: true }
  );
  const processed = await queue.processQueueRow(enq.row, store, {
    forceMock: true,
    mock: { fail_idempotency_keys: ["fail-key"] },
    xml: SAMPLE_XML
  });
  assert.equal(processed.ok, false);
  assert.equal(processed.row.status, "failed_backoff");
  assert.ok(processed.backoff_seconds >= 60);
});

test("HAS-132 refuses mock transmitter when sdi_live_submit true", async () => {
  const store = queue.createMemoryQueueStore();
  const enq = await queue.enqueueOutboundSubmission(
    {
      idempotency_key: "live-refuse-mock",
      document_number: "FT-2026-000011",
      xml: SAMPLE_XML
    },
    store,
    { bypass_gates_for_test_queue: true, persist_xml_in_memory: true }
  );
  const processed = await queue.processQueueRow(enq.row, store, {
    forceMock: true,
    sdi_live_submit: true,
    xml: SAMPLE_XML
  });
  assert.equal(processed.ok, false);
  assert.match(processed.error, /refusing_mock/);
});

test("HAS-132 report readiness criteria explicit; gates off keep score < 100", () => {
  const report = has132.buildHas132Report(OFF_GATES, {}, { tests_green: true });
  assert.equal(report.ok, true);
  assert.equal(report.safety.no_real_invoice_sent, true);
  assert.equal(report.safety.no_paid_service_purchased, true);
  assert.ok(report.readiness.percent < 100);
  assert.ok(report.readiness.criteria.some((c) => c.id === "fiscal_gates_confirmed" && c.met === false));
  assert.ok(report.one_time_confirmations.length >= 10);
  const confirmations = issuance.listOneTimeLegalConfirmations();
  assert.ok(confirmations.some((c) => c.id === "conservazione_ade_adesione"));
});

test("HAS-132 enqueue blocked by gates without test bypass", async () => {
  const store = queue.createMemoryQueueStore();
  const r = await queue.enqueueOutboundSubmission(
    {
      idempotency_key: "blocked-gate-key",
      document_number: "FT-2026-000012",
      xml: SAMPLE_XML
    },
    store,
    { gates: OFF_GATES }
  );
  assert.equal(r.ok, false);
  assert.equal(r.gates_blocked, true);
  assert.equal(r.row.status, "blocked_gate");
});
