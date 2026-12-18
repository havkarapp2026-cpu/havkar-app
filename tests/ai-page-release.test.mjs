import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ssePayloads, assistantBlocks } from "../havkar-ai-render.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

const page = read("havkar-ai.html");
const home = read("index.html");
const config = read("havkar-supabase-config.js");
const phrases = read("havkar-ai-phrases.js");

assert.match(page, /\/functions\/v1\/havkar-ai-assistant/);
assert.match(page, /supabase\.auth\.getSession\(\)/);
assert.match(page, /"Authorization": "Bearer " \+ accessToken/);
assert.match(page, /flowType: "pkce"/);
assert.match(page, /autoRefreshToken: true/);
assert.match(page, /havkar-supabase-config\.js/);
assert.match(page, /havkar-ai-render\.mjs/);
assert.match(page, /havkar-ai-phrases\.js/);
assert.match(page, /havkar-i18n\.js/);
assert.doesNotMatch(page, /havkar-ui-dictionary\.js/);
assert.doesNotMatch(page, /havkar-ai-billing/);
assert.doesNotMatch(page, /checkout\.stripe\.com/);
assert.doesNotMatch(page, /billing\.stripe\.com/);
assert.doesNotMatch(page, /ai_subscriptions/);
assert.doesNotMatch(page, /service_role/);
assert.doesNotMatch(page, /HAVKAR_AI_API_KEY/);
assert.match(page, /function billingUnavailable\(\)/);
assert.match(page, /Paid plans cannot be purchased yet\./);
assert.doesNotMatch(page, /\/api\/global-payments/);
assert.doesNotMatch(page, /ai_credits_plus/);
assert.doesNotMatch(page, /Google Speech-to-Text/);
assert.doesNotMatch(page, /Server entitlement checks cannot be bypassed/);
assert.match(page, /assets\/home\/header-ai-footer\.png/);
assert.doesNotMatch(page, /foot-logo[^>]*assets\/home\/header\.png/);
assert.match(page, /class="foot-logo"/);
assert.match(page, /object-fit: contain/);
assert.doesNotMatch(page, /foot-mark/);
assert.doesNotMatch(page, /probeAiGlobalPayments/);
assert.doesNotMatch(page, /aiGlobalPaymentsOut/);
assert.match(config, /https:\/\/gispovnciifgikvgpzck\.supabase\.co/);
assert.doesNotMatch(config, /keglioewbkgdabsizvys/);
assert.match(home, /href="havkar-ai\.html"/);
assert.match(home, /assets\/home\/header\.png/);
const publicMenu = [
  "buy-sell.html",
  "jobs.html",
  "services.html",
  "wallet.html",
  "tickets.html",
  "accommodation.html",
  "ads.html",
  "delivery.html",
  "events.html",
  "chat.html",
  "language.html",
  "reviews.html",
  "support.html",
  "havkar-ai.html",
  "about.html"
];
const tiles = [...home.matchAll(/<a class="menu-item" href="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(tiles, publicMenu);
assert.equal(tiles.length, 15);
assert.equal(tiles[13], "havkar-ai.html");
assert.equal(tiles[14], "about.html");
assert.match(home, /About HAVKAR/);
assert.doesNotMatch(home, /href="admin\.html"/);
assert.doesNotMatch(home, /Administration/);
assert.doesNotMatch(phrases, /havkar-ai-billing/);
assert.doesNotMatch(phrases, /stripe/i);
assert.equal(ssePayloads('data: {"type":"delta","text":"سلام"}\n', true).payloads[0].text, "سلام");
assert.equal(assistantBlocks("Hello ```js\nconst x = 1;\n```").length, 2);

console.log("AI_PAGE_RELEASE_TEST_OK");
