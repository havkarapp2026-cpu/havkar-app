/**
 * An interrupted XLM payment must never be paid twice.
 *
 * These tests run the real API handler, the real browser client and the real
 * wallet code against an in-memory database and ledger. A throwaway key signs
 * for the customer. No request leaves the process.
 */
import { createRequire, register } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { build } from "esbuild";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  DB_ORIGIN,
  advanceClock,
  createWorld,
  installClock,
  resetClock
} from "./helpers/stellar-checkout-world.mjs";

register("./freighter-esm-hook.mjs", import.meta.url);

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const platform = Keypair.random();
const seller = Keypair.random();
const HEADERS = { "Content-Type": "application/json", Authorization: "Bearer buyer-token" };

for (const name of Object.keys(process.env)) {
  if (/^(HAVKAR_|SUPABASE_|STRIPE_|VERCEL)/.test(name)) delete process.env[name];
}
Object.assign(process.env, {
  SUPABASE_URL: DB_ORIGIN,
  SUPABASE_SERVICE_ROLE_KEY: "test-only-not-a-real-key",
  HAVKAR_STELLAR_TESTNET_DESTINATION: platform.publicKey(),
  HAVKAR_JOB_PAYMENTS_ENABLED: "true"
});

/* ------------------------------- browser ------------------------------- */

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

function element(tag = "") {
  const node = {
    style: { setProperty() {} },
    dataset: {},
    tagName: String(tag).toUpperCase(),
    childNodes: [],
    innerHTML: "",
    textContent: "",
    setAttribute() {},
    getAttribute: () => "",
    getAttributeNames: () => [],
    hasAttributes: () => false,
    removeAttribute() {},
    appendChild() {},
    append() {},
    prepend() {},
    replaceWith() {},
    remove() {},
    insertBefore: (child) => child,
    addEventListener() {},
    removeEventListener() {}
  };
  node.content = node;
  return node;
}

installClock();
globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();
globalThis.location = { hostname: "127.0.0.1", href: "http://127.0.0.1/" };
globalThis.window = globalThis;
globalThis.open = () => null;
globalThis.addEventListener ||= () => {};
globalThis.removeEventListener ||= () => {};
globalThis.dispatchEvent ||= () => true;
globalThis.document = {
  title: "",
  documentElement: element(),
  head: element(),
  body: element(),
  addEventListener() {},
  removeEventListener() {},
  createElement: element,
  createComment: element,
  createTextNode: element,
  createTreeWalker: () => ({ currentNode: null, nextNode: () => null }),
  importNode: (node) => node,
  getElementsByTagName: () => [],
  querySelector: () => null,
  querySelectorAll: () => []
};

let world = null;
let customer = null;
let signatures = 0;

globalThis.fetch = (input, init) => world.fetch(input, init);

/* Vercel compiles this ES module to CommonJS, which gives it require(). */
const apiPath = fileURLToPath(new URL("../api/create-event-checkout.js", import.meta.url));
const compiled = await build({
  entryPoints: [apiPath],
  bundle: true,
  packages: "external",
  platform: "node",
  format: "cjs",
  write: false,
  logLevel: "silent"
});
const apiModule = { exports: {} };
vm.runInThisContext(
  "(function (module, exports, require, __filename, __dirname) {" +
    compiled.outputFiles[0].text +
    "\n})",
  { filename: apiPath }
)(apiModule, apiModule.exports, createRequire(apiPath), apiPath, fileURLToPath(new URL("../api", import.meta.url)));
const handler = apiModule.exports.default;

const realSetTimeout = globalThis.setTimeout;
/* The client waits seconds between checks; the tests only need the order. */
globalThis.setTimeout = (run, ms, ...rest) => realSetTimeout(run, Number(ms || 0) / 200, ...rest);

globalThis.HAVKAR_STELLAR_TEST_SIGN = async (prepared) => {
  signatures += 1;
  const transaction = TransactionBuilder.fromXDR(prepared.xdr, prepared.passphrase);
  transaction.sign(customer);
  return { signedTxXdr: transaction.toXDR(), signerAddress: customer.publicKey() };
};

