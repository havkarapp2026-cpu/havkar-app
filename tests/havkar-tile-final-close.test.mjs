import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  buildHomeTileFinalClose,
  STATUS
} = require("../lib/havkar-tile-final-close.cjs");
const {
  buildCurrencyPaymentCompletion
} = require("../lib/havkar-currency-payment-completion.cjs");
const {
  hotelsCommissionProposal
} = require("../lib/hotels-commission-proposal.cjs");

const close = buildHomeTileFinalClose(
  {
    HAVKAR_REAL_PAYMENTS_ENABLED: "true",
    HAVKAR_STRIPE_LIVE_ENABLED: "true",
    HAVKAR_JOB_PAYMENTS_ENABLED: "true",
    HAVKAR_SERVICE_PAYMENTS_ENABLED: "true",
    HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: "true",
    HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED: "true",
    HAVKAR_STELLAR_MAINNET_DESTINATION: "GTESTDESTINATIONACCOUNTXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
  },
  {
    stripe_account_ok: true,
    webhook_required_events_match: true,
    capability_probed_accepted: 0
  }
);

assert.equal(close.ok, true);
assert.equal(close.home_tile_count, 12);
assert.equal(close.tiles.length, 12);
assert.equal(close.home_page_untouched, true);
assert.equal(close.evidence.proven_payable_currency_count, 0);
assert.equal(close.evidence.live_charge_arming_this_change, false);
assert.equal(close.evidence.real_xlm_transfers_this_run, false);
assert.equal(close.counts.real_pay_possible_tiles, 0);
assert.ok(close.counts.final_verified >= 4);
assert.ok(close.counts.in_progress >= 1);

const byId = Object.fromEntries(close.tiles.map((t) => [t.id, t]));
for (const id of [
  "buy-sell",
  "jobs",
  "services",
  "wallet",
  "tickets",
  "accommodation",
  "ads",
  "delivery",
  "events",
  "messenger",
  "havkar-ai",
  "health"
]) {
  assert.ok(byId[id], "missing tile " + id);
}

assert.equal(byId.messenger.status, STATUS.FINAL_VERIFIED);
assert.equal(byId.delivery.status, STATUS.FINAL_VERIFIED);
assert.equal(byId.accommodation.status, STATUS.FINAL_VERIFIED);
assert.equal(byId.health.status, STATUS.FINAL_VERIFIED);
assert.equal(byId.ads.status, STATUS.FINAL_VERIFIED);
assert.equal(byId.messenger.real_pay_possible, false);
assert.equal(byId.accommodation.real_pay_possible, false);
assert.equal(byId.jobs.real_pay_possible, false);
assert.equal(byId.jobs.owner_flag_armed, true);

const hotelsFin = hotelsCommissionProposal();
assert.equal(close.hotels_commission.host_percent, 10);
assert.equal(close.hotels_commission.guest_percent, 0);
assert.equal(close.hotels_commission.applied, hotelsFin.applied);

const completion = buildCurrencyPaymentCompletion({
  HAVKAR_REAL_PAYMENTS_ENABLED: "true",
  HAVKAR_STRIPE_LIVE_ENABLED: "true",
  HAVKAR_JOB_PAYMENTS_ENABLED: "true",
  HAVKAR_SERVICE_PAYMENTS_ENABLED: "true",
  STRIPE_WEBHOOK_SECRET: "whsec_test"
});
assert.equal(completion.version, "tile-final-close-1");
assert.equal(completion.counts.payable_total, 0);
assert.equal(completion.live_charge_arming, false);
assert.equal(completion.hotels.host_commission_percent, 10);
assert.equal(completion.hotels.guest_commission_percent, 0);
assert.ok(completion.home_tiles);
assert.equal(completion.home_tiles.home_tile_count, 12);
assert.ok(completion.totals.final_verified_tiles >= 4);

const jobsSection = completion.sections.find((s) => s.id === "jobs");
assert.ok(jobsSection);
assert.equal(jobsSection.payable_now, false);
assert.equal(jobsSection.owner_flag_armed, true);
assert.ok(
  !jobsSection.blockers.includes("HAVKAR_JOB_PAYMENTS_ENABLED"),
  "stale flag blocker must not appear when Jobs flag is armed"
);

const index = fs.readFileSync("index.html", "utf8");
const menuItems = index.match(/class="menu-item"/g) || [];
assert.equal(menuItems.length, 12);

const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
assert.match(api, /tile_final_close/);
assert.match(api, /tax_vat_fields_readable/);

console.log("HAVKAR_TILE_FINAL_CLOSE_TEST_OK");
