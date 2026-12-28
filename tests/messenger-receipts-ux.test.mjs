/**
 * Owner comprehensive receipts / bubble / call-row UX — tip hm-wa-20261213r
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { chatFunction } from "./helpers/chat-function.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("marker tip m + auth bridge aligned", () => {
  const chat = read("chat.html");
  const bridge = read("havkar-messenger-auth-bridge.js");
  const entry = read("messenger-owner-entry.html");
  const sw = read("sw.js");
  assert.match(chat, /hm-wa-20261214-msgfix2d/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261213x"/);
  assert.match(entry, /hm-wa-20261213x/);
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
  assert.doesNotMatch(chat, /hm-wa-20261207j/);
  assert.doesNotMatch(chat, /hm-wa-20261207k/);
});

test("receipts: green ring replaces ticks; under-bubble slot; inbound hidden", () => {
  const chat = read("chat.html");
  assert.match(chat, /hm-receipt-slot/);
  assert.match(chat, /message-row\.received \.hm-receipt-slot/);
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
});

test("no permanent under-bubble action row — menu only", () => {
  const chat = read("chat.html");
  assert.match(chat, /#hmMsgMenu/);
  assert.match(chat, /openHmMessageMenu/);
  assert.match(chat, /\.hm-msg-actions\{display:none!important\}/);
  assert.match(chat, /messageAllowsEdit/);
});

test("compact bubbles + call rows without emoji letter-cards", () => {
  const chat = read("chat.html");
  const rich = read("havkar-messenger-rich.js");
  assert.match(chat, /width:fit-content/);
  assert.match(rich, /havkar-call-row/);
  assert.doesNotMatch(rich, /📹|📞/);
});

test("per-recipient receipts migrations present + trigger compat", () => {
  const sql = read("supabase/migrations/20261207_messenger_per_recipient_receipts.sql");
  const compat = read("supabase/migrations/20261207_messenger_receipts_read_trigger_compat.sql");
  assert.match(sql, /message_receipts/);
  assert.match(sql, /havkar_conversation_recipient_ids/);
  assert.match(compat, /read_updated/);
  assert.match(compat, /mr\.read_at IS NULL/);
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
});

function receiptSandbox({ rows = [], error = null } = {}) {
  const chat = read("chat.html").replace(/\r\n/g, "\n");
  const painted = [];
  const queries = [];
  const checks = { dataset: {} };
  const wrap = { querySelector: () => checks };
  const bubble = { closest: (sel) => (sel === ".message-wrap" ? wrap : null), querySelector: () => null };
  const query = {
    select: () => query,
    eq: (column, value) => {
      queries.push([column, value]);
      return query;
    },
    order: () => query,
    limit: async () => ({ data: rows, error })
  };
  const timers = [];
  const sandbox = {
    console: { warn() {} },
    MESSAGE_PAGE_SIZE: 80,
    state: { currentUser: { id: "me" }, currentConversationId: "c1", messagesById: {} },
    supabaseClient: { from: () => query },
    withTimeout: (p) => p,
    cssEscape: String,
    document: { querySelector: () => bubble },
    applyMessageChecks: (_el, message) => painted.push(sandbox.messageReceiptState(message)),
    window: {
      setTimeout: (fn, delay) => timers.push({ fn, delay, live: true }),
      clearTimeout: (id) => {
        timers[id - 1].live = false;
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    "let receiptRefreshTimers = [];\n" +
      [
        "messageReceiptState",
        "keepKnownReceipt",
        "updateRenderedMessage",
        "refreshRecentReceipts",
        "scheduleReceiptRefresh"
      ]
        .map((name) => chatFunction(chat, name))
        .join("\n"),
    sandbox
  );
  return { sandbox, painted, queries, timers };
}

const row = (extra) => ({ id: "m1", conversation_id: "c1", sender_id: "me", ...extra });

test("receipt status never goes backwards when a stale copy arrives late", () => {
  const { sandbox, painted } = receiptSandbox();
  sandbox.updateRenderedMessage(row({ delivered_at: null, read_at: null }));
  sandbox.updateRenderedMessage(row({ delivered_at: "t1", read_at: null }));
  sandbox.updateRenderedMessage(row({ delivered_at: "t1", read_at: "t2" }));
  sandbox.updateRenderedMessage(row({ delivered_at: "t1", read_at: null }));
  sandbox.updateRenderedMessage(row({ delivered_at: null, read_at: null }));
  assert.deepEqual(painted, ["sent", "delivered", "read", "read", "read"]);
  assert.equal(sandbox.state.messagesById.m1.read_at, "t2");
  assert.equal(sandbox.state.messagesById.m1.delivered_at, "t1");
});

test("every place that stores or paints a message keeps the known receipt", () => {
  const chat = read("chat.html");
  assert.doesNotMatch(chat, /messagesById\[String\(message\.id\)\] = message;/);
  assert.match(chat, /checks,\s*keepKnownReceipt\(message\)/);
});

test("receipt re-read updates known messages only and stays in the open chat", async () => {
  const { sandbox, painted, queries } = receiptSandbox({
    rows: [row({ delivered_at: "t1", read_at: "t2" }), row({ id: "unknown", read_at: "t2" })]
  });
  sandbox.state.messagesById.m1 = row({ message_text: "hi", delivered_at: null, read_at: null });
  await sandbox.refreshRecentReceipts("c1");
  assert.deepEqual(painted, ["read"]);
  assert.equal(sandbox.state.messagesById.m1.message_text, "hi");
  assert.equal(sandbox.state.messagesById.unknown, undefined);
  assert.deepEqual(queries, [["conversation_id", "c1"], ["sender_id", "me"]]);

  await sandbox.refreshRecentReceipts("c2");
  assert.equal(queries.length, 2);
});

test("a failed receipt re-read leaves the painted status alone", async () => {
  const { sandbox, painted } = receiptSandbox({ error: new Error("offline") });
  await sandbox.refreshRecentReceipts("c1");
  assert.deepEqual(painted, []);
});

test("receipts are re-read on every (re)subscribe and shortly after a send", () => {
  const chat = read("chat.html");
  const attach = chatFunction(chat, "attachConversationRealtime");
  assert.match(
    attach,
    /status === "SUBSCRIBED"\)\{\s*refreshRecentReceipts\(\s*conversationId\s*\);\s*scheduleReceiptRefresh\(/
  );
  assert.match(chat, /scheduleReceiptRefresh\(saved\.conversation_id\);\s*dispatchChatPush\(saved\);/);

  const { sandbox, timers } = receiptSandbox();
  sandbox.scheduleReceiptRefresh("c1");
  sandbox.scheduleReceiptRefresh("c1");
  assert.deepEqual(timers.filter((t) => t.live).map((t) => t.delay), [2500, 8000]);
});
