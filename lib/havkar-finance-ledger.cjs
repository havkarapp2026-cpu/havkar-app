/*
 * Double-entry posting helpers for HAVKAR finance.
 * Distinguishes platform commission revenue from third-party seller funds.
 * Does not invent tax rates or issue SDI documents.
 */

const BUYER_FEE_RATE = 0.02;
const SELLER_FEE_RATE = 0.03;
const SERVICE_COMMISSION_RATE = 0.1;
const LISTING_PUBLICATION_FEE_CENTS = 0;

function moneyCents(euros) {
  return Math.round(Number(euros) * 100);
}

function eurosFromCents(cents) {
  return Math.round(Number(cents)) / 100;
}

function quoteMarketplaceFees(listPriceEur) {
  const list = Number(listPriceEur);
  if (!Number.isFinite(list) || list < 0) {
    return { ok: false, error: "invalid_list_price" };
  }
  const listCents = moneyCents(list);
  const buyerFeeCents = moneyCents(list * BUYER_FEE_RATE);
  const sellerFeeCents = moneyCents(list * SELLER_FEE_RATE);
  return {
    ok: true,
    list_cents: listCents,
    buyer_fee_cents: buyerFeeCents,
    seller_fee_cents: sellerFeeCents,
    buyer_pays_cents: listCents + buyerFeeCents,
    seller_receives_cents: listCents - sellerFeeCents,
    platform_commission_cents: buyerFeeCents + sellerFeeCents,
    listing_publication_fee_cents: LISTING_PUBLICATION_FEE_CENTS
  };
}

function quoteServiceFees(agreedPriceEur) {
  const agreed = Number(agreedPriceEur);
  if (!Number.isFinite(agreed) || agreed < 0) {
    return { ok: false, error: "invalid_agreed_price" };
  }
  const agreedCents = moneyCents(agreed);
  const commissionCents = moneyCents(agreed * SERVICE_COMMISSION_RATE);
  return {
    ok: true,
    agreed_cents: agreedCents,
    commission_cents: commissionCents,
    provider_receives_cents: agreedCents - commissionCents
  };
}

function line(accountCode, debitCents, creditCents, description, party) {
  return {
    account_code: accountCode,
    debit_cents: debitCents || 0,
    credit_cents: creditCents || 0,
    description: description || "",
    party_user_id: party && party.user_id ? party.user_id : null,
    party_role: party && party.role ? party.role : null
  };
}

function assertBalanced(lines) {
  const debit = lines.reduce((s, l) => s + Number(l.debit_cents || 0), 0);
  const credit = lines.reduce((s, l) => s + Number(l.credit_cents || 0), 0);
  if (debit !== credit) {
    throw new Error("unbalanced_journal_entry:" + debit + "!=" + credit);
  }
  return { debit_cents: debit, credit_cents: credit };
}

/**
 * Platform-owned Checkout (tickets / Owner micro-test / platform revenue).
 * Full amount is HAVKAR cash; optional fee expense if known.
 */
function buildPlatformPaymentEntry(input) {
  const amount = Number(input.amount_cents || 0);
  const fee = Number(input.stripe_fee_cents || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "invalid_amount" };
  }
  const net = amount - fee;
  const revenueAccount = input.revenue_account_code || "4300";
  const lines = [
    line("1000", net > 0 ? net : amount, 0, "Stripe cash received", {
      role: "platform"
    })
  ];
  if (fee > 0) {
    lines.push(
      line("5000", fee, 0, "Stripe processing fee", { role: "stripe" })
    );
  }
  lines.push(
    line(revenueAccount, 0, amount, input.memo || "Platform payment revenue", {
      role: "platform"
    })
  );
  assertBalanced(lines);
  return {
    ok: true,
    entry: {
      entry_ref: input.entry_ref,
      source_system: input.source_system || "stripe_live",
      source_event_id: input.source_event_id || null,
      source_object_id: input.source_object_id || null,
      occurred_at: input.occurred_at || new Date().toISOString(),
      currency: input.currency || "EUR",
      memo: input.memo || "Platform payment",
      livemode: input.livemode !== false,
      metadata: input.metadata || {}
    },
    lines
  };
}

