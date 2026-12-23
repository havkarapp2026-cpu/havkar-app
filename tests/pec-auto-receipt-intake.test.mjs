import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SignedXml } from "xml-crypto";

const require = createRequire(import.meta.url);
const autoIntake = require("../lib/havkar-pec-auto-receipt-intake.cjs");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));

function runOpenssl(args) {
  const result = spawnSync("openssl", args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error("openssl failed: " + (result.stderr || args.join(" ")));
  }
  return result;
}

function makeGestorePki() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-auto-pec-"));
  runOpenssl(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY PEC CA"]);
  runOpenssl(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/CN=posta-certificata@example.test"]);
  fs.writeFileSync(path.join(dir, "leaf.ext"), "subjectAltName=email:posta-certificata@example.test\n");
  runOpenssl([
    "x509", "-req", "-in", path.join(dir, "leaf.csr"),
    "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"),
    "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2",
    "-extfile", path.join(dir, "leaf.ext")
  ]);
  return {
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafKeyPath: path.join(dir, "leaf.key"),
    leafPemPath: path.join(dir, "leaf.pem")
  };
}

function makeSdiPki() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-auto-sdi-"));
  runOpenssl(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY CA"]);
  runOpenssl(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY SdI"]);
  runOpenssl(["x509", "-req", "-in", path.join(dir, "leaf.csr"), "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"), "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2"]);
  return {
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafPem: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
    leafKey: fs.readFileSync(path.join(dir, "leaf.key"), "utf8")
  };
}

