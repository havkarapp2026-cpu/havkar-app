/**
 * Workstream J item 11 — native push status + flagged-off scaffolding.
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
  const iosStub = read("ios/HAVKAR/HavkarPushRegistration.swift");
  assert.match(iosStub, /apnsClientEnabled = false/);
  assert.match(iosStub, /callKitPushKitReady = false/);
  const plist = read("ios/HAVKAR/Info.plist");
  assert.match(plist, /<string>location<\/string>/);
  assert.doesNotMatch(plist, /<string>remote-notification<\/string>/);
  assert.doesNotMatch(plist, /<string>voip<\/string>/);
});

test("production status endpoint still reports FCM/APNs missing", async () => {
  const res = await fetch("https://havkar.online/api/chat-notify?action=status");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.web_push_configured, true);
  assert.equal(body.fcm_configured, false);
  assert.equal(body.fcm_http_v1_configured, false);
  assert.equal(body.apns_configured, false);
  assert.equal(body.callkit_pushkit_ready, false);
  assert.equal(body.google_services_json_in_repo, false);
  assert.ok(Array.isArray(body.missing_secrets));
  assert.ok(body.missing_secrets.some((row) => /FCM_SERVICE_ACCOUNT/i.test(row.name)));
  assert.ok(body.missing_secrets.some((row) => /APNS/i.test(row.name)));
});
