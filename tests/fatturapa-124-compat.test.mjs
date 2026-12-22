import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const einvoice = require("../lib/havkar-finance-einvoice.cjs");
const xsd = require("../lib/havkar-fatturapa-xsd.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const schema124 = path.join(root, "schemas/fatturapa/FatturaPA_VFPR12_v1.2.4.xsd");

function xmllint(schemaPath, xml) {
  return spawnSync("xmllint", ["--noout", "--schema", schemaPath, "-"], {
    input: xml,
    encoding: "utf8"
  });
}

test("live FatturaPA validator stays on XSD 1.2.3", () => {
  assert.equal(xsd.SCHEMA_VERSION, "1.2.3");
  assert.match(xsd.DEFAULT_SCHEMA, /1\.2\.3/);
  const presence = xsd.schemaFilesPresent();
  assert.equal(presence.schema_version, "1.2.3");
});

test("official 1.2.4 schema is bundled for isolated checks only", () => {
  assert.equal(fs.existsSync(schema124), true);
  const body = fs.readFileSync(schema124, "utf8");
  assert.match(body, /version="1\.2\.4"/);
  assert.match(body, /schemaLocation="xmldsig-core-schema\.xsd"/);
  assert.match(body, /value="RF19"/);
  assert.match(body, /value="RF21"/);
});

test("fictional FPR12 RF19 draft validates on both 1.2.3 and 1.2.4", () => {
  const sample = einvoice.buildFatturaPaXmlSample({
    document_number: "SAMPLE-FT-2027",
    issue_date: "2026-12-22",
    amount_cents: 1000,
    validate_xsd: true
  });
  assert.equal(sample.sample_only, true);
  assert.equal(sample.never_for_sdi, true);
  assert.equal(sample.submitted, false);
  assert.match(sample.xml, /SAMPLE_TEST_ONLY/);
  assert.match(sample.xml, /FPR12/);
  assert.match(sample.xml, /RF19/);
  assert.equal(sample.xml.includes("RF21"), false);

  const live = xsd.validateFatturaPaXmlAgainstXsd(sample.xml);
  assert.equal(live.ok, true);
  assert.equal(live.schema_version, "1.2.3");
  assert.equal(live.sdi_accepted, false);

  const future = xmllint(schema124, sample.xml);
  assert.equal(future.status, 0, future.stderr);
});

test("RF21 is rejected by current 1.2.3 and accepted by 1.2.4 enum only", () => {
  const sample = einvoice.buildFatturaPaXmlSample({
    document_number: "SAMPLE-FT-RF21",
    issue_date: "2026-12-22",
    amount_cents: 1000,
    validate_xsd: false
  });
  const xml21 = sample.xml.replace(
    "<RegimeFiscale>RF19</RegimeFiscale>",
    "<RegimeFiscale>RF21</RegimeFiscale>"
  );
  const current = xmllint(xsd.DEFAULT_SCHEMA, xml21);
  assert.notEqual(current.status, 0);
  const future = xmllint(schema124, xml21);
  assert.equal(future.status, 0, future.stderr);
});
