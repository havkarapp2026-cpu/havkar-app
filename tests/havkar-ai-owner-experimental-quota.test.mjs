import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PLAN_PRICES_EUR,
  aiPaidSalesEnabled
} from "../lib/havkar-ai-payments.cjs";
import { paidAiServicesEnabled } from "../supabase/functions/havkar-ai-assistant/policy.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261217210000_ai_owner_experimental_quota.sql"),
  "utf8"
);
const imageBlock = fs.readFileSync(
  path.join(root, "supabase/migrations/20261217120000_ai_free_image_block.sql"),
  "utf8"
);
const payments = fs.readFileSync(path.join(root, "lib/havkar-ai-payments.cjs"), "utf8");

assert.match(migration, /owner_experimental_quota/);
assert.match(migration, /havkar_private\.ai_user_is_owner/);
assert.match(migration, /havkar_private\.ai_owner_experimental_quota_enabled/);
assert.match(migration, /havkar_ai_set_owner_experimental_quota/);
assert.match(migration, /caller_is_owner\(\)/);
assert.match(migration, /owner_identity/);
assert.match(migration, /to_regprocedure\('havkar_private\.play_review_business\(uuid\)'\)/);
assert.doesNotMatch(migration, /body\.is_owner|req\.body\.isOwner|isOwner\s*===?\s*true/);
assert.match(migration, /never trust client flags/);

assert.match(migration, /v_hour_requests := 30/);
assert.match(migration, /v_day_requests := 100/);
assert.match(migration, /v_month_requests := 500/);
assert.match(migration, /v_hour_characters := 45000/);
assert.match(migration, /v_day_characters := 600000/);
assert.match(migration, /v_month_characters := 3000000/);

assert.match(migration, /v_hour_requests integer := 4/);
assert.match(migration, /v_day_requests integer := 8/);
assert.match(migration, /v_month_requests integer := 40/);
assert.match(migration, /v_hour_characters integer := 6000/);
assert.match(migration, /v_day_characters integer := 48000/);
assert.match(migration, /v_month_characters integer := 240000/);

assert.match(migration, /v_hour_requests := 8/);
assert.match(migration, /v_day_requests := 20/);
assert.match(migration, /v_month_requests := 240/);
assert.match(migration, /v_hour_requests := 12/);
assert.match(migration, /v_day_requests := 32/);
assert.match(migration, /v_month_requests := 480/);
assert.match(migration, /v_hour_requests := 20/);
assert.match(migration, /v_day_requests := 60/);
assert.match(migration, /v_month_requests := 900/);

assert.equal(PLAN_PRICES_EUR.plus, 7.99);
assert.equal(PLAN_PRICES_EUR.pro, 14.99);
assert.equal(PLAN_PRICES_EUR.business, 29.99);
assert.equal(aiPaidSalesEnabled({}), false);
assert.equal(aiPaidSalesEnabled({ HAVKAR_AI_PAID_SALES_ENABLED: "true" }), true);
assert.equal(paidAiServicesEnabled({}), false);
assert.match(payments, /HAVKAR_AI_PAID_SALES_ENABLED === "true"/);

assert.match(imageBlock, /v_limit integer := 0/);
assert.match(imageBlock, /v_day_limit integer := 0/);
assert.doesNotMatch(migration, /consume_ai_image_budget/);
assert.doesNotMatch(migration, /ai_spend_limits|limit_usd_micros|1000000|10000000/);

const freeHourChars = 6000;
const freeDayChars = 48000;
const freeMonthChars = 240000;
assert.equal(Math.round(freeHourChars * (30 / 4)), 45000);
assert.equal(Math.round(freeDayChars * (100 / 8)), 600000);
assert.equal(Math.round(freeMonthChars * (500 / 40)), 3000000);

console.log("HAVKAR_AI_OWNER_EXPERIMENTAL_QUOTA_TEST_OK");
