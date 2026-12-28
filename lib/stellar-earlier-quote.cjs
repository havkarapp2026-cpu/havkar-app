"use strict";

/**
 * Stops an interrupted XLM checkout from being paid twice.
 *
 * Before a new quote is issued, the buyer's earlier quotes for the same item
 * are checked against the ledger: a paid one is settled, an open one is handed
 * back with the same memo, and a new one is issued only once the earlier quote
 * expired and the ledger was fully read without finding a payment.
 *
 * Two devices can hold the same open quote. The first one that is about to send
 * a signed payment records its hash on the quote (startPayment); the other is
 * told to wait until that payment has landed or can no longer land.
 */

const crypto = require("crypto");
const {
  LEDGER_LAG_MS,
  MODEL_DIRECT_SPLIT,
  MODEL_PLATFORM_COLLECT,
  MODEL_PLATFORM_PREPAID,
  NETWORK_FEE_XLM,
  horizonForNetwork,
  readNetworkDestination,
  refuseTestnetInProduction,
  toStroops,
  unpaidIntentRow,
  verifyStellarSettlement
} = require("./stellar-checkout.cjs");
const { allowPlatformCollectFallback } = require("./stellar-settlement-models.cjs");
const {
  EXPIRED_LOOKBACK_MS,
  discoverMatchingTxHash
} = require("./jobs-xlm-auto-settle.cjs");

const MAX_ROWS = 50;
/* A wallet needs time to show and sign the payment. */
const MIN_PAYABLE_MS = 45 * 1000;
/* A listing that is active again long after the sale is a new sale. */
const MARKETPLACE_SAME_SALE_MS = 24 * 60 * 60 * 1000;

const COLUMNS =
  "id,user_id,flow,subject_id,network,status,amount,currency,amount_xlm,eur_per_xlm,destination,memo,settlement_model,merchant_destination,platform_destination,merchant_amount_xlm,platform_fee_xlm,tx_hash,created_at,expires_at,settled_at";

function canonicalSubjectId(value) {
  const text = String(value == null ? "" : value).trim().slice(0, 80);
  return /^\d+$/.test(text) ? BigInt(text).toString() : text;
}

function txHashOrNull(value) {
  const hash = String(value || "").trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(hash) ? hash : null;
}

function blocked(status, code, error, extra) {
  return {
    state: "blocked",
    response: {
      ok: false,
      status: status,
      code: code,
      error: error,
      payable: false,
      paid: false,
      order_paid: false,
      ...(extra || {})
    }
  };
}

function checkUnavailable(extra) {
  return blocked(
    503,
    "EARLIER_PAYMENT_CHECK_UNAVAILABLE",
    "Your earlier XLM payment for this item could not be checked yet, so no new payment was requested. Do not pay again. Try the check again in a moment.",
    { retry_after_seconds: 10, ...(extra || {}) }
  );
}

function needsSupport(code, lead, hash) {
  return blocked(
    409,
    code,
    lead +
      " Do not pay again. Contact HAVKAR support with this transaction hash: " +
      hash,
    { tx_hash: hash }
  );
}

function quoteClosing(waitMs) {
  return blocked(
    409,
    "EARLIER_QUOTE_CLOSING",
    "Your XLM quote for this item is about to expire. If you already sent the payment, do not pay again. Otherwise try again in about a minute.",
    { retry_after_seconds: secondsLeft(waitMs) }
  );
}

function paymentStarted(waitMs) {
  return blocked(
    409,
    "PAYMENT_STARTED",
    "An XLM payment for this item was already started on another device or in another tab. Do not pay again. HAVKAR is looking for it. Wait up to 5 minutes, then press the button again.",
    { retry_after_seconds: secondsLeft(waitMs) }
  );
}

function secondsLeft(ms) {
  return Math.max(1, Math.ceil(ms / 1000));
}

