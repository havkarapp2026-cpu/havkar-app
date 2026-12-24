"use strict";

/**
 * HAS-64 Owner Finance reconciliation.
 * Matches Stripe + Stellar evidence to ledger entries.
 * Never deletes rows; duplicate revenue fixed via reversing corrections.
 * Never creates charges, refunds, or XLM transfers.
 */

const {
  buildPlatformPaymentEntry,
  enrichEntryClassification,
  postJournalEntry,
  assertBalanced,
  line
} = require("./havkar-finance-ledger.cjs");

function isOwnerTestOrVerifyEntry(entry) {
  const e = entry || {};
  const meta = e.metadata || {};
  if (
    meta.ads_live_verify === true ||
    meta.ads_live_verify === "true" ||
    meta.has59_backfill === true ||
    meta.owner_test === true ||
    meta.owner_verify === true ||
    meta.live_verify === true ||
    meta.havkar_owner_micro_test === true ||
    meta.havkar_owner_jobs_micro_test === true
  ) {
    return true;
  }
  if (meta.has64_backfill === true && meta.owner_test === false) {
    return false;
  }
  if (meta.has64_backfill === true && meta.owner_test === true) {
    return true;
  }
  const memo = String(e.memo || "");
  if (
    /HAS-59|ads_live_verify|micro-test|live verify|verification payment|card path verification|Owner EUR|Owner Jobs|HAS-64 reverse duplicate/i.test(
      memo
    )
  ) {
    return true;
  }
  const ref = String(e.entry_ref || "");
  if (/JE-HAS59-/i.test(ref)) return true;
  if (/JE-HAS64-BF-/i.test(ref) && meta.owner_test === true) return true;
  if (/JE-HAS64-REV-/i.test(ref)) return true;
  return false;
}

/**
 * Known live Stripe PaymentIntents observed on acct_1UJwZZECWiUpELSP (HAS-64 inventory).
 * Used for offline-safe reconciliation evidence; never invents amounts.
 */