/**
 * Marketplace destination-charge style split.
 * Seller GMV is liability (not HAVKAR revenue). Only commission is revenue.
 */
function buildMarketplaceSplitEntry(input) {
  const quote = quoteMarketplaceFees(eurosFromCents(input.list_cents || 0));
  if (!quote.ok) return quote;
  const buyerPays = quote.buyer_pays_cents;
  const sellerReceives = quote.seller_receives_cents;
  const commission = quote.platform_commission_cents;
  const fee = Number(input.stripe_fee_cents || 0);
  const lines = [
    line("1000", buyerPays - fee, 0, "Buyer payment via Stripe Connect", {
      role: "buyer",
      user_id: input.buyer_user_id
    }),
    line("2000", 0, sellerReceives, "Third-party seller payable (not HAVKAR revenue)", {
      role: "seller",
      user_id: input.seller_user_id
    }),
    line("4000", 0, commission, "Buy & Sell commission (buyer 2% + seller 3%)", {
      role: "platform"
    })
  ];
  if (fee > 0) {
    lines[0].debit_cents = buyerPays - fee;
    lines.push(line("5000", fee, 0, "Stripe processing fee", { role: "stripe" }));
  }
  assertBalanced(lines);
  return {
    ok: true,
    quote,
    entry: {
      entry_ref: input.entry_ref,
      source_system: input.source_system || "stripe_connect",
      source_event_id: input.source_event_id || null,
      source_object_id: input.source_object_id || null,
      occurred_at: input.occurred_at || new Date().toISOString(),
      currency: input.currency || "EUR",
      memo: input.memo || "Marketplace settlement",
      livemode: input.livemode !== false,
      metadata: Object.assign({}, input.metadata || {}, {
        havkar_revenue_only_commission: true,
        seller_gmv_not_havkar_revenue: true
      })
    },
    lines
  };
}

/**
 * Events Connect destination-charge split (HAS-75).
 * Ticket GMV is organizer payable (not HAVKAR revenue).
 * Only organizer platform fee 5% (application_fee) is HAVKAR revenue.
 * Buyer separate fee remains 0%. Does not invent marketplace 2%+3%.
 */
function buildEventsConnectSplitEntry(input) {
  const listCents = Math.max(0, Math.round(Number(input.list_cents || 0)));
  if (!Number.isFinite(listCents) || listCents <= 0) {
    return { ok: false, error: "invalid_list_cents" };
  }
  let commission = Math.round(Number(input.application_fee_cents || 0));
  if (!Number.isFinite(commission) || commission < 0) {
    commission = Math.round(listCents * 0.05);
  }
  // Never book more than ticket total as platform fee.
  commission = Math.min(commission, listCents);
  const organizerReceives = listCents - commission;
  const fee = Number(input.stripe_fee_cents || 0);
  const lines = [
    line("1000", listCents - fee, 0, "Buyer payment via Stripe Connect (Events)", {
      role: "buyer",
      user_id: input.buyer_user_id
    }),
    line("2000", 0, organizerReceives, "Organizer payable (ticket GMV not HAVKAR revenue)", {
      role: "organizer",
      user_id: input.seller_user_id || input.organizer_user_id
    }),
    line("4200", 0, commission, "Events organizer platform fee 5% (buyer fee 0%)", {
      role: "platform"
    })
  ];
  if (fee > 0) {
    lines[0].debit_cents = listCents - fee;
    lines.push(line("5000", fee, 0, "Stripe processing fee (separate from 5%)", { role: "stripe" }));
  }
  assertBalanced(lines);
  return {
    ok: true,
    quote: {
      list_cents: listCents,
      buyer_fee_cents: 0,
      organizer_commission_cents: commission,
      organizer_receives_cents: organizerReceives,
      platform_commission_cents: commission,
      buyer_pays_cents: listCents
    },
    entry: {
      entry_ref: input.entry_ref,
      source_system: input.source_system || "stripe_connect",
      source_event_id: input.source_event_id || null,
      source_object_id: input.source_object_id || null,
      occurred_at: input.occurred_at || new Date().toISOString(),
      currency: input.currency || "EUR",
      memo: input.memo || "Events Connect settlement (5% commission only)",
      livemode: input.livemode !== false,
      metadata: Object.assign({}, input.metadata || {}, {
        havkar_revenue_only_commission: true,
        organizer_gmv_not_havkar_revenue: true,
        organizer_commission_bps: 500,
        buyer_fee_bps: 0,
        revenue_stream: "events"
      })
    },
    lines
  };
}

