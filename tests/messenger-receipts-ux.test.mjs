/**
 * Owner comprehensive receipts / bubble / call-row UX — tip hm-wa-20261207k
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("marker tip k + auth bridge aligned", () => {
  const chat = read("chat.html");
  const bridge = read("havkar-messenger-auth-bridge.js");
  const entry = read("messenger-owner-entry.html");
  const sw = read("sw.js");
  assert.match(chat, /hm-wa-20261207k/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261207k"/);
  assert.match(entry, /hm-wa-20261207k/);
  assert.match(sw, /havkar-sw-20261207k/);
  assert.doesNotMatch(chat, /hm-wa-20261207j/);
});

test("receipts: green ring replaces ticks; under-bubble slot; inbound hidden", () => {
  const chat = read("chat.html");
  assert.match(chat, /hm-receipt-slot/);
  assert.match(chat, /message-row\.received \.hm-receipt-slot/);
  assert.match(chat, /display:none/);
  assert.match(chat, /hm-read-ring/);
  assert.match(chat, /textContent = "✓✓"/);
  assert.match(chat, /textContent = "✓"/);
  assert.match(chat, /if\(message\.read_at\)/);
  assert.doesNotMatch(
    chat.slice(chat.indexOf("function messageReceiptState"), chat.indexOf("function applyMessageChecks")),
    /is_read === true/
  );
  assert.match(chat, /document\.visibilityState !== "visible"/);
  assert.match(chat, /isCallHistoryPayload/);
  assert.match(chat, /data-call-history/);
});

test("no permanent under-bubble action row — menu only", () => {
  const chat = read("chat.html");
  assert.match(chat, /#hmMsgMenu/);
  assert.match(chat, /openHmMessageMenu/);
  assert.match(chat, /\.hm-msg-actions\{display:none!important\}/);
  assert.match(chat, /messageAllowsEdit/);
  assert.match(chat, /\[havkar-call\]/);
});

test("compact bubbles + call rows without emoji letter-cards", () => {
  const chat = read("chat.html");
  const rich = read("havkar-messenger-rich.js");
  assert.match(chat, /width:fit-content/);
  assert.match(rich, /havkar-call-row/);
  assert.match(rich, /statusFa/);
  assert.match(rich, /جزئیات/);
  assert.doesNotMatch(rich, /📹|📞/);
});

test("per-recipient receipts migration present", () => {
  const sql = read("supabase/migrations/20261207_messenger_per_recipient_receipts.sql");
  assert.match(sql, /message_receipts/);
  assert.match(sql, /havkar_conversation_recipient_ids/);
  assert.match(sql, /scope', 'per_recipient'/);
  assert.match(sql, /ON CONFLICT \(message_id, recipient_id\)/);
});

test("rich encodeCall + parseCall still honest on duration", () => {
  const richSrc = read("havkar-messenger-rich.js");
  const sandbox = {
    console,
    document: {
      getElementById: () => null,
      createElement: () => ({
        style: {},
        setAttribute() {},
        appendChild() {},
        addEventListener() {},
        textContent: ""
      }),
      head: { appendChild() {} }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(richSrc, sandbox);
  const api = sandbox.HAVKAR_MESSENGER_RICH;
  const enc = api.encodeCall({
    call_id: "11111111-1111-4111-8111-111111111111",
    modality: "voice",
    direction: "out",
    status: "missed",
    duration_sec: 40,
    media_live: false
  });
  const parsed = api.parseCall(enc);
  assert.equal(parsed.duration_sec, 0);
  assert.equal(parsed.status, "missed");
  const card = api.buildCallCard(parsed);
  assert.ok(card);
  assert.match(String(card.className || ""), /havkar-call-row|compact/);
});
