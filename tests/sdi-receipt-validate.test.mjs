import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import os from "node:os";
import { SignedXml } from "xml-crypto";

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

function makeTestPki() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-sdi-pki-"));
  const run = (args) => {
    const result = spawnSync("openssl", args, { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error("openssl failed: " + args[0]);
    }
  };
  run(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/C=IT/O=HAVKAR TEST ONLY/CN=SAMPLE_TEST_ONLY CA"]);
  run(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/C=IT/O=HAVKAR TEST ONLY/CN=SAMPLE_TEST_ONLY SdI"]);
  run(["x509", "-req", "-in", path.join(dir, "leaf.csr"), "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"), "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2"]);
  return {
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafPem: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
    leafKey: fs.readFileSync(path.join(dir, "leaf.key"), "utf8")
  };
}

const PKI = makeTestPki();

function unsignedReceiptXml(overrides) {
  const o = overrides || {};
  const rootName = o.root || "RicevutaConsegna";
  return (
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>" +
    "<" + rootName + " versione=\"1.0\">" +
    "<IdentificativoSdI>" + (o.identificativo || "90000000001") + "</IdentificativoSdI>" +
    "<NomeFile>" + (o.nomeFile || "IT00000000000_TEST1.xml") + "</NomeFile>" +
    "<NumeroFattura>" + (o.numero || "TEST-1") + "</NumeroFattura>" +
    "</" + rootName + ">"
  );
}

function signReceiptXml(xml, pki) {
  const keys = pki || PKI;
  const sig = new SignedXml({
    privateKey: keys.leafKey,
    publicCert: keys.leafPem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
    objects: [
      {
        content:
          "<xades:QualifyingProperties xmlns:xades=\"http://uri.etsi.org/01903/v1.3.2#\" Target=\"#Signature1\">" +
          "<xades:SignedProperties Id=\"SignedProperties_1\">" +
          "<xades:SignedSignatureProperties>" +
          "<xades:SigningTime>" + new Date().toISOString() + "</xades:SigningTime>" +
          "</xades:SignedSignatureProperties>" +
          "</xades:SignedProperties>" +
          "</xades:QualifyingProperties>"
      }
    ]
  });
  sig.addReference({
    xpath: "/*",
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/2001/10/xml-exc-c14n#"
    ],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    isEmptyUri: true
  });
  sig.addReference({
    xpath: "//*[local-name(.)='SignedProperties']",
    transforms: ["http://www.w3.org/2001/10/xml-exc-c14n#"],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    type: "http://uri.etsi.org/01903#SignedProperties"
  });
  sig.computeSignature(xml, { prefix: "ds", attrs: { Id: "Signature1" } });
  return sig.getSignedXml();
}

