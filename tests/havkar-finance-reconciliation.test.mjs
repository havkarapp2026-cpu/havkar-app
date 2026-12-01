import assert from "node:assert/strict";
import {
  buildEntryFromStripeEvent,
  assertBalanced
} from "../lib/havkar-finance-ledger.cjs";
import {
  buildAccountingSnapshot,
  isOwnerTestOrVerifyEntry
} from "../lib/havkar-owner-finance-center.cjs";
import {
  KNOWN_LIVE_STRIPE_PAYMENTS,
  KNOWN_STELLAR_MAINNET,
  buildReversalCorrection,
  findDuplicateStripePairs,
  paymentReferenceForEntry,
  enrichTransactionRow
} from "../lib/havkar-finance-reconciliation.cjs";

// HAS-64: PI linked to Checkout Session must NOT post independent revenue
const piWithCs = {
  id: "evt_pi_dup",
  type: "payment_intent.succeeded",
  livemode: true,
  created: Math.floor(Date.now() / 1000),
  data: {
    object: {
      id: "pi_test_dup",
      amount: 100,
      amount_received: 100,
      currency: "eur",
      metadata: { havkar_owner_micro_test: "true", havkar_flow: "services" },
      payment_details: {
        order_reference: "cs_live_test_session_canonical"
      }
    }
  }
};
const skipped = buildEntryFromStripeEvent(piWithCs);
assert.equal(skipped.skipped, true);
assert.match(String(skipped.reason || ""), /checkout_session_is_canonical/);

// PI without Checkout order ref may still post (standalone)
const piSolo = {
  id: "evt_pi_solo",
  type: "payment_intent.succeeded",
  livemode: true,
  created: Math.floor(Date.now() / 1000),
  data: {
    object: {
      id: "pi_test_solo",
      amount: 100,
      amount_received: 100,
      currency: "eur",
      metadata: { havkar_owner_micro_test: "true" }
    }
  }
};
const solo = buildEntryFromStripeEvent(piSolo);
assert.equal(solo.ok, true);
assert.equal(solo.skipped, undefined);

// Duplicate pair detection from known evidence
const fakeEntries = [
  {
    id: 5,
    entry_ref: "JE-cs",
    source_object_id:
      "cs_live_agc70rAeHfac3jFxnn1gPpVshHffQJJzAL1Qullx88AswKX5n197ng9ArI"
  },
  {
    id: 6,
    entry_ref: "JE-pi",
    source_object_id: "pi_3Ueom2ECWiUpELSP1GXvevLy"
  }
];
const pairs = findDuplicateStripePairs(fakeEntries);
assert.equal(pairs.length, 1);
assert.equal(pairs[0].canonical.id, 5);
assert.equal(pairs[0].duplicate.id, 6);

// Reversal correction balances and swaps lines
const rev = buildReversalCorrection(
  {
    id: 6,
    entry_ref: "JE-evt_3Ueom2ECWiUpELSP1PSYA4kj",
    source_object_id: "pi_3Ueom2ECWiUpELSP1GXvevLy",
    currency: "EUR",
    memo: "Owner EUR micro-test PaymentIntent",
    revenue_stream: "other",
    metadata: { stripe_event_type: "payment_intent.succeeded" }
  },
  [
    {
      account_code: "1000",
      debit_cents: 102,
      credit_cents: 0,
      description: "Stripe cash received",
      party_role: "platform"
    },
    {
      account_code: "4300",
      debit_cents: 0,
      credit_cents: 102,
      description: "Owner EUR micro-test PaymentIntent",
      party_role: "platform"
    }
  ]
);
assert.equal(rev.ok, true);
assertBalanced(rev.lines);
assert.equal(rev.entry.event_kind, "correction");
assert.equal(rev.entry.corrects_entry_id, 6);
const revCash = rev.lines.find((l) => l.account_code === "1000");
const revRev = rev.lines.find((l) => l.account_code === "4300");
assert.equal(revCash.credit_cents, 102);
assert.equal(revRev.debit_cents, 102);

// Snapshot nets reversing corrections (no double-count)
const snap = buildAccountingSnapshot({
  entries: [
    {
      id: 5,
      entry_ref: "JE-cs",
      memo: "Owner EUR micro-test / platform verification payment",
      metadata: {},
      revenue_stream: "other",
      reconciliation_status: "matched"
    },
    {
      id: 6,
      entry_ref: "JE-pi",
      memo: "Owner EUR micro-test PaymentIntent",
      metadata: {},
      revenue_stream: "other",
      reconciliation_status: "exception"
    },
    {
      id: 11,
      entry_ref: "JE-HAS64-REV-JE-pi",
      memo: "HAS-64 reverse duplicate",
      metadata: { owner_test: true, adjusting_entry: true },
      revenue_stream: "other",
      event_kind: "correction",
      reconciliation_status: "matched"
    },
    {
      id: 3,
      entry_ref: "JE-stellar",
      memo: "Stellar marketplace settlement",
      metadata: {},
      revenue_stream: "stellar",
      reconciliation_status: "matched"
    }
  ],
  lines: [
    { entry_id: 5, account_code: "4300", debit_cents: 0, credit_cents: 102 },
    { entry_id: 5, account_code: "1000", debit_cents: 102, credit_cents: 0 },
    { entry_id: 6, account_code: "4300", debit_cents: 0, credit_cents: 102 },
    { entry_id: 6, account_code: "1000", debit_cents: 102, credit_cents: 0 },
    { entry_id: 11, account_code: "4300", debit_cents: 102, credit_cents: 0 },
    { entry_id: 11, account_code: "1000", debit_cents: 0, credit_cents: 102 },
    { entry_id: 3, account_code: "4000", debit_cents: 0, credit_cents: 5 },
    { entry_id: 3, account_code: "1050", debit_cents: 5, credit_cents: 0 }
  ],
  accounts: [
    { code: "4300", account_type: "revenue", is_havkar_owned: true },
    { code: "4000", account_type: "revenue", is_havkar_owned: true },
    { code: "1000", account_type: "asset", is_havkar_owned: true },
    { code: "1050", account_type: "asset", is_havkar_owned: true }
  ],
  documents: [],
  sdi_path: { sdi_live_submit_available: false }
});
assert.equal(snap.ledger_revenue_credits_cents, 107);
assert.equal(snap.owner_test_revenue_cents, 102);
assert.equal(snap.commercial_revenue_cents, 5);
assert.equal(snap.unreconciled_count, 0);

