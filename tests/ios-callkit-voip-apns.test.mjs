/**
 * CallKit / PushKit / APNs VoIP — unit tests (no real device, no real APNs).
 * Mock APNs HTTP/2 path is labelled TEST ONLY.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import http2 from "http2";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const api = require("../lib/havkar-chat-notify-api.cjs");

const FAKE_VOIP_TOKEN = "a".repeat(64);

test("iOS shell wires CallKit + PushKit + voip background mode", () => {
  const push = read("ios/HAVKAR/HavkarPushRegistration.swift");
  const info = read("ios/HAVKAR/Info.plist");
  assert.match(push, /callKitPushKitReady = true/);
  assert.match(push, /HavkarPushKitRegistrar/);
  assert.ok(fs.existsSync(path.join(root, "ios/HAVKAR/HavkarCallKitManager.swift")));
  assert.ok(fs.existsSync(path.join(root, "ios/HAVKAR/HavkarPushKitRegistrar.swift")));
  assert.ok(fs.existsSync(path.join(root, "ios/HAVKAR/HavkarVoipPayload.swift")));
  assert.match(info, /<string>voip<\/string>/);
  assert.match(info, /<string>location<\/string>/);
  assert.match(info, /<string>remote-notification<\/string>/);
  assert.match(read("ios/HAVKAR/HavkarCallKitManager.swift"), /reportNewIncomingCall/);
  assert.match(read("ios/HAVKAR/HavkarPushKitRegistrar.swift"), /PKPushRegistry/);
  assert.match(read("ios/HAVKAR/HavkarWebView.swift"), /__HAVKAR_VOIP_TOKEN__/);
});

test("buildVoipApnsPayload validates call_id / exp / truncates caller", () => {
  const now = Math.floor(Date.now() / 1000);
  const bad = api._test.buildVoipApnsPayload({ conversation_id: "c" }, now);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "call_id_invalid");

  const badExp = api._test.buildVoipApnsPayload(
    {
      call_id: "call-1",
      conversation_id: "conv-1",
      exp: now + 9999
    },
    now
  );
  assert.equal(badExp.ok, false);
  assert.equal(badExp.reason, "exp_out_of_range");

  const longName = "ن".repeat(100);
  const ok = api._test.buildVoipApnsPayload(
    {
      call_id: "call-1",
      conversation_id: "conv-1",
      modality: "video",
      caller_name: longName,
      kind: "call",
      exp: now + 8
    },
    now
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.body.caller_name.length, 64);
  assert.equal(ok.body.modality, "video");
  assert.equal(ok.topicSuffix, ".voip");
  assert.equal(ok.expiration, String(now + 8));
});

test("isVoipTokenRow detects voip: endpoint and user_agent", () => {
  assert.equal(
    api._test.isVoipTokenRow({ endpoint: "voip:" + FAKE_VOIP_TOKEN, fcm_token: FAKE_VOIP_TOKEN }),
    true
  );
  assert.equal(
    api._test.isVoipTokenRow({
      endpoint: "apns:" + FAKE_VOIP_TOKEN,
      user_agent: "HAVKAR-iOS-VoIP Safari"
    }),
    true
  );
  assert.equal(
    api._test.isVoipTokenRow({ endpoint: "apns:x", fcm_token: "fcm-not-hex" }),
    false
  );
});

test("TEST ONLY mock APNs HTTP/2 accepts VoIP headers", async () => {
  // Labelled mock — not Apple production. Exercises sendApnsVoip wiring.
  const server = http2.createServer();
  const seen = { headers: null, body: "" };
  await new Promise(function (resolve) {
    server.on("stream", function (stream, headers) {
      seen.headers = headers;
      stream.setEncoding("utf8");
      stream.on("data", function (c) {
        seen.body += c;
      });
      stream.on("end", function () {
        stream.respond({ ":status": 200 });
        stream.end();
      });
    });
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;

  const prev = {
    KEY: process.env.HAVKAR_APNS_KEY_P8,
    KID: process.env.HAVKAR_APNS_KEY_ID,
    TEAM: process.env.HAVKAR_APNS_TEAM_ID,
    BUNDLE: process.env.HAVKAR_APNS_BUNDLE_ID,
    HOST: process.env.HAVKAR_APNS_HOST,
    PROD: process.env.HAVKAR_APNS_PRODUCTION
  };
  // Minimal EC private key PEM for JWT signing in tests only (not a real Apple key).
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  process.env.HAVKAR_APNS_KEY_P8 = privateKey.export({ type: "pkcs8", format: "pem" });
  process.env.HAVKAR_APNS_KEY_ID = "TESTKEY1";
  process.env.HAVKAR_APNS_TEAM_ID = "TESTTEAM";
  process.env.HAVKAR_APNS_BUNDLE_ID = "online.havkar.app";
  process.env.HAVKAR_APNS_HOST = "127.0.0.1:" + port;

  try {
    assert.equal(api._test.apnsConfigured(), true);
    const now = Math.floor(Date.now() / 1000);
    const result = await api._test.sendApnsVoip(
      FAKE_VOIP_TOKEN,
      {
        call_id: "call-mock-1",
        conversation_id: "conv-mock-1",
        modality: "audio",
        caller_name: "Bob",
        kind: "call",
        exp: now + 8
      },
      {
        http2Connect: function () {
          return http2.connect("http://127.0.0.1:" + port);
        }
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.push_type, "voip");
    assert.equal(result.topic, "online.havkar.app.voip");
    assert.equal(seen.headers["apns-push-type"], "voip");
    assert.equal(seen.headers["apns-topic"], "online.havkar.app.voip");
    assert.equal(seen.headers["apns-priority"], "10");
    assert.ok(seen.headers["apns-expiration"]);
    const parsed = JSON.parse(seen.body);
    assert.equal(parsed.call_id, "call-mock-1");
    assert.equal(parsed.caller_name, "Bob");
    assert.ok(!parsed.body, "VoIP payload must not carry chat message body");
  } finally {
    server.close();
    for (const [k, v] of Object.entries({
      HAVKAR_APNS_KEY_P8: prev.KEY,
      HAVKAR_APNS_KEY_ID: prev.KID,
      HAVKAR_APNS_TEAM_ID: prev.TEAM,
      HAVKAR_APNS_BUNDLE_ID: prev.BUNDLE,
      HAVKAR_APNS_HOST: prev.HOST,
      HAVKAR_APNS_PRODUCTION: prev.PROD
    })) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("chat.html registers voip token separately from FCM", () => {
  const chat = read("chat.html");
  assert.match(chat, /registerNativeVoipTokenIfPresent/);
  assert.match(chat, /havkar_voip_token/);
  assert.match(chat, /token_kind:\s*[\"']voip[\"']/);
  assert.match(chat, /havkar_native_call_answered/);
});

test("workflow TestFlight upload requires explicit confirm input", () => {
  const wf = read(".github/workflows/ios-release.yml");
  assert.match(wf, /confirm_testflight_upload/);
  assert.match(wf, /UIBackgroundModes|voip/);
});

test("APNs dummy probe uses fixed token and never accepts client tokens", () => {
  const src = read("lib/havkar-chat-notify-api.cjs");
  assert.match(src, /probeName === \"apns\"|probeName === 'apns'/);
  assert.match(src, /APNS_PROBE_DUMMY_TOKEN/);
  assert.match(src, /apns_probe_rate_limited/);
  assert.match(src, /runApnsDummyTokenProbe/);
  assert.equal(api._test.APNS_PROBE_DUMMY_TOKEN.length, 64);
  assert.match(api._test.APNS_PROBE_DUMMY_TOKEN, /^[0-9a-f]+$/);
});

test("status probes apns/fcm require Primary Owner session", () => {
  const src = read("lib/havkar-chat-notify-api.cjs");
  assert.match(src, /wantFcmProbe \|\| wantApnsProbe/);
  assert.match(src, /missing_bearer_token/);
  assert.match(src, /PRIMARY_OWNER_USER_ID/);
  assert.match(src, /error: \"not_found\"/);
  /* Anonymous rate-limit bypass must stay removed. */
  assert.doesNotMatch(src, /!probeAuth && nowMs - apnsProbeGate/);
  assert.doesNotMatch(src, /OR rate-limited anonymous/);
  /* Probe JSON must not echo APNs key id / team id env values. */
  const probeFn = src.slice(
    src.indexOf("function summarizeApnsProbeResult"),
    src.indexOf("async function runApnsDummyTokenProbe")
  );
  assert.doesNotMatch(probeFn, /HAVKAR_APNS_KEY_ID|HAVKAR_APNS_TEAM_ID/);
});

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      if (payload != null && this.body == null) {
        try {
          this.body = JSON.parse(payload);
        } catch (_e) {
          this.body = payload;
        }
      }
      return this;
    }
  };
}

