import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { SignedXml } from "xml-crypto";

const require = createRequire(import.meta.url);
const crypto = require("crypto");
const intake = require("../lib/havkar-pec-mime-intake.cjs");
const pecAuth = require("../lib/havkar-pec-message-auth.cjs");
const schedule = require("../lib/havkar-pec-receipt-schedule.cjs");
const smime = require("../lib/havkar-pec-smime-node.cjs");

const EXPECTED = {
  invoice_file_name: "IT00000000000_TEST1.xml",
  partita_iva: "00000000000",
  document_number: "TEST-1",
  identificativo_sdi: "90000000001"
};

function runOpenssl(args) {
  const result = spawnSync("openssl", args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error("openssl failed: " + (result.stderr || args.join(" ")));
  }
  return result;
}

function makeGestorePki() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-pec-pki-"));
  runOpenssl(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY PEC CA"]);
  runOpenssl(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/CN=posta-certificata@example.test"]);
  fs.writeFileSync(
    path.join(dir, "leaf.ext"),
    "subjectAltName=email:posta-certificata@example.test\n"
  );
  runOpenssl([
    "x509", "-req", "-in", path.join(dir, "leaf.csr"),
    "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"),
    "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2",
    "-extfile", path.join(dir, "leaf.ext")
  ]);
  return {
    dir,
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafPem: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
    leafKeyPath: path.join(dir, "leaf.key"),
    leafPemPath: path.join(dir, "leaf.pem")
  };
}

function makeSdiPki() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-sdi-pki-"));
  runOpenssl(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY CA"]);
  runOpenssl(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY SdI"]);
  runOpenssl(["x509", "-req", "-in", path.join(dir, "leaf.csr"), "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"), "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2"]);
  return {
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafPem: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
    leafKey: fs.readFileSync(path.join(dir, "leaf.key"), "utf8")
  };
}

function signedReceiptXml(pki, nomeFile) {
  const xml =
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>" +
    "<RicevutaConsegna versione=\"1.0\">" +
    "<IdentificativoSdI>90000000001</IdentificativoSdI>" +
    "<NomeFile>" + (nomeFile || "IT00000000000_TEST1.xml") + "</NomeFile>" +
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-pec-sign-"));
  const innerPath = path.join(dir, "inner.eml");
  const detachedPath = path.join(dir, "detached.eml");
  fs.writeFileSync(innerPath, inner);
  runOpenssl([
    "cms", "-sign", "-in", innerPath, "-signer", gestore.leafPemPath,
    "-inkey", gestore.leafKeyPath, "-out", detachedPath
  ]);
  return fs.readFileSync(detachedPath, "utf8");
}

function certFingerprint(pem) {
  return new crypto.X509Certificate(pem).fingerprint256;
}

function pemFromDer(der) {
  const lines = Buffer.from(der).toString("base64").match(/.{1,64}/g) || [];
  return "-----BEGIN CERTIFICATE-----\n" + lines.join("\n") + "\n-----END CERTIFICATE-----\n";
}

