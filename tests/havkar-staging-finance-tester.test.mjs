import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  STAGING_FINANCE_TESTER_EMAIL,
  isStagingFinanceTester
} = require("../lib/havkar-staging-finance-tester.cjs");
const { isOwnerUser } = require("../lib/havkar-finance-api.cjs");

const tester = { email: "finance.preview.check.20261225@havkar.test" };
const previewReq = { headers: { host: "havkar-app-git-cursor-finan-fa2067-havkarapp2026-4055s-projects.vercel.app" } };
const productionReq = { headers: { host: "havkar.online" } };
const stagingEnv = {
  VERCEL_ENV: "preview",
  SUPABASE_URL: "https://keglioewbkgdabsizvys.supabase.co"
};
const productionEnv = {
  VERCEL_ENV: "production",
  SUPABASE_URL: "https://gispovnciifgikvgpzck.supabase.co"
};

assert.equal(STAGING_FINANCE_TESTER_EMAIL, "");
assert.equal(isStagingFinanceTester(tester, previewReq, { env: stagingEnv }), false);
assert.equal(
  isStagingFinanceTester(tester, previewReq, {
    env: stagingEnv,
    supabaseUrl: "https://keglioewbkgdabsizvys.supabase.co"
  }),
  false
);
assert.equal(isStagingFinanceTester(tester, productionReq, { env: productionEnv }), false);
assert.equal(
  isStagingFinanceTester(tester, previewReq, {
    env: { VERCEL_ENV: "preview", SUPABASE_URL: "https://gispovnciifgikvgpzck.supabase.co" }
  }),
  false
);
assert.equal(
  isStagingFinanceTester({ email: "visitor@example.com" }, previewReq, { env: stagingEnv }),
  false
);
assert.equal(
  isStagingFinanceTester({ email: "havkarapp2026@gmail.com" }, previewReq, { env: stagingEnv }),
  false
);
assert.equal(isOwnerUser(tester), false);
assert.equal(isOwnerUser({ id: "9b34b0bb-271a-49ee-aeb7-a9d28be06a06" }), true);
assert.equal(isOwnerUser({ email: "staff@example.com", app_metadata: { role: "owner" } }), false);

console.log("HAVKAR_STAGING_FINANCE_TESTER_TEST_OK");
