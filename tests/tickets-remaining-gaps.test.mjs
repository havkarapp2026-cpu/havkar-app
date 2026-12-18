import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PRESENTMENT_COUNT } = require("../lib/stripe-supported-currencies-60.cjs");
const { buildTicketsSalesReadiness } = require("../lib/tickets-sales-readiness.cjs");

const tickets = fs.readFileSync("tickets.html", "utf8");
const home = fs.readFileSync("havkar-tickets-home.js", "utf8");
const i18n = fs.readFileSync("havkar-tickets-public-i18n.js", "utf8");
const selectSrc = fs.readFileSync("havkar-currency-select.js", "utf8");
const owner = fs.readFileSync("lib/tickets-owner-api.cjs", "utf8");
const fraudOwner = fs.readFileSync("lib/duffel-fraud-owner-api.cjs", "utf8");
const delivery = fs.readFileSync("delivery.html", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261217100000_secure_backup_tables_rls.sql", "utf8");

assert.equal(PRESENTMENT_COUNT, 133);
assert.match(tickets, /placeholder="Rome"/);
assert.match(tickets, /data-hk-theme-slot/);
assert.match(tickets, /tickets-date-hint/);
assert.match(tickets, /id="ticketsMoreTools"/);
assert.doesNotMatch(tickets, /More travel tools/);
assert.doesNotMatch(tickets, /They are not taxi or transfer booking/);
assert.match(tickets, /data-ticket-type="hotel"/);
assert.match(tickets, /data-ticket-type="cameras"/);
assert.match(tickets, /data-ticket-type="combined"/);
assert.doesNotMatch(tickets, /data-ticket-type="taxi"/);
assert.match(tickets, /133 currencies \+ XLM/);
assert.match(home, /formatTicketDate/);
assert.match(home, /emptyDatePattern/);
assert.match(tickets, /tickets-date-face/);
assert.match(home, /applyCityPlaceholders/);
assert.match(home, /fa-IR/);
assert.match(home, /ar-IQ/);
assert.match(home, /tr-TR/);
assert.match(home, /placeholder", "MXP"/);
assert.match(home, /placeholder", "FCO"/);
assert.match(i18n, /fa: "رم"/);
assert.match(i18n, /fa: "FCO"/);
assert.match(i18n, /fa: "کشور، شهر، جاده، ساحل…"/);
assert.match(i18n, /fa: "جستجوی نام \/ شهر \/ کشور"/);
assert.match(i18n, /zh: "标题、城市、国家"/);
assert.match(i18n, /it: "Roma"/);
assert.match(i18n, /zh: "罗马"/);
assert.match(selectSrc, /Rates updated/);
assert.match(owner, /fraud_alert_contact_registered_internally: true/);
assert.match(owner, /fraud_alert_email_sent: false/);
assert.match(fraudOwner, /external_duffel_request_sent: false/);
assert.match(migration, /FORCE ROW LEVEL SECURITY/);
assert.match(migration, /_backup_profiles_phone_20261212/);
assert.match(migration, /_backup_messenger_notify_prefs_20261212/);
assert.doesNotMatch(migration, /DROP TABLE|DELETE FROM|TRUNCATE/i);
assert.match(delivery, /panel-taxi-airport/);

const sandbox = { console, window: {} };
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.runInNewContext(i18n, sandbox);
assert.equal(typeof sandbox.HAVKAR_UI_I18N21, "undefined");

const ready = buildTicketsSalesReadiness({
  DUFFEL_ACCESS_TOKEN: "duffel_test_example"
});
assert.equal(ready.customer_sales_possible, false);
assert.equal(ready.counts.displayable_fiat, 133);
assert.equal(ready.counts.payable_tickets, 0);
assert.equal(ready.counts.refundable_tickets, 0);
assert.equal(ready.counts.settleable_tickets, 0);
assert.equal(ready.xlm.tickets_payment_enabled, false);

console.log("TICKETS_REMAINING_GAPS_TEST_OK");
