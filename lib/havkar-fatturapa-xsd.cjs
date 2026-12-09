"use strict";

/**
 * HAS-126 — Official FatturaPA FPR12 XSD validation (offline via xmllint).
 * Pass ≠ SdI acceptance. Never transmits.
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const SCHEMA_DIR = path.join(__dirname, "..", "schemas", "fatturapa");
const DEFAULT_SCHEMA = path.join(SCHEMA_DIR, "FatturaPA_VFPR12_v1.2.3.xsd");
const XMLDSIG_SCHEMA = path.join(SCHEMA_DIR, "xmldsig-core-schema.xsd");
const SCHEMA_VERSION = "1.2.3";
const SCHEMA_SOURCE =
  "https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Schema_VFPR12_v1.2.3.xsd";

function resolveXmllint(env) {
  const e = env || process.env || {};
  const override = String(e.HAVKAR_XMLLINT_PATH || "").trim();
  if (override) return override;
  return "xmllint";
}

function schemaFilesPresent() {
  return {
    schema_dir: SCHEMA_DIR,
    fpr12_xsd: DEFAULT_SCHEMA,
    xmldsig_xsd: XMLDSIG_SCHEMA,
    fpr12_present: fs.existsSync(DEFAULT_SCHEMA),
    xmldsig_present: fs.existsSync(XMLDSIG_SCHEMA),
    schema_version: SCHEMA_VERSION,
    schema_source: SCHEMA_SOURCE
  };
}

/**
 * Validate XML string against bundled official VFPR12 XSD using xmllint.
 * Returns structured result; never claims sdi_accepted.
 */
function validateFatturaPaXmlAgainstXsd(xml, options) {
  const opts = options || {};
  const presence = schemaFilesPresent();
  const text = String(xml || "");
  if (!text.trim()) {
    return {
      ok: false,
      xsd_validated: false,
      sdi_accepted: false,
      schema_version: SCHEMA_VERSION,
      error: "empty_xml",
      issues: ["empty_xml"],
      engine: "xmllint"
    };
  }
  if (!presence.fpr12_present || !presence.xmldsig_present) {
    return {
      ok: false,
      xsd_validated: false,
      sdi_accepted: false,
      schema_version: SCHEMA_VERSION,
      error: "xsd_files_missing",
      issues: ["xsd_files_missing"],
      presence: presence,
      engine: "xmllint"
    };
  }

  const xmllint = resolveXmllint(opts.env);
  const schemaPath = opts.schema_path || DEFAULT_SCHEMA;
  const result = spawnSync(
    xmllint,
    ["--noout", "--schema", schemaPath, "-"],
    {
      input: text,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      timeout: Number(opts.timeout_ms) || 15000
    }
  );

  if (result.error) {
    const missing =
      result.error.code === "ENOENT" ||
      String(result.error.message || "").includes("ENOENT");
    return {
      ok: false,
      xsd_validated: false,
      sdi_accepted: false,
      schema_version: SCHEMA_VERSION,
      error: missing ? "xmllint_not_found" : "xmllint_spawn_error",
      issues: [missing ? "xmllint_not_found" : "xmllint_spawn_error"],
      detail: String(result.error.message || result.error),
      engine: "xmllint",
      note: missing
        ? "Install libxml2-utils (xmllint) or set HAVKAR_XMLLINT_PATH"
        : undefined
    };
  }

  const stderr = String(result.stderr || "").trim();
  const ok = result.status === 0;
  const issues = [];
  if (!ok) {
    stderr.split(/\r?\n/).forEach(function (line) {
      const t = line.trim();
      if (t) issues.push(t);
    });
    if (!issues.length) issues.push("xsd_validation_failed");
  }

  return {
    ok: ok,
    xsd_validated: ok,
    sdi_accepted: false,
    schema_version: SCHEMA_VERSION,
    schema_source: SCHEMA_SOURCE,
    schema_path: schemaPath,
    issues: issues,
    engine: "xmllint",
    exit_status: result.status,
    note:
      "Official AdE VFPR12 XSD " +
      SCHEMA_VERSION +
      " only — not SdI transmission and not RC acceptance"
  };
}

module.exports = {
  SCHEMA_DIR,
  DEFAULT_SCHEMA,
  XMLDSIG_SCHEMA,
  SCHEMA_VERSION,
  SCHEMA_SOURCE,
  schemaFilesPresent,
  validateFatturaPaXmlAgainstXsd,
  resolveXmllint
};
