import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const policy = require("../lib/havkar-giovanni-forfettario-policy.cjs");
const fx = require("../lib/havkar-finance-fx-recording.cjs");
const {
  periodBounds,
  buildIncomeSplitSummary,
  buildAccountingSnapshot,
  BOLLO_THRESHOLD_CENTS,
  shouldApplyBollo
} = require("../lib/havkar-owner-finance-center.cjs");

test("Bollo boundary: 77.46 / 77.47 no stamp; 77.48 applies", () => {
  assert.equal(BOLLO_THRESHOLD_CENTS, 7747);
  const modes = ["unset", "havkar_pays", "customer_charged"];
  for (const mode of modes) {
    assert.equal(
      policy.evaluateBollo({ subject_amount_cents: 7746, bollo_payer_mode: mode })
        .applies,
      false,
      "7746 " + mode
    );
    assert.equal(
      policy.evaluateBollo({ subject_amount_cents: 7747, bollo_payer_mode: mode })
        .applies,
      false,
      "7747 equal threshold must NOT apply " + mode
    );
    assert.equal(
      policy.evaluateBollo({ subject_amount_cents: 7748, bollo_payer_mode: mode })
        .applies,
      true,
      "7748 " + mode
    );
  }
  // Legacy shouldApplyBollo still gated by confirmation flags
  assert.equal(
    shouldApplyBollo(7748, {
      classification: "exempt_forfettario_domestic",
      bollo_policy_confirmed: true
    }),
    true
  );
  assert.equal(
    shouldApplyBollo(7747, {
      classification: "exempt_forfettario_domestic",
      bollo_policy_confirmed: true
    }),
    false
  );
});

test("periodBounds supports day/month/year", () => {
  const now = Date.parse("2026-12-12T12:00:00.000Z");
  const day = periodBounds("day", null, null, now);
  const month = periodBounds("month", null, null, now);
  const year = periodBounds("year", null, null, now);
  assert.equal(day.period, "day");
  assert.equal(month.period, "month");
  assert.equal(year.period, "year");
  assert.ok(new Date(day.from) < new Date(day.to));
  assert.ok(new Date(month.from) < new Date(month.to));
  assert.ok(new Date(year.from) < new Date(year.to));
});

test("periodBounds ignores literal null date filters", () => {
  const now = Date.parse("2026-12-12T12:00:00.000Z");
  const bounds = periodBounds("month", "null", "null", now);
  assert.equal(bounds.to, "2026-12-12T12:00:00.000Z");
  assert.equal(bounds.from, "2026-11-12T12:00:00.000Z");
  const empty = periodBounds("month", "", "", now);
  assert.equal(empty.from, bounds.from);
  assert.equal(empty.to, bounds.to);
});

test("Income split separates HAVKAR income, flow-through, fees, refunds, ceiling", () => {
  const snap = buildAccountingSnapshot({
    entries: [],
    linesByEntryId: {},
    documents: [],
    period: { period: "month", from: "2026-11-12", to: "2026-12-12" },
    sdiPath: { sdi_live_submit_available: false }
  });
  // Inject synthetic nets via direct object
  const synthetic = Object.assign({}, snap, {
    ledger_revenue_credits_cents: 580000,
    commercial_revenue_cents: 500000,
    owner_test_revenue_cents: 80000,
    processor_fees_cents: 3200,
    refunds_cents: 499,
    flow_through_liability_cents: 70000,
    by_stream: {
      ads: { havkar_revenue_cents: 400000 },
      events: { havkar_revenue_cents: 50000 },
      ai_subscriptions: { havkar_revenue_cents: 10000 }
    }
  });
  const split = buildIncomeSplitSummary(synthetic);
  assert.equal(split.havkar_real_income_cents, 500000);
  assert.equal(split.forfettario_ceiling.ytd_havkar_income_cents, 500000);
  assert.equal(split.payment_processing_costs_cents, 3200);
  assert.equal(split.refunds_cents, 499);
  assert.equal(split.customer_supplier_owned_received_cents, 70000);
  assert.equal(split.subscription_income_cents, 10000);
  assert.equal(split.forfettario_ceiling.ceiling_eur, 85000);
  assert.ok(split.exports_available.includes("PDF"));
  assert.ok(split.exports_available.includes("CSV"));
  assert.ok(split.exports_available.includes("XML"));
});

test("FX recording: EUR identity + non-EUR requires rate/source/date", () => {
  const eur = fx.buildFxRecording({
    currency: "EUR",
    original_amount_cents: 3000,
    conversion_date: "2026-12-12"
  });
  assert.equal(eur.ok, true);
  assert.equal(eur.exchange_rate, 1);
  assert.equal(eur.eur_equivalent_cents, 3000);
  assert.equal(eur.rate_source, "same_currency_eur");

  const blocked = fx.buildFxRecording({
    currency: "USD",
    original_amount_cents: 1000
  });
  assert.equal(blocked.ok, false);

  const usd = fx.buildFxRecording({
    currency: "USD",
    original_amount_cents: 10000,
    exchange_rate: 0.92,
    rate_source: "processor_settlement",
    conversion_date: "2026-12-12"
  });
  assert.equal(usd.ok, true);
  assert.equal(usd.transaction_currency, "USD");
  assert.equal(usd.exchange_rate, 0.92);
  assert.equal(usd.conversion_date, "2026-12-12");
  assert.equal(usd.eur_equivalent_cents, 9200);
  assert.equal(usd.accountant_approved, true);
  assert.equal(usd.xml_currency, "EUR");
  assert.equal(usd.rate_date, "2026-12-12");
});

test("Bollo payer default remains unset / official_ready false when unset", () => {
  const b = policy.evaluateBollo({
    subject_amount_cents: 10000,
    bollo_payer_mode: "unset"
  });
  assert.equal(b.payer_mode, "unset");
  assert.equal(b.official_ready, false);
  assert.equal(policy.BOLLO.default_payer_mode, "unset");
});