const KNOWN_LIVE_STRIPE_PAYMENTS = Object.freeze([
  {
    payment_intent: "pi_3Ua6DsECWiUpELSP1V4T6Mqr",
    checkout_session: "cs_live_a1ijbbAluU1PTgocFafYfbqt6JA5Eq7HOcQgPGJVG8YGMBk6td8e6WPnSH",
    charge: "ch_3Ua6DsECWiUpELSP1mrdV81G",
    amount_cents: 100,
    currency: "EUR",
    occurred_at: "2026-11-10T03:59:52.000Z",
    owner_test: true,
    revenue_stream: "other",
    memo: "Owner EUR 1.00 live card path verification",
    webhook_event: "evt_1Ua6E1ECWiUpELSPhjQiUCB0"
  },
  {
    payment_intent: "pi_3Ub402ECWiUpELSP0OGdWcg0",
    checkout_session: "cs_live_acAyvSWGQ04S08JeGzScCMnEws49FUGDniJokARdluHx5tTJr2gzROBarN",
    charge: "ch_3Ub402ECWiUpELSP0UeTKUH3",
    amount_cents: 100,
    currency: "EUR",
    occurred_at: "2026-11-12T19:49:39.000Z",
    owner_test: true,
    revenue_stream: "other",
    memo: "Owner EUR 1.00 live card path verification",
    webhook_event: "evt_1Ub409ECWiUpELSPvGaCAGEc"
  },
  {
    payment_intent: "pi_3UeUqAECWiUpELSP1tMJox36",
    checkout_session: "cs_live_agJ8I6HK0zDZQMYSPtt2az74cj7Oh1FXGJ87I9uf1ZFe8TEw28QFLza0En",
    charge: "py_3UeUqAECWiUpELSP1cU1M6TE",
    amount_cents: 100,
    currency: "EUR",
    occurred_at: "2026-11-22T07:05:34.000Z",
    owner_test: true,
    revenue_stream: "jobs",
    revenue_account_code: "4500",
    memo: "Owner Jobs EUR 1.00 micro-test PaymentIntent",
    webhook_event: "evt_3UeUqAECWiUpELSP1GSJcu2b",
    missing_from_ledger: true
  },
  {
    payment_intent: "pi_3Ueom2ECWiUpELSP1GXvevLy",
    checkout_session: "cs_live_agc70rAeHfac3jFxnn1gPpVshHffQJJzAL1Qullx88AswKX5n197ng9ArI",
    charge: "ch_3Ueom2ECWiUpELSP1ynsU4wK",
    amount_cents: 102,
    currency: "EUR",
    occurred_at: "2026-11-23T04:22:45.000Z",
    owner_test: true,
    revenue_stream: "buysell",
    memo: "Owner marketplace EUR micro-test Checkout",
    webhook_event_cs: "evt_1Ueom9ECWiUpELSPxBZR3iZe",
    webhook_event_pi: "evt_3Ueom2ECWiUpELSP1PSYA4kj",
    duplicate_pair: true
  },
  {
    payment_intent: "pi_3UepmzECWiUpELSP106fev3g",
    checkout_session: "cs_live_agD3e4jMu96y7lJ4ilPxdcqadFL8iY9nndbxzG8Llj20P0wQtqWi1yzZEi",
    charge: "ch_3UepmzECWiUpELSP1GrnqYTD",
    amount_cents: 100,
    currency: "EUR",
    occurred_at: "2026-11-23T05:27:48.000Z",
    owner_test: true,
    revenue_stream: "services",
    memo: "Owner services EUR micro-test Checkout",
    webhook_event_cs: "evt_1Uepn6ECWiUpELSPE8TxClh8",
    webhook_event_pi: "evt_3UepmzECWiUpELSP1FyJlGT0",
    duplicate_pair: true
  },
  {
    payment_intent: "pi_3UhmkFECWiUpELSP0WgC9OGf",
    checkout_session: "cs_live_aglxianSzl11Btw4kJbvfm9tVsYOyLn1XMzVWhFJRbVhMogsklFr1TMK7F",
    charge: "ch_3UhmkFECWiUpELSP0qv0BCft",
    refund: "re_3UhmkFECWiUpELSP01doMl7g",
    amount_cents: 499,
    currency: "EUR",
    occurred_at: "2026-12-01T08:49:13.000Z",
    owner_test: true,
    revenue_stream: "ads",
    memo: "HAS-59 Ads Italy BASIC live verify",
    fully_refunded: true
  },
  {
    payment_intent: "pi_3UKBgqECWiUpELSP05v5g8Qq",
    checkout_session: "cs_live_a1qpTYzUDbahuStzDULo8fmFcTK9iMS79YI9PMVBPhZjVEnTlgvO9avjcw",
    charge: "ch_3UKBgqECWiUpELSP0yBNDJRv",
    amount_cents: 100,
    currency: "EUR",
    occurred_at: "2026-09-27T06:36:00.000Z",
    owner_test: false,
    revenue_stream: "events",
    revenue_account_code: "4200",
    memo: "Event ticket live Stripe payment",
    missing_from_ledger: true,
    note: "Pre-finance-ledger live ticket PI; commercial revenue €1.00"
  }
]);

const KNOWN_STELLAR_MAINNET = Object.freeze([
  {
    tx_hash: "92781d576093b96e2a92295bc731f555dede8838b0624f61ed20522fdf4c8811",
    intent_id: "39f59f21-ddd3-45ee-927a-87e6efc56641",
    amount_eur_cents_book: 102,
    commission_cents: 5,
    flow: "marketplace",
    occurred_at: "2026-11-09T18:29:12.000Z"
  },
  {
    tx_hash: "ed0971ed6af58f1681d2960c78497fbd8b8f198bc07b317cae9f808e127081c8",
    intent_id: "b04c1d25-46ac-4d22-b506-6127fb611007",
    amount_eur_cents_book: 100,
    commission_cents: 100,
    flow: "jobs_listing",
    occurred_at: "2026-11-22T08:03:11.000Z"
  }
]);

function paymentReferenceForEntry(entry) {
  const e = entry || {};
  const meta = e.metadata || {};
  if (meta.stellar_tx_hash) return String(meta.stellar_tx_hash);
  if (meta.payment_intent) return String(meta.payment_intent);
  if (meta.reverses_payment_intent) return String(meta.reverses_payment_intent);
  if (meta.refund_id) return String(meta.refund_id);
  const oid = String(e.source_object_id || "");
  if (oid.indexOf("pi_") === 0 || oid.indexOf("cs_") === 0) return oid;
  if (/^[a-f0-9]{64}$/i.test(oid)) return oid;
  return oid || String(e.entry_ref || "");
}

