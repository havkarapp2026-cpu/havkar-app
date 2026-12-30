import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const billing = require("../lib/havkar-ads-billing.cjs");
const completion = require("../lib/havkar-ads-global-completion.cjs");
const platform = require("../lib/havkar-ads-platform.cjs");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_1UhYTLECWiUpELSPlu5DeT0t",
  STRIPE_ADS_PRICE_STANDARD: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_1UhYTMECWiUpELSPxrRtWExC",
  STRIPE_ADS_PRICE_PREMIUM: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_1UhYTMECWiUpELSPt1gMF1xi",
  STRIPE_ADS_PRICE_GLOBAL: "price_1UhYTNECWiUpELSPCqKZhx9T",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates"
};

test("HAS-57 keeps Owner FINAL packages and known Live Price IDs (no catalog redo)", () => {
  const payable = billing.OWNER_FINAL_PACKAGES.filter((p) => !p.contractual_only);
  assert.equal(payable.length, 6);
  assert.equal(billing.TARIFF_VERSION_CODE, "ads-v2-owner-final");
  for (const pkg of payable) {
    assert.equal(
      completion.KNOWN_LIVE_PRICE_IDS[pkg.id],
      PRICE_ENV[pkg.env_price]
    );
  }
  const ids = Object.values(completion.KNOWN_LIVE_PRICE_IDS);
  assert.equal(new Set(ids).size, ids.length);
});

test("HAS-72 ready-to-arm when Prices bound; tax/SdI still Giovanni-gated", () => {
  const env = {
    ...PRICE_ENV,
    HAVKAR_ADS_SALES_ENABLED: "false",
    HAVKAR_ADS_CHECKOUT_ENABLED: "false",
    HAVKAR_ADS_BILLING_ENABLED: "false",
    HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
    HAVKAR_ADS_AUTOMATIC_TAX: "false"
  };
  const prereq = billing.ownerPrerequisites(env);
  assert.equal(prereq.ready_for_owner_arm, true);
  assert.equal(prereq.checkout_arm_decision, "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US");
  assert.equal(prereq.safe_commercial_launch, false);
  assert.equal(prereq.tax_policy.forfettario_equals_stripe_tax_on, false);
  assert.equal(prereq.tax_policy.forfettario_equals_global_tax_exemption, false);
  assert.ok(
    prereq.cleared_blockers.includes("b2b_vat_id_collection_not_implemented")
  );
  assert.ok(
    prereq.cleared_blockers.includes(
      "cross_border_b2c_digital_ads_tax_treatment_uncertain"
    )
  );
  assert.ok(
    prereq.cleared_blockers.includes(
      "eu_b2c_digital_ads_off_until_oss_and_tax_collection"
    )
  );
  assert.ok(
    prereq.cleared_blockers.includes(
      "ads_package_webhook_live_paid_e2e_unproven"
    )
  );
  assert.ok(
    prereq.blockers_for_safe_arm.includes(
      "fatturapa_awaiting_ade_forfettario_protocol_natura_bollo_footer"
    )
  );
  assert.ok(
    !prereq.blockers_for_safe_arm.includes(
      "italy_ads_tax_uncertain_keep_automatic_tax_false"
    )
  );

  const matrix = completion.adsGlobalCompletion(env);
  assert.equal(matrix.checkout_arm_decision, "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US");
  assert.equal(matrix.safe_commercial_launch, false);
  assert.equal(matrix.live_charge_arming_this_release, false);
  assert.equal(matrix.owner_items_18.length, 18);
  assert.equal(matrix.internal_tax_note_public_ui, false);
  assert.match(JSON.stringify(matrix), /forfettario/i);
  if (process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME) {
    const escaped = process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    assert.doesNotMatch(JSON.stringify(matrix), new RegExp(escaped, "i"));
  }
  assert.doesNotMatch(JSON.stringify(matrix), /Partita IVA\s*\d/);
});

test("enabling automatic tax under forfettario policy is a hard blocker", () => {
  const env = {
    ...PRICE_ENV,
    HAVKAR_ADS_AUTOMATIC_TAX: "true"
  };
  const prereq = billing.ownerPrerequisites(env);
  assert.ok(
    prereq.blockers_for_safe_arm.includes(
      "automatic_tax_must_stay_false_under_forfettario_policy"
    )
  );
});

test("tax honesty matrix does not equate forfettario with Stripe Tax or global exemption", () => {
  const matrix = platform.buildPaymentCapabilityMatrix({
    ...PRICE_ENV,
    HAVKAR_ADS_AUTOMATIC_TAX: "false"
  });
  assert.equal(matrix.tax_honesty.forfettario_equals_stripe_tax_on, false);
  assert.equal(matrix.tax_honesty.forfettario_equals_global_tax_exemption, false);
  assert.equal(matrix.tax_honesty.automatic_tax_enabled, false);
  assert.equal(matrix.tax_honesty.b2b_vat_id_collection, true);
  assert.equal(
    matrix.tax_honesty.b2c_cross_border_status,
    "DOCUMENTED_OFF_UNTIL_OSS"
  );
});

test("wiring: completion API + migration + Home 12 preserved", () => {
  const checkout = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );
  assert.match(checkout, /ads_global_completion/);

  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  assert.match(api, /ads_global_completion/);
  assert.match(api, /havkar-ads-global-completion\.cjs/);

  const migration = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261130200000_ads_global_completion_price_sync.sql"
    ),
    "utf8"
  );
  assert.match(migration, /price_1UhYTLECWiUpELSPlu5DeT0t/);
  assert.match(migration, /checkout_enabled = false/);
  assert.doesNotMatch(migration, /INSERT INTO stripe/i);

  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const tiles = index.match(/class="menu-item"/g) || [];
  assert.equal(tiles.length, 12);

  const adsHtml = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  assert.match(adsHtml, /ads_global_completion/);
  assert.match(adsHtml, /no accountant \/ Partita IVA PII/);
});