assert.equal(KNOWN_LIVE_STRIPE_PAYMENTS.length >= 7, true);
assert.equal(KNOWN_STELLAR_MAINNET.length, 2);
assert.equal(
  isOwnerTestOrVerifyEntry({
    memo: "Owner Jobs EUR 1.00 micro-test PaymentIntent",
    metadata: { owner_test: true }
  }),
  true
);
assert.equal(
  isOwnerTestOrVerifyEntry({
    entry_ref: "JE-HAS64-BF-pi_3UKBgqECWiUpELSP05v5g8Qq",
    memo: "Event ticket live Stripe payment",
    metadata: { has64_backfill: true, owner_test: false }
  }),
  false
);
assert.equal(
  isOwnerTestOrVerifyEntry({
    entry_ref: "JE-HAS64-BF-pi_3UeUqAECWiUpELSP1tMJox36",
    memo: "Owner Jobs EUR 1.00 micro-test PaymentIntent",
    metadata: { has64_backfill: true, owner_test: true }
  }),
  true
);

const row = enrichTransactionRow(
  {
    id: 1,
    entry_ref: "JE-x",
    source_system: "stripe_live",
    source_object_id: "pi_abc",
    reconciliation_status: "matched",
    metadata: { payment_intent: "pi_abc" },
    eur_amount_cents: 100,
    memo: "Owner EUR micro-test"
  },
  null
);
assert.equal(row.payment_reference, "pi_abc");
assert.equal(row.amount_cents, 100);
assert.equal(row.source, "stripe_live");
assert.equal(row.accounting_role, "owner_test");
assert.equal(
  paymentReferenceForEntry({
    metadata: { stellar_tx_hash: "aa".repeat(32) }
  }),
  "aa".repeat(32)
);

// Stellar / null header amount must resolve from journal lines (not silent 0).
const stellarEnriched = enrichTransactionRow(
  {
    id: 3,
    entry_ref: "JE-stellar",
    source_system: "stellar_mainnet",
    reconciliation_status: "matched",
    metadata: { stellar_tx_hash: "aa".repeat(32) },
    eur_amount_cents: null,
    original_amount_cents: null,
    memo: "Stellar marketplace settlement"
  },
  {
    "3": [
      { entry_id: 3, account_code: "4000", debit_cents: 0, credit_cents: 5 },
      { entry_id: 3, account_code: "1050", debit_cents: 5, credit_cents: 0 }
    ]
  }
);
assert.equal(stellarEnriched.amount_cents, 5);
assert.equal(stellarEnriched.amount_basis, "journal_revenue_net");
assert.notEqual(stellarEnriched.amount_basis, "unknown_missing");

const stellarBlind = enrichTransactionRow(
  {
    id: 3,
    entry_ref: "JE-stellar",
    eur_amount_cents: null,
    original_amount_cents: null,
    memo: "Stellar marketplace settlement",
    metadata: {}
  },
  null
);
assert.equal(stellarBlind.amount_cents, null);
assert.equal(stellarBlind.amount_basis, "unknown_missing");
assert.match(String(stellarBlind.amount_explanation), /AMOUNT_UNKNOWN|AMOUNT_UNKNOWN/i);

const dupRow = enrichTransactionRow(
  {
    id: 6,
    entry_ref: "JE-dup",
    reconciliation_status: "exception",
    metadata: { accounting_duplicate_superseded: true },
    eur_amount_cents: 102
  },
  null
);
assert.equal(dupRow.entry_class, "duplicate_exception_retained");
assert.equal(dupRow.is_duplicate_exception, true);

const adjRow = enrichTransactionRow(
  {
    id: 15,
    entry_ref: "JE-HAS64-REV-x",
    event_kind: "correction",
    metadata: { adjusting_entry: true, reversed_entry_ref: "JE-dup" },
    eur_amount_cents: 102
  },
  null
);
assert.equal(adjRow.entry_class, "adjusting_reversal");
assert.equal(adjRow.is_adjusting_entry, true);
assert.equal(adjRow.linked_entry_ref, "JE-dup");

assert.ok(snap.snapshot_fingerprint);
assert.equal(snap.adjusting_reversal_count, 1);
assert.equal(snap.duplicate_exception_count, 1);

console.log("havkar-finance-reconciliation.test.mjs OK");