const clientSource = readFileSync(
  new URL("../havkar-xlm-checkout.js", import.meta.url),
  "utf8"
);
let tabs = 0;

/** A page load. "same device" keeps localStorage; "new device" keeps nothing. */
async function openTab(device = "same device") {
  sessionStorage.clear();
  if (device === "new device") localStorage.clear();
  tabs += 1;
  await import("../stellar-wallet-source.js?tab=" + tabs);
  vm.runInThisContext(clientSource, { filename: "havkar-xlm-checkout.js" });
  globalThis.HAVKAR_STELLAR.connected = true;
  globalThis.HAVKAR_STELLAR.address = customer.publicKey();
  globalThis.havkarSetStellarNetwork("TESTNET");
  return globalThis.HAVKAR_XLM;
}

/* -------------------------------- shop -------------------------------- */

const BUYER = "11111111-1111-4111-8111-111111111111";
const SELLER = "22222222-2222-4222-8222-222222222222";
const JOB = "33333333-3333-4333-8333-333333333333";
const FLOWS = {
  marketplace: { subjectId: "71", price: 20 },
  services: { subjectId: "72", price: 30 },
  jobs_listing: { subjectId: JOB, price: 9.99 },
  events: { subjectId: "74", price: 15 }
};

async function newShop(flow) {
  resetClock();
  /* Without this setting the server refuses every XLM ticket quote. */
  if (flow === "events") process.env.HAVKAR_XLM_ALLOW_PLATFORM_COLLECT = "true";
  else delete process.env.HAVKAR_XLM_ALLOW_PLATFORM_COLLECT;
  for (const name of [
    "VERCEL_ENV",
    "HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED",
    "HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION"
  ]) {
    delete process.env[name];
  }
  customer = Keypair.random();
  signatures = 0;
  world = createWorld(handler);
  world.db.users.set("buyer-token", { id: BUYER, email: "buyer@example.test" });
  world.db.tables.ads.push({
    id: 71,
    user_id: SELLER,
    price: 20,
    currency: "EUR",
    status: "active",
    listing_surface: "marketplace"
  });
  world.db.tables.services.push({
    id: 72,
    provider_id: SELLER,
    price: 30,
    price_type: "fixed",
    status: "active"
  });
  world.db.tables.jobs.push({
    id: JOB,
    user_id: BUYER,
    status: "pending_payment",
    plan: "Basic",
    monthly_fee: 9.99,
    employer_kind: "ordinary",
    title: "Cook"
  });
  world.db.tables.events.push({
    id: 74,
    price: 15,
    max_attendees: 50,
    status: "active"
  });
  world.db.tables.stellar_receive_accounts.push({
    user_id: SELLER,
    public_key: seller.publicKey()
  });
  for (const key of [customer, seller, platform]) world.testnet.fund(key.publicKey());
  localStorage.clear();
  return openTab("new device");
}

const intents = () => world.db.tables.marketplace_payment_intents;
const payments = () => world.testnet.transactions;
const jobStatus = () => world.db.tables.jobs[0].status;
const listingStatus = () => world.db.tables.ads[0].status;
const tickets = () => world.db.tables.event_tickets;

function pressPay(flow, extra = {}) {
  return globalThis.HAVKAR_XLM.payAndVerify({
    flow,
    subjectId: FLOWS[flow].subjectId,
    price: FLOWS[flow].price,
    accessToken: "buyer-token",
    ...extra
  });
}

async function api(body, network = "testnet") {
  const response = await world.callApi("/api/create-event-checkout", {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ payment_method: "xlm", network, ...body })
  });
  return { status: response.status, body: await response.json() };
}

function askQuote(flow, extra = {}) {
  return api({
    action: "quote",
    flow,
    subject_id: FLOWS[flow].subjectId,
    price: FLOWS[flow].price,
    idempotency_key: "client-" + randomUUID(),
    ...extra
  });
}

