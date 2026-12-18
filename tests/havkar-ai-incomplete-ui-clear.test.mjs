import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const payments = fs.readFileSync("lib/havkar-ai-payments.cjs", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261218090000_ai_messages_update_own_status.sql",
  "utf8"
);

assert.match(page, /function clearIncompleteChrome/);
assert.match(page, /function markHistoryMessageComplete/);
assert.match(page, /function normalizeCompletedSections/);
assert.match(page, /function finalizeContinuedSections/);
assert.match(page, /finalizeContinuedSections\(reuse\.continueOfClientId/);
assert.match(page, /messageLooksIncomplete\(item\) && canContinueIncomplete\(index\)/);
assert.match(page, /persistedStatus === dbStatus/);
assert.match(page, /\.from\("ai_messages"\)\.update\(\{ status: dbStatus \}\)/);
assert.match(migration, /ai_messages_update_own/);
assert.match(migration, /GRANT UPDATE ON TABLE public\.ai_messages TO authenticated/);

// Healthy constraints untouched.
assert.match(edge, /MAX_ASSISTANT_MESSAGE_CHARACTERS = 12000/);
assert.doesNotMatch(edge, /spendLimitMicros\s*=\s*[1-9]/);
assert.match(payments, /sales_enabled:\s*false|paused|OFF/i);

console.log("HAVKAR_AI_INCOMPLETE_UI_CLEAR_TEST_OK");
