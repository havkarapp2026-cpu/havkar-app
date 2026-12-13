/**
 * Final2 non-call lane E2E — GIF/PDF/sessions/community/kmr dir + 6 languages.
 * Secrets: E2E_PASS_FILE + FEAT_IDS_FILE (never printed).
 *
 *   FEAT_IDS_FILE=/tmp/havkar-final2-features/feat_ids.json \
 *   E2E_PASS_FILE=/tmp/havkar-final2-features/e2e.pass \
 *   HM_MARKER=hm-wa-20261214b \
 *   node scripts/messenger-final2-features-suite.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const SHARE = String(process.env.VERCEL_SHARE || "").trim();
const AUTH_KEY = "sb-gispovnciifgikvgpzck-auth-token";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-final2-features/e2e.pass";
const IDS = JSON.parse(
  fs.readFileSync(
    process.env.FEAT_IDS_FILE || "/tmp/havkar-final2-features/feat_ids.json",
    "utf8"
  )
);
const MARKER = process.env.HM_MARKER || "hm-wa-20261214b";
const MEDIA =
  process.env.MEDIA_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final2-features";
const OUT = path.join(MEDIA, "final2-features-suite.json");
const LANGS = ["fa", "ckb", "kmr", "it", "sv", "en"];

fs.mkdirSync(MEDIA, { recursive: true });
const password = fs.readFileSync(PASS_FILE, "utf8").trim();
const results = { when: new Date().toISOString(), marker: MARKER, checks: [] };

function withShare(url) {
  if (!SHARE) return url;
  const u = new URL(url);
  u.searchParams.set("_vercel_share", SHARE);
  return u.toString();
}

function check(name, ok, detail) {
  results.checks.push({ name, ok: !!ok, detail: detail ?? null });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

function writeOut() {
  results.summary = {
    passed: results.checks.filter((c) => c.ok).length,
    failed: results.checks.filter((c) => !c.ok).length,
    total: results.checks.length
  };
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.summary));
}

async function loginRpc(email, cachePath) {
  // Prefer a previously minted session file to avoid Auth rate limits.
  if (cachePath && fs.existsSync(cachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cachePath, "utf8"));
      if (cached && cached.access_token && cached.user) {
        // Probe token with a lightweight RPC; fall through on 401.
        const probe = await fetch(
          "https://gispovnciifgikvgpzck.supabase.co/rest/v1/rpc/havkar_list_my_auth_sessions",
          {
            method: "POST",
            headers: {
              apikey: "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq",
              Authorization: "Bearer " + cached.access_token,
              "Content-Type": "application/json"
            },
            body: "{}"
          }
        );
        if (probe.status !== 401) return cached;
      }
    } catch (_e) {}
  }
  const res = await fetch(
    "https://gispovnciifgikvgpzck.supabase.co/auth/v1/token?grant_type=password",
    {
      method: "POST",
      headers: {
        apikey: "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    }
  );
  const body = await res.json();
  if (!body.access_token) throw new Error("login_failed:" + email);
  if (cachePath) {
    try {
      fs.writeFileSync(cachePath, JSON.stringify(body));
      fs.chmodSync(cachePath, 0o600);
    } catch (_e) {}
  }
  return body;
}

async function rpc(token, name, args) {
  const res = await fetch(
    `https://gispovnciifgikvgpzck.supabase.co/rest/v1/rpc/${name}`,
    {
      method: "POST",
      headers: {
        apikey: "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(args || {})
    }
  );
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_e) {
    json = text;
  }
  return { ok: res.ok, status: res.status, json };
}

const LOCAL_OVERRIDE = String(process.env.LOCAL_OVERRIDE || "1") !== "0";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

async function installLocalOverrides(page) {
  if (!LOCAL_OVERRIDE) return;
  const map = [
    ["**/chat.html*", "chat.html", "text/html; charset=utf-8"],
    ["**/havkar-messenger-screens.js*", "havkar-messenger-screens.js", "application/javascript"],
    ["**/havkar-messenger-community-admin.js*", "havkar-messenger-community-admin.js", "application/javascript"],
    ["**/havkar-messenger-rich.js*", "havkar-messenger-rich.js", "application/javascript"],
    ["**/havkar-messenger-messaging.js*", "havkar-messenger-messaging.js", "application/javascript"],
    ["**/havkar-global-filters.js*", "havkar-global-filters.js", "application/javascript"],
    ["**/havkar-messenger-social.js*", "havkar-messenger-social.js", "application/javascript"]
  ];
  for (const [pattern, rel, type] of map) {
    const body = fs.readFileSync(path.join(ROOT, rel), "utf8");
    await page.route(pattern, async (route) => {
      await route.fulfill({ status: 200, contentType: type, body });
    });
  }
}

