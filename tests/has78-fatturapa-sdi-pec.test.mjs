import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const has78 = require("../lib/havkar-has78-fatturapa-sdi-pec.cjs");
const sdi = require("../lib/havkar-sdi-submission-ops.cjs");
const einvoice = require("../lib/havkar-finance-einvoice.cjs");
const { DEFAULT_FEATURES } = require("../lib/havkar-owner-finance-center.cjs");
const docs = require("../lib/havkar-finance-documents.cjs");

const GATES_OFF = {
  tax_invoicing_enabled: false,
  sdi_enabled: false,
  regime_fiscale_confirmed: false,
  natura_policy_confirmed: false,
  bollo_policy_confirmed: false,
  accountant_approved_at: null,
  aa9_12_option: "2",
  partita_iva_published: "04086440791",
  pec_published: "amirjalilnia@pec.it"
};

test("HAS-78 official SdI PEC destination is AdE-verified sdi01@pec.fatturapa.it", () => {
  assert.equal(sdi.OFFICIAL_SDI_PEC.first_send_address, "sdi01@pec.fatturapa.it");
  assert.equal(sdi.OWNER_PEC, "amirjalilnia@pec.it");
  assert.equal(sdi.OFFICIAL_SDI_PEC.cost_eur, 0);
  assert.ok(sdi.OFFICIAL_SDI_PEC.sources.length >= 2);
  assert.ok(
    sdi.OFFICIAL_SDI_PEC.sources.some((s) =>
      String(s.url).includes("agenziaentrate.gov.it")
    )
  );
  assert.ok(
    sdi.OFFICIAL_SDI_PEC.sources.some((s) =>
      String(s.url).includes("fatturapa.gov.it")
    )
  );
});

test("HAS-78 preferred free channel is Owner PEC; AdE Portale secondary", () => {
  const ops = sdi.buildSdiOpsInventory({});
  assert.equal(ops.preferred_path.id, "owner_pec_sdi_send");
  assert.equal(ops.secondary_path.id, "ade_portale_fatture_e_corrispettivi");
  assert.equal(ops.live_submit, false);
  assert.equal(ops.cost_eur, 0);
  assert.deepEqual(ops.lifecycle_statuses, [
    "ready",
    "pending_send",
    "sent",
    "accepted",
    "rejected",
    "needs_correction"
  ]);
});

test("HAS-78 prepare never transmits; PEC package targets official address", () => {
  const prepared = sdi.prepareSdiSendPackage(
    { document_number: "FT-2026-000001", xml_body: "<x/>" },
    { ok: true },
    {
      tax_invoicing_enabled: true,
      regime_fiscale_confirmed: true,
      natura_policy_confirmed: true,
      xml: "<x/>",
      partita_iva: "04086440791"
    }
  );
  assert.equal(prepared.transmitted, false);
  assert.equal(prepared.accepted, false);
  assert.equal(prepared.lifecycle_status, "pending_send");
  assert.equal(prepared.preferred_channel.id, "owner_pec_sdi_send");
  assert.equal(prepared.pec_message.to, "sdi01@pec.fatturapa.it");
  assert.equal(prepared.pec_message.from, "amirjalilnia@pec.it");
  assert.equal(prepared.auto_channel.available, false);
});

test("HAS-78 register receipt maps NS→needs_correction; force accept forbidden", () => {
  const forced = sdi.registerSdiReceipt({
    receipt_code: "RC",
    force_accepted: true
  });
  assert.equal(forced.ok, false);

  const ns = sdi.registerSdiReceipt({ receipt_code: "NS" });
  assert.equal(ns.ok, true);
  assert.equal(ns.rejected, true);
  assert.equal(ns.lifecycle_status, "needs_correction");

  const rc = sdi.registerSdiReceipt({ receipt_code: "RC" });
  assert.equal(rc.accepted, true);
  assert.equal(rc.lifecycle_status, "accepted");
});

test("HAS-78 Owner PEC send mark is sent not accepted; agent never transmits", () => {
  const denied = sdi.registerOwnerPecSend({});
  assert.equal(denied.ok, false);

  const marked = sdi.registerOwnerPecSend({
    owner_confirmed_send: true,
    evidence_ref: "pec-msg-ref-test"
  });
  assert.equal(marked.ok, true);
  assert.equal(marked.transmitted_by_agent, false);
  assert.equal(marked.lifecycle_status, "sent");
  assert.notEqual(marked.lifecycle_status, "accepted");
});