/** Does a payment that already settled still pay for what is being bought now? */
async function settledStillCovers(admin, userId, flow, subjectId, row, nowMs) {
  if (flow === "marketplace") {
    const settledAt = Date.parse(row.settled_at || row.created_at);
    if (nowMs - settledAt < MARKETPLACE_SAME_SALE_MS) {
      return true;
    }
    const loaded = await admin
      .from("ads")
      .select("id,status")
      .eq("id", subjectId)
      .maybeSingle();
    if (loaded.error) throw new Error("ads");
    return Boolean(
      loaded.data && String(loaded.data.status).toLowerCase() !== "active"
    );
  }

  if (flow === "services") {
    // The booking stores the transaction hash. Without one, the payment
    // settled but the booking was lost, so it must be usable for a booking.
    const loaded = await admin
      .from("service_bookings")
      .select("id")
      .eq("customer_id", userId)
      .eq("service_id", subjectId)
      .ilike("message", "%" + row.tx_hash + "%")
      .limit(1);
    if (loaded.error) throw new Error("service_bookings");
    return (loaded.data || []).length === 0;
  }

  // A flow without its own rule keeps its first payment, so none is repeated.
  if (flow !== "jobs_listing") {
    return true;
  }

  // A job starts as pending_payment and never returns to it.
  const loaded = await admin
    .from("jobs")
    .select("id,status")
    .eq("id", subjectId)
    .eq("user_id", userId)
    .maybeSingle();
  if (loaded.error) throw new Error("jobs");
  return Boolean(
    loaded.data &&
      ["pending_payment", "active"].indexOf(String(loaded.data.status)) !== -1
  );
}

/**
 * A customer may buy several tickets, but only on purpose. The latest paid one
 * covers the purchase until the customer was shown it and asked for another.
 */
function unacknowledgedTicketPayment(rows, acknowledgedTx) {
  const latest = rows
    .filter((row) => row.status === "settled" && row.tx_hash)
    .sort(
      (a, b) =>
        Date.parse(b.settled_at || b.created_at) -
        Date.parse(a.settled_at || a.created_at)
    )[0];

  return latest && latest.tx_hash !== acknowledgedTx ? latest : null;
}

function paid(row, txHash, network, extra) {
  return {
    state: "paid",
    intent: { ...row, status: "settled", tx_hash: txHash },
    response: {
      ok: true,
      status: 200,
      payable: false,
      paid: true,
      order_paid: true,
      settlement: "settled",
      earlier_payment_found: true,
      intent_id: row.id,
      tx_hash: txHash,
      amount_xlm: row.amount_xlm == null ? null : String(row.amount_xlm),
      network: network,
      error: null,
      ...(extra || {})
    }
  };
}

