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
const cryptoCheck = require("../lib/havkar-sdi-receipt-crypto.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makePki(cn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-crypto-"));
  const run = (args) => {
    const result = spawnSync("openssl", args, { encoding: "utf8" });
    if (result.status !== 0) throw new Error("openssl failed");
  };
  run(["req", "-x509", "-newkey", "rsa:2048", "-keyout", path.join(dir, "ca.key"), "-out", path.join(dir, "ca.pem"), "-days", "2", "-nodes", "-subj", "/CN=" + cn + " CA"]);
  run(["req", "-newkey", "rsa:2048", "-keyout", path.join(dir, "leaf.key"), "-out", path.join(dir, "leaf.csr"), "-nodes", "-subj", "/CN=" + cn]);
  run(["x509", "-req", "-in", path.join(dir, "leaf.csr"), "-CA", path.join(dir, "ca.pem"), "-CAkey", path.join(dir, "ca.key"), "-CAcreateserial", "-out", path.join(dir, "leaf.pem"), "-days", "2"]);
  return {
    caPem: fs.readFileSync(path.join(dir, "ca.pem"), "utf8"),
    leafPem: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
    leafKey: fs.readFileSync(path.join(dir, "leaf.key"), "utf8")
  };
}

function signXml(xml, pki) {
  const sig = new SignedXml({
    privateKey: pki.leafKey,
    publicCert: pki.leafPem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
    objects: [
      {
        content:
          "<xades:QualifyingProperties xmlns:xades=\"http://uri.etsi.org/01903/v1.3.2#\" Target=\"#Signature1\">" +
          "<xades:SignedProperties Id=\"SignedProperties_1\">" +
          "<xades:SignedSignatureProperties>" +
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

const trusted = makePki("SAMPLE_TEST_ONLY SdI");
const attacker = makePki("ATTACKER");
const unsigned =
  "<?xml version=\"1.0\"?><RicevutaConsegna><IdentificativoSdI>90000000001</IdentificativoSdI><NomeFile>IT00000000000_TEST1.xml</NomeFile></RicevutaConsegna>";

test("official current SdI receipt trust anchors are not invented", () => {
  assert.equal(cryptoCheck.OFFICIAL_SDI_RECEIPT_TRUST.verified, false);
  assert.equal(cryptoCheck.OFFICIAL_SDI_RECEIPT_TRUST.anchors_pem.length, 0);
});

test("isolated signed receipt verifies against the test CA", () => {
  const xml = signXml(unsigned, trusted);
  const result = cryptoCheck.verifySdiReceiptCryptography(xml, {
    isolated_test: true,
    trust_anchors_pem: [trusted.caPem]
  });
  assert.equal(result.signature_value_verified, true);
  assert.equal(result.certificate_currently_valid, true);
  assert.equal(result.trust_chain_verified, true);
  assert.equal(result.signature_cryptographically_verified, true);
});

test("tampered receipt fails signature verification", () => {
  const xml = signXml(unsigned, trusted).replace("90000000001", "90000000099");
  const result = cryptoCheck.verifySdiReceiptCryptography(xml, {
    isolated_test: true,
    trust_anchors_pem: [trusted.caPem]
  });
  assert.equal(result.signature_value_verified, false);
  assert.equal(result.ok, false);
});

test("valid signature from an untrusted certificate is rejected", () => {
  const xml = signXml(unsigned, attacker);
  const result = cryptoCheck.verifySdiReceiptCryptography(xml, {
    isolated_test: true,
    trust_anchors_pem: [trusted.caPem]
  });
  assert.equal(result.signature_value_verified, true);
  assert.equal(result.trust_chain_verified, false);
  assert.equal(result.ok, false);
});

test("without isolated test anchors, official trust remains unverified", () => {
  const xml = signXml(unsigned, trusted);
  const result = cryptoCheck.verifySdiReceiptCryptography(xml, {});
  assert.equal(result.signature_value_verified, true);
  assert.equal(result.official_trust_material_verified, false);
  assert.equal(result.trust_chain_verified, false);
  assert.equal(result.ok, false);
  assert.ok(result.reasons.includes("official_sdi_receipt_signing_ca_not_published_on_fatturapa_docs"));
});

test("official public RC sample signature value verifies and current trust does not", () => {
  const xml = fs.readFileSync(path.join(__dirname, "fixtures", "sdi-official", "RC.xml"), "utf8");
  const result = cryptoCheck.verifySdiReceiptCryptography(xml, {
    now: new Date("2026-12-22T00:00:00Z")
  });
  assert.equal(result.signature_element_present, true);
  assert.equal(result.signature_value_verified, true);
  assert.equal(result.certificate_currently_valid, false);
  assert.equal(result.trust_chain_verified, false);
  assert.equal(result.signature_cryptographically_verified, false);
  assert.equal(result.ok, false);
});

test("official metadata sample has no Signature and cannot pass crypto checks", () => {
  const xml = fs.readFileSync(path.join(__dirname, "fixtures", "sdi-official", "MT.xml"), "utf8");
  const result = cryptoCheck.verifySdiReceiptCryptography(xml, {});
  assert.equal(result.signature_element_present, false);
  assert.equal(result.ok, false);
});
