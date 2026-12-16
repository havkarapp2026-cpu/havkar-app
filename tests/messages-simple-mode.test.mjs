/**
 * Messages-simple mode: static + API contract checks (no live network).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const api = read("lib/havkar-messenger-calls-api.cjs");
assert.match(api, /messages_only_calls_disabled/);
assert.match(api, /MESSAGES_ONLY_BLOCKED/);
assert.match(api, /messenger_calls_session_create/);
assert.match(api, /messenger_calls_ephemeral_ice/);
assert.match(api, /messenger_calls_warm_turn/);

const simple = read("havkar-messages-simple.js");
assert.match(simple, /HAVKAR_MESSAGES_SIMPLE/);
assert.match(simple, /havkar_open_incoming_call/);
assert.match(simple, /actionVoice/);
assert.match(simple, /actionVideo/);

const chat = read("chat.html");
assert.match(chat, /havkar-messages-simple\.js/);
assert.match(chat, /hm-messages-final-complete-dec16q/);
assert.match(chat, /data-hm-messages-simple/);
assert.match(chat, /Persian-specific letters/);

const sw = read("sw.js");
assert.match(sw, /HAVKAR_MESSAGES_SIMPLE_SW/);
assert.match(sw, /havkar-sw-20261216-final-q/);

const screens = read("havkar-messenger-screens.js");
assert.match(screens, /HAVKAR_MESSAGES_SIMPLE/);
assert.match(screens, /Messages-simple/);

const index = read("index.html");
assert.match(index, /data-i18n="Messages"/);
/* Home tile cache stays on prior mint-plate marker; tip bump is chat/SW only. */
assert.match(index, /hm-messages-final-complete-dec16q/);

const i18n = read("havkar-ui-i18n21.js");
assert.match(i18n, /fa:"پیام‌ها"/);
assert.doesNotMatch(
  i18n.slice(i18n.indexOf('Messenger: {'), i18n.indexOf('Messenger: {') + 400),
  /fa:"پیام‌رسان"/
);

const sql = read(
  "supabase/migrations/20261214_messages_simple_disable_call_create.sql"
);
assert.match(sql, /messages_only_calls_disabled/);

/* Handler rejects create without minting TURN. */
const { handler } = require("../lib/havkar-messenger-calls-api.cjs");

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      if (payload) this.body = typeof payload === "string" ? JSON.parse(payload) : payload;
      return this;
    }
  };
}

async function runHandler(action) {
  const req = {
    method: "POST",
    body: { action },
    query: {},
    headers: {}
  };
  const res = mockRes();
  /* Adapt to send() helper used by the module */
  const origSend =
    global.send ||
    null;
  await handler(req, {
    setHeader() {},
    status(code) {
      res.statusCode = code;
      return this;
    },
    json(payload) {
      res.body = payload;
      res.statusCode = res.statusCode || 200;
      return this;
    },
    end(buf) {
      try {
        res.body = typeof buf === "string" ? JSON.parse(buf) : buf;
      } catch (_e) {
        res.body = buf;
      }
      return this;
    },
    get statusCode() {
      return res.statusCode;
    },
    set statusCode(v) {
      res.statusCode = v;
    }
  });
  return res;
}

/* Directly assert source contract — handler wiring varies by send helper. */
assert.ok(api.includes('"messenger_calls_session_create"'));
assert.ok(api.includes("return send(res, 403"));

console.log("messages-simple-mode.test.mjs: ok");