/** Pays a quote exactly as its open tab would, from a wallet elsewhere. */
function payOnLedger(quote, hash = randomUUID().replaceAll("-", "").repeat(2)) {
  return world.testnet.append({
    hash,
    source: customer.publicKey(),
    memo: quote.memo,
    operations: quote.payments.map((entry) => ({
      to: entry.destination,
      amount: entry.amount_xlm
    }))
  });
}

function assertPaidOnce(flow, outcome, { earlier = true } = {}) {
  assert.equal(outcome.result.order_paid, true, JSON.stringify(outcome.result));
  assert.equal(payments().length, 1, "exactly one payment is on the ledger");
  assert.equal(signatures, 1, "the wallet asked for one signature only");
  assert.equal(outcome.result.tx_hash, payments()[0].hash);
  const settled = intents().filter((row) => row.status === "settled");
  assert.equal(settled.length, 1);
  assert.equal(settled[0].tx_hash, payments()[0].hash);
  if (earlier) {
    assert.equal(outcome.result.earlier_payment_found, true);
    assert.match(
      globalThis.HAVKAR_XLM.describe(outcome.result),
      /earlier XLM payment was found and confirmed\. You do not need to pay again/
    );
  }
  if (flow === "marketplace") assert.equal(listingStatus(), "ended");
  if (flow === "jobs_listing") assert.equal(jobStatus(), "active");
  if (flow === "events") {
    assert.equal(tickets().length, 1, "one ticket for one payment");
    assert.equal(tickets()[0].payment_reference, payments()[0].hash);
    assert.equal(outcome.result.ticket_id, tickets()[0].id);
  }
}

/** What another device does between signing and sending. */
function startElsewhere(quote, hash = randomUUID().replaceAll("-", "").repeat(2), seconds = 120) {
  return api({
    action: "start",
    intent_id: quote.intent_id,
    signed_tx_hash: hash,
    max_time: Math.floor(Date.now() / 1000) + seconds
  }).then((answer) => ({ ...answer, hash }));
}

const isSubmit = (request) =>
  request.method === "POST" && request.url.includes("horizon");

