/**
 * Workstream G / item 3 — E2EE scaffold (must stay OFF; no fake crypto claims).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const require = createRequire(import.meta.url);

const e2eeJs = read("havkar-messenger-e2ee.js");
const migration = read(
  "supabase/migrations/20261212_messenger_e2ee_scaffold_off.sql"
);
const notify = read("lib/havkar-chat-notify-api.cjs");
const screens = read("havkar-messenger-screens.js");
const chat = read("chat.html");

function loadE2eeModule() {
  const sandbox = { console, module: { exports: {} }, exports: {} };
  sandbox.globalThis = sandbox;
  sandbox.global = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(e2eeJs, sandbox, { filename: "havkar-messenger-e2ee.js" });
  return sandbox.HavkarMessengerE2EE || sandbox.module.exports;
}

test("E2EE client module loads with public flag OFF and refuses encrypt/decrypt", () => {
  const api = loadE2eeModule();
  assert.equal(api.isPublicEnabled(), false);
  assert.equal(api.isProtocolReady(), false);
  assert.equal(api.isActive(), false);
  assert.equal(api.PUBLIC_ENABLED, false);
  assert.equal(api.PROTOCOL_READY, false);
  const st = api.status();
  assert.match(
    String(st.e2ee_status),
    /not_implemented|prototype_offline_only|staging_wire_available_when_flagged/
  );
  assert.equal(st.claims_e2ee, false);
  assert.equal(st.active, false);
  assert.equal(st.plaintext_at_rest, true);
  assert.throws(() => api.encryptOutbound("hello", {}), /HAVKAR_E2EE_DISABLED/);
  assert.throws(() => api.decryptInbound({}, {}), /HAVKAR_E2EE_DISABLED/);
  assert.throws(
    () => api.assertNotClaimingE2ee("End-to-end encrypted"),
    /HAVKAR_E2EE_HONESTY/
  );
});

test("legacy dual-read keeps plaintext path; encrypted rows do not fake decrypt", () => {
  const api = loadE2eeModule();
  assert.equal(
    api.resolveDisplayText({ message_text: "سلام", e2ee_v: null }),
    "سلام"
  );
  assert.equal(
    api.resolveDisplayText({ message_text: "x", e2ee_v: 0 }),
    "x"
  );
  assert.match(
    api.resolveDisplayText({
      message_text: "x",
      e2ee_v: 1,
      ciphertext: "deadbeef"
    }),
    /encrypted — E2EE not enabled/i
  );
});

test("migration is additive scaffold only and keeps e2ee_public false", () => {
  assert.doesNotMatch(migration, /^\s*DROP\s+TABLE\b/im);
  assert.doesNotMatch(migration, /^\s*DELETE\s+FROM\s+public\.messages\b/im);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS e2ee_v/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS ciphertext/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS e2ee_envelope/);
  assert.match(migration, /messenger_feature_flags/);
  assert.match(migration, /'e2ee_public'/);
  assert.match(migration, /false/);
  assert.match(migration, /NOT end-to-end encrypted/i);
  assert.match(migration, /e2ee_public_enabled/);
  assert.match(migration, /e2ee_scaffold',\s*true/);
});

test("notify status stays honest: not_implemented + flag false", () => {
  assert.match(notify, /e2ee_status:\s*"not_implemented"/);
  assert.match(notify, /e2ee_public_enabled:\s*false/);
  assert.match(notify, /e2ee_protocol_ready:\s*false/);
  assert.match(notify, /e2ee_scaffold:\s*true/);
  assert.match(notify, /e2ee_claims:\s*false/);
  assert.match(notify, /E2EE is NOT active/i);
});

test("chat loads e2ee module; screens show flag off/active no", () => {
  assert.match(
    chat,
    /havkar-messenger-e2ee\.js\?v=hm-(e2ee-20261212a|sec-r3a|final-20261213f)/
  );
  assert.match(screens, /e2ee_flag=/);
  assert.match(screens, /e2ee_active=/);
  assert.match(screens, /HavkarMessengerE2EE/);
});

test("notify module still exports without inventing E2EE readiness", () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.ok(api && typeof api === "object");
  assert.equal(typeof api._test.missingPushSecrets, "function");
  assert.match(notify, /e2ee_claims:\s*false/);
  assert.doesNotMatch(notify, /e2ee_status:\s*"active"|e2ee_status:\s*"enabled"/);
});
