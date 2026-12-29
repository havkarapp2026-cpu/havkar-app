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

/**
 * SHA-256 of forbidden values (no plaintext in repo).
 * owner_codice_fiscale: seller CF that was published on origin/main.
 * accountant_full_name: two-word accountant name from origin/main migration header (case-sensitive).
 */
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

const CF_PATTERN =
  /\b[A-Z]{6}[0-9]{2}[A-Z][0-9]{2}[A-Z][0-9]{3}[A-Z]\b/gi;

function sha256Utf8(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex");
}

function countForbiddenMatches(text) {
  const counts = { owner_codice_fiscale: 0, accountant_full_name: 0 };
  if (!text) return counts;

  CF_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(CF_PATTERN)) {
    const token = String(match[0]).toUpperCase();
    if (sha256Utf8(token) === FORBIDDEN_SHA256.owner_codice_fiscale) {
      counts.owner_codice_fiscale += 1;
    }
  }

  const words = text.match(/[\p{L}']+/gu) || [];
  for (let i = 0; i < words.length - 1; i++) {
    const pair = words[i] + " " + words[i + 1];
    if (sha256Utf8(pair) === FORBIDDEN_SHA256.accountant_full_name) {
      counts.accountant_full_name += 1;
    }
  }
  return counts;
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

function readTrackedText(rel) {
  const abs = path.join(root, rel);
  const ext = path.extname(rel).toLowerCase();
  if (BINARY_EXT.has(ext)) {
    return fs.readFileSync(abs).toString("latin1");
  }
  return fs.readFileSync(abs, "utf8");
}

test("tracked tree must contain zero forbidden owner CF or accountant full name", () => {
  const hits = [];
  let totalCf = 0;
  let totalName = 0;
  for (const rel of listTrackedFiles()) {
    const counts = countForbiddenMatches(readTrackedText(rel));
    if (counts.owner_codice_fiscale > 0) {
      totalCf += counts.owner_codice_fiscale;
      hits.push(rel + " (owner_cf=" + counts.owner_codice_fiscale + ")");
    }
    if (counts.accountant_full_name > 0) {
      totalName += counts.accountant_full_name;
      hits.push(rel + " (accountant_name=" + counts.accountant_full_name + ")");
    }
  }
  assert.deepEqual(
    hits,
    [],
    "forbidden personal data in tracked files (totals cf=" +
      totalCf +
      " name=" +
      totalName +
      "): " +
      hits.join(", ")
  );
});

test("owner finance resolves Codice Fiscale from test environment", () => {
  const prior = process.env.HAVKAR_OWNER_CODICE_FISCALE;
  process.env.HAVKAR_OWNER_CODICE_FISCALE = "HVKRPL00A00H000X";
  try {
    delete require.cache[
      require.resolve("../lib/havkar-finance-operator-secrets.cjs")
    ];
    delete require.cache[require.resolve("../lib/havkar-finance-documents.cjs")];
    const { operatorDefaultsWithSecrets } = require(
      "../lib/havkar-finance-documents.cjs"
    );
    const op = operatorDefaultsWithSecrets({ env: process.env });
    assert.equal(op.codiceFiscale, "HVKRPL00A00H000X");
  } finally {
    if (prior === undefined) delete process.env.HAVKAR_OWNER_CODICE_FISCALE;
    else process.env.HAVKAR_OWNER_CODICE_FISCALE = prior;
  }
});