for (const flow of Object.keys(FLOWS)) {
  test(flow + ": an uninterrupted payment settles once", async () => {
    await newShop(flow);
    assertPaidOnce(flow, await pressPay(flow), { earlier: false });
  });

  test(flow + ": connection drops right after sending, then Pay again", async () => {
    await newShop(flow);
    let offline = false;
    world.interrupt = (request) => {
      if (offline) return "drop";
      if (isSubmit(request)) {
        offline = true;
        return "lose";
      }
      return null;
    };

    const first = await pressPay(flow);
    assert.equal(payments().length, 1, "the payment did reach the ledger");
    assert.notEqual(first.result.order_paid, true);
    assert.equal(first.result.code, "PAYMENT_SENT_UNCONFIRMED");
    assert.match(globalThis.HAVKAR_XLM.describe(first.result), /Do not pay again/);

    world.interrupt = null;
    assertPaidOnce(flow, await pressPay(flow));
  });

  test(flow + ": connection drops and returns, no second press needed", async () => {
    await newShop(flow);
    let dropped = 0;
    world.interrupt = (request) => {
      if (isSubmit(request)) {
        dropped = 1;
        return "lose";
      }
      if (dropped > 0 && dropped < 6) {
        dropped += 1;
        return "drop";
      }
      return null;
    };
    assertPaidOnce(flow, await pressPay(flow));
  });

  test(flow + ": connection drops before the ledger got it, then Pay again", async () => {
    await newShop(flow);
    let offline = false;
    world.interrupt = (request) => {
      if (offline || isSubmit(request)) {
        offline = true;
        return "drop";
      }
      return null;
    };
    await pressPay(flow);
    assert.equal(payments().length, 0);
    const memo = intents()[0].memo;

    world.interrupt = null;
    const second = await pressPay(flow);
    assertPaidOnce(flow, second, { earlier: false });
    assert.equal(payments()[0].memo, memo, "the same signed payment was sent");
    assert.equal(intents().length, 1);
  });

  test(flow + ": the answer to the final check is lost, then Pay again", async () => {
    await newShop(flow);
    let offline = false;
    world.interrupt = (request) => {
      if (offline || request.action === "verify") {
        offline = true;
        return "drop";
      }
      return null;
    };
    const first = await pressPay(flow);
    assert.equal(first.result.code, "PAYMENT_SENT_UNCONFIRMED");
    assert.equal(first.result.tx_hash, payments()[0].hash);

    world.interrupt = null;
    assertPaidOnce(flow, await pressPay(flow));
  });

  for (const device of ["same device", "new device"]) {
    test(flow + ": tab closed after sending, opened again on the " + device, async () => {
      await newShop(flow);
      const sent = new Promise((resolve) => {
        world.interrupt = (request) => {
          if (!isSubmit(request)) return null;
          realSetTimeout(resolve, 20);
          return "hang";
        };
      });
      pressPay(flow);
      await sent;
      assert.equal(payments().length, 1);
      assert.equal(intents()[0].status, "unpaid");

      world.interrupt = null;
      await openTab(device);
      assertPaidOnce(flow, await pressPay(flow));
      assert.equal(intents().length, 1, "no new quote was made");
    });
  }

  test(flow + ": tab closed and opened again two days later", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    const sent = payOnLedger(quote);
    advanceClock(2 * DAY);
    await openTab("new device");

    const outcome = await pressPay(flow);
    assert.equal(outcome.result.order_paid, true);
    assert.equal(outcome.result.earlier_payment_found, true);
    assert.equal(outcome.result.tx_hash, sent.hash);
    assert.equal(signatures, 0, "the wallet was not opened");
    assert.equal(payments().length, 1);
  });

  test(flow + ": Pay pressed twice at once and from a second tab", async () => {
    await newShop(flow);
    const outcomes = await Promise.all([pressPay(flow), pressPay(flow)]);
    await openTab("same device");
    outcomes.push(await pressPay(flow));

    assert.equal(payments().length, 1);
    assert.equal(signatures, 1);
    assert.equal(intents().length, 1);
    assertPaidOnce(flow, outcomes[2]);
  });

  test(flow + ": Pay pressed again before paying returns the same memo", async () => {
    await newShop(flow);
    const first = (await askQuote(flow)).body;
    world.eurPerXlm = 0.5;
    const again = (await askQuote(flow)).body;

    assert.equal(first.payable, true);
    assert.equal(again.reused_quote, true);
    for (const field of [
      "intent_id",
      "memo",
      "destination",
      "amount_xlm",
      "expires_at",
      "settlement_model",
      "horizon"
    ]) {
      assert.equal(again[field], first[field], field);
    }
    assert.deepEqual(again.payments, first.payments);
    assert.equal(intents().length, 1);
  });

  test(flow + ": simultaneous quote requests share one memo", async () => {
    await newShop(flow);
    const answers = await Promise.all([1, 2, 3, 4].map(() => askQuote(flow)));
    assert.deepEqual(
      answers.map((answer) => answer.status),
      [200, 200, 200, 200]
    );
    assert.equal(new Set(answers.map((answer) => answer.body.memo)).size, 1);
    assert.equal(intents().length, 1);
  });

  test(flow + ": a new quote only after expiry with no payment found", async () => {
    await newShop(flow);
    const first = (await askQuote(flow)).body;

    advanceClock(10 * MINUTE + 5000);
    const closing = await askQuote(flow);
    assert.equal(closing.status, 409);
    assert.equal(closing.body.code, "EARLIER_QUOTE_CLOSING");
    assert.equal(intents().length, 1);

    advanceClock(MINUTE);
    const next = (await askQuote(flow)).body;
    assert.equal(next.payable, true);
    assert.notEqual(next.memo, first.memo);
    assert.deepEqual(
      intents().map((row) => row.status),
      ["expired", "unpaid"]
    );
  });

  test(flow + ": an on-time payment that is verified late is accepted", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    const sent = payOnLedger(quote);
    advanceClock(3 * 60 * MINUTE);
    const late = await api({
      action: "verify",
      intent_id: quote.intent_id,
      tx_hash: sent.hash
    });
    assert.equal(late.status, 200, JSON.stringify(late.body));
    assert.equal(late.body.order_paid, true);
    assert.equal(intents()[0].status, "settled");
  });

  test(flow + ": a payment after expiry is not accepted and not asked again", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    advanceClock(11 * MINUTE);
    const sent = payOnLedger(quote);

    const outcome = await pressPay(flow);
    assert.equal(outcome.result.code, "EARLIER_PAYMENT_LATE");
    assert.equal(outcome.result.tx_hash, sent.hash);
    assert.match(outcome.result.error, /Do not pay again/);
    assert.equal(signatures, 0);
    assert.equal(intents().length, 1);
    assert.notEqual(intents()[0].status, "settled");
  });

  test(flow + ": no new payment while the ledger or database is unreadable", async () => {
    await newShop(flow);
    await askQuote(flow);
    advanceClock(20 * MINUTE);

    world.testnet.unreadable = true;
    const ledgerDown = await askQuote(flow);
    assert.equal(ledgerDown.status, 503);
    assert.equal(ledgerDown.body.code, "EARLIER_PAYMENT_CHECK_UNAVAILABLE");
    assert.equal((await pressPay(flow)).result.order_paid, false);

    world.testnet.unreadable = false;
    world.db.failing = true;
    assert.equal((await askQuote(flow)).status, 503);
    world.db.failing = false;

    assert.equal(intents().length, 1);
    assert.equal(intents()[0].status, "unpaid");
    assert.equal(signatures, 0);
  });

  test(flow + ": the payment is found behind hundreds of newer ones", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    const sent = payOnLedger(quote);
    for (let index = 0; index < 450; index += 1) {
      world.testnet.record({
        from: seller.publicKey() === quote.destination ? platform.publicKey() : seller.publicKey(),
        to: quote.destination,
        amount: "1.0000000",
        memo: "other-" + index
      });
    }
    const outcome = await askQuote(flow);
    assert.equal(outcome.body.order_paid, true, JSON.stringify(outcome.body));
    assert.equal(outcome.body.tx_hash, sent.hash);
  });

  test(flow + ": Production refuses Testnet at every step", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    const sent = payOnLedger(quote);
    process.env.VERCEL_ENV = "production";

    for (const answer of [
      await askQuote(flow),
      await api({ action: "recover", flow, subject_id: FLOWS[flow].subjectId }),
      await api({ action: "verify", intent_id: quote.intent_id, tx_hash: sent.hash })
    ]) {
      assert.equal(answer.status, 403);
      assert.equal(answer.body.code, "STELLAR_TESTNET_REFUSED");
      assert.notEqual(answer.body.order_paid, true);
    }
    assert.equal(intents().length, 1);
    assert.equal(intents()[0].status, "unpaid");
    assert.equal(jobStatus(), "pending_payment");
    assert.equal(listingStatus(), "active");

    const status = await (await world.callApi("/api/payment-activation-status")).json();
    assert.equal(status.stellar.testnet_customer_allowed, false);
    assert.equal(await globalThis.HAVKAR_XLM.resolvePreferredNetwork(), "mainnet");
  });

  test(flow + ": two devices hold the same quote, only one can send", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    /* The other device gets the right to send while this wallet is signing. */
    let other = null;
    const sign = globalThis.HAVKAR_STELLAR_TEST_SIGN;
    globalThis.HAVKAR_STELLAR_TEST_SIGN = async (prepared) => {
      other = await startElsewhere(quote);
      return sign(prepared);
    };

    try {
      const outcome = await pressPay(flow);
      assert.equal(other.body.started, true);
      assert.equal(signatures, 1);
      assert.equal(payments().length, 0, "this device sent nothing");
      assert.equal(outcome.result.code, "PAYMENT_STARTED");
      assert.match(
        globalThis.HAVKAR_XLM.describe(outcome.result),
        /already started on another device.*Do not pay again.*Wait up to 5 minutes/
      );
    } finally {
      globalThis.HAVKAR_STELLAR_TEST_SIGN = sign;
    }

    payOnLedger(quote, other.hash);
    const later = await pressPay(flow);
    assertPaidOnce(flow, later);
    assert.equal(later.result.tx_hash, other.hash);
  });

  test(flow + ": both devices ask to send at the same moment", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    const answers = await Promise.all([1, 2, 3, 4].map(() => startElsewhere(quote)));
    const started = answers.filter((answer) => answer.body.started === true);
    assert.equal(started.length, 1);
    for (const answer of answers) {
      if (answer !== started[0]) {
        assert.equal(answer.status, 409, JSON.stringify(answer.body));
        assert.equal(answer.body.code, "PAYMENT_STARTED");
      }
    }
    const repeated = await startElsewhere(quote, started[0].hash);
    assert.equal(repeated.body.started, true, "the same payment may ask again");
  });

  test(flow + ": while another device is paying, no wallet is opened", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    await startElsewhere(quote);
    const outcome = await pressPay(flow);
    assert.equal(outcome.result.code, "PAYMENT_STARTED");
    assert.equal(signatures, 0);
    const again = await askQuote(flow);
    assert.equal(again.status, 409);
    assert.equal(again.body.code, "PAYMENT_STARTED");
    assert.equal(again.body.memo, undefined);
  });

  test(flow + ": a started payment that never landed frees the item", async () => {
    await newShop(flow);
    const quote = (await askQuote(flow)).body;
    await startElsewhere(quote);
    advanceClock(2 * MINUTE + 5000);
    assert.equal((await askQuote(flow)).body.code, "PAYMENT_STARTED");
    advanceClock(MINUTE);
    const next = (await askQuote(flow)).body;
    assert.equal(next.payable, true);
    assert.notEqual(next.memo, quote.memo);
    assertPaidOnce(flow, await pressPay(flow), { earlier: false });
  });

  test(flow + ": nothing is sent when the server cannot be told", async () => {
    await newShop(flow);
    world.interrupt = (request) => (request.action === "start" ? "drop" : null);
    const outcome = await pressPay(flow);
    assert.notEqual(outcome.result.order_paid, true);
    assert.equal(payments().length, 0);
    assert.equal(intents()[0].tx_hash ?? null, null);

    world.interrupt = null;
    assertPaidOnce(flow, await pressPay(flow), { earlier: false });
  });

  test(flow + ": the answer to the start request is lost, payment continues", async () => {
    await newShop(flow);
    let lost = false;
    world.interrupt = (request) => {
      if (request.action !== "start" || lost) return null;
      lost = true;
      return "lose";
    };
    assertPaidOnce(flow, await pressPay(flow), { earlier: false });
    assert.equal(lost, true);
  });
}