/**
 * Resolve display/export amount for a journal entry.
 * Prefer explicit EUR fields, then already-enriched amount, then journal lines.
 * Never silently invent revenue; returns basis + explanation for audit exports.
 */
function resolveEntryAmount(entry, linesByEntryId) {
  const e = entry || {};
  const meta = e.metadata || {};

  if (e.eur_amount_cents != null && e.eur_amount_cents !== "") {
    return {
      amount_cents: Number(e.eur_amount_cents),
      amount_basis: "eur_amount_cents",
      amount_explanation: "Header eur_amount_cents"
    };
  }
  if (e.original_amount_cents != null && e.original_amount_cents !== "") {
    return {
      amount_cents: Number(e.original_amount_cents),
      amount_basis: "original_amount_cents",
      amount_explanation: "Header original_amount_cents"
    };
  }
  if (
    e.amount_cents != null &&
    e.amount_cents !== "" &&
    e.amount_basis &&
    e.amount_basis !== "unknown_missing"
  ) {
    return {
      amount_cents: Number(e.amount_cents),
      amount_basis: String(e.amount_basis),
      amount_explanation:
        e.amount_explanation || "Preserved previously enriched amount"
    };
  }

  const lines = (linesByEntryId && linesByEntryId[String(e.id)]) || [];
  if (lines.length) {
    let revenueNet = 0;
    let debitTotal = 0;
    let creditTotal = 0;
    lines.forEach(function (l) {
      const debit = Number(l.debit_cents || 0);
      const credit = Number(l.credit_cents || 0);
      debitTotal += debit;
      creditTotal += credit;
      // Revenue codes 4xxx (owned HAVKAR revenue in chart of accounts).
      if (/^4\d{3}$/.test(String(l.account_code || ""))) {
        revenueNet += credit - debit;
      }
    });
    if (revenueNet !== 0) {
      return {
        amount_cents: Math.abs(revenueNet),
        amount_basis: "journal_revenue_net",
        amount_explanation:
          "Derived from revenue lines (credit-debit); sign via entry_class/event_kind"
      };
    }
    const balanced = Math.max(debitTotal, creditTotal);
    if (balanced !== 0) {
      return {
        amount_cents: balanced,
        amount_basis: "journal_line_totals",
        amount_explanation: "Derived from balanced journal debit/credit totals"
      };
    }
  }

  if (meta.stripe_amount_cents != null) {
    return {
      amount_cents: Number(meta.stripe_amount_cents),
      amount_basis: "metadata_stripe_amount_cents",
      amount_explanation: "Fallback metadata.stripe_amount_cents"
    };
  }

  return {
    amount_cents: null,
    amount_basis: "unknown_missing",
    amount_explanation:
      "AMOUNT_UNKNOWN — no eur_amount_cents/original_amount_cents/journal lines; do not treat as zero revenue"
  };
}

function amountCentsForEntry(entry, linesByEntryId) {
  const resolved = resolveEntryAmount(entry, linesByEntryId);
  return resolved.amount_cents == null ? 0 : resolved.amount_cents;
}

function classifyEntryAuditClass(entry) {
  const e = entry || {};
  const meta = e.metadata || {};
  if (
    meta.adjusting_entry === true ||
    meta.reverses_duplicate === true ||
    e.event_kind === "correction" ||
    /^JE-HAS64-REV-/i.test(String(e.entry_ref || ""))
  ) {
    return "adjusting_reversal";
  }
  if (
    meta.accounting_duplicate_superseded === true ||
    e.reconciliation_status === "exception"
  ) {
    return "duplicate_exception_retained";
  }
  if (e.event_kind === "refund" || /refund/i.test(String(e.memo || ""))) {
    return "refund";
  }
  if (meta.has64_backfill === true) {
    return "backfill_matched";
  }
  return "canonical";
}

function moneyDirectionForEntry(entry) {
  const e = entry || {};
  const kind = String(e.event_kind || "");
  const entryClass = classifyEntryAuditClass(e);
  if (
    kind === "refund" ||
    kind === "cancel" ||
    entryClass === "refund" ||
    entryClass === "adjusting_reversal"
  ) {
    return "out";
  }
  if (
    kind === "payment_success" ||
    kind === "revenue" ||
    kind === "commission" ||
    kind === "settlement"
  ) {
    return "in";
  }
  return "none";
}