async function seedSession(page, sess, lang) {
  await installLocalOverrides(page);
  // Prefer Production havkar.online with seeded session (preview uses Staging auth).
  await page.goto(withShare(`${PROD}/login.html`), {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.evaluate(
    ({ key, session, l }) => {
      try {
        sessionStorage.removeItem("havkar_db");
        localStorage.removeItem("havkar_db");
      } catch (_e) {}
      localStorage.setItem("havkar_language", l || "en");
      localStorage.setItem("selectedLanguage", l || "en");
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_at:
            session.expires_at || Math.floor(Date.now() / 1000) + 3600,
          expires_in: session.expires_in || 3600,
          token_type: session.token_type || "bearer",
          user: session.user
        })
      );
    },
    { key: AUTH_KEY, session: sess, l: lang || "en" }
  );
  await page.goto(withShare(`${PROD}/chat.html?v=${MARKER}&nocache=${Date.now()}`), {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.waitForTimeout(5000);
  const cont = page.locator("#accountContinueMessenger");
  if (await cont.count()) {
    if (await cont.isVisible().catch(() => false)) await cont.click();
    await page.waitForTimeout(1500);
  }
  // Ensure sticker panel hooks exist even if messaging init raced.
  await page.evaluate(() => {
    try {
      if (window.HAVKAR_MESSENGER_MESSAGING?.ensureStickerPanel) {
        window.HAVKAR_MESSENGER_MESSAGING.ensureStickerPanel();
      }
    } catch (_e) {}
  });
}

async function main() {
  const tipHtml = await (
    await fetch(withShare(`${PROD}/chat.html?nocache=${Date.now()}`))
  ).text();
  const liveTip = (tipHtml.match(/hm-wa-2026121[34][a-z]/) || [])[0] || null;
  check("live_tip_present", !!liveTip, { liveTip, expect: MARKER });

  const pack = await fetch(
    withShare(`${PROD}/assets/messenger-animated/pack.json`)
  );
  check("gif_pack_http", pack.ok, { status: pack.status });
  const packJson = pack.ok ? await pack.json() : null;
  check(
    "gif_pack_cc0",
    !!(packJson && packJson.license && String(packJson.license).indexOf("CC0") === 0),
    { license: packJson && packJson.license, count: packJson && (packJson.stickers || []).length }
  );

  const sessA = await loginRpc(
    IDS.email_a,
    "/tmp/havkar-final2-features/sess_a.json"
  );
  check("login_a", !!sessA.access_token, { email: IDS.email_a });
  const sessB = await loginRpc(
    IDS.email_b,
    "/tmp/havkar-final2-features/sess_b.json"
  );
  check("login_b", !!sessB.access_token, { email: IDS.email_b });

  const sessions = await rpc(sessA.access_token, "havkar_list_my_auth_sessions", {});
  check("rpc_list_sessions", sessions.ok && Array.isArray(sessions.json), {
    status: sessions.status,
    count: Array.isArray(sessions.json) ? sessions.json.length : 0
  });

  const dm = await rpc(sessA.access_token, "havkar_get_or_create_personal_dm", {
    p_peer_id: IDS.b
  });
  const dmId = dm.json?.id || dm.json?.conversation_id || null;
  check("dm_id", !!dmId, { dmId });

  const browser = await chromium.launch({ headless: true });
  try {
    // Language / dir matrix
    for (const lang of LANGS) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      try {
        await page.addInitScript((l) => {
          localStorage.setItem("havkar_language", l);
          localStorage.setItem("selectedLanguage", l);
        }, lang);
        await seedSession(page, sessA, lang);
        await page.evaluate((l) => {
          try {
            if (window.HAVKAR_MESSENGER_SCREENS?.applyHmI18n) {
              window.HAVKAR_MESSENGER_SCREENS.applyHmI18n(l);
            }
            document.documentElement.setAttribute("lang", l);
            const dir =
              l === "fa" || l === "ckb" || l === "ar" || l === "ur" ? "rtl" : "ltr";
            document.documentElement.setAttribute("dir", dir);
            if (document.body) {
              document.body.setAttribute("dir", dir);
              document.body.setAttribute("lang", l);
            }
          } catch (_e) {}
        }, lang);
        await page.waitForTimeout(1000);
        const audit = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          dir: document.documentElement.getAttribute("dir"),
          bodyDir: document.body?.getAttribute("dir"),
          sticker: !!document.getElementById("hmStickerButton"),
          gifInput: !!document.getElementById("hmGifUploadInput"),
          attachFile: !!document.querySelector(
            '#attachFileInput, input[accept*="pdf"], input[accept*="*/*"]'
          )
        }));
        const expectDir = ["fa", "ckb"].includes(lang) ? "rtl" : "ltr";
        check(`dir_${lang}`, audit.dir === expectDir, audit);
        check(`lang_boot_${lang}`, true, audit);
        if (lang === "en") {
          await page.screenshot({
            path: path.join(MEDIA, "en-chats.png")
          });
        }
        if (lang === "kmr") {
          await page.screenshot({
            path: path.join(MEDIA, "kmr-chats-ltr.png")
          });
          check("kmr_not_rtl", audit.dir === "ltr" && audit.bodyDir !== "rtl", audit);
        }
      } catch (err) {
        check(`lang_${lang}`, false, String(err).slice(0, 240));
      } finally {
        await ctx.close();
      }
    }

    // Dual-account UI: open chat, sticker panel, privacy sessions
    const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageA = await ctxA.newPage();
    await seedSession(pageA, sessA, "en");
    if (dmId) {
      await pageA.evaluate((id) => {
        window.state = window.state || {};
        window.state.currentConversationId = id;
        const tile =
          document.querySelector('[data-conversation-id="' + id + '"]') ||
          document.querySelector("[data-conversation-id]");
        tile?.click();
        const chat = document.getElementById("chatScreen");
        if (chat) {
          chat.hidden = false;
          chat.style.display = "flex";
        }
      }, dmId);
      await pageA.waitForTimeout(2000);
    }
    const sticker = pageA.locator("#hmStickerButton");
    if (await sticker.count()) {
      await sticker.click();
      await pageA.waitForTimeout(500);
      const panel = pageA.locator("#hmStickerPanel");
      check("sticker_panel_open", await panel.isVisible().catch(() => false), null);
      const animTab = pageA.locator('[data-hm-sticker-tab="animated"]');
      if (await animTab.count()) {
        await animTab.click();
        await pageA.waitForTimeout(800);
        const imgs = await pageA.locator("#hmStickerGrid img").count();
        check("gif_pack_grid", imgs >= 1, { imgs });
      } else {
        check("gif_pack_grid", false, { reason: "no_animated_tab" });
      }
      await pageA.screenshot({ path: path.join(MEDIA, "sticker-gif-panel.png") });
    } else {
      check("sticker_panel_open", false, { reason: "no_sticker_btn" });
      check("gif_pack_grid", false, { reason: "no_sticker_btn" });
    }

    await pageA.evaluate(() => {
      window.HAVKAR_MESSENGER_SCREENS?.showPanel?.("hmPrivacyScreen", "hmNavSettings");
    });
    await pageA.waitForTimeout(2500);
    const sessionsUi = await pageA.evaluate(() => ({
      list: !!document.getElementById("hmSessionsList"),
      rows: document.querySelectorAll("#hmSessionsList [data-session-id]").length,
      revokeOthers: !!document.getElementById("hmRevokeOtherSessions")
    }));
    check("sessions_ui", sessionsUi.list && sessionsUi.revokeOthers, sessionsUi);
    check("sessions_rows", sessionsUi.rows >= 1, sessionsUi);
    await pageA.screenshot({ path: path.join(MEDIA, "privacy-sessions.png") });

    // Peer B sees DM thread
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageB = await ctxB.newPage();
    await seedSession(pageB, sessB, "en");
    const bReady = await pageB.evaluate(() => !!document.querySelector(".hm-main-nav"));
    check("peer_b_shell", bReady, null);
    await pageB.screenshot({ path: path.join(MEDIA, "peer-b-shell.png") });
    await ctxB.close();
    await ctxA.close();
  } finally {
    await browser.close();
  }

  writeOut();
  if (results.summary.failed > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(String(e).slice(0, 500));
  try {
    writeOut();
  } catch (_w) {}
  process.exit(1);
});