test("events: another ticket only after the buyer was shown the paid one", async () => {
  await newShop("events");
  const first = await pressPay("events");
  const shown = await pressPay("events");
  assert.equal(shown.result.already_settled, true);
  assert.equal(shown.result.ticket_id, tickets()[0].id);
  assert.equal(payments().length, 1);

  const second = await pressPay("events", { acknowledgedTx: first.result.tx_hash });
  assert.equal(second.result.order_paid, true, JSON.stringify(second.result));
  assert.notEqual(second.result.tx_hash, first.result.tx_hash);
  assert.equal(payments().length, 2);
  assert.equal(tickets().length, 2);

  /* The first acknowledgement does not cover the second payment. */
  const stale = await pressPay("events", { acknowledgedTx: first.result.tx_hash });
  assert.equal(stale.result.tx_hash, second.result.tx_hash);
  assert.equal(payments().length, 2);
});

test("events: an interrupted second ticket is not paid twice", async () => {
  await newShop("events");
  const first = await pressPay("events");
  let offline = false;
  world.interrupt = (request) => {
    if (offline) return "drop";
    if (isSubmit(request)) {
      offline = true;
      return "lose";
    }
    return null;
  };
  const extra = { acknowledgedTx: first.result.tx_hash };
  assert.equal((await pressPay("events", extra)).result.code, "PAYMENT_SENT_UNCONFIRMED");
  world.interrupt = null;
  const found = await pressPay("events", extra);
  assert.equal(found.result.earlier_payment_found, true);
  assert.equal(payments().length, 2);
  assert.equal(tickets().length, 2);
});