function receiptXml(overrides) {
  const o = overrides || {};
  if (o.unsigned) return unsignedReceiptXml(o);
  if (o.placeholderSignature) {
    return unsignedReceiptXml(o).replace(
      "</" + (o.root || "RicevutaConsegna") + ">",
      "<ds:Signature xmlns:ds=\"http://www.w3.org/2000/09/xmldsig#\"><ds:SignatureValue>SAMPLE_TEST_ONLY</ds:SignatureValue></ds:Signature></" +
        (o.root || "RicevutaConsegna") + ">"
    );
  }
  return signReceiptXml(unsignedReceiptXml(o));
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
    seen_keys: o.seen_keys || [],
    isolated_test: o.isolated_test !== false,
    trust_anchors_pem: o.trust_anchors_pem || [PKI.caPem],
    pec_message_authentic: o.pec_message_authentic !== false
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

test("placeholder Signature element alone cannot confirm an invoice", () => {
  const result = validate.validateSdiReceiptMessage(
    goodMessage({ xml: receiptXml({ placeholderSignature: true }) })
  );
  assert.equal(result.ok, false);
  assert.equal(result.confirm_invoice, false);
  assert.equal(result.signature_element_present, true);
  assert.equal(result.signature_cryptographically_verified, false);
});

test("isolated signed fake FPR12 RC matches invoice identifier", () => {
  const result = validate.validateSdiReceiptMessage(goodMessage());
  assert.equal(result.ok, true);
  assert.equal(result.confirm_invoice, true);
  assert.equal(result.receipt_code, "RC");
  assert.equal(result.nome_file, "IT00000000000_TEST1.xml");
  assert.equal(result.signature_cryptographically_verified, true);
  assert.equal(result.trust_chain_verified, true);
  assert.equal(result.official_trust_material_verified, false);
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
  assert.equal(testPlan.reason, "production_cron_not_registered");
  assert.equal(testPlan.live_receipt_intake, false);
  assert.equal(testPlan.x_vercel_cron_alone_sufficient, false);
});

test("unauthenticated auth_noop stays denied and does not echo secrets", async () => {
  process.env.HAVKAR_PEC_WORKER_SECRET = "test-worker-secret-not-for-production";
  process.env.HAVKAR_PEC_SMTP_APP_PASSWORD = "SUPER_SECRET_DO_NOT_LEAK";
  const captured = {};
  const res = {
    setHeader() {},
    end(body) {
      captured.body = body;
    }
  };
  await handler(
    { method: "POST", url: "/api/havkar-pec-worker?action=auth_noop", headers: {} },
    res
  );
  assert.equal(res.statusCode, 401);
  assert.equal(String(captured.body).includes("SUPER_SECRET_DO_NOT_LEAK"), false);
  assert.equal(String(captured.body).includes("test-worker-secret-not-for-production"), false);
  delete process.env.HAVKAR_PEC_WORKER_SECRET;
  delete process.env.HAVKAR_PEC_SMTP_APP_PASSWORD;
});

test("worker secret alone does not authorize auth_noop", async () => {
  process.env.HAVKAR_PEC_WORKER_SECRET = "test-worker-secret-not-for-production";
  process.env.HAVKAR_PEC_SMTP_APP_PASSWORD = "SUPER_SECRET_DO_NOT_LEAK";
  const captured = {};
  const res = {
    setHeader() {},
    end(body) {
      captured.body = body;
    }
  };
  await handler(
    {
      method: "POST",
      url: "/api/havkar-pec-worker?action=auth_noop",
      headers: { authorization: "Bearer test-worker-secret-not-for-production" }
    },
    res
  );
  assert.equal(res.statusCode, 401);
  const dumped = String(captured.body);
  assert.equal(dumped.includes("SUPER_SECRET_DO_NOT_LEAK"), false);
  assert.equal(dumped.includes("test-worker-secret-not-for-production"), false);
  assert.equal(dumped.includes("smtp.aruba"), false);
  delete process.env.HAVKAR_PEC_WORKER_SECRET;
  delete process.env.HAVKAR_PEC_SMTP_APP_PASSWORD;
});

test("authenticated receipt_schedule still refuses Production live intake", async () => {
  const previousSecret = process.env.CRON_SECRET;
  const previousEnv = process.env.VERCEL_ENV;
  process.env.CRON_SECRET = "schedule-secret-not-for-production";
  process.env.VERCEL_ENV = "production";
  const captured = {};
  const res = {
    setHeader() {},
    end(body) {
      captured.body = body;
    }
  };
  await handler(
    {
      method: "GET",
      url: "/api/havkar-pec-worker?action=receipt_schedule",
      headers: { authorization: "Bearer schedule-secret-not-for-production" }
    },
    res
  );
  const parsed = JSON.parse(captured.body);
  assert.equal(res.statusCode, 200);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error, "production_schedule_forbidden");
  assert.equal(parsed.live_mailbox_read, false);
  if (previousSecret == null) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previousSecret;
  if (previousEnv == null) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = previousEnv;
});

test("receipt_schedule rejects x-vercel-cron without CRON_SECRET bearer", async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "schedule-secret-not-for-production";
  const captured = {};
  const res = {
    setHeader() {},
    end(body) {
      captured.body = body;
    }
  };
  await handler(
    {
      method: "GET",
      url: "/api/havkar-pec-worker?action=receipt_schedule",
      headers: { "x-vercel-cron": "1" }
    },
    res
  );
  assert.equal(res.statusCode, 401);
  const parsed = JSON.parse(captured.body);
  assert.equal(parsed.error, "unauthorized");
  assert.equal(parsed.live_mailbox_read, false);
  if (previous == null) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previous;
});