async function prependBagCertificate(rawMime, pem) {
  const parts = smime.extractDetachedSmimeParts(rawMime);
  if (!parts.ok) throw new Error(parts.error);
  const pkijs = await import("pkijs");
  const asn1js = await import("asn1js");
  const der = parts.signature_der;
  const asn1 = asn1js.fromBER(der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength));
  const contentInfo = new pkijs.ContentInfo({ schema: asn1.result });
  const signed = new pkijs.SignedData({ schema: contentInfo.content });
  const pemBody = String(pem || "").replace(/-----BEGIN CERTIFICATE-----/, "").replace(/-----END CERTIFICATE-----/, "").replace(/\s+/g, "");
  const certDer = Buffer.from(pemBody, "base64");
  const certAsn1 = asn1js.fromBER(certDer.buffer.slice(certDer.byteOffset, certDer.byteOffset + certDer.byteLength));
  const decoy = new pkijs.Certificate({ schema: certAsn1.result });
  signed.certificates = [decoy].concat(signed.certificates || []);
  const rebuilt = new pkijs.ContentInfo({
    contentType: contentInfo.contentType,
    content: signed.toSchema(true)
  });
  const rebuiltDer = Buffer.from(rebuilt.toSchema().toBER(false));
  const first = signed.certificates[0];
  const firstPem = pemFromDer(first.toSchema().toBER(false));
  if (certFingerprint(firstPem) !== certFingerprint(pem)) {
    throw new Error("certificate bag reorder failed");
  }
  const oldBody = der.toString("base64");
  const compact = String(rawMime).replace(/\s+/g, "");
  if (!compact.includes(oldBody)) throw new Error("original signature body missing");
  const newline = rawMime.includes("\r\n") && rawMime.indexOf("\n------") < 0 ? "\r\n" : "\n";
  const wrapped = rebuiltDer.toString("base64").match(/.{1,64}/g).join(newline);
  const sigMarker = rawMime.search(/application\/(?:pkcs7|x-pkcs7)-signature/i);
  if (sigMarker < 0) throw new Error("signature part missing");
  const sep = rawMime.slice(sigMarker).search(/\r?\n\r?\n/);
  if (sep < 0) throw new Error("signature body missing");
  const bodyStart = sigMarker + sep + rawMime.slice(sigMarker + sep).match(/^\r?\n\r?\n/)[0].length;
  const crlfBoundaryAt = rawMime.indexOf("\r\n--", bodyStart);
  const lfBoundaryAt = rawMime.indexOf("\n--", bodyStart);
  let boundaryAt = -1;
  if (crlfBoundaryAt >= 0 && (lfBoundaryAt < 0 || crlfBoundaryAt <= lfBoundaryAt)) boundaryAt = crlfBoundaryAt;
  else if (lfBoundaryAt >= 0) boundaryAt = lfBoundaryAt;
  if (boundaryAt < 0) throw new Error("signature closing boundary missing");
  const rebuiltMime = rawMime.slice(0, bodyStart) + wrapped + newline + rawMime.slice(boundaryAt);
  const rebuiltParts = smime.extractDetachedSmimeParts(rebuiltMime);
  if (!rebuiltParts.ok) throw new Error(rebuiltParts.error);
  return rebuiltMime;
}

function makeAttackerPki() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-pec-attacker-"));
  runOpenssl(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/CN=SAMPLE_TEST_ONLY attacker CA"]);
  runOpenssl(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/CN=attacker@example.test"]);
  fs.writeFileSync(
    path.join(dir, "leaf.ext"),
    "subjectAltName=email:attacker@example.test\n"
  );
  runOpenssl([
    "x509", "-req", "-in", path.join(dir, "leaf.csr"),
    "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"),
    "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2",
    "-extfile", path.join(dir, "leaf.ext")
  ]);
  return {
    dir,
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafPem: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
    leafKeyPath: path.join(dir, "leaf.key"),
    leafPemPath: path.join(dir, "leaf.pem")
  };
}

const GESTORE = makeGestorePki();
const ATTACKER = makeAttackerPki();
const SDI = makeSdiPki();

test("official AgID PEC CAs chain to the official Actalis roots", () => {
  const anchors = pecAuth.officialPecTrustAnchors();
  assert.equal(anchors.length, 4);
  assert.match(anchors[0], /BEGIN CERTIFICATE/);
  const ca1 = spawnSync(
    "openssl",
    ["verify", "-CAfile", path.join(process.cwd(), "trust/pec/actalis-authentication-root.pem"), path.join(process.cwd(), "trust/pec/agid-ca1.pem")],
    { encoding: "utf8" }
  );
  assert.equal(ca1.status, 0);
  const smime2026 = spawnSync(
    "openssl",
    ["verify", "-CAfile", path.join(process.cwd(), "trust/pec/actalis-smime-rsa-root-ca-2025.pem"), path.join(process.cwd(), "trust/pec/agid-ca-smime-rsa-2026.pem")],
    { encoding: "utf8" }
  );
  assert.equal(smime2026.status, 0);
});

