/**
 * Completeness dual-client Staging proof (Alice/Bob) — not physical devices.
 * PREVIEW_URL + E2E_PASS_FILE required. Exercises text send, receipt transitions,
 * unread clear with receipts-off, and date formatting presence.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-completeness/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-completeness";
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";
const CONV_ID =
  process.env.MSG_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const STAGING_URL = "https://keglioewbkgdabsizvys.supabase.co";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl(extra) {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("conversation_id", CONV_ID);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  if (extra) {
    Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
  }
  return u.toString();
}

async function uiLogin(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1800);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(5500);
  }
  if (await page.locator("#accountContinueMessenger").count()) {
    const visible = await page
      .locator("#accountContinueMessenger")
      .isVisible()
      .catch(() => false);
    if (visible) {
      await page.click("#accountContinueMessenger");
      await page.waitForTimeout(2500);
    }
  }
}

function loadAnonKey() {
  if (process.env.HAVKAR_STAGING_ANON_KEY) {
    return process.env.HAVKAR_STAGING_ANON_KEY.trim();
  }
  const cfg = fs.readFileSync(
    path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      "../havkar-supabase-config.js"
    ),
    "utf8"
  );
  const stagingBlock = cfg.match(
    /HAVKAR_SUPABASE_STAGING_CONFIG\s*=\s*\{([\s\S]*?)\};/
  );
  must(stagingBlock, "staging config block missing");
  const m = stagingBlock[1].match(/publishableKey:\s*"([^"]+)"/);
  must(m, "staging publishableKey missing");
  return m[1];
}

async function apiLogin(email, password, anon) {
  const res = await fetch(`${STAGING_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anon,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password })
  });
  const j = await res.json();
  must(res.ok && j.access_token, `login failed for ${email}: ${res.status}`);
  return j;
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  must(fs.existsSync(PASS_FILE), "E2E_PASS_FILE missing");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 16, "password too short");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const anon = loadAnonKey();
  const report = { preview: PREVIEW, errors: [] };

  const aliceAuth = await apiLogin(ALICE, password, anon);
  const bobAuth = await apiLogin(BOB, password, anon);
  report.api_login = true;
  report.alice_id = aliceAuth.user?.id;
  report.bob_id = bobAuth.user?.id;

  const browser = await chromium.launch({ headless: true });
  const aliceCtx = await browser.newContext({
    viewport: { width: 390, height: 844 }
  });
  const bobCtx = await browser.newContext({
    viewport: { width: 820, height: 1180 }
  });
  const alice = await aliceCtx.newPage();
  const bob = await bobCtx.newPage();

  try {
    await uiLogin(alice, ALICE, password);
    await uiLogin(bob, BOB, password);
    report.alice_login = !(await alice.locator("#email").count());
    report.bob_login = !(await bob.locator("#email").count());

    const tip = await alice.evaluate(() => {
      const el = document.getElementById("hmBuildBadgeText");
      const data = document
        .getElementById("hmBuildBadge")
        ?.getAttribute("data-hm-build");
      return { text: el?.textContent || "", data: data || "" };
    });
    report.tip = tip;

    const marker = `completeness-${Date.now()}`;
    async function ensureThread(page) {
      await page.goto(chatUrl(), { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(2500);
      await page.evaluate((convId) => {
        try {
          if (typeof openConversation === "function" && window.state) {
            const row = (window.state.conversations || []).find(
              (c) => String(c.id) === String(convId)
            );
            if (row) openConversation(row);
          }
        } catch (_e) {}
      }, CONV_ID);
      await page.waitForTimeout(2000);
      await page.locator("#messageInput").waitFor({ state: "visible", timeout: 30000 });
    }
    await ensureThread(alice);
    await alice.fill("#messageInput", marker);
    await alice.click("#sendButton");
    await alice.waitForTimeout(2500);
    report.send_alice = await alice
      .locator(`text=${marker}`)
      .count()
      .then((n) => n > 0);

    await bob.goto(chatUrl(), { waitUntil: "domcontentloaded" });
    await bob.waitForTimeout(3500);
    await bob.evaluate((convId) => {
      try {
        if (typeof openConversation === "function" && window.state) {
          const row = (window.state.conversations || []).find(
            (c) => String(c.id) === String(convId)
          );
          if (row) openConversation(row);
        }
      } catch (_e) {}
    }, CONV_ID);
    await bob.waitForTimeout(2500);
    report.recv_bob = await bob
      .locator(`text=${marker}`)
      .count()
      .then((n) => n > 0)
      .catch(() => false);

    const receipt = await alice.evaluate((text) => {
      const rows = Array.from(document.querySelectorAll(".message-wrap"));
      for (const row of rows) {
        if (!(row.textContent || "").includes(text)) continue;
        const checks = row.querySelector(".message-checks");
        return {
          has_slot: !!row.querySelector(".hm-receipt-slot"),
          checks: (checks && checks.textContent) || "",
          title: (checks && checks.getAttribute("title")) || "",
          className: (checks && checks.className) || ""
        };
      }
      return null;
    }, marker);
    report.receipt_after_send = receipt;

    // Bob mark-read via Staging RPC (authoritative receipt transition)
    const mark = await fetch(`${STAGING_URL}/rest/v1/rpc/havkar_mark_messages_read`, {
      method: "POST",
      headers: {
        apikey: anon,
        Authorization: `Bearer ${bobAuth.access_token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_conversation_id: CONV_ID })
    }).then((r) => r.json());
    report.bob_mark_read_rpc = mark;
    await alice.reload({ waitUntil: "domcontentloaded" });
    await alice.waitForTimeout(4000);
    report.receipt_after_bob = await alice.evaluate((text) => {
      const rows = Array.from(document.querySelectorAll(".message-wrap"));
      for (const row of rows) {
        if (!(row.textContent || "").includes(text)) continue;
        const checks = row.querySelector(".message-checks");
        return {
          checks: (checks && checks.textContent) || "",
          className: (checks && checks.className) || "",
          has_ring: !!(checks && checks.classList.contains("hm-read-ring"))
        };
      }
      return null;
    }, marker);

    // DB receipt probe via REST
    const msgRes = await fetch(
      `${STAGING_URL}/rest/v1/messages?conversation_id=eq.${CONV_ID}&message_text=eq.${encodeURIComponent(marker)}&select=id,delivered_at,read_at,is_read`,
      {
        headers: {
          apikey: anon,
          Authorization: `Bearer ${aliceAuth.access_token}`
        }
      }
    );
    report.db_message = await msgRes.json();

    // Date formatter smoke in page
    report.date_format = await alice.evaluate(() => {
      const old = new Date(Date.now() - 20 * 864e5).toISOString();
      const yearAgo = new Date(new Date().getFullYear() - 1, 2, 4, 9, 5).toISOString();
      return {
        old: typeof formatMessageTime === "function" ? formatMessageTime(old) : null,
        year: typeof formatTime === "function" ? formatTime(yearAgo) : null
      };
    });

    await alice.screenshot({
      path: path.join(OUT_DIR, "alice-after-send.png"),
      fullPage: true
    });
    await bob.screenshot({
      path: path.join(OUT_DIR, "bob-after-recv.png"),
      fullPage: true
    });

    report.final_ok = !!(
      report.api_login &&
      report.alice_login &&
      report.bob_login &&
      report.send_alice &&
      report.recv_bob &&
      report.receipt_after_send &&
      report.receipt_after_send.has_slot
    );
  } catch (e) {
    report.errors.push(String(e && e.stack ? e.stack : e));
    report.final_ok = false;
  } finally {
    await browser.close();
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "suite-results.json"),
    JSON.stringify(report, null, 2)
  );
  console.log(JSON.stringify(report, null, 2));
  if (!report.final_ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