function buildRefundEntry(input) {
  const amount = Number(input.amount_cents || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "invalid_amount" };
  }
  const lines = [
    line("5100", amount, 0, "Refund / chargeback expense", { role: "platform" }),
    line("1000", 0, amount, "Cash leaving Stripe balance", { role: "stripe" })
  ];
  assertBalanced(lines);
  return {
    ok: true,
    entry: {
      entry_ref: input.entry_ref,
      source_system: input.source_system || "stripe_live",
      source_event_id: input.source_event_id || null,
      source_object_id: input.source_object_id || null,
      occurred_at: input.occurred_at || new Date().toISOString(),
      currency: input.currency || "EUR",
      memo: input.memo || "Refund",
      livemode: input.livemode !== false,
      metadata: input.metadata || {}
    },
    lines
  };
}

/**
 * Map Stripe metadata havkar_flow / surface → revenue stream + account.
 * Never invents revenue for modules without a real paid object.
 */
function classifyRevenueStream(meta) {
  const flow = String((meta && meta.havkar_flow) || "").toLowerCase();
  const surface = String((meta && meta.listing_surface) || "").toLowerCase();
  if (flow === "ads_package" || flow === "ad_boost" || surface === "advertising") {
    return {
      revenue_stream: "ads",
      revenue_account_code: "4400",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      memo: flow === "ad_boost" ? "Ads boost payment" : "Ads package payment"
    };
  }
  if (flow === "marketplace" || flow === "marketplace_connect" || surface === "marketplace") {
    return {
      revenue_stream: "buysell",
      commercial_model: "intermediary",
      is_havkar_revenue: false,
      is_flow_through: true,
      kind_hint: "marketplace_split",
      memo: "Buy & Sell marketplace Checkout"
    };
  }
  if (flow === "jobs") {
    return {
      revenue_stream: "jobs",
      revenue_account_code: "4500",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      memo: "Jobs listing / subscription payment"
    };
  }
  if (flow === "services") {
    return {
      revenue_stream: "services",
      revenue_account_code: "4100",
      commercial_model: "platform_fee_only",
      is_havkar_revenue: true,
      is_flow_through: true,
      memo: "Services booking / commission"
    };
  }
  if (flow === "hotels" || flow === "accommodation") {
    return {
      revenue_stream: "hotels",
      revenue_account_code: "4700",
      commercial_model: "intermediary",
      is_havkar_revenue: true,
      is_flow_through: true,
      memo: "Hotels / accommodation payment"
    };
  }
  if (flow === "transport" || flow === "travel" || flow === "omio" || flow === "duffel") {
    return {
      revenue_stream: "transport",
      revenue_account_code: "4800",
      commercial_model: "intermediary",
      is_havkar_revenue: true,
      is_flow_through: true,
      memo: "Transport / travel payment"
    };
  }
  if (flow === "delivery" || flow === "taxi") {
    return {
      revenue_stream: "delivery",
      revenue_account_code: "4600",
      commercial_model: "platform_fee_only",
      is_havkar_revenue: true,
      is_flow_through: true,
      memo: "Delivery / taxi platform fee"
    };
  }
  if (flow === "health" || flow === "telehealth") {
    return {
      revenue_stream: "health",
      revenue_account_code: "4900",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      memo: "Health / telehealth payment"
    };
  }
  if (flow === "ai" || flow === "ai_subscription") {
    return {
      revenue_stream: "ai_subscriptions",
      revenue_account_code: "4950",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      memo: "AI subscription payment"
    };
  }
  if (meta && (meta.event_ticket_id || meta.event_id || flow === "events")) {
    return {
      revenue_stream: "events",
      revenue_account_code: "4200",
      commercial_model: "intermediary",
      is_havkar_revenue: false,
      is_flow_through: true,
      kind_hint: "events_connect_split",
      memo: "Event ticket Connect destination (HAVKAR revenue = organizer 5% application_fee only)"
    };
  }
  return {
    revenue_stream: "other",
    revenue_account_code: "4300",
    commercial_model: "direct",
    is_havkar_revenue: true,
    is_flow_through: false,
    memo: "Stripe Checkout payment"
  };
}

