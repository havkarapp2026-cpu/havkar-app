import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const original = fs.readFileSync(
  path.join(root, "supabase/migrations/20261214_translation_cache_quota_usage.sql"),
  "utf8"
);
const fix = fs.readFileSync(
  path.join(root, "supabase/migrations/20261227_translation_user_daily_first_cap.sql"),
  "utf8"
);
const api = fs.readFileSync(path.join(root, "api/translate.js"), "utf8");
const claim = fs.readFileSync(
  path.join(root, "supabase/migrations/20261227_translation_google_claim.sql"),
  "utf8"
);
const softKill = fs.readFileSync(
  path.join(root, "supabase/migrations/20261214_translation_owner_soft_kill.sql"),
  "utf8"
);

assert.match(original, /ON CONFLICT \(user_id, day\) DO UPDATE/);
assert.match(
  original,
  /AND d\.billed_chars \+ EXCLUDED\.billed_chars <= p_max_characters/
);
assert.doesNotMatch(
  original,
  /IF p_characters > p_max_characters THEN/,
  "the original function only guarded later updates"
);

assert.match(fix, /CREATE OR REPLACE FUNCTION public\.consume_translation_user_daily/);
assert.match(fix, /IF p_characters > p_max_characters THEN/);
assert.match(fix, /The first insert does not run the ON CONFLICT WHERE clause/);
assert.match(
  fix,
  /AND d\.billed_chars \+ EXCLUDED\.billed_chars <= p_max_characters/
);
assert.match(fix, /WHERE d\.requests \+ 1 <= p_max_requests/);
assert.match(fix, /GRANT EXECUTE ON FUNCTION public\.consume_translation_user_daily/);
assert.doesNotMatch(fix, /DROP FUNCTION/);
assert.doesNotMatch(fix, /translation_google_claim/);
assert.doesNotMatch(fix, /havkar_translation_set_soft_kill/);

assert.match(api, /consume_translation_user_daily/);
assert.match(api, /p_max_characters: USER_DAILY_CHARS/);
assert.match(api, /p_max_requests: USER_DAILY_REQUESTS/);
assert.match(claim, /CREATE OR REPLACE FUNCTION public\.translation_google_claim/);
assert.match(softKill, /havkar_translation_get_soft_kill/);

console.log("TRANSLATE_DAILY_CHARACTER_CAP_TEST_OK");
