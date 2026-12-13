import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const {
  mintMeteredCredentials,
  probeMeteredSecretAuth,
  clearEphemeralIceCache
} = require("../lib/messenger-turn-ephemeral.cjs");

test("equality alone does not reject when Metered auth succeeds", async () => {
  clearEphemeralIceCache();
  const originalFetch = globalThis.fetch;
  let minted = 0;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("/api/v1/turn/current_usage")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ usageInGB: 0.01, quotaInGB: 0.5, overageInGB: 0 })
      };
    }
    if (u.includes("/api/v1/turn/credential?") && init.method === "POST") {
      minted += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          username: "u",
          password: "p",
          expiryInSeconds: 900,
          label: "unit",
          apiKey: "k"
        })
      };
    }
    if (u.includes("/api/v1/turn/credentials?apiKey=")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { urls: "stun:stun.l.google.com:19302" },
          {
            urls: "turn:demo.metered.live:80",
            username: "u",
            credential: "p"
          }
        ]
      };
    }
    throw new Error("unexpected " + u);
  };
  try {
    const env = {
      HAVKAR_TURN_API_BASE: "https://demo.metered.live",
      HAVKAR_TURN_API_SECRET: "same-value",
      HAVKAR_TURN_CREDENTIAL: "same-value",
      HAVKAR_TURN_URL: "turn:demo.metered.live:80",
      HAVKAR_TURN_USERNAME: "static-user"
    };
    const auth = await probeMeteredSecretAuth(env);
    assert.equal(auth.auth_ok, true);
    const out = await mintMeteredCredentials(env, 900, { label: "unit-fp" });
    assert.equal(out.ok, true);
    assert.equal(minted, 1);
  } finally {
    globalThis.fetch = originalFetch;
    clearEphemeralIceCache();
  }
});

test("equality + Metered 401 still rejects as turn-password confusion", async () => {
  clearEphemeralIceCache();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("/api/v1/turn/current_usage")) {
      return { ok: false, status: 401, json: async () => ({}), text: async () => "" };
    }
    throw new Error("mint should not run");
  };
  try {
    const out = await mintMeteredCredentials(
      {
        HAVKAR_TURN_API_BASE: "https://demo.metered.live",
        HAVKAR_TURN_API_SECRET: "pw",
        HAVKAR_TURN_CREDENTIAL: "pw"
      },
      900
    );
    assert.equal(out.ok, false);
    assert.equal(out.error, "metered_secret_looks_like_turn_password");
  } finally {
    globalThis.fetch = originalFetch;
    clearEphemeralIceCache();
  }
});

test("client logs failed session_create into call history and shows call receipts", () => {
  const screens = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");
  const rich = fs.readFileSync(path.join(root, "havkar-messenger-rich.js"), "utf8");
  assert.match(screens, /status:\s*"failed"/);
  assert.match(screens, /postCallHistoryCard\(/);
  assert.match(screens, /hm-wa-20261213y/);
  assert.match(chat, /Receipt ticks under bubble for outbound messages AND call-history/);
  assert.match(chat, /if\(sent\)\{/);
  assert.doesNotMatch(chat, /if\(sent && !callHistory\)/);
  assert.match(rich, /havkar-call-card-status/);
  assert.match(rich, /html\[data-hm-theme=light\]/);
});