function enrichTransactionRow(entry, linesByEntryId) {
  const e = entry || {};
  const meta = e.metadata || {};
  const resolved = resolveEntryAmount(e, linesByEntryId);
  const entryClass = classifyEntryAuditClass(e);
  return Object.assign({}, e, {
    accounting_role: isOwnerTestOrVerifyEntry(e) ? "owner_test" : "commercial",
    payment_reference: paymentReferenceForEntry(e),
    amount_cents: resolved.amount_cents,
    amount_basis: resolved.amount_basis,
    amount_explanation: resolved.amount_explanation,
    entry_class: entryClass,
    operation_type: e.event_kind || entryClass || "unknown",
    money_direction: moneyDirectionForEntry(e),
    is_adjusting_entry:
      entryClass === "adjusting_reversal" || meta.adjusting_entry === true,
    is_duplicate_exception: entryClass === "duplicate_exception_retained",
    linked_entry_ref:
      meta.reversed_entry_ref ||
      meta.canonical_entry_ref ||
      meta.reverses_payment_intent ||
      null,
    source: e.source_system || null,
    reconciliation_status: e.reconciliation_status || "unreconciled"
  });
}

/**
 * Reverse every line of an existing entry (auditable correction; no deletes).
 */
function buildReversalCorrection(entry, lines, options) {
  const opts = options || {};
  if (!entry || !entry.id) return { ok: false, error: "missing_entry" };
  const srcLines = lines || [];
  if (!srcLines.length) return { ok: false, error: "missing_lines" };
  const reversed = srcLines.map(function (l) {
    return line(
      l.account_code,
      Number(l.credit_cents || 0),
      Number(l.debit_cents || 0),
      "HAS-64 reverse duplicate: " + (l.description || entry.memo || ""),
      { role: l.party_role || "platform", user_id: l.party_user_id || null }
    );
  });
  assertBalanced(reversed);
  const amount = srcLines.reduce(function (s, l) {
    return s + Number(l.debit_cents || 0);
  }, 0);
  return {
    ok: true,
    entry: {
      entry_ref:
        opts.entry_ref ||
        "JE-HAS64-REV-" + String(entry.entry_ref || entry.id).slice(0, 40),
      source_system: "manual_owner",
      source_event_id: opts.source_event_id || "has64-rev-" + entry.id,
      source_object_id: entry.source_object_id || null,
      occurred_at: opts.occurred_at || new Date().toISOString(),
      currency: String(entry.currency || "EUR").toUpperCase(),
      memo:
        opts.memo ||
        "HAS-64 reversing correction — duplicate Webhook/PI/Session revenue",
      livemode: entry.livemode !== false,
      corrects_entry_id: entry.id,
      event_kind: "correction",
      revenue_stream: entry.revenue_stream || "other",
      commercial_model: entry.commercial_model || "direct",
      is_havkar_revenue: false,
      is_flow_through: false,
      original_amount_cents: amount,
      eur_amount_cents: amount,
      tax_status: "not_classified",
      metadata: Object.assign({}, opts.metadata || {}, {
        adjusting_entry: true,
        has64_reconciliation: true,
        reverses_duplicate: true,
        reversed_entry_ref: entry.entry_ref,
        reversed_entry_id: entry.id,
        owner_test: isOwnerTestOrVerifyEntry(entry)
      })
    },
    lines: reversed
  };
}

function entryMatchesStripeEvidence(entry, evidence) {
  const oid = String((entry && entry.source_object_id) || "");
  const meta = (entry && entry.metadata) || {};
  const refs = [
    oid,
    String(meta.payment_intent || ""),
    String(meta.charge || ""),
    String(evidence.payment_intent || ""),
    String(evidence.checkout_session || ""),
    String(evidence.charge || "")
  ];
  return (
    refs.indexOf(String(evidence.payment_intent || "")) >= 0 ||
    refs.indexOf(String(evidence.checkout_session || "")) >= 0 ||
    oid === evidence.payment_intent ||
    oid === evidence.checkout_session ||
    String(meta.payment_intent || "") === evidence.payment_intent
  );
}