test("isolated signed PEC MIME authenticates, fetches XML, and matches the invoice", async () => {
  const xml = signedReceiptXml(SDI);
  const raw = signPecTransport(unsignedInnerMessage(xml), GESTORE);
  const auth = await pecAuth.verifyPecMessageAuthenticity(raw, {
    isolated_test: true,
    trust_anchors_pem: [GESTORE.caPem]
  });
  assert.equal(auth.ok, true, JSON.stringify(auth));
  const extracted = intake.extractXmlAttachmentsFromMime(raw);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].filename, "IT00000000000_TEST1_RC_001.xml");

  const matched = await intake.intakeIsolatedReceiptMime({
    raw_mime: raw,
    expected: EXPECTED,
    isolated_test: true,
    pec_trust_anchors_pem: [GESTORE.caPem],
    sdi_trust_anchors_pem: [SDI.caPem]
  });
  assert.equal(matched.pec_message_authentic, true);
  assert.equal(matched.xml_attachment_fetched, true);
  assert.equal(matched.confirm_invoice, true, JSON.stringify(matched));
  assert.equal(matched.receipt.nome_file, "IT00000000000_TEST1.xml");
});

test("Node S/MIME verification does not require the OpenSSL CLI", async () => {
  const xml = signedReceiptXml(SDI);
  const raw = signPecTransport(unsignedInnerMessage(xml), GESTORE);
  const previousPath = process.env.PATH;
  process.env.PATH = "/havkar-no-openssl-cli";
  try {
    const auth = await pecAuth.verifyPecMessageAuthenticity(raw, {
      isolated_test: true,
      trust_anchors_pem: [GESTORE.caPem]
    });
    assert.equal(auth.ok, true, JSON.stringify(auth));
    assert.equal(auth.signature_verified, true);
    assert.equal(auth.trust_chain_verified, true);
  } finally {
    process.env.PATH = previousPath;
  }
});

test("tampered S/MIME content is rejected", async () => {
  const xml = signedReceiptXml(SDI);
  const raw = signPecTransport(unsignedInnerMessage(xml), GESTORE);
  const tampered = raw.replace("SAMPLE_TEST_ONLY transport", "SAMPLE_TEST_ONLY tampered");
  const auth = await pecAuth.verifyPecMessageAuthenticity(tampered, {
    isolated_test: true,
    trust_anchors_pem: [GESTORE.caPem]
  });
  assert.equal(auth.ok, false);
  assert.equal(auth.signature_verified, false);
});

test("S/MIME trust and From checks use the SID signer, not the first bag certificate", async () => {
  const xml = signedReceiptXml(SDI);
  const inner = unsignedInnerMessage(xml);

  const forged = await prependBagCertificate(signPecTransport(inner, ATTACKER), GESTORE.leafPem);
  const forgedAuth = await pecAuth.verifyPecMessageAuthenticity(forged, {
    isolated_test: true,
    trust_anchors_pem: [GESTORE.caPem]
  });
  assert.equal(forgedAuth.signature_verified, true, JSON.stringify(forgedAuth));
  assert.equal(forgedAuth.signer_fingerprint256, certFingerprint(ATTACKER.leafPem));
  assert.notEqual(forgedAuth.signer_fingerprint256, certFingerprint(GESTORE.leafPem));
  assert.equal(forgedAuth.trust_chain_verified, false);
  assert.equal(forgedAuth.ok, false);
  assert.ok(forgedAuth.reasons.includes("pec_signer_certificate_chain_not_trusted"));
  assert.ok(forgedAuth.reasons.includes("pec_from_does_not_match_signer_certificate"));

  const reordered = await prependBagCertificate(signPecTransport(inner, GESTORE), ATTACKER.leafPem);
  const trusted = await pecAuth.verifyPecMessageAuthenticity(reordered, {
    isolated_test: true,
    trust_anchors_pem: [GESTORE.caPem]
  });
  assert.equal(trusted.signature_verified, true, JSON.stringify(trusted));
  assert.equal(trusted.signer_fingerprint256, certFingerprint(GESTORE.leafPem));
  assert.notEqual(trusted.signer_fingerprint256, certFingerprint(ATTACKER.leafPem));
  assert.equal(trusted.trust_chain_verified, true);
  assert.equal(trusted.ok, true, JSON.stringify(trusted));
  assert.equal(trusted.reasons.includes("pec_from_does_not_match_signer_certificate"), false);
});

