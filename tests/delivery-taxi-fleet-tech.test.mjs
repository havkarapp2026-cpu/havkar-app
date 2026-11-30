import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");

const { deliveryTaxiCompletion } = require("../lib/havkar-delivery-taxi.cjs");
const {
  vicantAdapterStatus,
  vicantSearch,
  vicantBook
} = require("../lib/vicant-adapter.cjs");
const {
  buildDedupeKey,
  notificationHonesty
} = require("../lib/havkar-delivery-notify.cjs");
const { readGates } = require("../lib/havkar-delivery-billing.cjs");
const { HUB_SECTIONS } = require("../lib/havkar-delivery-global.cjs");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("HAS-51 Delivery taxi / airport / fleet technical completion", () => {
  it("keeps HAS-50 Stripe catalog untouched and Checkout OFF", () => {
    const gates = readGates({});
    assert.equal(gates.checkout_enabled, false);
    assert.equal(gates.sales_enabled, false);
    assert.equal(gates.billing_enabled, false);
    const completion = deliveryTaxiCompletion({});
    assert.equal(completion.has50_stripe_catalog_untouched, true);
    assert.equal(completion.stripe_prices_expected, 7);
    assert.equal(completion.checkout_off, true);
    assert.equal(completion.tax_changes_this_release, false);
    assert.equal(completion.xlm_transfers_this_release, false);
    assert.equal(completion.real_charges_this_release, false);
    assert.equal(completion.new_paid_contracts_this_release, false);
    assert.equal(completion.home_tiles_untouched, true);
    assert.equal(completion.payments.payable, 0);
  });

  it("exposes dedicated taxi UI honesty with booking+money OFF", () => {
    const completion = deliveryTaxiCompletion({});
    assert.equal(completion.ok, true);
    assert.equal(completion.taxi.ui.booking_armed, false);
    assert.equal(completion.taxi.ui.money_armed, false);
    assert.equal(completion.taxi.ui.dedicated_panel, "panel-taxi-airport");
    assert.ok(completion.taxi.ui.fields.includes("flight_number"));
    assert.ok(completion.taxi.ui.fields.includes("passenger_count"));
    assert.ok(completion.taxi.ui.fields.includes("luggage_count"));
    assert.ok(completion.taxi.ui.fields.includes("stops"));
    assert.equal(completion.taxi.registration.unapproved_blocked, true);
    assert.equal(completion.taxi.passenger_catalog_all_non_operational, true);
  });

  it("Vicant adapter is architecture-only and refuses live/fake calls", () => {
    const status = vicantAdapterStatus({});
    assert.equal(status.architecture_only, true);
    assert.equal(status.live_http_calls, false);
    assert.equal(status.fake_calls, false);
    assert.equal(status.booking_armed, false);
    assert.ok(status.exit_and_contract_limits.exit_plan_required);
    assert.equal(vicantSearch({ from: "A", to: "B" }).ok, false);
    assert.equal(vicantBook({}).error, "vicant_live_calls_forbidden");
  });

  it("GPS consent + fleet + notifications + maps honesty", () => {
    const completion = deliveryTaxiCompletion({
      HAVKAR_TOMTOM_API_KEY: "test"
    });
    assert.equal(completion.gps.consent_required, true);
    assert.equal(completion.gps.fake_pins_forbidden, true);
    assert.equal(completion.fleet.schema, "delivery_fleet_vehicles");
    assert.equal(completion.notifications.dedupe_key_unique, true);
    assert.equal(completion.notifications.dedupe_scoped_per_user, true);
    assert.equal(completion.fleet.authenticated_status_locked_to_pending, true);
    assert.equal(completion.maps.new_paid_map_vendor, false);
    assert.equal(completion.maps.multi_stop, true);
    assert.equal(completion.maps.saved_routes, true);
    assert.equal(completion.maps.truck_routing.available, true);
    const honesty = notificationHonesty();
    assert.equal(honesty.messenger_safe, true);
    const key = buildDedupeKey({
      event_type: "status_change",
      user_id: "u1",
      delivery_id: 9,
      status: "delivered"
    });
    assert.match(key, /^dlv:status_change:u1:9:delivered:/);
  });

  it("hub passenger sections point to taxi panel; page + migration present", () => {
    const passenger = HUB_SECTIONS.find((s) => s.id === "passenger");
    assert.equal(passenger.panel, "panel-taxi-airport");
    const page = read("delivery.html");
    assert.match(page, /id="panel-taxi-airport"/);
    assert.match(page, /id="hkTaxiIntentForm"/);
    assert.match(page, /id="hkFleetForm"/);
    assert.match(page, /id="hkSaveRouteBtn"/);
    assert.match(page, /id="hkTaxiDriverRegForm"/);
    assert.match(page, /havkar-delivery-taxi-i18n21\.js/);
    assert.match(page, /mergeTaxiPack/);
    assert.doesNotMatch(page, /id="panel-passenger-gated"/);
    const admin = read("admin.html");
    assert.match(admin, /delivery_taxi_owner_list/);
    assert.match(admin, /delivery_taxi_owner_review_fleet/);
    assert.match(admin, /delivery_taxi_owner_doc_url/);
    assert.match(admin, /deliveryTaxiReviewWrap/);
    const migration = read(
      "supabase/migrations/20261130160000_delivery_taxi_fleet_tech.sql"
    );
    assert.match(migration, /delivery_driver_documents/);
    assert.match(migration, /delivery_fleet_vehicles/);
    assert.match(migration, /delivery_taxi_intents/);
    assert.match(migration, /delivery_notification_events/);
    assert.match(migration, /delivery-docs/);
    const harden = read(
      "supabase/migrations/20261130161500_delivery_taxi_security_hardening.sql"
    );
    assert.match(harden, /delivery_notification_events_user_dedupe_unique/);
    assert.match(harden, /delivery_fleet_vehicles_insert_pending/);
    const fleetAudit = read(
      "supabase/migrations/20261130170000_delivery_fleet_owner_review_audit.sql"
    );
    assert.match(fleetAudit, /delivery_owner_review_audit/);
    const api = read("api/create-event-checkout.js");
    assert.match(api, /isDeliveryTaxiRequest/);
    assert.match(api, /havkar-delivery-taxi-api\.cjs/);
    assert.match(api, /delivery_taxi_owner_review_fleet/);
    assert.match(api, /delivery_taxi_owner_doc_url/);
    const home = read("index.html");
    const tiles = home.match(/class="[^"]*menu-item[^"]*"/g) || [];
    assert.equal(tiles.length, 12);
  });

  it("Owner fleet approve requires docs gate and audit; i18n pack covers 20 langs", () => {
    const completion = deliveryTaxiCompletion({});
    assert.equal(completion.fleet.owner_approve_reject, true);
    assert.equal(completion.fleet.docs_required_for_activate, true);
    assert.equal(completion.fleet.no_self_approve, true);
    assert.equal(completion.fleet.audit_log, "delivery_owner_review_audit");
    const apiSrc = read("lib/havkar-delivery-taxi-api.cjs");
    assert.match(apiSrc, /delivery_taxi_owner_review_fleet/);
    assert.match(apiSrc, /DOCS_REQUIRED/);
    assert.match(apiSrc, /delivery_owner_review_audit/);
    assert.match(apiSrc, /createSignedUrl/);
    const i18n = read("havkar-delivery-taxi-i18n21.js");
    assert.match(i18n, /HAVKAR_DELIVERY_TAXI_I18N21/);
    for (const lang of [
      "it","de","fr","es","pt","nl","sv","pl","id","zh","ja","ko","hi","ru","ckb","kmr","tr","ar","fa","ur"
    ]) {
      assert.match(i18n, new RegExp(`"${lang}"\\s*:`));
    }
    assert.match(i18n, /پیش‌نویس تاکسی \/ فرودگاه/);
    assert.match(i18n, /ڕەشنووسی تاکسی \/ فڕۆکەخانە/);
    assert.match(i18n, /Reşnivîsa taksî \/ balafirgehê/);
    assert.equal(completion.taxi.ui.booking_armed, false);
    assert.equal(completion.vicant.live_http_calls, false);
    assert.equal(completion.checkout_off, true);
  });
});