function classifyStripeObjectForAccounting(event) {
  const type = String((event && event.type) || "");
  const obj = event && event.data && event.data.object;
  if (!obj) return { kind: "ignore" };
  const meta = obj.metadata || {};
  const stream = classifyRevenueStream(meta);

  if (type === "checkout.session.async_payment_failed" || type === "payment_intent.payment_failed") {
    return {
      kind: "ignore",
      reason: "payment_fail_recorded_without_fake_revenue",
      event_kind: "payment_fail",
      revenue_stream: stream.revenue_stream,
      object_id: obj.id
    };
  }

  if (type === "charge.refunded" || type === "refund.created" || type === "charge.dispute.created") {
    return {
      kind: "refund",
      event_kind: type.indexOf("dispute") >= 0 ? "dispute" : "refund",
      amount_cents: Number(obj.amount_refunded || obj.amount || 0),
      currency: obj.currency || "eur",
      object_id: obj.id,
      revenue_stream: stream.revenue_stream,
      commercial_model: stream.commercial_model,
      is_havkar_revenue: false,
      is_flow_through: false
    };
  }

  // Cancel / void paths: record honestly without inventing revenue.
  if (
    type === "checkout.session.expired" ||
    type === "payment_intent.canceled" ||
    type === "charge.expired"
  ) {
    return {
      kind: "ignore",
      reason: "cancel_without_revenue",
      event_kind: "cancel",
      revenue_stream: stream.revenue_stream,
      object_id: obj.id,
      memo: "Cancelled/expired payment — no revenue posted"
    };
  }

  if (
    type === "checkout.session.completed" ||
    type === "checkout.session.async_payment_succeeded"
  ) {
    if (String(obj.payment_status || "") !== "paid") {
      return { kind: "ignore", reason: "not_paid", event_kind: "payment_fail" };
    }
    if (String(meta.havkar_owner_micro_test || "") === "true") {
      return {
        kind: "platform_payment",
        event_kind: "payment_success",
        amount_cents: Number(obj.amount_total || 0),
        currency: obj.currency || "eur",
        object_id: obj.id,
        revenue_account_code: "4300",
        revenue_stream: stream.revenue_stream === "other" ? "other" : stream.revenue_stream,
        commercial_model: "direct",
        is_havkar_revenue: true,
        is_flow_through: false,
        memo: "Owner EUR micro-test / platform verification payment"
      };
    }
    if (stream.kind_hint === "marketplace_split" || meta.marketplace_listing_id) {
      return {
        kind: "marketplace_split",
        event_kind: "settlement",
        list_cents: Number(obj.amount_subtotal || obj.amount_total || 0),
        currency: obj.currency || "eur",
        object_id: obj.id,
        revenue_stream: "buysell",
        commercial_model: "intermediary",
        is_havkar_revenue: false,
        is_flow_through: true,
        memo: stream.memo
      };
    }
    if (
      stream.kind_hint === "events_connect_split" ||
      meta.event_ticket_id ||
      meta.event_id ||
      String(meta.havkar_flow || "").toLowerCase() === "events"
    ) {
      const listCents = Number(obj.amount_subtotal || obj.amount_total || 0);
      const feeFromMeta = Number(
        meta.application_fee_cents ||
          meta.organizer_application_fee_cents ||
          0
      );
      const bps = Number(meta.organizer_commission_bps || 500);
      const applicationFee =
        Number.isFinite(feeFromMeta) && feeFromMeta > 0
          ? feeFromMeta
          : Math.round(listCents * (bps / 10000));
      return {
        kind: "events_connect_split",
        event_kind: "settlement",
        list_cents: listCents,
        application_fee_cents: applicationFee,
        currency: obj.currency || "eur",
        object_id: obj.id,
        revenue_stream: "events",
        commercial_model: "intermediary",
        is_havkar_revenue: false,
        is_flow_through: true,
        memo: stream.memo
      };
    }
    return {
      kind: "platform_payment",
      event_kind: "payment_success",
      amount_cents: Number(obj.amount_total || 0),
      currency: obj.currency || "eur",
      object_id: obj.id,
      revenue_account_code: stream.revenue_account_code || "4300",
      revenue_stream: stream.revenue_stream,
      commercial_model: stream.commercial_model,
      is_havkar_revenue: stream.is_havkar_revenue !== false,
      is_flow_through: Boolean(stream.is_flow_through),
      memo: stream.memo
    };
  }

  if (type === "payment_intent.succeeded") {
    // HAS-64: Checkout Session is the canonical revenue event for Checkout payments.
    // Never book PaymentIntent + Session (+ Charge) as independent revenue.
    const orderRef =
      (obj.payment_details && obj.payment_details.order_reference) ||
      meta.checkout_session_id ||
      meta.stripe_checkout_session_id ||
      "";
    if (String(orderRef).indexOf("cs_") === 0) {
      return {
        kind: "ignore",
        reason: "checkout_session_is_canonical_accounting",
        event_kind: "payment_success",
        revenue_stream: stream.revenue_stream,
        object_id: obj.id,
        linked_checkout_session: String(orderRef)
      };
    }
    if (String(meta.havkar_owner_micro_test || "") === "true") {
      return {
        kind: "platform_payment",
        event_kind: "payment_success",
        amount_cents: Number(obj.amount_received || obj.amount || 0),
        currency: obj.currency || "eur",
        object_id: obj.id,
        revenue_account_code: "4300",
        revenue_stream: stream.revenue_stream === "other" ? "other" : stream.revenue_stream,
        commercial_model: "direct",
        is_havkar_revenue: true,
        is_flow_through: false,
        memo: "Owner EUR micro-test PaymentIntent"
      };
    }
    if (stream.kind_hint === "events_connect_split") {
      const listCents = Number(obj.amount_received || obj.amount || 0);
      const feeFromMeta = Number(meta.application_fee_cents || 0);
      const bps = Number(meta.organizer_commission_bps || 500);
      const applicationFee =
        Number.isFinite(feeFromMeta) && feeFromMeta > 0
          ? feeFromMeta
          : Math.round(listCents * (bps / 10000));
      return {
        kind: "events_connect_split",
        event_kind: "settlement",
        list_cents: listCents,
        application_fee_cents: applicationFee,
        currency: obj.currency || "eur",
        object_id: obj.id,
        revenue_stream: "events",
        commercial_model: "intermediary",
        is_havkar_revenue: false,
        is_flow_through: true,
        memo: stream.memo + " (PaymentIntent)"
      };
    }
    // Ads / jobs / other flows without a Checkout Session order reference.
    if (stream.revenue_stream !== "other" && stream.kind_hint !== "marketplace_split") {
      return {
        kind: "platform_payment",
        event_kind: "payment_success",
        amount_cents: Number(obj.amount_received || obj.amount || 0),
        currency: obj.currency || "eur",
        object_id: obj.id,
        revenue_account_code: stream.revenue_account_code || "4300",
        revenue_stream: stream.revenue_stream,
        commercial_model: stream.commercial_model,
        is_havkar_revenue: stream.is_havkar_revenue !== false,
        is_flow_through: Boolean(stream.is_flow_through),
        memo: stream.memo + " (PaymentIntent)"
      };
    }
  }

  return { kind: "ignore" };
}

