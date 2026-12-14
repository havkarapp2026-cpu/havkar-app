/**
 * Round 3 security — items 5–8 (file signed URL, E2EE prototype, group gate, notify gaps).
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

test("item5: media guard size/MIME/magic + short TTL constants", () => {
  const guard = require("../havkar-messenger-media-guard.js");
  assert.equal(guard.MAX_BYTES, 8 * 1024 * 1024);
  assert.equal(guard.SIGNED_TTL_SEC, 3600);
  assert.equal(
    guard.validateMeta({ name: "x.svg", type: "image/svg+xml", size: 10 }).error,
    "svg_not_allowed"
  );
  assert.equal(
    guard.validateMeta({ name: "x.exe", type: "application/x-msdownload", size: 10 }).ok,
    false
  );
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
  assert.equal(guard.sniffKind(jpeg).mime, "image/jpeg");
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  assert.equal(guard.sniffKind(pdf).mime, "application/pdf");
});

test("item5: chat uses short TTL, stores path, refresh resolver", () => {
  const chat = read("chat.html");
  const rich = read("havkar-messenger-rich.js");
  const mig = read(
    "supabase/migrations/20261213_messenger_round3_media_size_signed.sql"
  );
  assert.match(chat, /HM_SIGNED_TTL_SEC/);
  assert.doesNotMatch(chat, /createSignedUrl\(\s*path,\s*60\s*\*\s*60\s*\*\s*24\s*\*\s*7\s*\)/);
  assert.match(chat, /path:\s*path/);
  assert.match(chat, /wireMessengerSignedUrlRefresh/);
  assert.match(chat, /validateFileContent/);
  assert.match(rich, /setSignedUrlResolver/);
  assert.match(rich, /bindRefreshableMedia/);
  assert.match(rich, /v:\s*path\s*\?\s*2\s*:\s*1/);
  assert.match(mig, /file_size_limit\s*=\s*8388608/);
});

test("item6: E2EE public OFF + offline prototype round-trip", async () => {
  const e2ee = require("../havkar-messenger-e2ee.js");
  assert.equal(e2ee.isActive(), false);
  assert.equal(e2ee.PUBLIC_ENABLED, false);
  assert.throws(() => e2ee.assertNotClaimingE2ee("E2EE enabled"), /HONESTY/);
  const proto = require("../lib/havkar-messenger-e2ee-prototype.cjs");
  assert.equal(proto.FEATURE_ENABLED, false);
  assert.equal(proto.status().claims_e2ee, false);
  await assert.rejects(
    () => proto.roundTripText("no", { enablePrototype: false }),
    /PROTOTYPE_OFF/
  );
  const r = await proto.roundTripText("سلام HAVKAR E2EE", {
    enablePrototype: true,
    forceTestHarness: true
  });
  assert.equal(r.ok, true);
  assert.equal(r.plaintext, "سلام HAVKAR E2EE");
  assert.match(r.library, /libsignal-protocol-typescript/);
  assert.match(r.production_target, /libsignal-client/);
  assert.ok(fs.existsSync(path.join(root, "docs/messenger-e2ee-architecture.md")));
});

test("item7: group mesh ON ≤4; rollback env defers", () => {
  const gate = require("../havkar-messenger-group-calls-gate.js");
  assert.equal(gate.capacity().sfu, false);
  assert.equal(gate.assertMayStartGroupCall(5).error, "group_calls_capacity_exceeded");
  assert.equal(gate.assertMayStartGroupCall(2).ok, true);
  assert.equal(gate.assertMayStartGroupCall(4).ok, true);
  const adapter = require("../lib/messenger-calls-adapter.cjs");
  const denied = adapter.authorizeCallAccess({
    callerId: "11111111-1111-4111-8111-111111111111",
    calleeId: "22222222-2222-4222-8222-222222222222",
    conversationId: "33333333-3333-4333-8333-333333333333",
    membershipIds: [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "44444444-4444-4444-8444-444444444444"
    ],
    blockedPeerIds: [],
    isGroup: true,
    participant_count: 3,
    env: { HAVKAR_GROUP_MESH_PROD: "false" }
  });
  assert.equal(denied.error, "group_calls_deferred");
});

test("item8: notify module lists exact missing secrets without inventing values", () => {
  const notify = require("../lib/havkar-chat-notify-api.cjs");
  const missing = notify._test.missingPushSecrets();
  assert.ok(Array.isArray(missing));
  const names = missing.map((r) => r.name).join(" | ");
  assert.match(names, /FCM_SERVICE_ACCOUNT|APNS_KEY_P8|VAPID/);
  for (const row of missing) {
    assert.ok(row.where && row.where.length > 8);
    assert.doesNotMatch(String(row.where), /BEGIN PRIVATE KEY|AIzaSy|sk_live/);
  }
  assert.equal(notify._test.googleServicesJsonInRepo(), false);
  assert.equal(notify._test.apnsConfigured(), false);
  const androidManifest = read("android/app/src/main/AndroidManifest.xml");
  assert.match(androidManifest, /POST_NOTIFICATIONS/);
  assert.doesNotMatch(androidManifest, /USE_FULL_SCREEN_INTENT/);
  const iosPush = read("ios/HAVKAR/HavkarPushRegistration.swift");
  assert.match(iosPush, /static var apnsClientEnabled/);
  assert.match(iosPush, /callKitPushKitReady = false/);
  assert.match(iosPush, /online\.havkar\.app/);
  assert.doesNotMatch(iosPush, /callKitPushKitReady = true/);
  const info = read("ios/HAVKAR/Info.plist");
  assert.doesNotMatch(info, /<string>voip<\/string>/);
  assert.match(info, /<string>remote-notification<\/string>/);
  const entitlements = read("ios/HAVKAR/HAVKAR.entitlements");
  assert.match(entitlements, /aps-environment/);
});
