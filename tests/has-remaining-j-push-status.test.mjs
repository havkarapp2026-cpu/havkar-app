/**
 * Workstream J item 11 — native push status + Firebase wiring scaffolding.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("APNs send path exists but stays skipped without secrets", async () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.equal(api._test.apnsConfigured(), false);
  assert.equal(api._test.googleServicesJsonInRepo(), false);
  const r = await api._test.sendApns("0123456789abcdef", {
    title: "t",
    body: "b",
    kind: "message"
  });
  assert.equal(r.ok, false);
  assert.equal(r.skipped, true);
  assert.match(String(r.reason), /apns_not_configured/);
});

test("register accepts apns_token alias in source", () => {
  const src = read("lib/havkar-chat-notify-api.cjs");
  assert.match(src, /apns_token/);
  assert.match(src, /apns:" \+ fcmToken|apns:" \+/);
  assert.match(src, /platform === "ios"/);
  assert.match(src, /unregister_all/);
  assert.match(src, /fcm_dry_run/);
  assert.match(src, /validate_only/);
  assert.match(src, /missed_call/);
  assert.match(src, /preferNativeOverWeb/);
  assert.match(src, /collapse_key/);
});

test("Android / iOS flagged-off native stubs present", () => {
  assert.equal(fs.existsSync(path.join(root, "android/app/google-services.json")), false);
  assert.ok(fs.existsSync(path.join(root, "android/app/google-services.json.example")));
  assert.ok(
    fs.existsSync(
      path.join(root, "android/app/src/fcmDisabled/java/online/havkar/app/HavkarFcmRegistrar.kt")
    )
  );
  assert.ok(
    fs.existsSync(
      path.join(root, "android/app/src/fcmEnabled/java/online/havkar/app/HavkarFirebaseMessagingService.kt")
    )
  );
  assert.ok(
    fs.existsSync(
      path.join(root, "android/app/src/fcmDisabled/java/online/havkar/app/HavkarFirebaseMessagingService.kt")
    )
  );
  assert.ok(
    fs.existsSync(path.join(root, "ios/HAVKAR/GoogleService-Info.plist.example"))
  );
  assert.equal(
    fs.existsSync(path.join(root, "ios/HAVKAR/GoogleService-Info.plist")),
    false
  );
  const iosStub = read("ios/HAVKAR/HavkarPushRegistration.swift");
  assert.match(iosStub, /static var apnsClientEnabled/);
  assert.match(iosStub, /GoogleService-Info/);
  assert.match(iosStub, /callKitPushKitReady = true/);
  assert.match(iosStub, /FirebaseMessaging|Messaging\.messaging/);
  assert.match(iosStub, /HavkarPushKitRegistrar/);
  const plist = read("ios/HAVKAR/Info.plist");
  assert.match(plist, /<string>location<\/string>/);
  assert.match(plist, /<string>remote-notification<\/string>/);
  assert.match(plist, /<string>voip<\/string>/);
  const entitlements = read("ios/HAVKAR/HAVKAR.entitlements");
  assert.match(entitlements, /aps-environment/);
  assert.match(entitlements, /<string>production<\/string>/);
});

test("CI injects Firebase configs from named secrets without committing them", () => {
  const androidWf = read(".github/workflows/android-release-aab.yml");
  const iosWf = read(".github/workflows/ios-release.yml");
  assert.match(androidWf, /HAVKAR_GOOGLE_SERVICES_JSON_BASE64/);
  assert.match(androidWf, /google-services\.json/);
  assert.match(androidWf, /actions\/setup-java@v5/);
  assert.match(iosWf, /HAVKAR_GOOGLE_SERVICE_INFO_PLIST_BASE64/);
  assert.match(iosWf, /GoogleService-Info\.plist/);
  const gitignore = read(".gitignore");
  assert.match(gitignore, /google-services\.json/);
  assert.match(gitignore, /GoogleService-Info\.plist/);
});

test("preferNativeOverWeb and APNs token heuristics", () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.equal(api._test.looksLikeApnsDeviceToken("a".repeat(64)), true);
  assert.equal(api._test.looksLikeApnsDeviceToken("fcm:not-hex-token-value"), false);
  assert.equal(api._test.fcmDataOnlyKind("call_clear"), true);
  assert.equal(api._test.fcmDataOnlyKind("message"), false);
  const mixed = api._test.preferNativeOverWeb([
    { platform: "web", endpoint: "https://example/push", p256dh: "x", auth_secret: "y" },
    { platform: "android", fcm_token: "tok", endpoint: "fcm:tok" }
  ]);
  assert.equal(mixed.skipped_web, 1);
  assert.equal(mixed.tokens.length, 1);
  assert.equal(mixed.tokens[0].platform, "android");
  assert.match(api._test.fcmCollapseKey({ kind: "call", call_id: "abc", tag: "" }), /havkar-call-abc/);
});

test("production status endpoint reports live FCM HTTP v1 after Owner secret", async () => {
  const res = await fetch("https://havkar.online/api/chat-notify?action=status");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.web_push_configured, true);
  assert.equal(body.fcm_http_v1_configured, true);
  assert.equal(body.fcm_configured, true);
  assert.equal(body.fcm_project_id_present, true);
  assert.equal(typeof body.apns_configured, "boolean");
  assert.equal(typeof body.callkit_pushkit_ready, "boolean");
  assert.equal(body.google_services_json_in_repo, false);
  assert.ok(Array.isArray(body.missing_secrets));
  /* Public status must not embed APNs key/team id fields or .p8 material. */
  assert.equal(body.apns_key_id, undefined);
  assert.equal(body.apns_team_id, undefined);
  assert.equal(body.kid, undefined);
  assert.doesNotMatch(JSON.stringify(body), /BEGIN PRIVATE KEY/);
  assert.ok(!body.missing_secrets.some((row) => /FCM_SERVICE_ACCOUNT/i.test(row.name)));
  // Public VAPID may be present; never assert private material.
  assert.ok(body.vapid_public_key && String(body.vapid_public_key).length > 20);
});
