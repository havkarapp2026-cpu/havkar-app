/**
 * Authenticated TURN/Metered probe: mint ephemeral ICE, attempt allocate,
 * report without printing credentials.
 */
import { chromium } from "playwright";
import fs from "node:fs";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261212c";
const SHARE = process.env.VERCEL_SHARE || "";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const EMAIL =
  process.env.E2E_EMAIL || "dualinbox.preview.a@havkar.test";
const OUT =
  process.env.OUT_FILE ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-calls-core/turn-relay-probe.json";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.toString();
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1500);
  if (await page.locator("#email").count()) {
    await page.fill("#email", EMAIL);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(5000);
  }

  const result = await page.evaluate(async () => {
    const out = {
      status: null,
      mint: null,
      selfcheck: null,
      error: null
    };
    try {
      const sess = await window.supabaseClient.auth.getSession();
      const token =
        sess && sess.data && sess.data.session && sess.data.session.access_token;
      if (!token) {
        out.error = "no_token";
        return out;
      }
      const statusRes = await fetch(
        "/api/messenger-calls?action=messenger_calls_status"
      );
      out.status = await statusRes.json();
      const mintRes = await fetch("/api/messenger-calls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          action: "messenger_calls_ephemeral_ice",
          ttl_sec: 600
        })
      });
      const mintBody = await mintRes.json();
      out.mint = {
        ok: mintBody.ok === true,
        http: mintRes.status,
        mode: mintBody.mode || null,
        ice_server_count: Array.isArray(mintBody.iceServers)
          ? mintBody.iceServers.length
          : mintBody.ice_server_count || 0,
        has_turn_urls: Array.isArray(mintBody.iceServers)
          ? mintBody.iceServers.some((s) =>
              String(JSON.stringify(s.urls || s)).includes("turn:")
            )
          : null,
        error: mintBody.error || null,
        // never include credentials
        credential_present: !!(
          mintBody.iceServers &&
          mintBody.iceServers.some((s) => s && s.credential)
        )
      };
      const scRes = await fetch(
        "/api/messenger-calls?action=messenger_calls_metered_selfcheck",
        {
          headers: { Authorization: "Bearer " + token }
        }
      );
      const sc = await scRes.json();
      out.selfcheck = {
        ok: sc.ok === true,
        http: scRes.status,
        mint_ok: sc.mint_ok === true,
        relay_allocated: sc.relay_allocated === true,
        auth_ok: sc.auth_ok === true,
        allocate_error: sc.allocate_error || null,
        ice_server_count: sc.ice_server_count || 0,
        error: sc.error || null
      };
    } catch (e) {
      out.error = (e && e.message) || String(e);
    }
    return out;
  });

  await browser.close();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

import path from "node:path";
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