test("HAS-78 assigned subsequent PEC must match sdiXX@pec.fatturapa.it", () => {
  const bad = sdi.registerSdiReceipt({
    receipt_code: "RC",
    assigned_sdi_pec: "someone@pec.it"
  });
  assert.equal(bad.ok, false);

  const good = sdi.registerSdiReceipt({
    receipt_code: "RC",
    assigned_sdi_pec: "sdi12@pec.fatturapa.it"
  });
  assert.equal(good.ok, true);
  assert.equal(good.assigned_sdi_pec, "sdi12@pec.fatturapa.it");
});

test("HAS-78 AA9 option 2 remains REQUEST; RF19 not definitive", () => {
  const rf19 = sdi.buildExactRf19Preconditions();
  assert.equal(rf19.aa9_option_2_is_request_not_confirmed_accession, true);
  assert.equal(rf19.regime_code_candidate, "RF19");
  assert.ok(
    rf19.missing_preconditions.some(
      (p) => p.id === "ade_forfettario_accession_protocol_or_ricevuta"
    )
  );
});

test("HAS-78 revenue separation: Ads HAVKAR; Events GMV not HAVKAR", () => {
  const sep = has78.buildRevenueSeparationPolicy();
  assert.equal(sep.streams.ads.is_havkar_revenue, true);
  assert.equal(sep.streams.events_commission_5pct.is_havkar_revenue, true);
  assert.equal(sep.streams.events_commission_5pct.organizer_commission_percent, 5);
  assert.equal(sep.streams.events_ticket_gmv.is_havkar_revenue, false);
  assert.equal(sep.sample_classifications.ads_package.is_havkar_revenue, true);
  assert.equal(sep.sample_classifications.events_ticket.is_havkar_revenue, false);
});

test("HAS-78 activation report: invoice NOT LIVE; PEC path ready; no real send; cost 0", () => {
  const report = has78.buildHas78ActivationReport({ gates: GATES_OFF, env: {} });
  assert.equal(report.answers.invoice_generation_live, false);
  assert.equal(report.answers.pec_path_ready, true);
  assert.equal(report.answers.real_sdi_send_possible, false);
  assert.equal(report.answers.any_new_cost_eur, 0);
  assert.equal(report.gates_snapshot.aa9_is_request_not_accession, true);
  assert.equal(report.security.no_fake_sdi_accept, true);
  assert.equal(report.fatturapa.live_tax_invoice_generation, "NOT_LIVE");
});

test("HAS-78 FatturaPA numbering + duplicate + bollo helpers preserved", () => {
  assert.equal(docs.nextDocumentNumber("tax_invoice", 7, { year: 2026 }), "FT-2026-000007");
  assert.equal(docs.nextDocumentNumber("credit_note", 3, { year: 2026 }), "NC-2026-000003");
  const dup = einvoice.detectDuplicateTaxInvoice(
    [{ document_kind: "tax_invoice", source_object_id: "pi_1", status: "issued" }],
    "pi_1"
  );
  assert.equal(dup.duplicate, true);
  assert.equal(
    einvoice.shouldApplyBollo(10000, {
      classification: "exempt_forfettario_domestic",
      bollo_policy_confirmed: false
    }),
    false
  );
});

test("HAS-78 features + migration do not arm tax/SdI live", () => {
  assert.equal(DEFAULT_FEATURES.sdi_live_submit.enabled, false);
  assert.equal(DEFAULT_FEATURES.sdi_pec_ops.enabled, true);
  assert.equal(DEFAULT_FEATURES.has78_fatturapa_sdi_pec.enabled, true);
  const migration = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20261202140000_has78_fatturapa_sdi_pec.sql"
    ),
    "utf8"
  );
  assert.match(migration, /sdi01@pec\.fatturapa\.it/);
  assert.match(migration, /tax_invoicing_enabled = false/);
  assert.match(migration, /sdi_enabled = false/);
  assert.match(migration, /regime_fiscale_confirmed = false/);
  assert.doesNotMatch(migration, /sdi_enabled = true/);
  assert.doesNotMatch(migration, /tax_invoicing_enabled = true/);
});

test("HAS-78 owner-finance UI wires HAS-78 action without claiming live send", () => {
  const html = fs.readFileSync(
    path.join(process.cwd(), "owner-finance.html"),
    "utf8"
  );
  assert.match(html, /has78_fatturapa_sdi_pec/);
  assert.match(html, /sdi01@pec\.fatturapa\.it/);
  assert.match(html, /pending_send/);
  assert.match(html, /needs_correction/);
});
