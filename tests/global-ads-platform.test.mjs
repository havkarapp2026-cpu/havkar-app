import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const ads = require("../havkar-ads.js");
const i18n = require("../havkar-ads-i18n.js");
const platform = require("../lib/havkar-ads-platform.cjs");
const modulePayments = require("../lib/havkar-module-payments.cjs");

test("global ads isolation guards and financial phases", () => {
  const guards = ads.isolationGuards();
  assert.equal(guards.listing_surface, "advertising");
  assert.equal(guards.never_show_outside_ads_tile, true);
  assert.equal(guards.independent_of_buy_sell, true);
  assert.equal(guards.home_tiles_untouched, 12);

  assert.equal(ads.allowedCampaignTransition("active", "paused"), true);
  assert.equal(ads.allowedCampaignTransition("active", "archived"), true);
  assert.equal(ads.allowedCampaignTransition("archived", "active"), false);

  const extended = ads.extendExpiresAt("2030-01-01T00:00:00.000Z", 7);
  assert.equal(Date.parse(extended) - Date.parse("2030-01-01T00:00:00.000Z"), 7 * 86400000);

  const metrics = ads.summarizeMetrics([
    { event_type: "impression" },
    { event_type: "impression" },
    { event_type: "click" }
  ]);
  assert.equal(metrics.impressions, 2);
  assert.equal(metrics.clicks, 1);
  assert.equal(metrics.fake, false);

  const payload = ads.validateCreatePayload({
    title: "Cafe special",
    category: "restaurant",
    location: "Milan",
    description: "Lunch offer",
    photos: "https://evil.example/fake.jpg"
  });
  assert.equal(payload.ok, false);
  assert.ok(payload.errors.includes("photos"));

  const good = ads.validateCreatePayload({
    title: "Cafe special",
    category: "restaurant",
    location: "Milan",
    description: "Lunch offer"
  });
  assert.equal(good.ok, true);
  assert.equal(good.payload.financial_phase, "review");
  assert.equal(good.payload.listing_surface, "advertising");
});

test("ads FA i18n covers stray EN strings", () => {
  assert.equal(i18n.STRINGS.fa.clear_all, "پاک کردن همه");
  assert.equal(i18n.STRINGS.fa.no_ads_found, "هیچ تبلیغی پیدا نشد");
  assert.match(i18n.STRINGS.fa.advertiser_required, /تبلیغ‌کننده/);
  assert.match(i18n.STRINGS.fa.advertiser_verify_failed, /تأیید/);
});

test("tariff checkout stays OFF and payment matrix is honest", () => {
  const gate = platform.evaluateTariffCheckoutGate(
    { status: "draft", checkout_enabled: false },
    {}
  );
  assert.equal(gate.checkout_allowed, false);
  assert.equal(gate.code, "ADS_CHECKOUT_OFF");

  const matrix = platform.buildPaymentCapabilityMatrix({
    HAVKAR_ADS_BOOST_TEST_ENABLED: "false",
    HAVKAR_ADS_CHECKOUT_ENABLED: "false",
    STRIPE_SECRET_KEY: "sk_live_dummy"
  });
  assert.equal(matrix.proven_payable_currency_count, 0);
  assert.equal(matrix.displayable_equals_payable, false);
  assert.equal(matrix.tariff_checkout.checkout_allowed_now, false);
  assert.ok(matrix.displayable_fiat_count >= 60);

  const methods = modulePayments.adsPaymentMethods({
    HAVKAR_ADS_BOOST_TEST_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_dummy"
  });
  assert.equal(methods.public_live_charging, false);
  assert.equal(methods.proven_payable_currency_count, 0);
  assert.equal(methods.displayable_equals_payable, false);
  assert.equal(methods.methods[0].charge_allowed_now, false);
  assert.equal(methods.methods[1].charge_allowed_now, false);
});

test("ads tile files keep Home/Buy&Sell isolation and platform assets", () => {
  const adsHtml = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  const search = fs.readFileSync(path.join(root, "search.html"), "utf8");
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const migration = fs.readFileSync(
    path.join(root, "supabase/migrations/20261130170000_global_ads_platform.sql"),
    "utf8"
  );
  const checkout = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );

  assert.match(adsHtml, /hk-ads-platform/);
  assert.match(adsHtml, /havkar-ads-platform\.css/);
  assert.match(adsHtml, /havkar-ads-i18n\.js/);
  assert.match(adsHtml, /data-ads-i18n="clear_all"/);
  assert.match(adsHtml, /showAdvertiserGate|advertiserGateCta/);
  assert.match(adsHtml, /ads_payment_capability/);
  assert.match(adsHtml, /ad_global_categories/);
  assert.doesNotMatch(adsHtml, /status:\s*"active",\s*\n\s*listing_surface:\s*"advertising"/);

  assert.match(search, /never show advertising inventory outside the Ads tile/);
  assert.match(search, /ads\.html\?q=/);
  assert.doesNotMatch(
    search,
    /wantAll \|\| selectedScope === "ads"\) tasks\.push\(fetchAds/
  );

  const tileMatches = index.match(/class="menu-item"/g) || [];
  assert.equal(tileMatches.length, 12);

  assert.match(migration, /ad_global_categories/);
  assert.match(migration, /ad_tariff_versions/);
  assert.match(migration, /checkout_enabled boolean NOT NULL DEFAULT false/);
  assert.match(migration, /owner_review_advertisement/);
  assert.match(migration, /financial_phase/);
  assert.match(migration, /ad_advertiser_profiles/);
  assert.doesNotMatch(migration, /DELETE FROM public\.ads/i);

  const harden = fs.readFileSync(
    path.join(root, "supabase/migrations/20261130173000_global_ads_security_hardening.sql"),
    "utf8"
  );
  assert.match(harden, /financial_phase is not owner-writable/);
  assert.match(harden, /extend_advertisement_schedule/);
  assert.match(harden, /archive_advertisement/);
  assert.match(harden, /lower\(financial_phase\) = 'publish'/);

  const adView = fs.readFileSync(path.join(root, "ad-view.html"), "utf8");
  assert.match(adView, /extend_advertisement_schedule/);
  assert.match(adView, /archive_advertisement/);
  assert.doesNotMatch(adView, /\.update\(\{\s*expires_at:\s*nextIso/);

  assert.match(checkout, /ads_payment_capability/);
  assert.match(checkout, /ads_tariff_checkout_status/);
  assert.match(checkout, /ads-billing-api\.cjs|havkar-ads-platform\.cjs|havkar-ads-billing\.cjs/);
  assert.match(checkout, /isAdsBillingRequest|ads_package_checkout/);
});