test("events: checks that run at once issue one ticket for one payment", async () => {
  await newShop("events");
  const quote = (await askQuote("events")).body;
  payOnLedger(quote);
  const answers = await Promise.all(
    [1, 2, 3, 4].map(() =>
      api({ action: "recover", flow: "events", subject_id: "74" })
    )
  );
  for (const answer of answers) {
    assert.equal(answer.body.order_paid, true, JSON.stringify(answer.body));
    assert.equal(answer.body.ticket_id, tickets()[0].id);
  }
  assert.equal(tickets().length, 1);
});

test("events: a paid ticket that cannot be issued is not paid again", async () => {
  await newShop("events");
  const quote = (await askQuote("events")).body;
  payOnLedger(quote);
  world.db.tables.events[0].max_attendees = 0;
  const outcome = await pressPay("events");
  assert.equal(outcome.result.order_paid, true);
  assert.ok(outcome.result.fulfillment_error);
  assert.equal(outcome.result.ticket_id, null);
  assert.equal(signatures, 0);
});

test("delivery and the other paid flows get no XLM quote at all", async () => {
  await newShop("events");
  for (const flow of ["delivery", "ads", "business_listing", "ai_credits", "flights"]) {
    const answer = await api({ action: "quote", flow, subject_id: "75", price: 12 });
    assert.notEqual(answer.body.payable, true, flow);
    assert.equal(answer.body.order_paid, false, flow);
    assert.ok(answer.status >= 400, flow + " " + answer.status);
  }
  assert.equal(intents().length, 0);
});

