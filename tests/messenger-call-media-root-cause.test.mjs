import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const {
  createMessengerCallSession,
  messengerCallsReadiness
} = require("../lib/messenger-calls-adapter.cjs");
const {
  resolveSlotLabel,
  PROD_SLOT_LABEL,
  clearEphemeralIceCache
} = require("../lib/messenger-turn-ephemeral.cjs");

test("session_create does not hardcode preview-slot label", () => {
  const src = fs.readFileSync(path.join(root, "lib/messenger-calls-adapter.cjs"), "utf8");
  assert.doesNotMatch(
    src,
    /issueEphemeralIceServers\([\s\S]{0,120}label:\s*"havkar-preview-slot"/
  );
  assert.match(src, /stun_fallback_suppressed/);
});

test("production slot label resolves to prod pool", () => {
  assert.equal(resolveSlotLabel({ VERCEL_ENV: "production" }, {}), PROD_SLOT_LABEL);
});

test("TURN configured + mint failure does not STUN-fallback", async () => {
  clearEphemeralIceCache();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    return {
      ok: false,
      status: 500,
      text: async () => "{}",
      json: async () => ({ message: "fail" })
    };
  };
  try {
    const env = {
      HAVKAR_MESSENGER_CALLS_ENABLED: "true",
      HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED: "true",
      HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY: "true",
      HAVKAR_TURN_URL: "turn:example.metered.live:80",
      HAVKAR_TURN_USERNAME: "u",
      HAVKAR_TURN_CREDENTIAL: "c",
      HAVKAR_TURN_API_SECRET: "x".repeat(40),
      HAVKAR_TURN_API_BASE: "https://example.metered.live",
      VERCEL_ENV: "production"
    };
    assert.equal(messengerCallsReadiness(env).ice.turn_configured, true);
    const created = await createMessengerCallSession(
      {
        caller_id: "11111111-1111-4111-8111-111111111111",
        callee_id: "22222222-2222-4222-8222-222222222222",
        conversation_id: "33333333-3333-4333-8333-333333333333",
        membership_ids: [
          "11111111-1111-4111-8111-111111111111",
          "22222222-2222-4222-8222-222222222222"
        ],
        blocked_peer_ids: [],
        is_group: false,
        modality: "voice"
      },
      env
    );
    assert.equal(created.ok, false);
    assert.equal(created.stun_fallback_suppressed, true);
    assert.notEqual(created.session && created.session.ice_mode, "stun_only_free");
  } finally {
    globalThis.fetch = originalFetch;
    clearEphemeralIceCache();
  }
});

test("client guards relay without TURN + tip g", () => {
  const calls = fs.readFileSync(path.join(root, "havkar-messenger-calls.js"), "utf8");
  const screens = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");
  assert.match(calls, /sessionHasTurnUrls/);
  assert.match(calls, /relay_blocked_no_turn/);
  assert.match(screens, /preferRelay:\s*hasTurn/);
  assert.match(screens, /hm-wa-20261213i/);
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,40}hm-wa-20261213i/);
  assert.match(chat, /havkar-messenger-calls\.js\?v=hm-wa-20261213i/);
  assert.match(chat, /havkar-messenger-screens\.js\?v=hm-wa-20261213i/);
});
