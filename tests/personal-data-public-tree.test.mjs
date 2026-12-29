import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** SHA-256 of values that must not appear in git-tracked files (no plaintext in repo). */
const FORBIDDEN_SHA256 = Object.freeze({
  owner_codice_fiscale:
    "5dab26828aa7f695b79e406946175f9d70b51ddd300a7a9f1c7a7b7ce201290e",
  accountant_full_name:
    "005b11549b500be32bb0634210e827e29480a3bd617d7fb3b3e3d1186d8d63d4"
});

const SKIP_PREFIXES = [
  "node_modules/",
  ".git/",
  "android/",
  "ios/",
  "vendor/"
];

const BINARY_EXT = new Set([
  ".pdf",
  ".zip",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".aab",
  ".apk",
  ".woff",
  ".woff2",
  ".ico"
]);

function sha256Lower(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex");
}

function containsForbiddenSubstring(content, needleLower) {
  if (!needleLower) return false;
  return content.toLowerCase().includes(needleLower);
}

function listTrackedFiles() {
  const out = execFileSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "buffer"
  });
  return out
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .filter((rel) => !SKIP_PREFIXES.some((p) => rel.startsWith(p)));
}

function readUtf8(rel) {
  const abs = path.join(root, rel);
  return fs.readFileSync(abs, "utf8");
}

test("tracked tree must not contain owner Codice Fiscale or accountant full name", () => {
  const needles = [];
  if (process.env.HAVKAR_TEST_FORBIDDEN_OWNER_CF) {
    needles.push({
      label: "owner_codice_fiscale",
      lower: process.env.HAVKAR_TEST_FORBIDDEN_OWNER_CF.toLowerCase(),
      expectedSha: FORBIDDEN_SHA256.owner_codice_fiscale
    });
  }
  if (process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME) {
    needles.push({
      label: "accountant_full_name",
      lower: process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME.toLowerCase(),
      expectedSha: FORBIDDEN_SHA256.accountant_full_name
    });
  }

  assert.equal(
    needles.length >= 1,
    true,
    "set HAVKAR_TEST_FORBIDDEN_OWNER_CF and/or HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME in CI"
  );

  for (const n of needles) {
    const raw =
      n.label === "owner_codice_fiscale"
        ? process.env.HAVKAR_TEST_FORBIDDEN_OWNER_CF
        : process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME;
    assert.equal(
      sha256Lower(raw),
      n.expectedSha,
      n.label + " env value does not match committed SHA-256 baseline"
    );
  }

  const hits = [];
  for (const rel of listTrackedFiles()) {
    const ext = path.extname(rel).toLowerCase();
    if (BINARY_EXT.has(ext)) {
      const buf = fs.readFileSync(path.join(root, rel));
      const bin = buf.toString("latin1").toLowerCase();
      for (const n of needles) {
        if (bin.includes(n.lower)) hits.push(rel + " (binary)");
      }
      continue;
    }
  let text;
    try {
      text = readUtf8(rel);
    } catch {
      continue;
    }
    const lower = text.toLowerCase();
    for (const n of needles) {
      if (containsForbiddenSubstring(lower, n.lower)) hits.push(rel);
    }
  }

  assert.deepEqual(
    hits,
    [],
    "forbidden personal data found in tracked files: " + hits.join(", ")
  );
});

test("owner finance resolves Codice Fiscale from test environment", () => {
  const prior = process.env.HAVKAR_OWNER_CODICE_FISCALE;
  process.env.HAVKAR_OWNER_CODICE_FISCALE = "HVKRPL00A00H000X";
  try {
    delete require.cache[require.resolve("../lib/havkar-finance-operator-secrets.cjs")];
    delete require.cache[require.resolve("../lib/havkar-finance-documents.cjs")];
    const { operatorDefaultsWithSecrets } = require("../lib/havkar-finance-documents.cjs");
    const op = operatorDefaultsWithSecrets({ env: process.env });
    assert.equal(op.codiceFiscale, "HVKRPL00A00H000X");
  } finally {
    if (prior === undefined) delete process.env.HAVKAR_OWNER_CODICE_FISCALE;
    else process.env.HAVKAR_OWNER_CODICE_FISCALE = prior;
  }
});