test("a delivery payment stored earlier would be found, not repeated", async () => {
  await newShop();
  const quote = (await askQuote("marketplace")).body;
  Object.assign(intents()[0], { flow: "delivery", subject_id: "75" });
  const sent = payOnLedger(quote);
  const outcome = await globalThis.HAVKAR_XLM.findEarlierPayment({
    flow: "delivery",
    subjectId: "75",
    price: 20,
    accessToken: "buyer-token"
  });
  assert.equal(outcome.result.order_paid, true, JSON.stringify(outcome.result));
  assert.equal(outcome.result.tx_hash, sent.hash);
});

test("a start note with someone else's payment hash blocks nobody", async () => {
  await newShop();
  world.db.users.set("other-token", { id: SELLER, email: "seller@example.test" });
  const quote = (await askQuote("jobs_listing")).body;
  const sent = payOnLedger(quote);
  await askQuote("marketplace");
  intents()[1].user_id = SELLER;
  intents()[1].tx_hash = sent.hash;

  const outcome = await pressPay("jobs_listing");
  assert.equal(outcome.result.order_paid, true, JSON.stringify(outcome.result));
  assert.equal(intents()[0].tx_hash, sent.hash);
  assert.equal(intents()[1].tx_hash, null);
  assert.equal(intents()[1].status, "unpaid");
});

test("a start request is refused for bad input or another buyer's quote", async () => {
  await newShop();
  world.db.users.set("other-token", { id: SELLER, email: "seller@example.test" });
  const quote = (await askQuote("marketplace")).body;
  assert.equal((await startElsewhere(quote, "not-a-hash")).body.code, "SIGNED_PAYMENT_INVALID");
  assert.equal((await startElsewhere(quote, undefined, -120)).status, 409);
  const response = await world.callApi("/api/create-event-checkout", {
    method: "POST",
    headers: { ...HEADERS, Authorization: "Bearer other-token" },
    body: JSON.stringify({
      payment_method: "xlm",
      action: "start",
      intent_id: quote.intent_id,
      signed_tx_hash: "a".repeat(64),
      max_time: Math.floor(Date.now() / 1000) + 60
    })
  });
  assert.equal(response.status, 404);
  assert.equal(intents()[0].tx_hash ?? null, null);
});

