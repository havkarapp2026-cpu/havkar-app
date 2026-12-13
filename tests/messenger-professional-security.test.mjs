/**
 * HAS Messenger professional — security / group-calls / E2EE honesty (sections 11+14).
 * Failing-first regressions: FORCE RLS on call tables, call-signal rate limit,
 * media MIME guard, long-chat page size, E2EE not claimed, group calls stay gated.
 * Simulation only — no paid TURN/SFU traffic.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const require = createRequire(import.meta.url);

const MIGRATION =
  "supabase/migrations/20261213_messenger_security_call_force_rls_signal_rate.sql";

test("security migration exists and is non-destructive", () => {
  assert.ok(fs.existsSync(path.join(root, MIGRATION)), "missing security migration");
  const sql = read(MIGRATION);
  assert.doesNotMatch(sql, /^\s*DROP\s+TABLE\b/im);
  assert.doesNotMatch(sql, /^\s*DELETE\s+FROM\s+public\.messages\b/im);
  assert.doesNotMatch(sql, /^\s*TRUNCATE\b/im);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /messenger_call_sessions/);
  assert.match(sql, /call_signal/);
  assert.match(sql, /havkar_post_messenger_call_signal/);
  assert.match(sql, /octet_length|pg_column_size|payload.*32|32768/i);
  assert.match(sql, /group_calls_deferred|is_group/i);
});

test("call signal posting is rate-limited and payload-capped in migration", () => {
  const sql = read(MIGRATION);
  assert.match(sql, /havkar_messenger_rate_allow\(\s*'call_signal'/);
  assert.match(sql, /rate_limited/);
  assert.match(sql, /signal_payload_too_large|payload_too_large/i);
  // Extend CHECK to include call_signal without dropping user rate rows.
  assert.match(sql, /messenger_rate_buckets_action_check|DROP CONSTRAINT[\s\S]*action_check/i);
  assert.match(sql, /'call_signal'/);
});

test("E2EE scaffold stays OFF and refuses fake claims", () => {
  const e2ee = require("../havkar-messenger-e2ee.js");
  assert.equal(e2ee.isActive(), false);
  assert.equal(e2ee.PUBLIC_ENABLED, false);
  assert.equal(e2ee.PROTOCOL_READY, false);
  const st = e2ee.status();
  assert.match(String(st.e2ee_status), /not_implemented|prototype_offline_only/);
  assert.equal(st.claims_e2ee, false);
  assert.equal(st.active, false);
  assert.equal(st.plaintext_at_rest, true);
  assert.match(st.transport, /tls/i);
  assert.throws(() => e2ee.encryptOutbound("hi", {}), /E2EE_DISABLED/);
  assert.throws(() => e2ee.assertNotClaimingE2ee("End-to-end encrypted"), /HONESTY/);
  assert.throws(() => e2ee.assertNotClaimingE2ee("رمزنگاری سرتاسری"), /HONESTY/);
  assert.equal(e2ee.resolveDisplayText({ message_text: "سلام", e2ee_v: 0 }), "سلام");
});

test("group calls remain deferred in adapter + client capacity", () => {
  const {
    authorizeCallAccess
  } = require("../lib/messenger-calls-adapter.cjs");
  const CALLER = "11111111-1111-4111-8111-111111111111";
  const CALLEE = "22222222-2222-4222-8222-222222222222";
  const CONV = "33333333-3333-4333-8333-333333333333";
  const denied = authorizeCallAccess({
    callerId: CALLER,
    calleeId: CALLEE,
    conversationId: CONV,
    membershipIds: [CALLER, CALLEE],
    blockedPeerIds: [],
    isGroup: true
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.error, "group_calls_deferred");

  const callsJs = read("havkar-messenger-calls.js");
  assert.match(callsJs, /group_calls_enabled:\s*false/);
  assert.match(callsJs, /sfu:\s*false/);
  assert.match(callsJs, /VERIFIED_MESH_CAPACITY\s*=\s*2/);

  const createSql = read(
    "supabase/migrations/20261203_messenger_calls_signaling_prep.sql"
  );
  assert.match(createSql, /group_calls_deferred/);
});

test("chat media upload validates MIME and long chats are paginated", () => {
  const chat = read("chat.html");
  const guard = read("havkar-messenger-media-guard.js");
  assert.match(chat, /HM_CHAT_MEDIA_ALLOWED_MIME|allowedChatMediaMime|validateChatMediaFile|HavkarMessengerMediaGuard/);
  assert.match(guard, /image\/svg\+xml/);
  assert.match(chat, /مجاز نیست|mediaGateToast|svg_not_allowed/);
  assert.match(chat, /attachFileInput[\s\S]{0,200}accept=/);
  assert.match(chat, /MESSAGE_PAGE_SIZE|hmMessagePageSize|limit\(\s*\d+\s*\)/);
  assert.match(chat, /ascending:\s*false/);
  assert.match(chat, /HM_SIGNED_TTL_SEC|SIGNED_TTL_SEC/);
});

test("UI and notify paths must not claim live E2EE", () => {
  const screens = read("havkar-messenger-screens.js");
  const notify = read("lib/havkar-chat-notify-api.cjs");
  assert.doesNotMatch(screens, /رمزنگاری سرتاسری فعال/);
  assert.match(notify, /e2ee_status:\s*"not_implemented"/);
  const e2eeSrc = read("havkar-messenger-e2ee.js");
  assert.match(e2eeSrc, /PUBLIC_ENABLED\s*=\s*false/);
});