async function settleFound(admin, userId, row, txHash, options) {
  const settled = await verifyStellarSettlement(
    admin,
    userId,
    { action: "verify", intent_id: row.id, tx_hash: txHash, network: row.network },
    { fetchImpl: options.fetchImpl, env: options.env, skipGeo: true }
  );

  if (settled.ok === true && settled.order_paid === true) {
    return paid(row, txHash, row.network);
  }

  // Another request may have settled the same quote at the same moment.
  const again = await admin
    .from("marketplace_payment_intents")
    .select("id,status,tx_hash")
    .eq("id", row.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (again.data && again.data.status === "settled" && again.data.tx_hash) {
    return paid(row, again.data.tx_hash, row.network);
  }

  if (Number(settled.status) >= 500 || settled.settlement === "pending") {
    return checkUnavailable({ tx_hash: txHash });
  }

  return needsSupport(
    "EARLIER_PAYMENT_NOT_ACCEPTED",
    "Your earlier XLM payment was found, but it could not be matched to the order automatically.",
    txHash
  );
}

/**
 * state: "paid" | "blocked" | "open" | "none".
 * "none" is returned only when every earlier quote was fully checked.
 *
 * item.signedTxHash is the signed payment the asking browser still holds. It may
 * finish the payment it started itself.
 */
async function findEarlierPayment(admin, userId, item, options) {
  const settings = options || {};
  const fetchImpl = settings.fetchImpl || fetch;
  const env = settings.env || process.env;
  const nowMs = settings.nowMs || Date.now();
  const flow = String(item.flow || "");
  const subjectId = canonicalSubjectId(item.subjectId);
  const network = item.network === "mainnet" ? "mainnet" : "testnet";
  const signedTxHash = txHashOrNull(item.signedTxHash);

  if (!flow || !subjectId) {
    return { state: "none", lastQuoteId: null };
  }

  const loaded = await admin
    .from("marketplace_payment_intents")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("flow", flow)
    .eq("subject_id", subjectId)
    .eq("network", network)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);

  if (loaded.error || !Array.isArray(loaded.data)) {
    return checkUnavailable();
  }

  const rows = loaded.data;

  if (flow === "events") {
    const ticket = unacknowledgedTicketPayment(
      rows,
      txHashOrNull(item.acknowledgedTx)
    );
    if (ticket) {
      return paid(ticket, ticket.tx_hash, network, { already_settled: true });
    }
  }

  try {
    for (const row of flow === "events" ? [] : rows) {
      if (
        row.status === "settled" &&
        row.tx_hash &&
        (await settledStillCovers(admin, userId, flow, subjectId, row, nowMs))
      ) {
        return paid(row, row.tx_hash, network);
      }
    }
  } catch (_error) {
    return checkUnavailable();
  }

  let problem = null;
  let open = null;
  let closing = null;

  for (const row of rows) {
    const expiresAt = Date.parse(row.expires_at);
    const recentlyExpired =
      row.status === "expired" && nowMs - expiresAt < EXPIRED_LOOKBACK_MS;

    if (row.status !== "unpaid" && !recentlyExpired) {
      continue;
    }

    const found = await discoverMatchingTxHash(row, { fetchImpl: fetchImpl });

    if (found.ok && found.tx_hash) {
      const outcome = await settleFound(admin, userId, row, found.tx_hash, {
        fetchImpl: fetchImpl,
        env: env
      });
      if (outcome.state === "paid") return outcome;
      problem = problem || outcome;
      continue;
    }

    if (found.code === "PAYMENT_AFTER_EXPIRY") {
      problem =
        problem ||
        needsSupport(
          "EARLIER_PAYMENT_LATE",
          "Your earlier XLM payment was found, but it reached the ledger after its quote expired, so the order was not marked paid.",
          found.tx_hash
        );
      continue;
    }

    if (found.code !== "NO_MATCHING_PAYMENT") {
      problem = problem || checkUnavailable();
      continue;
    }

    if (row.status === "expired") {
      continue;
    }

    const signedHere = Boolean(signedTxHash) && row.tx_hash === signedTxHash;
    const waitMs = expiresAt + LEDGER_LAG_MS - nowMs;
    /* A payment that is already signed needs no more time in the wallet. */
    const neededMs = signedHere || settings.signed === true ? 1 : MIN_PAYABLE_MS;

    if (row.tx_hash && !signedHere && waitMs > 0) {
      closing = closing || paymentStarted(waitMs);
    } else if (expiresAt - nowMs >= neededMs) {
      open = open || row;
    } else if (waitMs > 0) {
      closing = closing || quoteClosing(waitMs);
    } else {
      const expired = await admin
        .from("marketplace_payment_intents")
        .update({ status: "expired" })
        .eq("id", row.id)
        .eq("status", "unpaid");
      if (expired && expired.error) {
        problem = problem || checkUnavailable();
      }
    }
  }

  if (problem) return problem;
  if (open) return { state: "open", intent: open };
  if (closing) return closing;
  return { state: "none", lastQuoteId: rows.length ? rows[0].id : null };
}

function sevenDecimals(value) {
  const stroops = toStroops(value);
  if (!stroops) return null;
  const text = stroops.toString().padStart(8, "0");
  return text.slice(0, -7) + "." + text.slice(-7);
}

