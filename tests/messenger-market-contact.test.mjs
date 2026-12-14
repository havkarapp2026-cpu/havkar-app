/**
 * Messenger Market shared contact + server-side 2-message anti-harassment invariants.
 * Static source checks — live Staging/Production covered by scripts/messenger-market-contact-suite.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const migration = read(
  "supabase/migrations/20261213_messenger_market_contact_anti_harassment.sql"
);
const helper = read("havkar-market-contact.js");
const callsApi = read("lib/havkar-messenger-calls-api.cjs");
const chat = read("chat.html");
const services = read("services.html");
const jobs = read("jobs.html");
const health = read("health-provider.html");
const delivery = read("delivery.html");
const events = read("events.html");
const adDetails = read("ad-details.html");
const stay = read("accommodation-stay.html");
const adView = read("ad-view.html");

test("migration expands market categories and adds anti-harassment columns", () => {
  assert.match(migration, /havkar_get_or_create_market_contact/);
  assert.match(migration, /havkar_market_contact_allows_action/);
  assert.match(migration, /market_customer_outreach_count/);
  assert.match(migration, /market_provider_replied_at/);
  assert.match(migration, /market_context/);
  assert.match(migration, /market_contact_limit/);
  assert.match(migration, /conversations_market_contact_uidx/);
  assert.match(
    migration,
    /'listing',\s*'jobs',\s*'services',\s*'accommodation',\s*'health'/
  );
  assert.match(migration, /trg_messages_market_outreach_guard/);
  assert.match(migration, /FOR UPDATE/);
  assert.doesNotMatch(migration, /DELETE FROM public\.conversations/);
  assert.doesNotMatch(migration, /DELETE FROM public\.messages/);
  assert.doesNotMatch(migration, /UPDATE\s+public\.havkar_finance|ALTER TABLE public\.havkar_finance/i);
});

test("system and auto replies do not unlock; system messages are exempt", () => {
  assert.match(migration, /havkar_market_message_is_system_exempt/);
  assert.match(migration, /havkar_market_message_is_auto_reply/);
  assert.match(migration, /\[havkar-system\]%/);
  assert.match(migration, /\[havkar-order\]%/);
  assert.match(migration, /\[havkar-payment\]%/);
  assert.match(migration, /\[havkar-security\]%/);
  assert.match(migration, /\[havkar-support\]%/);
  assert.match(migration, /\[havkar-auto\]%/);
});

test("call touch and send RPC enforce market_contact_limit", () => {
  assert.match(migration, /havkar_messenger_call_touch/);
  assert.match(migration, /havkar_send_chat_message/);
  assert.match(migration, /RAISE EXCEPTION 'market_contact_limit'/);
  assert.match(callsApi, /havkar_market_contact_allows_action/);
  assert.match(callsApi, /market_contact_limit/);
});

test("shared JS helper and section entry points exist", () => {
  assert.match(helper, /HAVKAR_MARKET_CONTACT/);
  assert.match(helper, /havkar_get_or_create_market_contact/);
  assert.match(helper, /category === "health"/);
  assert.match(helper, /havkarSupabase/);
  assert.match(chat, /havkar-market-contact\.js/);
  assert.match(chat, /data-market-category="services"/);
  assert.match(chat, /marketContactLimit/);
  assert.match(services, /openServiceMarketContact/);
  assert.match(services, /client:\s*db/);
  assert.match(services, /window\.supabaseClient\s*=\s*db/);
  assert.match(jobs, /openJobMarketContactById/);
  assert.match(jobs, /window\.supabaseClient\s*=\s*supabaseClient/);
  assert.match(jobs, /client:\s*supabaseClient/);
  assert.match(health, /marketMsgBtn/);
  assert.match(health, /category: "health"/);
  assert.match(health, /client:\s*client/);
  assert.match(delivery, /openDeliveryMarketContact/);
  assert.match(delivery, /client:\s*havkarSupabase/);
  assert.match(events, /openEventMarketContact/);
  assert.match(events, /client:\s*supabase/);
  assert.match(stay, /category: "accommodation"/);
  assert.match(stay, /client:\s*client/);
  assert.match(adDetails, /No client INSERT fallback/);
  assert.match(adView, /openAdMarketContact/);
  assert.match(adView, /category: "advertising"/);
  assert.match(adView, /Message advertiser/);
});

test("listing RPC still routes through Market contact", () => {
  assert.match(
    migration,
    /havkar_get_or_create_listing_conversation[\s\S]*havkar_get_or_create_market_contact/
  );
});
