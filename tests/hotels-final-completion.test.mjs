import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
const manageJs = fs.readFileSync("havkar-accommodation-manage.js", "utf8");
const manageHtml = fs.readFileSync("accommodation-manage.html", "utf8");
const statusHtml = fs.readFileSync("accommodation-status.html", "utf8");
const stayHtml = fs.readFileSync("accommodation-stay.html", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("havkar-accommodation.css", "utf8");

test("Home tiles untouched by Hotels final completion", () => {
  const tiles = index.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12);
  assert.match(index, /href="accommodation\.html"/);
  assert.doesNotMatch(index, /acc-kyc-split/);
  assert.doesNotMatch(index, /hotels_settlement_scaffold/);
});

test("Dual book gates: LIVE_OFF + RPC_OFF + NOT_ARMED remain in handler", () => {
  assert.match(api, /code: "HOTELS_LIVE_BOOKING_OFF"/);
  assert.match(api, /code: "HOTELS_BOOKING_RPC_OFF"/);
  assert.match(api, /code: "HOTELS_BOOKING_NOT_ARMED"/);
  assert.match(api, /havkar_accommodation_booking_enabled/);
  assert.match(api, /anti_double_book_schema: "SCAFFOLDED_ON_PROD"/);
  assert.match(api, /idempotency_supported_when_armed: true/);
});

test("Cancel copy honesty: commission applied, refund blocked", () => {
  assert.match(api, /CANCEL_REQUIRES_REFUND_WORKFLOW/);
  assert.match(
    api,
    /Hotels commission rates are Owner-confirmed \(10% host \/ 0% guest\) but refund\/settlement runbook stays blocked/
  );
  assert.doesNotMatch(
    api,
    /Hotels commission\/refund terms not Owner-confirmed/
  );
});

test("Connect live refresh on hotels_owner_status + manage return sync", () => {
  const sync = require("../lib/hotels-connect-sync.cjs");
  assert.equal(
    sync.shouldSyncHotelsConnect(
      { stripe_account_id: "acct_x", charges_enabled: false },
      {}
    ),
    true
  );
  assert.equal(
    sync.shouldSyncHotelsConnect(
      {
        stripe_account_id: "acct_x",
        charges_enabled: true,
        details_submitted: true
      },
      { syncRequested: true }
    ),
    true
  );
  assert.equal(
    sync.shouldSyncHotelsConnect(
      {
        stripe_account_id: "acct_x",
        charges_enabled: true,
        details_submitted: true
      },
      {}
    ),
    false
  );
  const empty = sync.connectSnapshotFromRow(null);
  assert.equal(empty.has_account, false);
  assert.equal(empty.badges_alone_not_legal_kyc, true);

  assert.match(api, /refreshHotelsConnectAccount/);
  assert.match(api, /hotels-connect-sync\.cjs/);
  assert.match(manageJs, /statusBody\.sync = true/);
  assert.match(manageJs, /connect_return/);
  assert.match(manageJs, /live-refreshed from Stripe/);
  assert.match(manageHtml, /id="connectTechSignal"/);
  assert.match(manageHtml, /id="legalUnlockSignal"/);
  assert.match(manageHtml, /acc-kyc-split/);
  assert.match(css, /\.acc-kyc-split/);
});

test("Settlement scaffold honesty endpoint + lib", () => {
  const scaffold = require("../lib/hotels-settlement-scaffold.cjs").hotelsSettlementScaffold();
  assert.equal(scaffold.ok, true);
  assert.equal(scaffold.live_charges, false);
  assert.equal(scaffold.payable_currency_count, 0);
  assert.equal(scaffold.refund_workflow_armed, false);
  assert.equal(scaffold.settlement_armed, false);
  assert.equal(scaffold.hotels_commission_applied, true);
  assert.equal(scaffold.host_commission_percent, 10);
  assert.equal(scaffold.guest_commission_percent, 0);
  assert.match(api, /hotels_settlement_scaffold/);
});

test("Availability mirror migration scaffolds without arming booking RPC", () => {
  const mig = fs.readFileSync(
    "supabase/migrations/20261130110000_accommodation_booking_availability_mirror.sql",
    "utf8"
  );
  assert.match(mig, /sync_booking_availability/);
  assert.match(mig, /accommodation_availability/);
  assert.match(mig, /quote_held/);
  assert.doesNotMatch(mig, /accommodation_booking_enabled[\s\S]*true/);
  assert.match(
    fs.readFileSync(
      "supabase/migrations/20261130080000_accommodation_booking_overlap_guard.sql",
      "utf8"
    ),
    /accommodation_guest_bookings_no_overlap/
  );
});

test("Italy evidence DB guard + CIN still required before submit", () => {
  const guard = fs.readFileSync(
    "supabase/migrations/20261130073000_accommodation_submit_guard_expand.sql",
    "utf8"
  );
  assert.match(guard, /ownership_record/);
  assert.match(guard, /activity_license/);
  assert.match(guard, /A 15 character CIN is required/);
  assert.match(guard, /Upload at least one ownership/);
});

test("Luxury empty-state honesty: no fake listings / payable=0 copy", () => {
  assert.match(stayHtml, /Hotels payable currencies now: 0/);
  assert.match(stayHtml, /Reviews and photos are never invented/);
  assert.match(stayHtml, /Book \(OFF\)/);
  assert.doesNotMatch(stayHtml, /sample hotel/i);
  assert.doesNotMatch(stayHtml, /fake review/i);
  assert.match(statusHtml, /hostProgressHonesty/);
  assert.match(statusHtml, /badges ≠ KYC/);
  assert.match(manageHtml, /Hotels payable currencies today: 0/);
  assert.equal(
    require("../lib/havkar-module-payments.cjs").hotelsPaymentMethods({}).payable_currency_count,
    0
  );
});

test("Activation matrix includes connect refresh + settlement scaffold OFF", () => {
  const matrix = require("../lib/hotels-activation-matrix.cjs").hotelsActivationMatrix(
    {},
    { published_listings: 0, approved_properties: 1, active_reviewers: 1 }
  );
  assert.equal(matrix.public_live_booking, false);
  assert.equal(matrix.payable_currency_count, 0);
  assert.equal(matrix.capabilities.hotels_commission.applied, true);
  assert.equal(matrix.capabilities.hotels_commission.host_commission_percent, 10);
  assert.equal(matrix.capabilities.hotels_commission.guest_commission_percent, 0);
  assert.equal(matrix.capabilities.connect_live_refresh.status, "ACTIVE");
  assert.equal(matrix.capabilities.settlement_scaffold.status, "SCAFFOLDED_OFF");
  assert.equal(matrix.capabilities.live_guest_booking.status, "OFF");
  assert.equal(matrix.capabilities.italy_public_publish.status, "OFF");
});

test("Commission rates unchanged 10/0", () => {
  const c = require("../lib/hotels-commission-proposal.cjs");
  assert.equal(c.hotelsCommissionAppliedNow(), true);
  assert.equal(c.hotelsCommissionProposal().host_commission_bps, 1000);
  assert.equal(c.hotelsCommissionProposal().guest_commission_bps, 0);
});