function findDuplicateStripePairs(entries) {
  const list = entries || [];
  const pairs = [];
  KNOWN_LIVE_STRIPE_PAYMENTS.filter(function (e) {
    return e.duplicate_pair;
  }).forEach(function (ev) {
    const cs = list.find(function (row) {
      return String(row.source_object_id || "") === ev.checkout_session;
    });
    const pi = list.find(function (row) {
      return String(row.source_object_id || "") === ev.payment_intent;
    });
    if (cs && pi) {
      pairs.push({
        evidence: ev,
        canonical: cs,
        duplicate: pi,
        reason: "checkout_session_and_payment_intent_both_posted"
      });
    }
  });
  return pairs;
}

async function markEntryMatched(db, entryId, detail) {
  const existing = await db
    .from("havkar_finance_journal_entries")
    .select("id,metadata,reconciliation_status")
    .eq("id", entryId)
    .maybeSingle();
  if (existing.error || !existing.data) {
    return { ok: false, error: (existing.error && existing.error.message) || "missing" };
  }
  const meta = Object.assign({}, existing.data.metadata || {}, {
    has64_reconciliation: true,
    reconciled_at: new Date().toISOString(),
    reconciliation_detail: detail || {}
  });
  const { error } = await db
    .from("havkar_finance_journal_entries")
    .update({
      reconciliation_status: "matched",
      metadata: meta
    })
    .eq("id", entryId);
  if (error) return { ok: false, error: error.message };
  return { ok: true, entry_id: entryId, status: "matched" };
}

async function markEntryException(db, entryId, detail) {
  const existing = await db
    .from("havkar_finance_journal_entries")
    .select("id,metadata")
    .eq("id", entryId)
    .maybeSingle();
  if (existing.error || !existing.data) {
    return { ok: false, error: (existing.error && existing.error.message) || "missing" };
  }
  const meta = Object.assign({}, existing.data.metadata || {}, {
    has64_reconciliation: true,
    reconciliation_detail: detail || {},
    accounting_duplicate_superseded: true
  });
  const { error } = await db
    .from("havkar_finance_journal_entries")
    .update({
      reconciliation_status: "exception",
      metadata: meta
    })
    .eq("id", entryId);
  if (error) return { ok: false, error: error.message };
  return { ok: true, entry_id: entryId, status: "exception" };
}

async function backfillMissingStripePayment(db, evidence) {
  const built = buildPlatformPaymentEntry({
    entry_ref: "JE-HAS64-BF-" + evidence.payment_intent,
    source_system: "owner_backfill",
    source_event_id: evidence.webhook_event || "has64-" + evidence.payment_intent,
    source_object_id: evidence.payment_intent,
    occurred_at: evidence.occurred_at || new Date().toISOString(),
    amount_cents: evidence.amount_cents,
    currency: evidence.currency || "EUR",
    revenue_account_code: evidence.revenue_account_code || "4300",
    memo: evidence.memo || "HAS-64 Stripe backfill (no new charge)",
    livemode: true,
    metadata: {
      has64_reconciliation: true,
      has64_backfill: true,
      no_new_charge: true,
      owner_test: evidence.owner_test === true,
      payment_intent: evidence.payment_intent,
      checkout_session: evidence.checkout_session || null,
      charge: evidence.charge || null,
      note: evidence.note || "Backfill from live Stripe evidence; Checkout Session accounting was missing"
    }
  });
  if (!built.ok) return built;
  built.entry = enrichEntryClassification(built.entry, {
    event_kind: "payment_success",
    revenue_stream: evidence.revenue_stream || "other",
    commercial_model: "direct",
    is_havkar_revenue: true,
    is_flow_through: false,
    amount_cents: evidence.amount_cents,
    currency: evidence.currency || "EUR"
  });
  if (evidence.owner_test) {
    built.entry.metadata = Object.assign({}, built.entry.metadata || {}, {
      owner_test: true,
      havkar_owner_micro_test: true
    });
  }
  const posted = await postJournalEntry(db, built);
  if (posted.posted) {
    await markEntryMatched(db, posted.entry_id, {
      matched_to: evidence.payment_intent,
      source: "stripe_live",
      via: "has64_backfill"
    });
  }
  return posted;
}

/**
 * Run full Owner Finance reconciliation against known Stripe + Stellar evidence.
 * Idempotent: duplicate corrections and backfills use unique entry_ref.
 */
