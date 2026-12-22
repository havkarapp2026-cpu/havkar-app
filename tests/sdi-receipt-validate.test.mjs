import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const validate = require("../lib/havkar-sdi-receipt-validate.cjs");
const schedule = require("../lib/havkar-pec-receipt-schedule.cjs");
const { handler } = require("../lib/havkar-pec-worker-api.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const EXPECTED = {
  invoice_file_name: "IT00000000000_TEST1.xml",
  partita_iva: "00000000000",
  document_number: "TEST-1",
  identificativo_sdi: "90000000001"
};

function receiptXml(overrides) {
  const o = overrides || {};
  const rootName = o.root || "RicevutaConsegna";
  const signature = o.unsigned
    ? ""
    : "<ds:Signature xmlns:ds=\"http://www.w3.org/2000/09/xmldsig#\"><ds:SignatureValue>SAMPLE_TEST_ONLY</ds:SignatureValue></ds:Signature>";
  return (
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>" +
    "<" + rootName + " versione=\"1.0\">" +
    "<IdentificativoSdI>" + (o.identificativo || "90000000001") + "</IdentificativoSdI>" +
    "<NomeFile>" + (o.nomeFile || "IT00000000000_TEST1.xml") + "</NomeFile>" +
    "<NumeroFattura>" + (o.numero || "TEST-1") + "</NumeroFattura>" +
    signature +
    "</" + rootName + ">"
  );
}

function goodMessage(overrides) {
  const o = overrides || {};
  return {
    from: o.from || "SdI <sdi01@pec.fatturapa.it>",
    subject: o.subject || "Ricevuta di consegna",
    attachments: o.attachments || [
      {
        filename: o.filename || "IT00000000000_TEST1_RC_001.xml",
        xml: o.xml || receiptXml()
      }
    ],
    expected: EXPECTED,
    seen_keys: o.seen_keys || []
  };
}

test("subject and sender alone cannot confirm an invoice", () => {
  const result = validate.validateSdiReceiptMessage({
    from: "sdi01@pec.fatturapa.it",
    subject: "POSTA CERTIFICATA: Ricevuta di consegna IT00000000000_TEST1_RC_001.xml",
    attachments: [],
    expected: EXPECTED
  });
  assert.equal(result.ok, false);
  assert.equal(result.confirm_invoice, false);
  assert.equal(result.header_only, true);
  assert.equal(result.error, "subject_or_sender_alone_cannot_confirm_invoice");
});

test("valid fake FPR12 RC matches invoice identifier", () => {
  const result = validate.validateSdiReceiptMessage(goodMessage());
  assert.equal(result.ok, true);
  assert.equal(result.confirm_invoice, true);
  assert.equal(result.receipt_code, "RC");
  assert.equal(result.nome_file, "IT00000000000_TEST1.xml");
  assert.equal(result.signature_cryptographically_verified, false);
});

test("forged sender, mismatched invoice, missing signature, and wrong root are rejected", () => {
  const forged = validate.validateSdiReceiptMessage(
    goodMessage({ from: "attacker@example.com" })
  );
  assert.equal(forged.ok, false);
  assert.ok(forged.reasons.includes("sender_not_official_sdi"));

  const mismatch = validate.validateSdiReceiptMessage(
    goodMessage({ xml: receiptXml({ nomeFile: "IT00000000000_OTHER.xml" }) })
  );
  assert.equal(mismatch.ok, false);
  assert.ok(mismatch.reasons.includes("invoice_file_name_mismatch"));

  const unsigned = validate.validateSdiReceiptMessage(
    goodMessage({ xml: receiptXml({ unsigned: true }) })
  );
  assert.equal(unsigned.ok, false);
  assert.ok(unsigned.reasons.includes("xml_signature_missing"));

  const wrongRoot = validate.validateSdiReceiptMessage(
    goodMessage({
      filename: "IT00000000000_TEST1_RC_001.xml",
      xml: receiptXml({ root: "NotificaScarto" })
    })
  );
  assert.equal(wrongRoot.ok, false);
  assert.ok(wrongRoot.reasons.includes("filename_code_does_not_match_xml_root"));
});