/** The quote response for a stored open quote, in the shape of buildXlmQuote. */
function reuseOpenQuote(row, decision, options) {
  const settings = options || {};
  const env = settings.env || process.env;
  const platform = readNetworkDestination(decision.network, env);

  if (!platform.ok) {
    return platform;
  }

  const split = row.settlement_model === MODEL_DIRECT_SPLIT;
  const single =
    row.settlement_model === MODEL_PLATFORM_PREPAID ||
    (row.settlement_model === MODEL_PLATFORM_COLLECT &&
      allowPlatformCollectFallback(env));
  const platformUnchanged =
    (split ? row.platform_destination : row.destination) === platform.destination;
  const merchantUnchanged =
    !split ||
    row.merchant_destination === String(settings.merchantDestination || "").trim();
  // Job prices are fixed plans, so another amount is another kind of quote.
  const priceUnchanged =
    Number(row.amount) === Number(decision.fees.buyerPays) ||
    decision.flow !== "jobs_listing";

  if (
    (!split && !single) ||
    !platformUnchanged ||
    !merchantUnchanged ||
    !priceUnchanged
  ) {
    return blocked(
      409,
      "EARLIER_QUOTE_CHANGED",
      "Your earlier XLM quote for this item is still open, but its payment details have changed. If you already sent the payment, do not pay again. Otherwise try again after the earlier quote has expired.",
      {
        retry_after_seconds: secondsLeft(
          Date.parse(row.expires_at) + LEDGER_LAG_MS - Date.now()
        )
      }
    ).response;
  }

  const amount = sevenDecimals(row.amount_xlm);
  const merchantAmount = split ? sevenDecimals(row.merchant_amount_xlm) : null;
  const platformAmount = split ? sevenDecimals(row.platform_fee_xlm) : amount;

  return {
    ...decision,
    ok: true,
    status: 200,
    payable: true,
    paid: false,
    order_paid: false,
    reused_quote: true,
    intent_id: row.id,
    expires_at: new Date(row.expires_at).toISOString(),
    fees: { ...decision.fees, buyerPays: Number(row.amount) },
    settlement_model: row.settlement_model,
    destination: row.destination,
    merchant_destination: row.merchant_destination || null,
    platform_destination: platform.destination,
    merchant_amount_xlm: merchantAmount,
    platform_fee_xlm: platformAmount,
    amount_xlm: amount,
    memo: row.memo,
    memo_type: "text",
    eur_per_xlm: Number(row.eur_per_xlm),
    network_fee_xlm: NETWORK_FEE_XLM,
    horizon: platform.horizon || horizonForNetwork(decision.network),
    payments: split
      ? [
          {
            role: "merchant",
            destination: row.merchant_destination,
            amount_xlm: merchantAmount
          },
          {
            role: "platform_fee",
            destination: platform.destination,
            amount_xlm: platformAmount
          }
        ]
      : [
          {
            role: row.settlement_model,
            destination: platform.destination,
            amount_xlm: amount
          }
        ],
    error: null
  };
}

/**
 * Two tabs that ask at the same moment derive the same key, so the database's
 * UNIQUE (user_id, idempotency_key) lets only one of them create a quote.
 */
function nextQuoteKey(userId, decision, lastQuoteId) {
  return (
    "xq-" +
    crypto
      .createHash("sha256")
      .update(
        [
          userId,
          decision.flow,
          decision.subject_id,
          decision.network,
          lastQuoteId || "first"
        ].join("|")
      )
      .digest("hex")
      .slice(0, 48)
  );
}

