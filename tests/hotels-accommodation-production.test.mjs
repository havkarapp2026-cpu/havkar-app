import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const html = fs.readFileSync("accommodation.html", "utf8");
const css = fs.readFileSync("havkar-accommodation.css", "utf8");
const core = fs.readFileSync("havkar-accommodation.js", "utf8");
const manageHtml = fs.readFileSync("accommodation-manage.html", "utf8");
const propertyHtml = fs.readFileSync("accommodation-property.html", "utf8");
const docsHtml = fs.readFileSync("accommodation-documents.html", "utf8");
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261129230000_accommodation_production_readiness.sql",
  "utf8"
);
const terms = fs.readFileSync("terms.html", "utf8");
const privacy = fs.readFileSync("privacy.html", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const { PRESENTMENT_COUNT } = require("../lib/stripe-supported-currencies-60.cjs");
const acc = require("../havkar-accommodation.js");

test("Home keeps accommodation tile and is untouched by this PR", () => {
  // Current home uses 12 menu tiles + full-width Profile & Settings bar
  // (Owner replaced the old fifth tile row). This Hotels PR must not edit index.html.
  const tiles = index.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12);
  assert.match(index, /href="accommodation\.html"/);
  assert.match(index, /data-i18n="accommodation"/);
});

test("Owner categories present in public + host property UI", () => {
  for (const cat of [
    "hotel",
    "apartment",
    "villa",
    "rural",
    "holiday_home",
    "guesthouse",
    "hostel",
    "resort",
    "camping",
    "coastal",
    "mountain"
  ]) {
    assert.match(html, new RegExp(`value="${cat}"`));
    assert.match(propertyHtml, new RegExp(`value="${cat}"`));
    assert.ok(acc.MARKETING_TYPES.includes(cat));
  }
});

