/**
 * An in-memory database and Stellar ledger for checkout tests.
 *
 * The real API handler, browser client and wallet code run against it. Nothing
 * here reaches a network, so no Testnet or Mainnet payment is ever made.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes, randomUUID } from "node:crypto";
import {
  Asset,
  Keypair,
  Networks,
  TransactionBuilder
} from "@stellar/stellar-sdk";

export const API = "/api/create-event-checkout";
export const DB_ORIGIN = "https://checkout-test-db.invalid";
const HORIZON = {
  "https://horizon-testnet.stellar.org": {
    id: "testnet",
    passphrase: Networks.TESTNET
  },
  "https://horizon.stellar.org": { id: "mainnet", passphrase: Networks.PUBLIC }
};
const OPS_PER_LEDGER = 4096n;
const START_LEDGER = 1000n;

const RealDate = Date;
let clockOffset = 0;

export function installClock() {
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(RealDate.now() + clockOffset);
    }
    static now() {
      return RealDate.now() + clockOffset;
    }
  };
}

export function advanceClock(ms) {
  clockOffset += ms;
}

export function resetClock() {
  clockOffset = 0;
}

function jsonResponse(status, body, headers) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...(headers || {}) }
  });
}

/* ------------------------------ database ------------------------------ */

const NOT_FILTERS = new Set([
  "select",
  "order",
  "limit",
  "offset",
  "on_conflict",
  "columns"
]);

