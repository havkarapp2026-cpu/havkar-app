/**
 * Completeness UX: unread counter, complete dates, receipts under call rows.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");
const migration = fs.readFileSync(
  path.join(
    root,
    "supabase/migrations/20261212_messenger_unread_clear_vs_receipts.sql"
  ),
  "utf8"
);

test("unread uses per-recipient RPC not only is_read", () => {
  assert.match(migration, /havkar_conversation_unread_count/);
  assert.match(chat, /havkar_conversation_unread_count/);
  assert.match(migration, /inbox_cleared/);
});

test("call-history rows do not hide receipt slot", () => {
  assert.doesNotMatch(
    chat,
    /data-call-history="1"\] \.hm-receipt-slot\{\s*display:none/
  );
});

test("badge tip text matches data-hm-build", () => {
  const m = chat.match(/data-hm-build="(hm-wa-[^"]+)"/);
  assert.ok(m, "data-hm-build present");
  assert.match(chat, new RegExp(`id="hmBuildBadgeText">${m[1]}<`));
});

test("formatMessageTime includes date for non-today", () => {
  const start = chat.indexOf("function formatTime(");
  const end = chat.indexOf("function escapeHtml(", start);
  assert.ok(start > 0 && end > start);
  const src = chat.slice(start, end);
  const sandbox = {
    document: {
      documentElement: {
        lang: "en",
        getAttribute: () => "ltr"
      }
    }
  };
  vm.runInNewContext(
    src +
      "\nthis.formatMessageTime = formatMessageTime;\nthis.formatTime = formatTime;",
    sandbox
  );
  const today = new Date();
  const todayIso = today.toISOString();
  const old = new Date(today.getTime() - 10 * 24 * 3600 * 1000).toISOString();
  const olderYear = new Date(
    today.getFullYear() - 1,
    5,
    15,
    14,
    30
  ).toISOString();
  const todayLabel = sandbox.formatMessageTime(todayIso);
  const oldLabel = sandbox.formatMessageTime(old);
  const yearLabel = sandbox.formatMessageTime(olderYear);
  assert.ok(todayLabel.length >= 4);
  assert.equal(todayLabel.includes("·"), false);
  assert.match(oldLabel, /·/);
  assert.match(yearLabel, /·/);
  assert.match(String(sandbox.formatTime(olderYear)), /\d{4}/);
});