test("unauthenticated ?probe=apns returns 401 without config body", async () => {
  const res = mockRes();
  await api.handler(
    { method: "GET", query: { action: "status", probe: "apns" }, headers: {} },
    res
  );
  assert.equal(res.statusCode, 401);
  assert.equal(res.body && res.body.error, "missing_bearer_token");
  assert.equal(res.body && res.body.apns_probe, undefined);
  assert.equal(res.body && res.body.apns_configured, undefined);
  assert.equal(res.body && res.body.missing_secrets, undefined);
});

test("unauthenticated ?probe=fcm returns 401 without config body", async () => {
  const res = mockRes();
  await api.handler(
    { method: "GET", query: { action: "status", probe: "fcm" }, headers: {} },
    res
  );
  assert.equal(res.statusCode, 401);
  assert.equal(res.body && res.body.error, "missing_bearer_token");
  assert.equal(res.body && res.body.fcm_oauth_ok, undefined);
  assert.equal(res.body && res.body.fcm_validate_only, undefined);
});

test("status without probe still works unauthenticated", async () => {
  const res = mockRes();
  await api.handler(
    { method: "GET", query: { action: "status" }, headers: {} },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body && res.body.ok, true);
  assert.equal(res.body && res.body.configured, true);
  assert.equal(res.body && res.body.apns_probe, null);
});
