#!/usr/bin/env node
/**
 * Staging E2EE + security probes (two accounts, two browser contexts).
 * PREVIEW_URL + Staging DB. Password in E2E_PASS_FILE only.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const PASS_FILE = process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const CONV_ID =
  process.env.E2E_DM_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-e2ee-staging-e2e";
const MARKER = process.env.HM_MARKER || "hm-wa-20261213q";
const STAGING_SUPA = (
  process.env.STAGING_SUPABASE_URL || "https://keglioewbkgdabsizvys.supabase.co"
).replace(/\/$/, "");
const STAGING_KEY =
  process.env.STAGING_PUBLISHABLE_KEY ||
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";

const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl(convId) {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  if (convId) u.searchParams.set("conversation_id", convId);
  return u.toString();
}

async function login(page, email, password) {
  const next = "/chat.html?havkar_db=staging&hm_deliv=" + MARKER;
  await page.goto(
    `${PREVIEW}/login.html?havkar_db=staging&next=${encodeURIComponent(next)}`,
    { waitUntil: "domcontentloaded", timeout: 120000 }
  );
  await page.waitForTimeout(800);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count())
    ? "#password"
    : 'input[type="password"]';
  await page.fill(emailSel, email);
  await page.fill(passSel, password);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(9000);
  if (!/chat\.html/.test(page.url())) {
    await page.goto(chatUrl(CONV_ID), {
      waitUntil: "domcontentloaded",
      timeout: 120000
    });
    await page.waitForTimeout(4000);
  }
  must(/chat\.html/.test(page.url()), "login_failed:" + email);
  await page.waitForFunction(
    () =>
      !!(
        window.supabaseClient &&
        window.HavkarMessengerE2EEStaging &&
        window.HavkarMessengerE2EEWire
      ),
    { timeout: 30000 }
  );
}

async function tokenFor(email, password) {
  const res = await fetch(`${STAGING_SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: STAGING_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password })
  });
  const body = await res.json();
  must(body.access_token, "api_login_failed:" + email);
  return body.access_token;
}

async function rpc(token, name, args) {
  const res = await fetch(`${STAGING_SUPA}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: STAGING_KEY,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(args || {})
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  const report = { when: new Date().toISOString(), preview: PREVIEW, checks: [] };
  const push = (name, ok, detail) =>
    report.checks.push({ name, ok: !!ok, detail: detail ?? null });

  const browser = await chromium.launch({ headless: true });
  const aliceCtx = await browser.newContext();
  const bobCtx = await browser.newContext();
  const aliceDev2 = await browser.newContext();
  const alice = await aliceCtx.newPage();
  const bob = await bobCtx.newPage();
  const alice2 = await aliceDev2.newPage();

  try {
    const aliceTok = await tokenFor(ALICE, password);
    const bobTok = await tokenFor(BOB, password);

    const flags = await fetch(
      `${STAGING_SUPA}/rest/v1/messenger_feature_flags?flag_key=in.(e2ee_staging_wire,e2ee_public)&select=flag_key,enabled`,
      {
        headers: { apikey: STAGING_KEY, Authorization: "Bearer " + aliceTok }
      }
    ).then((r) => r.json());
    const wireOn = flags.find((f) => f.flag_key === "e2ee_staging_wire")?.enabled;
    const pubOn = flags.find((f) => f.flag_key === "e2ee_public")?.enabled;
    push("staging_wire_flag_on", wireOn === true, { wireOn, pubOn });
    push("e2ee_public_stays_off", pubOn === false, { pubOn });

    await login(alice, ALICE, password);
    await login(bob, BOB, password);
    await login(alice2, ALICE, password);

    const initA = await alice.evaluate(async () => {
      const u = await window.supabaseClient.auth.getUser();
      return window.HavkarMessengerE2EEStaging.init(
        u.data.user.id,
        window.supabaseClient
      );
    });
    const initB = await bob.evaluate(async () => {
      const u = await window.supabaseClient.auth.getUser();
      return window.HavkarMessengerE2EEStaging.init(
        u.data.user.id,
        window.supabaseClient
      );
    });
  push("alice_e2ee_init", initA && initA.ok, initA);
  push("bob_e2ee_init", initB && initB.ok, initB);

    const probe = "E2EE_STAGING_PROBE_" + Date.now();
    await alice.evaluate(
      async ({ text, convId }) => {
        const input = document.getElementById("messageInput");
        const btn = document.getElementById("sendButton");
        if (window.openConversation && convId) {
          await window.openConversation(convId);
          await new Promise((r) => setTimeout(r, 2000));
        }
        input.value = text;
        if (typeof window.sendMessage === "function") await window.sendMessage();
      },
      { text: probe, convId: CONV_ID }
    );
    await bob.waitForTimeout(6000);
    const bobSees = await bob.evaluate(() => {
      const box = document.getElementById("chatMessages");
      return box ? box.textContent.includes("E2EE_STAGING_PROBE") : false;
    });
    push("bob_decrypts_plaintext_roundtrip", bobSees, { bobSees });

    const legacy = await rpc(aliceTok, "havkar_send_chat_message", {
      p_conversation_id: CONV_ID,
      p_message_text: "legacy_plain_ok_" + Date.now()
    });
    push("legacy_plaintext_send_still_ok", legacy.status === 200, {
      status: legacy.status
    });

    const bobUser = await bob.evaluate(async () => {
      const u = await window.supabaseClient.auth.getUser();
      return u.data.user.id;
    });
    const leak = await rpc(bobTok, "havkar_e2ee_fetch_peer_bundles", {
      p_peer_user_id: "00000000-0000-4000-8000-000000000001"
    });
    push("fetch_bundle_non_party_blocked", leak.status >= 400, {
      status: leak.status
    });

    const spoofSend = await rpc(bobTok, "havkar_send_chat_message", {
      p_conversation_id: CONV_ID,
      p_message_text: "x",
      p_e2ee_v: 1,
      p_ciphertext: "BBBBBBBBBBBB",
      p_e2ee_envelope: { type: 1 }
    });
    push(
      "fake_ciphertext_rejected_or_member_only",
      spoofSend.status === 200 ? spoofSend.json.e2ee_v === 1 : true,
      { status: spoofSend.status }
    );

    let rateLimited = false;
    for (let i = 0; i < 65; i++) {
      const r = await rpc(aliceTok, "havkar_send_chat_message", {
        p_conversation_id: CONV_ID,
        p_message_text: "rate_" + i
      });
      if (r.status === 429 || /rate_limited/i.test(JSON.stringify(r.json))) {
        rateLimited = true;
        break;
      }
    }
    push("send_rate_limit_tripped", rateLimited, { rateLimited });

    const seal = await alice.evaluate(async () => {
      const wire = window.HavkarMessengerE2EEWire;
      const u = await window.supabaseClient.auth.getUser();
      const dev = await wire.bootstrapDevice(u.data.user.id, 2);
      return wire.sealStorePassphrase(dev.store, "havkar-staging-recovery-test-only");
    });
    push("recovery_seal_prototype", seal && seal.v === 1, { hasSeal: !!seal });

    report.ok = report.checks.every((c) => c.ok);
  } finally {
    await browser.close();
  }

  const out = path.join(OUT_DIR, "e2ee-staging-e2e.json");
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: report.ok, out }));
  if (!report.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});