test("test PEC signer is not trusted by the official AgID anchors", async () => {
  const xml = signedReceiptXml(SDI);
  const raw = signPecTransport(unsignedInnerMessage(xml), GESTORE);
  const auth = await pecAuth.verifyPecMessageAuthenticity(raw, {
    isolated_test: false
  });
  assert.equal(auth.signature_verified, true);
  assert.equal(auth.ok, false);
  assert.equal(auth.trust_chain_verified, false);
  assert.ok(auth.reasons.includes("pec_signer_certificate_chain_not_trusted"));
});

test("opaque p7m bytes are not extracted as receipt XML", () => {
  const raw = [
    "Content-Type: application/octet-stream; name=\"IT00000000000_TEST1_RC_001.xml.p7m\"",
    "Content-Disposition: attachment; filename=\"IT00000000000_TEST1_RC_001.xml.p7m\"",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from("not-xml-p7m-bytes", "utf8").toString("base64"),
    ""
  ].join("\r\n");
  assert.equal(intake.extractXmlAttachmentsFromMime(raw).length, 0);
});

test("PEC MIME with a mismatched invoice file is not confirmed", async () => {
  const xml = signedReceiptXml(SDI, "IT00000000000_OTHER.xml");
  const raw = signPecTransport(unsignedInnerMessage(xml), GESTORE);
  const matched = await intake.intakeIsolatedReceiptMime({
    raw_mime: raw,
    expected: EXPECTED,
    isolated_test: true,
    pec_trust_anchors_pem: [GESTORE.caPem],
    sdi_trust_anchors_pem: [SDI.caPem]
  });
  assert.equal(matched.pec_message_authentic, true);
  assert.equal(matched.xml_attachment_fetched, true);
  assert.equal(matched.confirm_invoice, false);
  assert.ok(matched.reasons.includes("invoice_file_name_mismatch"));
});

test("unsigned MIME is not treated as an authentic PEC receipt", async () => {
  const raw = unsignedInnerMessage(signedReceiptXml(SDI));
  const auth = await pecAuth.verifyPecMessageAuthenticity(raw, {
    isolated_test: true,
    trust_anchors_pem: [GESTORE.caPem]
  });
  assert.equal(auth.ok, false);
  assert.ok(auth.reasons.includes("pec_transport_not_multipart_signed"));
});

test("isolated schedule rejects a duplicate receipt and does not read a mailbox", async () => {
  const raw = signPecTransport(unsignedInnerMessage(signedReceiptXml(SDI)), GESTORE);
  const message = {
    raw_mime: raw,
    expected: EXPECTED,
    isolated_test: true,
    pec_trust_anchors_pem: [GESTORE.caPem],
    sdi_trust_anchors_pem: [SDI.caPem]
  };
  const tick = await schedule.runIsolatedReceiptTick({
    env: { VERCEL_ENV: "preview", HAVKAR_PEC_SCHEDULE_TEST: "1" },
    vercelConfig: { crons: [{ path: "/api/jobs-xlm-auto-settle" }, { path: "/api/travel-life?action=dispatch_reminders" }] },
    messages: [message, message]
  });
  assert.equal(tick.ok, true);
  assert.equal(tick.live_mailbox_read, false);
  assert.equal(tick.confirmed, 1);
  assert.equal(tick.duplicates_rejected, 1);
  assert.equal(tick.results[1].confirm_invoice, false);
  assert.ok(tick.results[1].reasons.includes("duplicate_receipt"));
});