function enrichEntryClassification(entry, classified) {
  const currency = String(
    (entry && entry.currency) || classified.currency || "eur"
  ).toUpperCase();
  const amount =
    classified.amount_cents != null
      ? Number(classified.amount_cents)
      : classified.list_cents != null
        ? Number(classified.list_cents)
        : null;
  return Object.assign({}, entry, {
    currency: currency,
    event_kind: classified.event_kind || entry.event_kind || "payment_success",
    revenue_stream: classified.revenue_stream || entry.revenue_stream || "other",
    commercial_model:
      classified.commercial_model || entry.commercial_model || "direct",
    original_currency: currency,
    original_amount_cents: amount,
    eur_amount_cents: currency === "EUR" ? amount : entry.eur_amount_cents || null,
    is_havkar_revenue:
      classified.is_havkar_revenue != null
        ? Boolean(classified.is_havkar_revenue)
        : entry.is_havkar_revenue !== false,
    is_flow_through: Boolean(
      classified.is_flow_through != null
        ? classified.is_flow_through
        : entry.is_flow_through
    ),
    tax_status: entry.tax_status || "not_classified",
    metadata: Object.assign({}, entry.metadata || {}, {
      revenue_stream: classified.revenue_stream || "other",
      commercial_model: classified.commercial_model || "direct",
      event_kind: classified.event_kind || "payment_success"
    })
  });
}