test("services: a second booking is a new purchase, a lost booking is not", async () => {
  await newShop();
  const first = await pressPay("services");
  assert.equal(first.result.order_paid, true);

  const lost = await pressPay("services");
  assert.equal(lost.result.earlier_payment_found, true);
  assert.equal(payments().length, 1);

  world.db.tables.service_bookings.push({
    id: 1,
    customer_id: BUYER,
    service_id: 72,
    message: "Please ring\nXLM Testnet settled tx " + first.result.tx_hash
  });
  const second = await pressPay("services");
  assert.equal(second.result.order_paid, true);
  assert.notEqual(second.result.tx_hash, first.result.tx_hash);
  assert.equal(payments().length, 2);
});

test("another buyer's payment never settles this buyer's quote", async () => {
  await newShop();
  world.db.users.set("other-token", { id: SELLER, email: "seller@example.test" });
  const quote = (await askQuote("jobs_listing")).body;
  payOnLedger(quote);
  const response = await world.callApi("/api/create-event-checkout", {
    method: "POST",
    headers: { ...HEADERS, Authorization: "Bearer other-token" },
    body: JSON.stringify({
      payment_method: "xlm",
      action: "recover",
      network: "testnet",
      flow: "jobs_listing",
      subject_id: JOB
    })
  });
  const body = await response.json();
  assert.equal(body.order_paid, false);
  assert.equal(intents()[0].status, "unpaid");
});

test("a changed price keeps the open quote, a changed payee blocks it", async () => {
  await newShop();
  const first = (await askQuote("marketplace")).body;
  world.db.tables.ads[0].price = 45;
  const repriced = (await askQuote("marketplace", { price: 45 })).body;
  assert.equal(repriced.memo, first.memo);
  assert.equal(repriced.amount_xlm, first.amount_xlm);
  assert.equal(repriced.fees.buyerPays, first.fees.buyerPays);

  world.db.tables.stellar_receive_accounts[0].public_key = Keypair.random().publicKey();
  const moved = await askQuote("marketplace");
  assert.equal(moved.status, 409);
  assert.equal(moved.body.code, "EARLIER_QUOTE_CHANGED");
  assert.equal(intents().length, 1);
});

test("a signed payment cannot outlive its quote", async () => {
  await newShop();
  const prepare = (validUntil) =>
    globalThis.havkarPrepareStellarPayment({
      destination: platform.publicKey(),
      amount: "1",
      memo: "limit",
      validUntil
    });
  const until = new Date(Date.now() + 60 * 1000).toISOString();
  const short = await prepare(until);
  assert.ok(Number(short.timeBounds.maxTime) * 1000 <= Date.parse(until) + 1000);
  await assert.rejects(
    () => prepare(new Date(Date.now() + 10 * 1000).toISOString()),
    /about to expire/
  );
});

test("the Jobs sweep settles an on-time payment whose tab was closed", async () => {
  await newShop();
  const quote = (await askQuote("jobs_listing")).body;
  payOnLedger(quote);
  advanceClock(DAY);
  const sweep = await (
    await world.callApi("/api/jobs-xlm-auto-settle", {
      method: "POST",
      headers: HEADERS,
      body: "{}"
    })
  ).json();
  assert.equal(sweep.activated, 1, JSON.stringify(sweep));
  assert.equal(jobStatus(), "active");
});

/* The wallet libraries keep reconnect timers running for as long as a page is
   open, so the process has to be ended once the results are reported. */
let failed = false;
afterEach((context) => {
  if (!context.passed) failed = true;
});
after(() => {
  realSetTimeout(() => process.exit(failed ? 1 : 0), 500);
});