test("Search filters, save-outside-image, live charge honesty", () => {
  assert.match(html, /id="priceMinInput"/);
  assert.match(html, /id="starsFilter"/);
  assert.match(html, /id="sortFilter"/);
  assert.match(html, /data-amenity="wifi"/);
  assert.match(html, /data-amenity="pets"/);
  assert.match(html, /payableCurrencyCount/);
  assert.match(html, /Live guest charges/);
  assert.match(html, /acc-actions/);
  assert.match(html, /textContent = fav\.classList\.contains\("active"\) \? "Saved" : "Save"/);
  assert.doesNotMatch(html, /sample hotel/i);
  assert.match(css, /--green:#609b38/);
  assert.match(css, /\.listing \.acc-actions/);
});

test("Explore-style luxury grid + stay page + booking still OFF", () => {
  const stay = fs.readFileSync("accommodation-stay.html", "utf8");
  const i18n = fs.readFileSync("havkar-accommodation-i18n.js", "utf8");
  assert.match(html, /acc-pro-bar/);
  assert.match(html, /id="grid3Btn"/);
  assert.match(html, /id="grid2Btn"/);
  assert.match(html, /class="acc-explore"/);
  assert.match(html, /proBookBtn/);
  assert.match(html, /accommodation-stay\.html\?id=/);
  assert.match(css, /\.acc-explore/);
  assert.match(css, /is-cols-2/);
  assert.match(css, /--green-rich:#1b5e20/);
  assert.match(css, /#searchResults\.acc-explore:empty/);
  assert.match(stay, /Guest reviews/);
  assert.match(stay, /Book \(OFF\)/);
  assert.match(stay, /hotels_listing_detail/);
  assert.match(stay, /No guest reviews yet/);
  assert.match(stay, /data-hotels-i18n="1"/);
  assert.match(stay, /havkar-accommodation-i18n\.js/);
  assert.match(stay, /is-stay-missing/);
  assert.doesNotMatch(stay, /sample hotel/i);
  assert.doesNotMatch(stay, /fake review/i);
  assert.match(i18n, /HOTELS_UI/);
  assert.match(i18n, /"HAVKAR Accommodation": "HAVKAR Boende"/);
  assert.match(i18n, /"Book \(OFF\)": "Boka \(AV\)"/);
  assert.match(i18n, /resolvePhrase/);
  assert.match(i18n, /Supplier search is unavailable/);
  assert.match(html, /Payable hotel currencies now:/);
  assert.match(stay, /Host KYC \+ legal gates required before publish\/charge/);
  assert.match(fs.readFileSync("accommodation-status.html", "utf8"), /How review works/);
  assert.match(fs.readFileSync("accommodation-apply.html", "utf8"), /acc-steps/);
  assert.match(fs.readFileSync("havkar-accommodation-ui.js", "utf8"), /Upload at least one ownership, CIN, permit/);
  assert.match(
    fs.readFileSync("supabase/migrations/20261130073000_accommodation_submit_guard_expand.sql", "utf8"),
    /ownership_record/
  );
  assert.match(api, /hotels_listing_detail/);
  assert.match(api, /bookable: false/);
  assert.match(api, /payable_currency_count: 0/);
  assert.equal(acc.identityVerifiedAllowed(), false);
  assert.doesNotMatch(fs.readFileSync("index.html", "utf8"), /acc-pro-bar/);
});

test("Host KYC evidence kinds + manage seasonal/rooms/messenger", () => {
  assert.match(docsHtml, /activity_license/);
  assert.match(docsHtml, /tax_id_record/);
  assert.match(docsHtml, /payout_account_proof/);
  assert.match(docsHtml, /SHA-256 content hash/);
  assert.ok(acc.EVIDENCE_TYPES.includes("activity_license"));
  assert.equal(acc.identityVerifiedAllowed(), false);
  assert.equal(acc.identityReuseSources().stripe_identity_verification_sessions, false);
  assert.equal(acc.identityReuseSources().stripe_connect_kyc, true);
  assert.equal(acc.documentStorageProtection().app_level_kms, false);
  assert.equal(acc.priceDraftChargeable(), false);
  assert.equal(acc.publicationAllowed({ identityStatus: "verified", propertyStatus: "approved", countryPublishEnabled: true }), false);
  assert.match(manageHtml, /saveSeason/);
  assert.match(manageHtml, /Open HAVKAR Messenger/);
  assert.match(manageHtml, /exportIcal/);
  assert.match(manageHtml, /Free calendar export/);
  const ical = acc.buildAvailabilityIcal({
    propertyId: "11111111-1111-1111-1111-111111111111",
    propertyName: "Test Stay",
    days: [
      { stay_date: "2026-12-01", state: "blocked" },
      { stay_date: "2026-12-02", state: "open" }
    ]
  });
  assert.match(ical, /BEGIN:VCALENDAR/);
  assert.match(ical, /DTSTART;VALUE=DATE:20261201/);
  assert.match(ical, /DTEND;VALUE=DATE:20261202/);
  assert.doesNotMatch(ical, /20261202T/);
});

test("API keeps live hotel charges OFF and reports payable_currency_count 0", () => {
  assert.match(api, /payable_currency_count: 0/);
  assert.match(api, /payable_currency_count: payableCurrencyCount/);
  assert.match(api, /const payableCurrencyCount = 0/);
  assert.match(api, /HOTELS_LIVE_BOOKING_OFF/);
  assert.match(api, /public_live_booking: false/);
  assert.match(api, /stars_min/);
  assert.match(api, /distance_km/);
  assert.match(api, /free_cancellation/);
  assert.match(api, /identity_reuse/);
  assert.match(api, /stripe_identity_verification_sessions: false/);
  assert.match(api, /havkar_public_verification_badges/);
  assert.match(api, /marketplace_seller_connect_accounts/);
  assert.equal(PRESENTMENT_COUNT, 133);
});

test("Migration expands categories, seasonal prices, keeps booking gate false", () => {
  assert.match(migration, /'rural'/);
  assert.match(migration, /'hostel'/);
  assert.match(migration, /'coastal'/);
  assert.match(migration, /'mountain'/);
  assert.match(migration, /accommodation_seasonal_prices/);
  assert.match(migration, /activity_license/);
  assert.match(migration, /SELECT false;/);
  assert.match(migration, /publish_enabled/);
});

test("Legal drafts mention accommodation intermediary + gates", () => {
  assert.match(terms, /id="accommodation"/);
  assert.match(terms, /intermediary/);
  assert.match(privacy, /id="accommodation"/);
  assert.match(privacy, /private\/room cameras/i);
});

test("Core gate helpers remain closed", () => {
  assert.equal(acc.identityVerifiedAllowed(), false);
  assert.equal(acc.priceDraftChargeable(), false);
  assert.match(core, /function identityVerifiedAllowed\(\)/);
  assert.match(core, /function priceDraftChargeable\(\)/);
  assert.match(core, /return false;/);
});

test("FINAL activation matrix keeps publish/pay OFF; reviewer ACTIVE", () => {
  const matrix = require("../lib/hotels-activation-matrix.cjs").hotelsActivationMatrix(
    {},
    { published_listings: 0, approved_properties: 1, active_reviewers: 1 }
  );
  assert.equal(matrix.ok, true);
  assert.equal(matrix.public_live_booking, false);
  assert.equal(matrix.hotel_guest_charges, false);
  assert.equal(matrix.payable_currency_count, 0);
  assert.equal(matrix.identityVerifiedAllowed, false);
  assert.equal(matrix.badges_alone_not_legal_kyc, true);
  assert.equal(matrix.capabilities.property_reviewer_decide.status, "ACTIVE");
  assert.equal(matrix.capabilities.italy_public_publish.status, "OFF");
  assert.equal(matrix.capabilities.live_guest_booking.status, "OFF");
  assert.equal(matrix.capabilities.payable_currencies.status, "OFF");
  assert.equal(matrix.inventory.published_listings, 0);
  assert.match(api, /hotels_activation_status/);
  assert.match(html, /activationMatrixNote/);
  assert.match(html, /loadActivationMatrix/);
  assert.doesNotMatch(fs.readFileSync("index.html", "utf8"), /hotels_activation_status/);
  const reviewApi = fs.readFileSync("api/accommodation-review.js", "utf8");
  assert.match(reviewApi, /publish_armed: false/);
  assert.match(reviewApi, /guest_booking_armed: false/);
});

test("Blockers clearance: KYC path, commission proposal, overlap migration, publish readiness", () => {
  const commission = require("../lib/hotels-commission-proposal.cjs");
  assert.equal(commission.hotelsCommissionAppliedNow(), true);
  assert.equal(commission.hotelsCommissionProposal().applied, true);
  assert.equal(commission.hotelsCommissionProposal().host_commission_bps, 1000);
  assert.equal(commission.hotelsCommissionProposal().guest_commission_bps, 0);
  assert.equal(
    commission.hotelsCommissionProposal().owner_confirmation.confirmed,
    true
  );
  assert.equal(
    commission.hotelsCommissionProposal().owner_confirmation.live_charges_still_off,
    true
  );

  const calc = require("../lib/hotels-commission-calc.cjs").calculateHotelsCommission({
    listPriceEur: 100,
    taxEur: 5
  });
  assert.equal(calc.ok, true);
  assert.equal(calc.live_charges, false);
  assert.equal(calc.breakdown.host_commission_eur, 10);
  assert.equal(calc.breakdown.guest_commission_eur, 0);
  assert.equal(calc.breakdown.guest_pays_eur, 105);
  assert.equal(calc.breakdown.host_receives_eur, 90);
  const doubleBlocked = require("../lib/hotels-commission-calc.cjs").calculateHotelsCommission({
    listPriceEur: 100,
    alreadyCommissioned: true
  });
  assert.equal(doubleBlocked.ok, false);
  assert.equal(doubleBlocked.code, "DOUBLE_COMMISSION_BLOCKED");

  const kyc = require("../lib/hotels-host-kyc-readiness.cjs").evaluateHostKycReadiness({
    emailConfirmed: true,
    identityStatus: "not_started",
    connect: {
      has_account: true,
      details_submitted: true,
      charges_enabled: true,
      payouts_enabled: false
    }
  });
  assert.equal(kyc.badges_alone_not_legal_kyc, true);
  assert.equal(kyc.provider_verified_identity_required, true);
  assert.equal(kyc.technical_kyc_ready, true);
  assert.equal(kyc.legal_identity_verified_unlocked, false);
  assert.equal(kyc.stripe_identity_verification_sessions, false);

  const readiness = require("../lib/hotels-publish-readiness.cjs").hotelsPublishReadiness({
    property: { id: "7cd33fda-8621-4125-95cf-bc05e7adae60", property_status: "approved" },
    address: { country_code: "IT", city: "Crotone", street: "Via Lucifero", street_number: "40" },
    cin: { credential_type: "cin", cin_len: 15 },
    evidence_types: [],
    kyc: kyc,
    listing: { publication_status: "draft" },
    italy_publish_enabled: true
  });
  assert.equal(readiness.can_publish_now, false);
  assert.equal(readiness.checks.hotels_commission_owner_ok, true);
  assert.ok(readiness.missing_for_italy_publish.length >= 3);
  assert.ok(
    !readiness.missing_for_italy_publish.some(function (m) {
      return /commission proposal/i.test(m);
    })
  );

  const overlap = fs.readFileSync(
    "supabase/migrations/20261130080000_accommodation_booking_overlap_guard.sql",
    "utf8"
  );
  assert.match(overlap, /accommodation_guest_bookings_no_overlap/);
  assert.match(overlap, /btree_gist/);
  assert.doesNotMatch(overlap, /accommodation_booking_enabled[\s\S]*true/);
  assert.match(api, /hotels_publish_readiness/);
  assert.match(
    api,
    /action === "hotels_publish_readiness"[\s\S]*authenticateUser\(req\)[\s\S]*Owner or active reviewer access required/
  );
  assert.match(api, /hotels_finance_proposal/);
  assert.match(api, /hotels_commission_applied/);
  assert.match(api, /hotels_connect_onboard/);
  assert.match(api, /hotels_commission_quote/);
  assert.match(api, /accommodation-manage\.html\?connect=return/);
  assert.match(terms, /10% host commission/);
  assert.match(terms, /Owner-confirmed rates/);
  assert.match(terms, /Still blank for counsel/);
  assert.match(manageHtml, /startConnectOnboard/);
  assert.match(manageHtml, /hotels_connect_onboard|Start Stripe Connect Express/);
  assert.match(manageHtml, /id="authLinks"/);
  assert.match(manageHtml, /id="emptyHostState"/);
  assert.match(manageHtml, /Register a real stay/);
  assert.match(manageHtml, /href="accommodation-apply\.html"/);
  const manageJs = fs.readFileSync("havkar-accommodation-manage.js", "utf8");
  assert.match(manageJs, /authLinks\.hidden = true/);
  assert.match(manageJs, /showEmptyHostState/);
  assert.match(
    manageJs,
    /No property file is linked to this signed-in account/
  );
  assert.match(manageJs, /Only your own properties appear here/);
  assert.doesNotMatch(
    manageJs,
    /if \(properties\.error \|\| !properties\.data \|\| !properties\.data\.length\) \{\s*show\("No property file was found\."\);/
  );
  assert.equal(acc.identityVerifiedAllowed(), false);

  const adminHtml = fs.readFileSync("admin.html", "utf8");
  assert.match(adminHtml, /id="hotelsOpsPanel"/);
  assert.match(adminHtml, /loadHotelsOpsPanel/);
  assert.match(adminHtml, /hotels_admin_files/);
  assert.match(api, /action === "hotels_admin_files"/);
  assert.match(api, /Primary Owner admin access required/);
  assert.match(api, /is_test_fixture/);

  const testFixture = require("../lib/hotels-test-fixture.cjs");
  assert.equal(
    testFixture.isHotelsTestFixture({
      display_name: "E2E Crotone Flat",
      operator_email: "owner.e2e.1794591957@havkar.test"
    }),
    true
  );
  assert.equal(
    testFixture.isHotelsTestFixture({
      display_name: "Sea View",
      operator_email: "owner-personal-fixture@havkar.test"
    }),
    false
  );
  const oversight = require("../lib/hotels-admin-oversight.cjs").hotelsAdminOversightPayload([
    {
      property_id: "7cd33fda-8621-4125-95cf-bc05e7adae60",
      display_name: "E2E Crotone Flat",
      property_status: "approved",
      operator_email: "owner.e2e.1794591957@havkar.test",
      listing_publication_status: "draft"
    }
  ]);
  assert.equal(oversight.ok, true);
  assert.equal(oversight.ownership_changed, false);
  assert.equal(oversight.rls_weakened, false);
  assert.equal(oversight.public_live_booking, false);
  assert.equal(oversight.files[0].is_test_fixture, true);
  assert.equal(oversight.files[0].publicly_publishable, false);
  assert.match(oversight.files[0].operator_email, /test fixture/i);

  const fixtureMig = fs.readFileSync(
    "supabase/migrations/20261130090000_hotels_test_fixture_publish_block_and_owner_reviewer.sql",
    "utf8"
  );
  assert.match(fixtureMig, /Test fixture listings cannot be publicly published/);
  assert.match(fixtureMig, /9b34b0bb-271a-49ee-aeb7-a9d28be06a06/);
  assert.doesNotMatch(fixtureMig, /operator_id\s*=\s*'873819b8/);
});

test("Activation matrix reflects applied commission but keeps publish/pay OFF", () => {
  const matrix = require("../lib/hotels-activation-matrix.cjs").hotelsActivationMatrix(
    {},
    { published_listings: 0, approved_properties: 1, active_reviewers: 1 }
  );
  assert.equal(matrix.public_live_booking, false);
  assert.equal(matrix.hotel_guest_charges, false);
  assert.equal(matrix.payable_currency_count, 0);
  assert.equal(matrix.identityVerifiedAllowed, false);
  assert.equal(matrix.capabilities.hotels_commission.applied, true);
  assert.equal(matrix.capabilities.hotels_commission.host_commission_percent, 10);
  assert.equal(matrix.capabilities.hotels_commission.guest_commission_percent, 0);
  assert.equal(matrix.capabilities.italy_public_publish.status, "OFF");
  assert.equal(matrix.capabilities.live_guest_booking.status, "OFF");
  assert.doesNotMatch(fs.readFileSync("index.html", "utf8"), /hotels_connect_onboard/);
});

console.log("HOTELS_ACCOMMODATION_PRODUCTION_TEST_OK");