test("duplicate receipt is rejected", () => {
  const first = validate.validateSdiReceiptMessage(goodMessage());
  assert.equal(first.ok, true);
  const second = validate.validateSdiReceiptMessage(
    goodMessage({ seen_keys: [first.dedupe_key] })
  );
  assert.equal(second.ok, false);
  assert.ok(second.reasons.includes("duplicate_receipt"));
});

test("FPA12 NE XML is not confirmed as an FPR12 transmitter receipt", () => {
  const result = validate.validateSdiReceiptMessage(
    goodMessage({
      filename: "IT00000000000_TEST1_NE_001.xml",
      xml: receiptXml({ root: "NotificaEsito" })
    })
  );
  assert.equal(result.ok, false);
  assert.equal(result.confirm_invoice, false);
  assert.ok(result.reasons.includes("receipt_code_not_fpr12_transmitter_outcome"));
});

test("unauthenticated public_status does not disclose mailbox config", async () => {
  const prev = process.env.HAVKAR_PEC_SMTP_USER;
  process.env.HAVKAR_PEC_SMTP_USER = "hidden-mailbox@pec.it";
  process.env.HAVKAR_PEC_SMTP_APP_PASSWORD = "SUPER_SECRET_DO_NOT_LEAK";
  const captured = {};
  const res = {
    setHeader() {},
    end(body) {
      captured.body = body;
    }
  };
  await handler(
    { method: "GET", url: "/api/havkar-pec-worker?action=public_status", headers: {} },
    res
  );
  const parsed = JSON.parse(captured.body);
  const dumped = JSON.stringify(parsed);
  assert.equal(res.statusCode, 200);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.gated, true);
  assert.equal(parsed.config, undefined);
  assert.equal(dumped.includes("hidden-mailbox@pec.it"), false);
  assert.equal(dumped.includes("SUPER_SECRET_DO_NOT_LEAK"), false);
  assert.equal(dumped.includes("smtp_host"), false);
  assert.equal(dumped.includes("password_present"), false);
  if (prev == null) delete process.env.HAVKAR_PEC_SMTP_USER;
  else process.env.HAVKAR_PEC_SMTP_USER = prev;
  delete process.env.HAVKAR_PEC_SMTP_APP_PASSWORD;
});

test("unauthorized probe stays denied", async () => {
  process.env.HAVKAR_PEC_WORKER_SECRET = "test-worker-secret-not-for-production";
  const captured = {};
  const res = {
    setHeader() {},
    end(body) {
      captured.body = body;
    }
  };
  await handler(
    { method: "POST", url: "/api/havkar-pec-worker?action=probe", headers: {} },
    res
  );
  assert.equal(res.statusCode, 401);
  assert.equal(JSON.parse(captured.body).error, "unauthorized");
  delete process.env.HAVKAR_PEC_WORKER_SECRET;
});

test("zero-cost schedule refuses production and does not add a Hobby cron", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const slots = schedule.hobbyCronSlots(vercel);
  assert.equal(slots.used, 2);
  assert.equal(slots.pec_cron_present, false);

  const prod = schedule.planTestReceiptIntake(
    { VERCEL_ENV: "production", HAVKAR_PEC_SCHEDULE_TEST: "1" },
    vercel
  );
  assert.equal(prod.ok, false);
  assert.equal(prod.error, "production_schedule_forbidden");

  const gatedOff = schedule.planTestReceiptIntake({ VERCEL_ENV: "preview" }, vercel);
  assert.equal(gatedOff.error, "test_schedule_gate_off");

  const testPlan = schedule.planTestReceiptIntake(
    { VERCEL_ENV: "preview", HAVKAR_PEC_SCHEDULE_TEST: "1" },
    vercel
  );
  assert.equal(testPlan.ok, true);
  assert.equal(testPlan.enabled, false);
  assert.equal(testPlan.production_schedule, false);
  assert.equal(testPlan.paid_plan, false);
  assert.equal(testPlan.reason, "hobby_daily_cron_slots_already_used");
});