function signedReceiptXml(pki) {
  const xml =
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>" +
    "<RicevutaConsegna versione=\"1.0\">" +
    "<IdentificativoSdI>90000000001</IdentificativoSdI>" +
    "<NomeFile>IT00000000000_TEST1.xml</NomeFile>" +
    "<NumeroFattura>TEST-1</NumeroFattura>" +
    "</RicevutaConsegna>";
  const sig = new SignedXml({
    privateKey: pki.leafKey,
    publicCert: pki.leafPem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
    objects: [
      {
        content:
          "<xades:QualifyingProperties xmlns:xades=\"http://uri.etsi.org/01903/v1.3.2#\" Target=\"#Signature1\">" +
          "<xades:SignedProperties Id=\"SignedProperties_1\"><xades:SignedSignatureProperties>" +
          "<xades:SigningTime>2026-12-22T12:00:00Z</xades:SigningTime>" +
          "</xades:SignedSignatureProperties></xades:SignedProperties></xades:QualifyingProperties>"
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
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256"
  });
  sig.computeSignature(xml, { prefix: "ds", attrs: { Id: "Signature1" } });
  return sig.getSignedXml();
}

function unsignedInnerMessage(xml) {
  const boundary = "havkarInnerBoundary";
  const original = [
    "From: SdI <sdi01@pec.fatturapa.it>",
    "To: receiver@example.test",
    "Subject: Ricevuta di consegna",
    "MIME-Version: 1.0",
    "Content-Type: multipart/mixed; boundary=\"" + boundary + "\"",
    "",
    "--" + boundary,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    "SAMPLE_TEST_ONLY receipt",
    "--" + boundary,
    "Content-Type: application/xml; name=\"IT00000000000_TEST1_RC_001.xml\"",
    "Content-Disposition: attachment; filename=\"IT00000000000_TEST1_RC_001.xml\"",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(xml, "utf8").toString("base64"),
    "--" + boundary + "--",
    ""
  ].join("\r\n");
  const outer = "havkarTransportBoundary";
  return [
    "From: \"Per conto di: sdi01@pec.fatturapa.it\" <posta-certificata@example.test>",
    "To: receiver@example.test",
    "Subject: POSTA CERTIFICATA: Ricevuta di consegna",
    "MIME-Version: 1.0",
    "Content-Type: multipart/mixed; boundary=\"" + outer + "\"",
    "",
    "--" + outer,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    "SAMPLE_TEST_ONLY transport",
    "--" + outer,
    "Content-Type: message/rfc822",
    "Content-Disposition: attachment; filename=\"original-message.eml\"",
    "",
    original,
    "--" + outer,
    "Content-Type: application/xml; name=\"IT00000000000_TEST1_RC_001.xml\"",
    "Content-Disposition: attachment; filename=\"IT00000000000_TEST1_RC_001.xml\"",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(xml, "utf8").toString("base64"),
    "--" + outer + "--",
    ""
  ].join("\r\n");
}

function signPecTransport(inner, gestore) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-auto-sign-"));
  const innerPath = path.join(dir, "inner.eml");
  const detachedPath = path.join(dir, "detached.eml");
  fs.writeFileSync(innerPath, inner);
  runOpenssl([
    "cms", "-sign", "-in", innerPath, "-signer", gestore.leafPemPath,
    "-inkey", gestore.leafKeyPath, "-out", detachedPath
  ]);
  return fs.readFileSync(detachedPath, "utf8");
}

assert.equal((vercel.crons || []).length, 2);
assert.equal(vercel.crons[0].path, "/api/jobs-xlm-auto-settle");
assert.equal(vercel.crons[1].path, "/api/travel-life?action=dispatch_reminders");

const production = await autoIntake.runAutomaticSyntheticReceiptIntake({
  env: { VERCEL_ENV: "production" },
  isolated_test: true,
  messages: []
});
assert.equal(production.ok, false);
assert.equal(production.error, "production_intake_forbidden");
assert.equal(production.manual_registration, false);
assert.equal(production.live_mailbox_read, false);

const live = await autoIntake.runAutomaticSyntheticReceiptIntake({
  env: { VERCEL_ENV: "preview" },
  isolated_test: true,
  live_mailbox: true,
  messages: []
});
assert.equal(live.ok, false);
assert.equal(live.error, "live_mailbox_read_forbidden");

const notIsolated = await autoIntake.runAutomaticSyntheticReceiptIntake({
  env: { VERCEL_ENV: "preview" },
  messages: []
});
assert.equal(notIsolated.ok, false);
assert.equal(notIsolated.error, "isolated_test_required");

const gestore = makeGestorePki();
const sdi = makeSdiPki();
const raw = signPecTransport(unsignedInnerMessage(signedReceiptXml(sdi)), gestore);
const calls = [];
const db = {
  async rpc(name, args) {
    calls.push({ name, args });
    if (name === "havkar_finance_record_isolated_receipt" && calls.filter((c) => c.name === name).length > 1) {
      return { data: { ok: false, error: "duplicate_receipt_registration", accepted: false } };
    }
    return { data: { ok: true, live_mailbox_read: false } };
  }
};

const first = await autoIntake.runAutomaticSyntheticReceiptIntake({
  env: { VERCEL_ENV: "preview", HAVKAR_PEC_SCHEDULE_TEST: "1" },
  vercelConfig: vercel,
  isolated_test: true,
  db,
  last_uid: 11,
  messages: [
    {
      raw_mime: raw,
      isolated_test: true,
      pec_trust_anchors_pem: [gestore.caPem],
      sdi_trust_anchors_pem: [sdi.caPem],
      expected: {
        invoice_file_name: "IT00000000000_TEST1.xml",
        partita_iva: "00000000000",
        document_number: "TEST-1",
        identificativo_sdi: "90000000001"
      },
      document_id: 99,
      imap_uid: 11,
      evidence_ref: "synthetic-rc-11"
    }
  ]
});
assert.equal(first.ok, true, JSON.stringify(first));
assert.equal(first.mode, "automatic_isolated_intake");
assert.equal(first.manual_registration, false);
assert.equal(first.live_mailbox_read, false);
assert.equal(first.live_send, false);
assert.equal(first.confirmed, 1);
assert.equal(first.recorded, 1);
assert.equal(calls[0].name, "havkar_finance_record_isolated_receipt");
assert.equal(calls[0].args.p_receipt_code, "RC");
assert.equal(calls[1].name, "havkar_finance_advance_imap_cursor");

const duplicate = await autoIntake.runAutomaticSyntheticReceiptIntake({
  env: { VERCEL_ENV: "preview", HAVKAR_PEC_SCHEDULE_TEST: "1" },
  vercelConfig: vercel,
  isolated_test: true,
  db,
  messages: [
    {
      raw_mime: raw,
      isolated_test: true,
      pec_trust_anchors_pem: [gestore.caPem],
      sdi_trust_anchors_pem: [sdi.caPem],
      expected: {
        invoice_file_name: "IT00000000000_TEST1.xml",
        partita_iva: "00000000000",
        document_number: "TEST-1",
        identificativo_sdi: "90000000001"
      },
      document_id: 99,
      imap_uid: 12
    }
  ]
});
assert.equal(duplicate.ok, true);
assert.equal(duplicate.recorded, 0);
assert.equal(duplicate.duplicates_rejected >= 1, true);
assert.equal(fs.readFileSync(path.join(root, "vercel.json"), "utf8").includes("/api/jobs-xlm-auto-settle"), true);

console.log("PEC_AUTO_RECEIPT_INTAKE_TEST_OK");
