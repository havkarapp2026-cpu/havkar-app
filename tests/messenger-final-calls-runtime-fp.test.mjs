import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const {
  turnConfigured,
  permanentTurnConfigured,
  getRuntimeTurnEnvFingerprint,
  iceServersFromEnv,
  createMessengerCallSession
} = (() => {
  const turn = require("../lib/messenger-turn-ephemeral.cjs");
  const adapter = require("../lib/messenger-calls-adapter.cjs");
  return {
    turnConfigured: turn.turnConfigured,
    permanentTurnConfigured: turn.permanentTurnConfigured,
    getRuntimeTurnEnvFingerprint: turn.getRuntimeTurnEnvFingerprint,
    iceServersFromEnv: adapter.iceServersFromEnv,
    createMessengerCallSession: adapter.createMessengerCallSession
  };
})();

test("tip marker is hm-wa-20261214d and retry media is not a second mic", () => {
  const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");
  const screens = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214d/);
  assert.match(screens, /BUILD_ID = "hm-wa-20261214d"/);
  assert.match(chat, /id="hmCallRetryMedia"[^>]*>\s*<i class="fas fa-arrow-rotate-right"/);
  assert.doesNotMatch(chat, /hmCallRetryMedia[^>]*>\s*<i class="fas fa-microphone-lines"/);
  assert.match(screens, /Keep a single mic control/);
});

test("metered-only env is turn_configured without static CREDENTIAL", () => {
  const env = {
    HAVKAR_TURN_API_SECRET: "secret-key-not-credential",
    HAVKAR_TURN_API_BASE: "https://demo.metered.live"
  };
  assert.equal(permanentTurnConfigured(env), false);
  assert.equal(turnConfigured(env), true);
  const ice = iceServersFromEnv(env);
  assert.equal(ice.turn_configured, true);
  assert.equal(ice.permanent_turn_configured, false);
  assert.equal(ice.ephemeral_mode, "metered_api");
});

test("runtime fingerprint never echoes secret values", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ usageInGB: 0.01 })
  });
  try {
    const secret = "super-secret-dashboard-key-value-xxxxxx";
    const fp = await getRuntimeTurnEnvFingerprint({
      HAVKAR_TURN_API_SECRET: secret,
      HAVKAR_TURN_API_BASE: "https://demo.metered.live",
      HAVKAR_TURN_CREDENTIAL: secret,
      VERCEL_ENV: "production"
    });
    const blob = JSON.stringify(fp);
    assert.equal(fp.api_secret_equals_credential, true);
    assert.equal(fp.metered_auth_probe.auth_ok, true);
    assert.equal(fp.api_secret.len, secret.length);
    assert.equal(fp.api_secret.prefix3, "sup");
    assert.ok(fp.api_secret.sha12);
    assert.doesNotMatch(blob, /super-secret-dashboard-key-value/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("API exposes owner-gated runtime fingerprint action", () => {
  const api = fs.readFileSync(path.join(root, "lib/havkar-messenger-calls-api.cjs"), "utf8");
  assert.match(api, /messenger_calls_runtime_turn_fingerprint/);
  assert.match(api, /owner_or_test_only|isOwnerIdentity/);
  assert.match(api, /getRuntimeTurnEnvFingerprint/);
});

test("call history hub uses compact status badge markup", () => {
  const screens = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "havkar-messenger-theme.css"), "utf8");
  assert.match(screens, /hm-call-row-status/);
  assert.match(screens, /hm-call-row-meta/);
  assert.match(css, /\.hm-call-row-status/);
  assert.match(css, /html\[data-hm-theme="light"\] \.hm-call-row strong/);
});