/** Insert only: an upsert could replace the memo of a quote already being paid. */
async function insertNewQuote(admin, userId, quoted, lastQuoteId, options) {
  const key = nextQuoteKey(userId, quoted, lastQuoteId);
  const saved = await admin
    .from("marketplace_payment_intents")
    .insert(unpaidIntentRow(userId, { ...quoted, idempotency_key: key }))
    .select("id,status")
    .single();

  if (!saved.error && saved.data && saved.data.status === "unpaid") {
    return { ...quoted, idempotency_key: key, intent_id: saved.data.id };
  }

  if (saved.error && String(saved.error.code) === "23505") {
    const existing = await admin
      .from("marketplace_payment_intents")
      .select(COLUMNS)
      .eq("user_id", userId)
      .eq("idempotency_key", key)
      .maybeSingle();
    const row = existing.data;

    if (
      row &&
      row.status === "unpaid" &&
      Date.parse(row.expires_at) - Date.now() >= MIN_PAYABLE_MS
    ) {
      return reuseOpenQuote(row, quoted, options);
    }
    return checkUnavailable().response;
  }

  return blocked(
    503,
    "QUOTE_NOT_STORED",
    "The unpaid quote could not be stored."
  ).response;
}

/**
 * Records a signed payment on its quote before the wallet sends it. The update
 * applies only while no other payment is recorded, so of two devices holding the
 * same quote only one may send. The signature stops being valid at maxTime, so
 * the quote ends then too and a payment that never landed frees the item.
 *
 * state: "started" | "paid" | "blocked".
 */
async function startPayment(admin, userId, input, options) {
  const settings = options || {};
  const txHash = txHashOrNull(input.txHash);
  const maxTimeMs = Number(input.maxTime) * 1000;

  if (!txHash || !Number.isFinite(maxTimeMs) || maxTimeMs <= 0) {
    return blocked(
      400,
      "SIGNED_PAYMENT_INVALID",
      "The signed XLM payment could not be read. Nothing was sent."
    );
  }

  const loaded = await admin
    .from("marketplace_payment_intents")
    .select(COLUMNS)
    .eq("id", input.intentId)
    .eq("user_id", userId)
    .maybeSingle();

  if (loaded.error) return checkUnavailable();

  const row = loaded.data;

  if (!row) {
    return blocked(
      404,
      "INTENT_NOT_FOUND",
      "The unpaid quote was not found for this account."
    );
  }

  const refusal = refuseTestnetInProduction(row.network, settings.env);
  if (refusal) return { state: "blocked", response: refusal };

  const look = (nowMs) =>
    findEarlierPayment(
      admin,
      userId,
      {
        flow: row.flow,
        subjectId: row.subject_id,
        network: row.network,
        signedTxHash: txHash,
        acknowledgedTx: input.acknowledgedTx
      },
      { ...settings, nowMs: nowMs, signed: true }
    );
  const nowMs = settings.nowMs || Date.now();
  const current = await look(nowMs);

  if (current.state === "paid" || current.state === "blocked") return current;
  if (current.state !== "open" || current.intent.id !== row.id) {
    return quoteClosing(LEDGER_LAG_MS);
  }
  if (current.intent.tx_hash === txHash) return { state: "started" };

  const endsAtMs = Math.min(Date.parse(row.expires_at), maxTimeMs);
  if (endsAtMs <= nowMs) return quoteClosing(LEDGER_LAG_MS);

  const claimed = await admin
    .from("marketplace_payment_intents")
    .update({ tx_hash: txHash, expires_at: new Date(endsAtMs).toISOString() })
    .eq("id", row.id)
    .eq("user_id", userId)
    .eq("status", "unpaid")
    .is("tx_hash", null)
    .select("id");

  if (claimed.error) return checkUnavailable();
  if (claimed.data && claimed.data.length === 1) return { state: "started" };

  // Another request changed the quote in between: it was started or settled.
  const after = await look(settings.nowMs || Date.now());
  if (after.state === "paid" || after.state === "blocked") return after;
  return after.state === "open" && after.intent.tx_hash === txHash
    ? { state: "started" }
    : checkUnavailable();
}

module.exports = {
  canonicalSubjectId,
  findEarlierPayment,
  reuseOpenQuote,
  insertNewQuote,
  startPayment
};