function buildEntryFromStripeEvent(event) {
  const classified = classifyStripeObjectForAccounting(event);
  if (classified.kind === "ignore") {
    return {
      ok: true,
      skipped: true,
      reason: classified.reason || "ignored",
      event_kind: classified.event_kind || null,
      revenue_stream: classified.revenue_stream || null
    };
  }
  const base = {
    entry_ref: "JE-" + String(event.id || classified.object_id),
    source_event_id: event.id,
    source_object_id: classified.object_id,
    occurred_at: new Date((event.created || Date.now() / 1000) * 1000).toISOString(),
    livemode: event.livemode === true,
    currency: String(classified.currency || "eur").toUpperCase(),
    memo: classified.memo,
    metadata: { stripe_event_type: event.type }
  };

  let built;
  if (classified.kind === "refund") {
    built = buildRefundEntry(Object.assign({}, base, classified));
  } else if (classified.kind === "marketplace_split") {
    built = buildMarketplaceSplitEntry(
      Object.assign({}, base, classified, {
        source_system: "stripe_connect"
      })
    );
  } else if (classified.kind === "events_connect_split") {
    built = buildEventsConnectSplitEntry(
      Object.assign({}, base, classified, {
        source_system: "stripe_connect"
      })
    );
  } else {
    built = buildPlatformPaymentEntry(
      Object.assign({}, base, classified, {
        source_system: "stripe_live",
        revenue_account_code: classified.revenue_account_code
      })
    );
  }
  if (!built || !built.ok) return built;
  built.entry = enrichEntryClassification(built.entry, classified);
  return built;
}

/**
 * Build adjusting (correction) entry — never mutates prior immutable rows.
 */
function buildCorrectionEntry(input) {
  const amount = Number(input.amount_cents || 0);
  if (!Number.isFinite(amount) || amount === 0) {
    return { ok: false, error: "invalid_amount" };
  }
  const abs = Math.abs(amount);
  const debitAccount = input.debit_account_code || "5100";
  const creditAccount = input.credit_account_code || "1000";
  const lines =
    amount > 0
      ? [
          line(debitAccount, abs, 0, input.memo || "Adjusting entry", {
            role: "platform"
          }),
          line(creditAccount, 0, abs, input.memo || "Adjusting entry", {
            role: "platform"
          })
        ]
      : [
          line(creditAccount, abs, 0, input.memo || "Adjusting entry reverse", {
            role: "platform"
          }),
          line(debitAccount, 0, abs, input.memo || "Adjusting entry reverse", {
            role: "platform"
          })
        ];
  assertBalanced(lines);
  return {
    ok: true,
    entry: {
      entry_ref: input.entry_ref,
      source_system: input.source_system || "manual_owner",
      source_event_id: input.source_event_id || null,
      source_object_id: input.source_object_id || null,
      occurred_at: input.occurred_at || new Date().toISOString(),
      currency: String(input.currency || "EUR").toUpperCase(),
      memo: input.memo || "Correction / adjusting entry",
      livemode: input.livemode !== false,
      corrects_entry_id: input.corrects_entry_id || null,
      event_kind: "correction",
      revenue_stream: input.revenue_stream || "other",
      commercial_model: input.commercial_model || "direct",
      is_havkar_revenue: false,
      is_flow_through: false,
      tax_status: "not_classified",
      metadata: Object.assign({}, input.metadata || {}, {
        adjusting_entry: true
      })
    },
    lines
  };
}

