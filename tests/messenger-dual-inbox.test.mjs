/**
 * Dual-Inbox messenger — staging migration + UI invariants.
 * Does not enable voice/video. Does not claim Production migration.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const migration = read(
  "supabase/migrations/20261203_messenger_dual_inbox_kind.sql"
);
const phaseOne = read(
  "supabase/migrations/20261203_messenger_phase_one_access_control.sql"
);
const chat = read("chat.html");
const config = read("havkar-supabase-config.js");
const jobs = read("havkar-job-applications.js");

test("dual-inbox migration is additive and separates personal/market", () => {
  assert.match(migration, /inbox_kind/);
  assert.match(migration, /market_listing_id/);
  assert.match(migration, /market_category/);
  assert.match(migration, /CHECK \(inbox_kind IS NULL OR inbox_kind IN \('personal', 'market'\)\)/);
  assert.match(migration, /market_category IN \('listing', 'jobs'\)/);
  assert.match(migration, /havkar_get_or_create_personal_dm/);
  assert.match(migration, /havkar_list_inbox_conversations/);
  assert.match(migration, /havkar_get_or_create_jobs_conversation/);
  assert.match(migration, /havkar_search_messenger_users/);
  assert.match(migration, /messenger_inbox_backfill_flags/);
  assert.match(migration, /ambiguous_null_ad_defaulted_personal/);
  assert.doesNotMatch(migration, /DELETE FROM public\.conversations/);
  assert.doesNotMatch(migration, /DELETE FROM public\.messages/);
  assert.doesNotMatch(migration, /HAVKAR_TURN_/);
});

test("listing RPC forces market durable ids", () => {
  assert.match(migration, /DROP FUNCTION IF EXISTS public\.havkar_get_or_create_listing_conversation/);
  assert.match(migration, /inbox_kind = 'market'/);
  assert.match(migration, /market_listing_id = COALESCE\(market_listing_id, listing\.id\)/);
  assert.match(migration, /market_category = COALESCE\(market_category, 'listing'\)/);
});

test("phase-one security artifacts remain in repo", () => {
  assert.match(phaseOne, /REVOKE INSERT, DELETE ON TABLE public\.messages/);
  assert.match(phaseOne, /havkar_report_messenger_conversation/);
  assert.match(phaseOne, /blocked_by_user/);
});

test("chat UI keeps dual inboxes separate and calls OFF", () => {
  assert.match(chat, /inboxTabPersonal/);
  assert.match(chat, /inboxTabMarket/);
  assert.match(chat, /activeInbox/);
  assert.match(chat, /havkar_list_inbox_conversations/);
  assert.match(chat, /havkar_get_or_create_personal_dm/);
  assert.match(chat, /havkar_search_messenger_users/);
  assert.match(chat, /contactsConsent/);
  assert.match(chat, /call-off-pill/);
  assert.match(chat, /openMessengerCallGate/);
  assert.match(chat, /havkar_report_messenger_conversation/);
  assert.doesNotMatch(chat, /RTCPeerConnection/);
  const script =
    chat.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.doesNotThrow(() => new Function(script));
});

test("supabase config defaults to production; staging opt-in only", () => {
  assert.match(config, /gispovnciifgikvgpzck/);
  assert.match(config, /HAVKAR_SUPABASE_STAGING_CONFIG/);
  assert.match(config, /keglioewbkgdabsizvys/);
  assert.match(config, /havkar_db=staging/);
  assert.match(config, /staging\.havkar\.online/);
  assert.match(config, /\.vercel\.app/);
  assert.match(config, /havkar-app\.vercel\.app/);
});

test("jobs conversation prefers market jobs RPC", () => {
  assert.match(jobs, /havkar_get_or_create_jobs_conversation/);
  assert.match(jobs, /market_category:\s*"jobs"/);
});