async function runOwnerFinanceReconciliation(db, options) {
  const opts = options || {};
  const actorUserId = opts.actorUserId || null;
  const dryRun = opts.dry_run === true;

  const entriesRes = await db
    .from("havkar_finance_journal_entries")
    .select(
      "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,source_event_id,reconciliation_status,event_kind,revenue_stream,commercial_model,is_havkar_revenue,original_amount_cents,eur_amount_cents,metadata,livemode,corrects_entry_id"
    )
    .order("occurred_at", { ascending: true })
    .limit(1000);
  if (entriesRes.error) {
    return { ok: false, error: entriesRes.error.message };
  }
  const linesRes = await db
    .from("havkar_finance_journal_lines")
    .select("id,entry_id,account_code,debit_cents,credit_cents,description,party_role,party_user_id");
  if (linesRes.error) {
    return { ok: false, error: linesRes.error.message };
  }

  const entries = entriesRes.data || [];
  const lines = linesRes.data || [];
  const linesByEntryId = {};
  lines.forEach(function (l) {
    const key = String(l.entry_id);
    if (!linesByEntryId[key]) linesByEntryId[key] = [];
    linesByEntryId[key].push(l);
  });

  const report = {
    ok: true,
    dry_run: dryRun,
    no_new_charge: true,
    no_new_refund: true,
    no_xlm_transfer: true,
    ads_public_checkout: false,
    root_causes: [],
    duplicates_found: [],
    corrections_posted: [],
    backfills_posted: [],
    matched: [],
    still_unmatched: [],
    stripe_inventory_count: KNOWN_LIVE_STRIPE_PAYMENTS.length,
    stellar_inventory_count: KNOWN_STELLAR_MAINNET.length,
    journal_entry_count_before: entries.length
  };

  // 1) Reverse duplicate PI postings when Checkout Session already posted.
  const pairs = findDuplicateStripePairs(entries);
  report.root_causes.push({
    code: "webhook_pi_and_cs_double_post",
    detail:
      "payment_intent.succeeded and checkout.session.completed both created platform revenue for the same Checkout payment",
    count: pairs.length
  });

  for (const pair of pairs) {
    report.duplicates_found.push({
      payment_intent: pair.evidence.payment_intent,
      checkout_session: pair.evidence.checkout_session,
      canonical_entry_ref: pair.canonical.entry_ref,
      duplicate_entry_ref: pair.duplicate.entry_ref,
      amount_cents: pair.evidence.amount_cents
    });
    const alreadyReversed = entries.some(function (e) {
      return (
        e.event_kind === "correction" &&
        Number(e.corrects_entry_id || (e.metadata && e.metadata.reversed_entry_id)) ===
          Number(pair.duplicate.id)
      ) || (
        String(e.entry_ref || "").indexOf("JE-HAS64-REV-") === 0 &&
        e.metadata &&
        Number(e.metadata.reversed_entry_id) === Number(pair.duplicate.id)
      );
    });
    // Also detect by entry_ref pattern
    const revRef = "JE-HAS64-REV-" + String(pair.duplicate.entry_ref || "").slice(0, 40);
    const revExists = entries.some(function (e) {
      return e.entry_ref === revRef || (e.metadata && e.metadata.reversed_entry_id === pair.duplicate.id);
    });

    if (!dryRun && !alreadyReversed && !revExists) {
      const built = buildReversalCorrection(
        pair.duplicate,
        linesByEntryId[String(pair.duplicate.id)] || [],
        {
          entry_ref: revRef,
          source_event_id: "has64-rev-" + pair.duplicate.id,
          memo:
            "HAS-64 reverse duplicate PI revenue (canonical=" +
            pair.canonical.entry_ref +
            ")",
          metadata: {
            canonical_entry_id: pair.canonical.id,
            payment_intent: pair.evidence.payment_intent,
            checkout_session: pair.evidence.checkout_session
          }
        }
      );
      const posted = await postJournalEntry(db, built);
      report.corrections_posted.push({
        duplicate_entry_ref: pair.duplicate.entry_ref,
        result: posted
      });
      if (posted.posted) {
        await markEntryException(db, pair.duplicate.id, {
          reason: "duplicate_pi_superseded_by_checkout_session",
          canonical_entry_id: pair.canonical.id,
          reversal_entry_id: posted.entry_id
        });
        await markEntryMatched(db, pair.canonical.id, {
          matched_to: pair.evidence.payment_intent,
          checkout_session: pair.evidence.checkout_session,
          source: "stripe_live",
          duplicate_reversed: pair.duplicate.entry_ref
        });
        if (posted.entry_id) {
          await markEntryMatched(db, posted.entry_id, {
            matched_to: pair.evidence.payment_intent,
            role: "reversal_correction"
          });
        }
      }
    } else if (revExists || alreadyReversed) {
      report.corrections_posted.push({
        duplicate_entry_ref: pair.duplicate.entry_ref,
        result: { ok: true, duplicate: true, note: "reversal_already_present" }
      });
      if (!dryRun) {
        await markEntryException(db, pair.duplicate.id, {
          reason: "duplicate_pi_superseded_by_checkout_session",
          canonical_entry_id: pair.canonical.id
        });
        await markEntryMatched(db, pair.canonical.id, {
          matched_to: pair.evidence.payment_intent,
          source: "stripe_live"
        });
      }
    }
  }

  // Reload after corrections
  const afterDup = await db
    .from("havkar_finance_journal_entries")
    .select(
      "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,event_kind,revenue_stream,metadata,original_amount_cents,eur_amount_cents"
    )
    .order("occurred_at", { ascending: true })
    .limit(1000);
  const liveEntries = afterDup.error ? entries : afterDup.data || entries;

  // 2) Backfill Stripe payments missing from ledger
  for (const ev of KNOWN_LIVE_STRIPE_PAYMENTS) {
    if (!ev.missing_from_ledger) continue;
    const found = liveEntries.some(function (row) {
      return entryMatchesStripeEvidence(row, ev);
    });
    if (found) {
      report.backfills_posted.push({
        payment_intent: ev.payment_intent,
        result: { ok: true, duplicate: true, note: "already_in_ledger" }
      });
      continue;
    }
    report.root_causes.push({
      code: "stripe_paid_missing_journal",
      payment_intent: ev.payment_intent,
      detail: ev.note || "Live Stripe PI succeeded without finance journal row"
    });
    if (!dryRun) {
      const posted = await backfillMissingStripePayment(db, ev);
      report.backfills_posted.push({
        payment_intent: ev.payment_intent,
        result: posted
      });
    } else {
      report.backfills_posted.push({
        payment_intent: ev.payment_intent,
        result: { ok: true, dry_run: true, would_post: true }
      });
    }
  }

  // 3) Match remaining Stripe + Stellar evidence
  const finalRes = await db
    .from("havkar_finance_journal_entries")
    .select(
      "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,event_kind,revenue_stream,metadata,original_amount_cents,eur_amount_cents,corrects_entry_id"
    )
    .order("occurred_at", { ascending: true })
    .limit(1000);
  const finalEntries = finalRes.error ? liveEntries : finalRes.data || liveEntries;

  for (const ev of KNOWN_LIVE_STRIPE_PAYMENTS) {
    const related = finalEntries.filter(function (row) {
      return entryMatchesStripeEvidence(row, ev);
    });
    for (const row of related) {
      if (row.reconciliation_status === "matched") {
        report.matched.push({
          entry_ref: row.entry_ref,
          payment_reference: paymentReferenceForEntry(row),
          source: "stripe_live"
        });
        continue;
      }
      if (row.reconciliation_status === "exception") {
        report.matched.push({
          entry_ref: row.entry_ref,
          payment_reference: paymentReferenceForEntry(row),
          source: "stripe_live",
          note: "exception_duplicate_kept_for_audit"
        });
        continue;
      }
      if (!dryRun) {
        const isDupPi =
          String(row.source_object_id || "") === ev.payment_intent &&
          ev.duplicate_pair === true &&
          String(row.metadata && row.metadata.stripe_event_type) ===
            "payment_intent.succeeded";
        if (isDupPi) {
          await markEntryException(db, row.id, {
            reason: "duplicate_pi_kept_for_audit",
            payment_intent: ev.payment_intent
          });
        } else {
          await markEntryMatched(db, row.id, {
            matched_to: ev.payment_intent,
            checkout_session: ev.checkout_session || null,
            source: "stripe_live",
            amount_cents: ev.amount_cents
          });
        }
      }
      report.matched.push({
        entry_ref: row.entry_ref,
        payment_reference: paymentReferenceForEntry(row),
        source: "stripe_live"
      });
    }
  }

  for (const st of KNOWN_STELLAR_MAINNET) {
    const related = finalEntries.filter(function (row) {
      const meta = row.metadata || {};
      return (
        String(meta.stellar_tx_hash || "") === st.tx_hash ||
        String(row.source_object_id || "") === st.intent_id ||
        String(row.entry_ref || "").indexOf(st.tx_hash.slice(0, 24)) >= 0
      );
    });
    if (!related.length) {
      report.root_causes.push({
        code: "stellar_settled_missing_journal",
        tx_hash: st.tx_hash
      });
      continue;
    }
    for (const row of related) {
      if (!dryRun && row.reconciliation_status !== "matched") {
        await markEntryMatched(db, row.id, {
          matched_to: st.tx_hash,
          source: "stellar_mainnet",
          horizon: "https://horizon.stellar.org/transactions/" + st.tx_hash,
          intent_id: st.intent_id
        });
      }
      report.matched.push({
        entry_ref: row.entry_ref,
        payment_reference: st.tx_hash,
        source: "stellar_mainnet"
      });
    }
  }

  // Mark HAS-59 refund sibling matched when payment matched
  for (const row of finalEntries) {
    if (
      /JE-HAS59-REF-/i.test(String(row.entry_ref || "")) ||
      row.event_kind === "refund"
    ) {
      if (!dryRun && row.reconciliation_status !== "matched") {
        await markEntryMatched(db, row.id, {
          matched_to:
            (row.metadata && row.metadata.refund_id) ||
            paymentReferenceForEntry(row),
          source: "stripe_live",
          kind: "refund"
        });
      }
      report.matched.push({
        entry_ref: row.entry_ref,
        payment_reference: paymentReferenceForEntry(row),
        source: "stripe_live",
        kind: "refund"
      });
    }
    if (row.event_kind === "correction" && row.metadata && row.metadata.has64_reconciliation) {
      if (!dryRun && row.reconciliation_status !== "matched") {
        await markEntryMatched(db, row.id, {
          role: "reversal_correction",
          source: "manual_owner"
        });
      }
    }
  }

  const statusRes = await db
    .from("havkar_finance_journal_entries")
    .select("id,entry_ref,reconciliation_status,source_object_id,metadata,event_kind")
    .limit(1000);
  const statusRows = statusRes.error ? finalEntries : statusRes.data || finalEntries;
  const unmatched = statusRows.filter(function (e) {
    return e.reconciliation_status === "unreconciled";
  });
  report.still_unmatched = unmatched.map(function (e) {
    return {
      entry_ref: e.entry_ref,
      payment_reference: paymentReferenceForEntry(e),
      event_kind: e.event_kind
    };
  });
  report.counts = {
    journal_entries: statusRows.length,
    matched:
      statusRows.filter(function (e) {
        return e.reconciliation_status === "matched";
      }).length,
    exception:
      statusRows.filter(function (e) {
        return e.reconciliation_status === "exception";
      }).length,
    unreconciled: unmatched.length,
    stripe_payments_known: KNOWN_LIVE_STRIPE_PAYMENTS.length,
    stellar_txs_known: KNOWN_STELLAR_MAINNET.length,
    duplicate_pairs: pairs.length
  };

  try {
    if (!dryRun) {
      await db.from("havkar_finance_audit_events").insert({
        actor_user_id: actorUserId,
        action: "has64_finance_reconciliation",
        entity_type: "ledger",
        entity_id: "owner_finance",
        detail: {
          counts: report.counts,
          duplicates_found: report.duplicates_found,
          root_causes: report.root_causes,
          no_new_charge: true,
          no_new_refund: true
        }
      });
    }
  } catch (_auditErr) {
    /* non-blocking */
  }

  return report;
}

module.exports = {
  KNOWN_LIVE_STRIPE_PAYMENTS,
  KNOWN_STELLAR_MAINNET,
  paymentReferenceForEntry,
  amountCentsForEntry,
  resolveEntryAmount,
  classifyEntryAuditClass,
  moneyDirectionForEntry,
  enrichTransactionRow,
  buildReversalCorrection,
  findDuplicateStripePairs,
  entryMatchesStripeEvidence,
  runOwnerFinanceReconciliation
};