/**
 * HAS-59 secure backfill builders: gross payment + Stripe fee + full refund.
 * Net income must NOT be recorded as €4.99.
 */
function buildHas59BackfillEntries(evidence) {
  const e = evidence || {};
  const amount = Number(e.amount_cents || 499);
  const fee = Number(e.stripe_fee_cents || 32);
  const currency = String(e.currency || "EUR").toUpperCase();
  const pi = e.payment_intent || "pi_3UhmkFECWiUpELSP0WgC9OGf";
  const refundId = e.refund || "re_3UhmkFECWiUpELSP01doMl7g";
  const eventId = e.webhook_event || "evt_1UhmkMECWiUpELSPtNwAjDSS";
  const occurredPay = e.paid_at || "2026-12-01T00:00:00.000Z";
  const occurredRefund = e.refunded_at || occurredPay;

  const payment = buildPlatformPaymentEntry({
    entry_ref: "JE-HAS59-PAY-" + pi,
    source_system: "owner_backfill",
    source_event_id: eventId,
    source_object_id: pi,
    occurred_at: occurredPay,
    amount_cents: amount,
    stripe_fee_cents: fee,
    currency: currency,
    revenue_account_code: "4400",
    memo: "HAS-59 Ads Italy BASIC live verify payment (gross, not net income)",
    livemode: true,
    metadata: {
      has59_backfill: true,
      ads_live_verify: true,
      charge: e.charge || "ch_3UhmkFECWiUpELSP0qv0BCft",
      ad_id: e.ad_id || 101,
      note: "Gross €4.99 revenue credit with separate Stripe fee €0.32 — later fully refunded"
    }
  });
  if (payment.ok) {
    payment.entry = enrichEntryClassification(payment.entry, {
      event_kind: "payment_success",
      revenue_stream: "ads",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      amount_cents: amount,
      currency: currency
    });
  }

  const refund = buildRefundEntry({
    entry_ref: "JE-HAS59-REF-" + refundId,
    source_system: "owner_backfill",
    source_event_id: refundId,
    source_object_id: pi,
    occurred_at: occurredRefund,
    amount_cents: amount,
    currency: currency,
    memo: "HAS-59 full refund €4.99 (not net income)",
    livemode: true,
    metadata: {
      has59_backfill: true,
      full_refund: true,
      refund_id: refundId,
      reverses_payment_intent: pi
    }
  });
  if (refund.ok) {
    refund.entry = enrichEntryClassification(refund.entry, {
      event_kind: "refund",
      revenue_stream: "ads",
      commercial_model: "direct",
      is_havkar_revenue: false,
      is_flow_through: false,
      amount_cents: amount,
      currency: currency
    });
  }

  return { ok: true, payment: payment, refund: refund };
}