function likeToRegExp(pattern) {
  const body = pattern
    .split(/[%*]/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp("^" + body + "$", "is");
}

function matches(row, column, expression) {
  const dot = expression.indexOf(".");
  const operator = expression.slice(0, dot);
  const operand = expression.slice(dot + 1);
  const value = row[column];
  if (value === null || value === undefined) {
    return operator === "is" && operand === "null";
  }
  if (operator === "is" && operand === "null") return false;
  const text = String(value);
  if (operator === "eq") return text === operand;
  if (operator === "neq") return text !== operand;
  if (operator === "gt") return text > operand;
  if (operator === "lt") return text < operand;
  if (operator === "ilike") return likeToRegExp(operand).test(text);
  if (operator === "in") {
    return operand
      .replace(/^\(|\)$/g, "")
      .split(",")
      .map((entry) => entry.replace(/^"|"$/g, ""))
      .includes(text);
  }
  throw new Error("Unsupported filter " + column + "=" + expression);
}

/* The unique indexes of the real tables that the checkout relies on. */
function duplicate(name, rows, incoming, self) {
  const same = (column) =>
    incoming[column] != null &&
    rows.some((row) => row !== self && row[column] === incoming[column]);
  return (
    (name === "marketplace_payment_intents" && same("tx_hash")) ||
    (name === "event_tickets" && same("ticket_code"))
  );
}

const duplicateResponse = () =>
  jsonResponse(409, { code: "23505", message: "duplicate key value" });

export class Database {
  constructor() {
    this.tables = {
      marketplace_payment_intents: [],
      stellar_receive_accounts: [],
      ads: [],
      services: [],
      service_bookings: [],
      jobs: [],
      events: [],
      event_tickets: [],
      event_ticket_events: []
    };
    this.users = new Map();
    this.failing = false;
  }

  handle(url, method, headers, body) {
    if (url.pathname === "/auth/v1/user") {
      const token = String(headers.get("authorization") || "").replace(/^Bearer /, "");
      const user = this.users.get(token);
      return user
        ? jsonResponse(200, user)
        : jsonResponse(401, { message: "invalid token" });
    }

    if (this.failing) {
      return jsonResponse(500, { message: "database unavailable" });
    }

    const name = url.pathname.replace("/rest/v1/", "");
    const rows = this.tables[name];
    if (!rows) {
      return jsonResponse(404, { code: "PGRST205", message: "no table " + name });
    }

    const filters = [...url.searchParams].filter(([key]) => !NOT_FILTERS.has(key));
    const selected = () =>
      rows.filter((row) => filters.every(([key, value]) => matches(row, key, value)));
    const single = String(headers.get("accept") || "").includes("pgrst.object");
    const reply = (list, status) => {
      const copies = list.map((row) => ({ ...row }));
      if (!single) return jsonResponse(status, copies);
      return copies.length === 1
        ? jsonResponse(status, copies[0])
        : jsonResponse(406, {
            code: "PGRST116",
            details: "The result contains " + copies.length + " rows",
            message: "JSON object requested, multiple (or no) rows returned"
          });
    };

    if (method === "GET") {
      let list = selected();
      const order = url.searchParams.get("order");
      if (order) {
        const [column, direction] = order.split(".");
        const sign = direction === "desc" ? -1 : 1;
        list = [...list].sort((a, b) =>
          a[column] === b[column] ? b._n - a._n : a[column] < b[column] ? -sign : sign
        );
      }
      const limit = Number(url.searchParams.get("limit") || 0);
      return reply(limit ? list.slice(0, limit) : list, 200);
    }

    if (method === "PATCH") {
      const list = selected();
      if (list.some((row) => duplicate(name, rows, body, row))) {
        return duplicateResponse();
      }
      list.forEach((row) => Object.assign(row, body));
      return reply(list, 200);
    }

    if (method === "POST") {
      const incoming = Array.isArray(body) ? body[0] : body;
      const merge = String(headers.get("prefer") || "").includes("merge-duplicates");
      const clash =
        name === "marketplace_payment_intents" &&
        rows.find(
          (row) =>
            row.user_id === incoming.user_id &&
            row.idempotency_key === incoming.idempotency_key
        );
      if ((clash && !merge) || duplicate(name, rows, incoming, clash)) {
        return duplicateResponse();
      }
      if (clash) {
        Object.assign(clash, incoming);
        return reply([clash], 200);
      }
      const row = {
        id: name === "marketplace_payment_intents" ? randomUUID() : rows.length + 1,
        created_at: new Date().toISOString(),
        ...incoming
      };
      Object.defineProperty(row, "_n", { value: rows.length });
      rows.push(row);
      return reply([row], 201);
    }

    throw new Error("Unsupported database call " + method + " " + url);
  }
}

/* ------------------------------- ledger ------------------------------- */

export class Ledger {
  constructor(network, passphrase) {
    this.network = network;
    this.passphrase = passphrase;
    this.accounts = new Map();
    this.transactions = [];
    this.sequence = START_LEDGER;
    this.unreadable = false;
  }

  fund(publicKey, xlm = "10000.0000000") {
    this.accounts.set(publicKey, { sequence: 1n, balance: xlm });
  }

  /** Adds a payment made elsewhere, for example from an external wallet. */
  record({ from, to, amount, memo }) {
    return this.append({
      hash: randomBytes(32).toString("hex"),
      source: from,
      memo,
      operations: [{ to, amount }]
    });
  }

  append({ hash, source, memo, operations }) {
    this.sequence += 1n;
    const transaction = {
      id: hash,
      hash,
      ledger: Number(this.sequence),
      successful: true,
      created_at: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      source_account: source,
      fee_charged: "200",
      memo_type: memo ? "text" : "none",
      ...(memo ? { memo } : {})
    };
    transaction.payments = operations.map((operation, index) => {
      const id = String(
        (this.sequence << 32n) + OPS_PER_LEDGER + BigInt(index + 1)
      );
      return {
        id,
        paging_token: id,
        type: "payment",
        asset_type: "native",
        from: source,
        to: operation.to,
        amount: operation.amount,
        source_account: source,
        transaction_successful: true,
        transaction_hash: hash,
        created_at: transaction.created_at
      };
    });
    this.transactions.push(transaction);
    return transaction;
  }

  submit(xdr) {
    const signed = TransactionBuilder.fromXDR(xdr, this.passphrase);
    const hash = Buffer.from(signed.hash()).toString("hex");
    const known = this.transactions.find((entry) => entry.hash === hash);
    if (known) return jsonResponse(200, this.publicTransaction(known));

    const reject = (code) =>
      jsonResponse(400, {
        title: "Transaction Failed",
        status: 400,
        extras: { result_codes: { transaction: code } }
      });
    const account = this.accounts.get(signed.source);
    if (Number(signed.timeBounds.maxTime) * 1000 < Date.now()) return reject("tx_too_late");
    if (!account || BigInt(signed.sequence) !== account.sequence + 1n) {
      return reject("tx_bad_seq");
    }
    const authorised = signed.signatures.some((signature) =>
      Keypair.fromPublicKey(signed.source).verify(
        signed.hash(),
        typeof signature.signature === "function"
          ? signature.signature()
          : signature.signature
      )
    );
    if (!authorised) return reject("tx_bad_auth");

    account.sequence += 1n;
    const memo = signed.memo.value ? Buffer.from(signed.memo.value).toString("utf8") : "";
    return jsonResponse(
      200,
      this.publicTransaction(
        this.append({
          hash,
          source: signed.source,
          memo,
          operations: signed.operations.map((operation) => ({
            to: operation.destination,
            amount: operation.amount
          }))
        })
      )
    );
  }

  publicTransaction(transaction) {
    const { payments, ...rest } = transaction;
    return rest;
  }

  handle(url, method, body) {
    if (this.unreadable) return jsonResponse(503, { title: "Service Unavailable" });
    const parts = url.pathname.split("/").filter(Boolean);
    const page = (records) =>
      jsonResponse(200, { _links: {}, _embedded: { records } });

    if (method === "POST" && parts[0] === "transactions") {
      return this.submit(new URLSearchParams(body).get("tx"));
    }

    if (parts[0] === "ledgers") {
      return page([
        { base_reserve_in_stroops: 5000000, base_fee_in_stroops: 100 }
      ]);
    }

    if (parts[0] === "transactions") {
      const transaction = this.transactions.find((entry) => entry.hash === parts[1]);
      if (!transaction) return jsonResponse(404, { title: "Resource Missing" });
      return parts[2]
        ? page(transaction.payments)
        : jsonResponse(200, this.publicTransaction(transaction));
    }

    if (parts[0] === "accounts") {
      const account = this.accounts.get(parts[1]);
      if (!account) return jsonResponse(404, { title: "Resource Missing" });
      if (!parts[2]) {
        return jsonResponse(200, {
          id: parts[1],
          account_id: parts[1],
          sequence: String(account.sequence),
          subentry_count: 0,
          num_sponsoring: 0,
          num_sponsored: 0,
          thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
          signers: [{ key: parts[1], weight: 1, type: "ed25519_public_key" }],
          balances: [
            {
              asset_type: "native",
              balance: account.balance,
              buying_liabilities: "0.0000000",
              selling_liabilities: "0.0000000"
            }
          ]
        });
      }
      const cursor = url.searchParams.get("cursor");
      const limit = Number(url.searchParams.get("limit") || 10);
      const joined = url.searchParams.get("join") === "transactions";
      const records = this.transactions
        .flatMap((transaction) =>
          transaction.payments.map((payment) => ({ payment, transaction }))
        )
        .filter(
          ({ payment }) => payment.from === parts[1] || payment.to === parts[1]
        )
        .reverse()
        .filter(
          ({ payment }) => !cursor || BigInt(payment.paging_token) < BigInt(cursor)
        )
        .slice(0, limit)
        .map(({ payment, transaction }) =>
          joined
            ? { ...payment, transaction: this.publicTransaction(transaction) }
            : payment
        );
      return page(records);
    }

    throw new Error("Unsupported ledger call " + method + " " + url);
  }
}

/* -------------------------------- world -------------------------------- */

export const NATIVE = Asset.native();

export function createWorld(handler) {
  const server = new AsyncLocalStorage();
  const world = {
    db: new Database(),
    ledgers: Object.fromEntries(
      Object.entries(HORIZON).map(([origin, { id, passphrase }]) => [
        origin,
        new Ledger(id, passphrase)
      ])
    ),
    eurPerXlm: 0.25,
    /** Called for each browser request; may return "drop", "lose" or "hang". */
    interrupt: null,
    apiCalls: []
  };
  world.testnet = world.ledgers["https://horizon-testnet.stellar.org"];
  world.mainnet = world.ledgers["https://horizon.stellar.org"];

  world.callApi = function (path, { method = "GET", headers = {}, body } = {}) {
    return server.run(true, async () => {
      const lower = {};
      new Headers(headers).forEach((value, key) => {
        lower[key] = value;
      });
      const url = new URL(path, "http://127.0.0.1");
      const parsed = body ? JSON.parse(body) : undefined;
      world.apiCalls.push(parsed && parsed.action ? parsed.action : url.pathname);
      return new Promise((resolve, reject) => {
        const response = {
          statusCode: 200,
          sent: {},
          setHeader(name, value) {
            this.sent[name.toLowerCase()] = value;
          },
          getHeader(name) {
            return this.sent[name.toLowerCase()];
          },
          status(code) {
            this.statusCode = code;
            return this;
          },
          json(value) {
            resolve(jsonResponse(this.statusCode, value));
            return this;
          },
          send(value) {
            resolve(new Response(value, { status: this.statusCode }));
            return this;
          },
          end(value) {
            return this.send(value || null);
          }
        };
        Promise.resolve(
          handler(
            {
              method,
              url: url.pathname + url.search,
              headers: lower,
              query: Object.fromEntries(url.searchParams),
              body: parsed
            },
            response
          )
        ).catch(reject);
      });
    });
  };

  world.route = async function (input, init = {}) {
    const request =
      typeof input === "string" || input instanceof URL ? null : input;
    const url = new URL(request ? request.url : String(input), "http://127.0.0.1");
    const method = String(init.method || (request && request.method) || "GET").toUpperCase();
    const headers = new Headers(init.headers || (request && request.headers) || {});
    const body =
      init.body != null
        ? String(init.body)
        : request && method !== "GET"
          ? await request.text()
          : undefined;

    if (HORIZON[url.origin]) return world.ledgers[url.origin].handle(url, method, body);
    if (url.origin === DB_ORIGIN) {
      return world.db.handle(url, method, headers, body ? JSON.parse(body) : undefined);
    }
    if (url.hostname === "api.coingecko.com") {
      return jsonResponse(200, {
        stellar: {
          eur: world.eurPerXlm,
          last_updated_at: Math.floor(Date.now() / 1000)
        }
      });
    }
    if (url.pathname.startsWith("/api/")) {
      return world.callApi(url.pathname + url.search, { method, headers, body });
    }
    if (url.hostname.endsWith(".web3modal.org")) return jsonResponse(404, {});
    throw new Error("Unexpected request in a checkout test: " + method + " " + url);
  };

  world.fetch = async function (input, init) {
    if (server.getStore()) return world.route(input, init);

    const target = String((input && input.url) || input);
    const method = String((init && init.method) || (input && input.method) || "GET");
    let action = null;
    try {
      action = JSON.parse(init.body).action;
    } catch {
      action = null;
    }
    const fault = world.interrupt
      ? world.interrupt({ url: target, method: method.toUpperCase(), action })
      : null;

    if (fault === "drop") throw new TypeError("Failed to fetch");
    const response = await world.route(input, init);
    if (fault === "lose") throw new TypeError("Failed to fetch");
    if (fault === "hang") return new Promise(() => {});
    return response;
  };

  return world;
}
