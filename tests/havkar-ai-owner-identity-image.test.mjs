import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(
  "supabase/migrations/20261218123000_ai_owner_identity_image_access.sql",
  "utf8"
);
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const ensure = fs.readFileSync("scripts/havkar-ai-ensure-stripe-prices.mjs", "utf8");
const sample = fs.readFileSync("scripts/havkar-ai-subscription-invoice-sample.mjs", "utf8");

assert.match(migration, /havkar_ai_user_is_owner/);
assert.match(migration, /havkar_private\.ai_user_is_owner/);
assert.match(migration, /OR havkar_private\.ai_user_is_owner\(p_user_id\)/);
assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.havkar_ai_user_is_owner/);
assert.doesNotMatch(migration, /1000000|10000000|spend_cap|HAVKAR_AI_SPEND/);

assert.match(edge, /verifiedOwnerIdentity/);
assert.match(edge, /havkar_ai_user_is_owner/);
assert.match(edge, /ownerIdentity === true/);
assert.match(edge, /not email alone/);

assert.match(ensure, /HAVKAR AI PLUS/);
assert.match(ensure, /unit: 799/);
assert.match(ensure, /unit: 1499/);
assert.match(ensure, /unit: 2999/);
assert.match(ensure, /STRIPE_AI_PLUS_PRICE_ID/);
assert.doesNotMatch(ensure, /sk_live_[A-Za-z0-9]/);
assert.doesNotMatch(ensure, /sk_test_[A-Za-z0-9]{10,}/);

assert.match(sample, /SAMPLE_TEST_ONLY|sample_only/);
assert.match(sample, /buildFatturaPaXmlSample/);
assert.match(sample, /7\.99/);

console.log("HAVKAR_AI_OWNER_IDENTITY_IMAGE_TEST_OK");
