#!/usr/bin/env node
/**
 * HAS-164 — Generate FAC-SIMILE sample invoices (PDF+XML) for Giovanni.
 * Offline only: no DB writes, no SdI, no real numbering.
 *
 * Usage:
 *   node scripts/generate-giovanni-sample-invoices.mjs [outDir]
 */

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);
const {
  generateAllSamples,
  FACSIMILE_MARK
} = require("../lib/havkar-giovanni-sample-invoices.cjs");
const {
  schemaFilesPresent
} = require("../lib/havkar-fatturapa-xsd.cjs");

const outDir =
  process.argv[2] ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/forfettario-samples";

fs.mkdirSync(outDir, { recursive: true });

const pack = generateAllSamples({ validate_xsd: true });
const schema = schemaFilesPresent();
const manifest = {
  generated_at: new Date().toISOString(),
  facsimile_mark: FACSIMILE_MARK,
  sample_only: true,
  never_for_sdi: true,
  real_numbering_consumed: false,
  ledger_write: false,
  schema: schema,
  count: pack.count,
  files: []
};

for (const sample of pack.samples) {
  const base = "sample-" + sample.case_id;
  const xmlPath = path.join(outDir, base + ".xml");
  const pdfPath = path.join(outDir, base + ".pdf");
  const metaPath = path.join(outDir, base + ".json");

  if (sample.xml) fs.writeFileSync(xmlPath, sample.xml, "utf8");
  if (sample.pdf) fs.writeFileSync(pdfPath, sample.pdf);
  fs.writeFileSync(
    metaPath,
    JSON.stringify(
      {
        case_id: sample.case_id,
        title: sample.title,
        ok: sample.ok,
        document_number: sample.document_number,
        tipo_documento: sample.tipo_documento,
        bollo: sample.bollo,
        legal_phrase: sample.legal_phrase,
        validation: sample.validation,
        xsd_validation: sample.xsd_validation,
        lines: sample.lines,
        total_amount_cents: sample.total_amount_cents,
        sample_only: true,
        never_for_sdi: true
      },
      null,
      2
    ),
    "utf8"
  );

  manifest.files.push({
    case_id: sample.case_id,
    title: sample.title,
    ok: sample.ok,
    xml: xmlPath,
    pdf: pdfPath,
    meta: metaPath,
    xsd_ok: sample.xsd_validation && sample.xsd_validation.ok === true,
    structural_ok: sample.validation && sample.validation.ok === true
  });
}

const manifestPath = path.join(outDir, "manifest.json");
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");

const zipPath = path.join(outDir, "havkar-giovanni-sample-invoices.zip");
const zip = spawnSync(
  "zip",
  ["-j", "-q", zipPath].concat(
    manifest.files
      .flatMap(function (f) {
        return [f.xml, f.pdf, f.meta];
      })
      .concat([manifestPath])
  ),
  { encoding: "utf8" }
);

const summary = {
  ok: pack.ok,
  out_dir: outDir,
  zip: zip.status === 0 ? zipPath : null,
  zip_error: zip.status === 0 ? null : String(zip.stderr || zip.error || ""),
  schema_present: schema.fpr12_present && schema.xmldsig_present,
  samples_ok: manifest.files.filter((f) => f.ok).length,
  samples_total: manifest.files.length,
  xsd_ok_count: manifest.files.filter((f) => f.xsd_ok).length
};

fs.writeFileSync(
  path.join(outDir, "generation-summary.json"),
  JSON.stringify(summary, null, 2),
  "utf8"
);

console.log(JSON.stringify(summary, null, 2));
process.exit(pack.ok && summary.xsd_ok_count === summary.samples_total ? 0 : 1);