async function postJournalEntry(supabase, built) {
  if (!built || !built.ok || built.skipped) {
    return built || { ok: false, error: "nothing_to_post" };
  }
  const entry = built.entry;
  const row = {
    entry_ref: entry.entry_ref,
    source_system: entry.source_system,
    source_event_id: entry.source_event_id,
    source_object_id: entry.source_object_id,
    occurred_at: entry.occurred_at,
    currency: entry.currency,
    memo: entry.memo,
    livemode: entry.livemode,
    metadata: entry.metadata || {},
    event_kind: entry.event_kind || "payment_success",
    revenue_stream: entry.revenue_stream || "other",
    commercial_model: entry.commercial_model || "direct",
    original_currency: entry.original_currency || entry.currency,
    original_amount_cents: entry.original_amount_cents,
    eur_amount_cents: entry.eur_amount_cents,
    fx_rate: entry.fx_rate || null,
    fx_rate_source: entry.fx_rate_source || null,
    fx_rate_at: entry.fx_rate_at || null,
    tax_status: entry.tax_status || "not_classified",
    is_havkar_revenue: entry.is_havkar_revenue !== false,
    is_flow_through: Boolean(entry.is_flow_through),
    corrects_entry_id: entry.corrects_entry_id || null
  };

  const { data: inserted, error } = await supabase
    .from("havkar_finance_journal_entries")
    .insert(row)
    .select("id,entry_ref")
    .maybeSingle();

  if (error) {
    if (
      error.code === "23505" ||
      /duplicate|unique/i.test(String(error.message || ""))
    ) {
      return { ok: true, duplicate: true, entry_ref: entry.entry_ref };
    }
    // Pre-migration databases may lack new columns — retry minimal insert.
    if (/column|schema cache|does not exist/i.test(String(error.message || ""))) {
      const minimal = {
        entry_ref: entry.entry_ref,
        source_system: entry.source_system,
        source_event_id: entry.source_event_id,
        source_object_id: entry.source_object_id,
        occurred_at: entry.occurred_at,
        currency: entry.currency,
        memo: entry.memo,
        livemode: entry.livemode,
        metadata: Object.assign({}, entry.metadata || {}, {
          event_kind: entry.event_kind,
          revenue_stream: entry.revenue_stream,
          commercial_model: entry.commercial_model,
          has62_pending_columns: true
        })
      };
      const retry = await supabase
        .from("havkar_finance_journal_entries")
        .insert(minimal)
        .select("id,entry_ref")
        .maybeSingle();
      if (retry.error) {
        if (
          retry.error.code === "23505" ||
          /duplicate|unique/i.test(String(retry.error.message || ""))
        ) {
          return { ok: true, duplicate: true, entry_ref: entry.entry_ref };
        }
        throw retry.error;
      }
      const linesMin = built.lines.map(function (l) {
        return {
          entry_id: retry.data.id,
          account_code: l.account_code,
          debit_cents: l.debit_cents,
          credit_cents: l.credit_cents,
          party_user_id: l.party_user_id,
          party_role: l.party_role,
          description: l.description
        };
      });
      const { error: lineErrorMin } = await supabase
        .from("havkar_finance_journal_lines")
        .insert(linesMin);
      if (lineErrorMin) throw lineErrorMin;
      return {
        ok: true,
        posted: true,
        entry_id: retry.data.id,
        entry_ref: retry.data.entry_ref,
        amount_cents: linesMin.reduce((s, l) => s + Number(l.debit_cents || 0), 0),
        schema_fallback: true
      };
    }
    throw error;
  }

  const lines = built.lines.map(function (l) {
    return {
      entry_id: inserted.id,
      account_code: l.account_code,
      debit_cents: l.debit_cents,
      credit_cents: l.credit_cents,
      party_user_id: l.party_user_id,
      party_role: l.party_role,
      description: l.description
    };
  });

  const { error: lineError } = await supabase
    .from("havkar_finance_journal_lines")
    .insert(lines);
  if (lineError) throw lineError;

  return {
    ok: true,
    posted: true,
    entry_id: inserted.id,
    entry_ref: inserted.entry_ref,
    amount_cents: lines.reduce((s, l) => s + Number(l.debit_cents || 0), 0)
  };
}

module.exports = {
  BUYER_FEE_RATE,
  SELLER_FEE_RATE,
  SERVICE_COMMISSION_RATE,
  LISTING_PUBLICATION_FEE_CENTS,
  moneyCents,
  eurosFromCents,
  quoteMarketplaceFees,
  quoteServiceFees,
  line,
  assertBalanced,
  buildPlatformPaymentEntry,
  buildMarketplaceSplitEntry,
  buildEventsConnectSplitEntry,
  buildRefundEntry,
  buildCorrectionEntry,
  buildHas59BackfillEntries,
  classifyRevenueStream,
  classifyStripeObjectForAccounting,
  buildEntryFromStripeEvent,
  enrichEntryClassification,
  postJournalEntry
};
