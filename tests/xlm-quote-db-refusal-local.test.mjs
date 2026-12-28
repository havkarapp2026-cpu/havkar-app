/*
 * Local-only proof for supabase/migrations/20261229001500_refuse_new_xlm_payment_intents.sql
 *
 * Needs a local PostgreSQL (sudo -u postgres psql) and PostgREST
 * (HAVKAR_POSTGREST_BIN, default /tmp/pgrst/postgrest). It never connects to
 * Supabase: the table copies live in a throwaway local database and the real
 * HAVKAR code talks to it through supabase-js and local PostgREST.
 *
 * Run: node tests/xlm-quote-db-refusal-local.test.mjs
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { createClient } = require("@supabase/supabase-js");
const { Keypair } = require("@stellar/stellar-sdk");
const checkout = require("../lib/stellar-checkout.cjs");
const jobsSettle = require("../lib/jobs-xlm-auto-settle.cjs");

const MIGRATION = "supabase/migrations/20261229001500_refuse_new_xlm_payment_intents.sql";
const UNDO = "docs/undo/20261229001500_refuse_new_xlm_payment_intents.undo.sql";
const DB = "havkar_xlm_refusal_" + process.pid;
const PGPORT = process.env.PGPORT || "5432";
const REST_PORT = Number(process.env.HAVKAR_REST_PORT || 3917);
const POSTGREST = process.env.HAVKAR_POSTGREST_BIN || "/tmp/pgrst/postgrest";
const JWT_SECRET = crypto.randomBytes(32).toString("hex");

const results = [];
function pass(name) {
  results.push(name);
  console.log("PASS " + name);
}

function psql(args, input) {
  return execFileSync(
    "sudo",
    ["-u", "postgres", "psql", "-X", "-q", "-p", PGPORT, "-v", "ON_ERROR_STOP=1", ...args],
    { encoding: "utf8", input }
  );
}
function sql(text) {
  return psql(["-d", DB, "-At", "-c", text]).trim();
}
function sqlFile(file) {
  return psql(["-d", DB, "-f", "-"], fs.readFileSync(path.join(root, file), "utf8"));
}

function b64(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}
function serviceJwt() {
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 3600 });
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(head + "." + body).digest("base64url");
  return head + "." + body + "." + sig;
}

const G = "G" + "A".repeat(55);
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PAYER = "G" + "B".repeat(55);

const SCHEMA = `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Copy of the Production marketplace_payment_intents columns and checks.
CREATE TABLE public.marketplace_payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  flow text NOT NULL,
  idempotency_key text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency IN ('EUR', 'USD')),
  network text NOT NULL DEFAULT 'testnet' CHECK (network IN ('testnet', 'mainnet')),
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'settled', 'refunded', 'rejected', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  amount_xlm numeric CHECK (amount_xlm IS NULL OR amount_xlm > 0),
  eur_per_xlm numeric,
  destination text,
  memo text,
  subject_id text,
  tx_hash text,
  payer_account text,
  refund_tx_hash text,
  settled_at timestamptz,
  refunded_at timestamptz,
  settlement_model text CHECK (settlement_model IS NULL OR settlement_model IN ('direct_split', 'platform_collect', 'platform_prepaid')),
  merchant_destination text,
  platform_destination text,
  merchant_amount_xlm numeric,
  platform_fee_xlm numeric,
  UNIQUE (user_id, idempotency_key)
);
CREATE UNIQUE INDEX ON public.marketplace_payment_intents (tx_hash) WHERE tx_hash IS NOT NULL;
CREATE UNIQUE INDEX ON public.marketplace_payment_intents (refund_tx_hash) WHERE refund_tx_hash IS NOT NULL;
ALTER TABLE public.marketplace_payment_intents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their unpaid marketplace intents" ON public.marketplace_payment_intents
  FOR SELECT TO authenticated USING (auth_uid_stub() = user_id);
REVOKE ALL ON TABLE public.marketplace_payment_intents FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.marketplace_payment_intents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.marketplace_payment_intents TO authenticated;
GRANT ALL ON TABLE public.marketplace_payment_intents TO service_role;

-- Card, ticket, services and finance tables, reduced to the columns the test writes.
CREATE TABLE public.marketplace_card_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id bigint NOT NULL, buyer_id uuid NOT NULL, seller_id uuid NOT NULL,
  buyer_pays numeric NOT NULL, status text NOT NULL DEFAULT 'paid',
  stripe_session_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.event_tickets (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL, event_id bigint NOT NULL,
  payment_status text NOT NULL DEFAULT 'pending', payment_provider text, payment_reference text
);
CREATE TABLE public.service_bookings (
  id bigserial PRIMARY KEY, service_id bigint NOT NULL, customer_id uuid NOT NULL, provider_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending', payment_method text NOT NULL DEFAULT 'unset',
  stripe_payment_intent text, refunded_at timestamptz
);
CREATE TABLE public.havkar_wallet_balances (
  user_id uuid PRIMARY KEY, balance_minor bigint NOT NULL
);
CREATE TABLE public.havkar_finance_journal_lines (
  id bigserial PRIMARY KEY, account text NOT NULL, debit_minor bigint NOT NULL DEFAULT 0, credit_minor bigint NOT NULL DEFAULT 0
);
CREATE TABLE public.ads (id bigint PRIMARY KEY, status text NOT NULL, listing_surface text NOT NULL);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['marketplace_card_orders','event_tickets','service_bookings','havkar_wallet_balances','havkar_finance_journal_lines','ads'] LOOP
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;
`;

function seedExisting() {
  sql(`
    INSERT INTO public.marketplace_payment_intents
      (user_id, flow, idempotency_key, amount, currency, network, status, expires_at,
       amount_xlm, destination, memo, settlement_model, platform_destination)
    VALUES
      ('${USER}', 'jobs_listing', 'preExistingUnpaid0001', 1, 'EUR', 'mainnet', 'unpaid', now() + interval '30 minutes',
       1, '${G}', 'abcdef0123456789abcd', 'platform_prepaid', '${G}'),
      ('${USER}', 'jobs_listing', 'preExistingExpired001', 1, 'EUR', 'mainnet', 'unpaid', now() - interval '5 minutes',
       1, '${G}', 'abcdef0123456789abce', 'platform_prepaid', '${G}'),
      ('${OTHER}', 'marketplace', 'preExistingSettled001', 10, 'EUR', 'testnet', 'settled', now() - interval '1 day',
       5, '${G}', 'abcdef0123456789abcf', 'platform_collect', '${G}');
    UPDATE public.marketplace_payment_intents SET tx_hash = repeat('a', 64), payer_account = '${PAYER}', settled_at = now()
      WHERE idempotency_key = 'preExistingSettled001';
    INSERT INTO public.marketplace_card_orders (ad_id, buyer_id, seller_id, buyer_pays, stripe_session_id)
      VALUES (7, '${USER}', '${OTHER}', 20.4, 'cs_existing');
    INSERT INTO public.event_tickets (user_id, event_id, payment_status, payment_provider) VALUES ('${USER}', 3, 'paid', 'stripe');
    INSERT INTO public.service_bookings (service_id, customer_id, provider_id, status, payment_method) VALUES (9, '${USER}', '${OTHER}', 'confirmed', 'stripe');
    INSERT INTO public.havkar_wallet_balances VALUES ('${USER}', 125000), ('${OTHER}', 4000);
    INSERT INTO public.havkar_finance_journal_lines (account, debit_minor) VALUES ('platform_cash', 5000);
    INSERT INTO public.ads VALUES (7, 'active', 'marketplace');
  `);
}

const CARD_TABLES = [
  "marketplace_card_orders",
  "event_tickets",
  "service_bookings",
  "havkar_wallet_balances",
  "havkar_finance_journal_lines",
  "ads"
];
function snapshot(tables) {
  return tables
    .map((t) => t + "=" + sql(`SELECT coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), 'empty') FROM public.${t} x`))
    .join("\n");
}

let rest = null;
async function startPostgrest() {
  const conf = path.join("/tmp", DB + ".conf");
  fs.writeFileSync(
    conf,
    [
      'db-uri = "postgres:///' + DB + "?host=/var/run/postgresql&port=" + PGPORT + '"',
      `db-schemas = "public"`,
      `db-anon-role = "anon"`,
      `jwt-secret = "${JWT_SECRET}"`,
      `server-port = ${REST_PORT}`
    ].join("\n")
  );
  rest = spawn("sudo", ["-u", "postgres", POSTGREST, conf], { stdio: "ignore" });
  for (let i = 0; i < 50; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${REST_PORT}/`);
      if (r.status < 500) return;
    } catch (_e) {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("PostgREST did not start");
}

function newQuote(key, network = "mainnet") {
  return {
    ok: true,
    flow: "jobs_listing",
    idempotency_key: key,
    fees: { buyerPays: 1 },
    network,
    expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    amount_xlm: "1.0000000",
    eur_per_xlm: "1",
    destination: G,
    memo: "0123456789abcdef0123",
    subject_id: "42",
    settlement_model: "platform_prepaid",
    merchant_destination: null,
    platform_destination: G,
    merchant_amount_xlm: null,
    platform_fee_xlm: "1.0000000"
  };
}

async function main() {
  psql(["-c", `DROP DATABASE IF EXISTS ${DB}`]);
  psql(["-c", `CREATE DATABASE ${DB}`]);
  psql(["-d", DB, "-c", "CREATE OR REPLACE FUNCTION public.auth_uid_stub() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$"]);
  psql(["-d", DB, "-f", "-"], SCHEMA);

  await startPostgrest();
  const admin = createClient(`http://127.0.0.1:${REST_PORT}`, serviceJwt(), {
    auth: { persistSession: false, autoRefreshToken: false },
    // supabase-js prefixes /rest/v1; bare PostgREST serves tables at the root.
    global: {
      fetch: (url, options) => fetch(String(url).replace("/rest/v1/", "/"), options)
    }
  });

  // Before the migration the real save path works (control).
  const control = await checkout.saveUnpaidIntent(admin, USER, newQuote("controlBeforeMigration01"));
  assert.equal(control.ok, true, "control save before migration");
  sql("DELETE FROM public.marketplace_payment_intents WHERE idempotency_key = 'controlBeforeMigration01'");
  pass("control: saveUnpaidIntent stores a quote before the migration");

  seedExisting();
  const cardBefore = snapshot(CARD_TABLES);
  const xlmBefore = snapshot(["marketplace_payment_intents"]);

  sqlFile(MIGRATION);
  assert.equal(snapshot(["marketplace_payment_intents"]), xlmBefore, "migration leaves existing XLM rows byte-identical");
  assert.equal(snapshot(CARD_TABLES), cardBefore, "migration leaves card, ticket, booking, balance and ledger rows unchanged");
  pass("migration changes no existing row");

  // 1. New quotes are refused through the real save path used by every build.
  for (const network of ["mainnet", "testnet"]) {
    const saved = await checkout.saveUnpaidIntent(admin, USER, newQuote("newQuoteRefused" + network, network));
    assert.deepEqual(saved, { ok: false, error: "The unpaid quote could not be stored." });
  }
  const raw = await admin.from("marketplace_payment_intents").insert({
    user_id: USER, flow: "marketplace", idempotency_key: "directInsertRefused01", amount: 1,
    currency: "EUR", network: "mainnet", status: "unpaid", expires_at: new Date(Date.now() + 600000).toISOString()
  });
  assert.equal(raw.error && raw.error.code, "42501");
  assert.match(raw.error.message, /XLM_QUOTES_REFUSED/);
  const upsert = await admin.from("marketplace_payment_intents").upsert(
    { ...((await admin.from("marketplace_payment_intents").select("user_id,flow,idempotency_key,amount,currency,expires_at").eq("idempotency_key", "preExistingUnpaid0001").single()).data), amount: 2 },
    { onConflict: "user_id,idempotency_key" }
  );
  assert.equal(upsert.error && upsert.error.code, "42501", "upsert cannot rewrite or add a quote");
  assert.equal(sql("SELECT count(*) FROM public.marketplace_payment_intents"), "3");
  assert.equal(sql("SELECT amount FROM public.marketplace_payment_intents WHERE idempotency_key = 'preExistingUnpaid0001'"), "1");
  pass("new XLM quote insert and upsert refused (mainnet, testnet, direct API insert)");

  // 2. Existing records can be read and updated to finish a payment that already happened.
  const unpaid = await admin.from("marketplace_payment_intents").select("*").eq("idempotency_key", "preExistingUnpaid0001").single();
  assert.equal(unpaid.error, null);
  const unpaidId = unpaid.data.id;

  const txHash = "b".repeat(64);
  const destination = G;
  const payer = Keypair.random();
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.endsWith("/transactions/" + txHash)) {
      return { ok: true, json: async () => ({ successful: true, memo_type: "text", memo: "abcdef0123456789abcd", fee_charged: "100" }) };
    }
    if (u.includes("/transactions/" + txHash + "/payments")) {
      return { ok: true, json: async () => ({ _embedded: { records: [{ type: "payment", asset_type: "native", to: destination, amount: "1.0000000", from: payer.publicKey() }] } }) };
    }
    return { ok: false, json: async () => ({}) };
  };
  const env = { HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED: "true", HAVKAR_STELLAR_MAINNET_DESTINATION: G, HAVKAR_STELLAR_TESTNET_DESTINATION: G };
  const settled = await checkout.verifyStellarSettlement(admin, USER, { intent_id: unpaidId, tx_hash: txHash, action: "verify" }, { fetchImpl, env, skipGeo: true });
  assert.equal(settled.ok, true, "settle existing quote: " + JSON.stringify(settled.code));
  assert.equal(settled.order_paid, true);
  assert.equal(sql(`SELECT status || ':' || tx_hash FROM public.marketplace_payment_intents WHERE id = '${unpaidId}'`), "settled:" + txHash);
  const again = await checkout.verifyStellarSettlement(admin, USER, { intent_id: unpaidId, tx_hash: txHash, action: "verify" }, { fetchImpl, env, skipGeo: true });
  assert.equal(again.idempotent, true);
  pass("existing unpaid XLM quote still settles through verifyStellarSettlement (Horizon mocked)");

  const jobs = await jobsSettle.loadUnpaidJobsIntents(admin, {});
  assert.equal(jobs.ok, true);
  pass("jobs auto-settle can still read unpaid XLM quotes");

  const expired = await admin.from("marketplace_payment_intents").select("id").eq("idempotency_key", "preExistingExpired001").single();
  const exp = await checkout.verifyStellarSettlement(admin, USER, { intent_id: expired.data.id, tx_hash: "c".repeat(64), action: "verify" }, { fetchImpl, env, skipGeo: true });
  assert.equal(exp.code, "QUOTE_EXPIRED");
  assert.equal(sql(`SELECT status FROM public.marketplace_payment_intents WHERE id = '${expired.data.id}'`), "expired");
  pass("expired XLM quote is still marked expired");

  const settledRow = await admin.from("marketplace_payment_intents").select("id,payer_account,amount_xlm,destination").eq("idempotency_key", "preExistingSettled001").single();
  const refundHash = "d".repeat(64);
  const refundFetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/transactions/" + refundHash)) return { ok: true, json: async () => ({ successful: true }) };
    if (u.includes(refundHash + "/payments")) return { ok: true, json: async () => ({ _embedded: { records: [{ type: "payment", asset_type: "native", to: settledRow.data.payer_account, amount: String(settledRow.data.amount_xlm), from: settledRow.data.destination }] } }) };
    return { ok: false, json: async () => ({}) };
  };
  sql(`UPDATE public.marketplace_payment_intents SET destination = '${G}' WHERE id = '${settledRow.data.id}'`);
  const refund = await checkout.verifyStellarSettlement(admin, OTHER, { intent_id: settledRow.data.id, tx_hash: refundHash, action: "refund" }, { fetchImpl: refundFetch, env: { ...env, HAVKAR_XLM_ALLOW_PLATFORM_COLLECT: "true" }, skipGeo: true });
  assert.equal(refund.settlement, "refunded", "refund: " + JSON.stringify(refund));
  assert.equal(sql(`SELECT status FROM public.marketplace_payment_intents WHERE id = '${settledRow.data.id}'`), "refunded");
  pass("settled XLM quote still records a verified refund");

  // 3. Card and balance paths keep working.
  const card = await admin.from("marketplace_card_orders").upsert({ ad_id: 8, buyer_id: USER, seller_id: OTHER, buyer_pays: 10.2, stripe_session_id: "cs_new" }, { onConflict: "stripe_session_id" }).select("id").single();
  assert.equal(card.error, null);
  const cardUpd = await admin.from("marketplace_card_orders").update({ status: "refunded" }).eq("stripe_session_id", "cs_existing");
  assert.equal(cardUpd.error, null);
  const ticket = await admin.from("event_tickets").insert({ user_id: USER, event_id: 3, payment_status: "paid", payment_provider: "stripe" });
  assert.equal(ticket.error, null);
  const booking = await admin.from("service_bookings").update({ status: "refunded", refunded_at: new Date().toISOString() }).eq("id", 1);
  assert.equal(booking.error, null);
  const bal = await admin.from("havkar_wallet_balances").update({ balance_minor: 120000 }).eq("user_id", USER);
  assert.equal(bal.error, null);
  pass("card order insert/upsert/update, ticket, service booking and balance writes still work");

  const xlmTriggers = sql("SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.marketplace_payment_intents'::regclass AND NOT tgisinternal");
  assert.equal(xlmTriggers, "1");
  const otherTriggers = sql(`SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND c.relname = ANY (ARRAY['${CARD_TABLES.join("','")}'])`);
  assert.equal(otherTriggers, "0", "no trigger added to card, balance or ledger tables");
  pass("the only new trigger is on marketplace_payment_intents");

  // 4. Undo restores the previous behaviour.
  sqlFile(UNDO);
  const afterUndo = await checkout.saveUnpaidIntent(admin, USER, newQuote("quoteAfterUndo000001"));
  assert.equal(afterUndo.ok, true);
  pass("undo removes the refusal and new quotes save again");

  console.log("XLM_QUOTE_DB_REFUSAL_LOCAL_OK " + results.length);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (rest) {
      try { execFileSync("sudo", ["pkill", "-f", DB + ".conf"]); } catch (_e) {}
    }
    try { psql(["-c", `DROP DATABASE IF EXISTS ${DB}`]); } catch (_e) {}
    try { fs.unlinkSync(path.join("/tmp", DB + ".conf")); } catch (_e) {}
  });
