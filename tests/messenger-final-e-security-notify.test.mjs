/**
 * Workstream E — security / notify / owner ops regressions.
 * Simulation-only (no paid network, no FCM send).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const require = createRequire(import.meta.url);

const migration = read(
  "supabase/migrations/20261212_messenger_security_notify_hardening.sql"
);
const notify = read("lib/havkar-chat-notify-api.cjs");
const screens = read("havkar-messenger-screens.js");
const chat = read("chat.html");
const androidGradle = read("android/app/build.gradle.kts");
const androidManifest = read("android/app/src/main/AndroidManifest.xml");

test("migration is non-destructive and adds rate/preview/owner/erasure hooks", () => {
  assert.doesNotMatch(migration, /^\s*DROP\s+TABLE\b/im);
  assert.doesNotMatch(migration, /^\s*DELETE\s+FROM\s+public\.messages\b/im);
  assert.match(migration, /preview_enabled/);
  assert.match(migration, /havkar_messenger_rate_allow/);
  assert.match(migration, /havkar_messenger_owner_ops_snapshot/);
  assert.match(migration, /havkar_request_messenger_erasure/);
  assert.match(migration, /havkar_messenger_push_dedupe_claim/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /NOT end-to-end encrypted/i);
  assert.match(migration, /owner_only/);
});

test("notify API prefers FCM HTTP v1 and documents missing secrets", () => {
  assert.match(notify, /fcm\.googleapis\.com\/v1\/projects\//);
  assert.match(notify, /HAVKAR_FCM_SERVICE_ACCOUNT_JSON/);
  assert.match(notify, /missingPushSecrets/);
  assert.match(notify, /HAVKAR_APNS_KEY_P8/);
  assert.match(notify, /googleServicesJsonInRepo/);
  assert.match(notify, /apns_send_implemented:\s*true/);
  assert.match(notify, /callkit_pushkit_ready:\s*false/);
  assert.match(notify, /e2ee_status:\s*"not_implemented"/);
  assert.match(notify, /action === "owner_ops"/);
  assert.match(notify, /preview_enabled/);
  assert.match(notify, /havkar_messenger_push_dedupe_claim/);
  assert.match(notify, /peerPreviewEnabled/);
  assert.match(notify, /async function sendApns/);
  assert.match(notify, /api\.sandbox\.push\.apple\.com/);
});

test("notify module exports v1 helpers without inventing credentials", async () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.equal(typeof api._test.sendFcmHttpV1, "function");
  assert.equal(typeof api._test.sendApns, "function");
  assert.equal(typeof api._test.missingPushSecrets, "function");
  assert.equal(api._test.fcmHttpV1Configured(), false);
  assert.equal(api._test.apnsConfigured(), false);
  assert.equal(api._test.googleServicesJsonInRepo(), false);
  const missing = api._test.missingPushSecrets();
  assert.ok(Array.isArray(missing));
  assert.ok(missing.some((row) => /FCM_SERVICE_ACCOUNT/i.test(row.name)));
  assert.ok(missing.some((row) => /APNS/i.test(row.name)));
  for (const row of missing) {
    assert.ok(row.where && row.where.length > 10);
    assert.doesNotMatch(row.where, /BEGIN PRIVATE KEY|AIza|sk_live/);
  }
  const apnsSkip = await api._test.sendApns("deadbeef", { title: "t", body: "b" });
  assert.equal(apnsSkip.skipped, true);
  assert.match(String(apnsSkip.reason), /apns_not_configured/);
});

test("owner ops diagnostics wired without private bodies", () => {
  assert.match(screens, /refreshOwnerOpsDiagnostics/);
  assert.match(screens, /hmOwnerOpsDiag/);
  assert.match(screens, /no private message bodies shown/);
  assert.match(screens, /preview_enabled:\s*s\.preview !== false/);
  assert.match(chat, /id="hmOwnerOpsDiag"/);
  assert.match(chat, /RECIPIENT preference \(messenger_notify_prefs\.preview_enabled\)/);
  assert.match(chat, /hide_body:\s*false/);
});

test("Android FCM client stays flagged off until google-services.json exists", () => {
  assert.match(androidGradle, /HAVKAR_FCM_CLIENT_ENABLED/);
  assert.match(androidGradle, /googleServicesFile\.exists\(\)/);
  /* Service is always declared; fcmDisabled stub resolves the class without Firebase deps. */
  assert.match(
    androidManifest,
    /<action\s+android:name="com\.google\.firebase\.MESSAGING_EVENT"/
  );
  assert.equal(fs.existsSync(path.join(root, "android/app/google-services.json")), false);
  assert.ok(
    fs.existsSync(path.join(root, "android/app/src/fcmDisabled/java/online/havkar/app/HavkarFcmRegistrar.kt"))
  );
  assert.ok(
    fs.existsSync(
      path.join(
        root,
        "android/app/src/fcmDisabled/java/online/havkar/app/HavkarFirebaseMessagingService.kt"
      )
    )
  );
  assert.ok(
    fs.existsSync(path.join(root, "android/app/google-services.json.example"))
  );
});

test("controlled load assumptions stay free of paid services", () => {
  // Static guard: this suite must not call Metered auto-recharge or Stripe.
  assert.doesNotMatch(notify, /auto.?recharge|metered\.ca\/billing/i);
  assert.doesNotMatch(migration, /stripe|paid_service_enable/i);
});
