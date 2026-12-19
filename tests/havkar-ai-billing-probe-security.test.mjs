import assert from "node:assert/strict";
import fs from "node:fs";

const billing = fs.readFileSync("supabase/functions/havkar-ai-billing/index.ts", "utf8");
const assistant = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261218123000_ai_owner_identity_image_access.sql",
  "utf8"
);

assert.match(billing, /function bearerToken/);
assert.match(billing, /async function signedInUser/);
assert.match(billing, /async function verifiedOwnerIdentity/);
assert.match(billing, /havkar_ai_user_is_owner/);
assert.match(billing, /async function requireOwnerProbe/);
assert.match(billing, /Owner authorization is required/);
assert.match(billing, /Probe rate limit reached/);

const unpaid = billing.slice(billing.indexOf("async function probeUnpaidCheckout"));
assert.match(unpaid.slice(0, 400), /requireOwnerProbe\(request, admin, headers\)/);
assert.ok(
  unpaid.indexOf("requireOwnerProbe") < unpaid.indexOf("stripeForm(\"checkout/sessions\""),
  "unpaid probe must authorize before Stripe Checkout"
);

const lifecycle = billing.slice(billing.indexOf("async function probeTestLifecycle"));
assert.match(lifecycle.slice(0, 400), /requireOwnerProbe\(request, admin, headers\)/);
assert.ok(
  lifecycle.indexOf("requireOwnerProbe") < lifecycle.indexOf("runTestLifecycleForPlan"),
  "lifecycle probe must authorize before Stripe TEST writes"
);

assert.match(billing, /if \(actionQuery === "webhook" \|\| request\.headers\.get\("stripe-signature"\)\)/);
assert.match(billing, /stripeSignatureValid\(payload, request\.headers\.get\("stripe-signature"\)/);
assert.match(billing, /Invalid webhook signature/);
assert.doesNotMatch(billing, /if \(action === "probe_unpaid_checkout"\) return probeUnpaidCheckout\(headers, body\)/);
assert.doesNotMatch(billing, /if \(action === "probe_test_lifecycle"\) return probeTestLifecycle\(headers, admin, body\)/);

assert.match(billing, /if \(salesPaused\(\)\) \{\n    return json\(403/);
assert.match(billing, /const user = await signedInUser\(admin, request\);\n  if \(!user\) return json\(401/);

assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.havkar_ai_user_is_owner/);
assert.match(migration, /TO service_role/);
assert.match(assistant, /verifiedOwnerIdentity/);
assert.doesNotMatch(billing, /sk_live_[A-Za-z0-9]{8,}/);
assert.doesNotMatch(billing, /whsec_[A-Za-z0-9]/);

console.log("HAVKAR_AI_BILLING_PROBE_SECURITY_TEST_OK");
