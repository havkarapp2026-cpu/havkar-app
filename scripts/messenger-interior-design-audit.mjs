/**
 * Interior design audit — logged-in messenger panels (non-call shells).
 * Credentials: E2E_PASS_FILE + FEAT_IDS_FILE (never logged).
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-interior-design/e2e.pass";
const IDS = JSON.parse(
  fs.readFileSync(
    process.env.FEAT_IDS_FILE || "/tmp/havkar-interior-design/feat_ids.json",
    "utf8"
  )
);
const MARKER = process.env.HM_MARKER || "hm-wa-20261214b";
const MEDIA =
  process.env.MEDIA_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final-notify-design/interior";
const OUT = path.join(MEDIA, "audit-results.json");

const LAYOUTS = [
  { id: "phone-portrait", width: 390, height: 844 },
  { id: "phone-landscape", width: 844, height: 390 },
  { id: "tablet-portrait", width: 834, height: 1194 },
  { id: "tablet-landscape", width: 1194, height: 834 }
];
const LANGS = ["fa", "ckb", "kmr", "it", "sv", "en"];
const THEMES = ["dark", "light"];

fs.mkdirSync(MEDIA, { recursive: true });
const password = fs.readFileSync(PASS_FILE, "utf8").trim();
const results = { when: new Date().toISOString(), marker: MARKER, checks: [], shots: [] };

function check(name, ok, detail) {
  results.checks.push({ name, ok: !!ok, detail: detail ?? null });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

async function loginRpc(email) {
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
  return body;
}

async function openMessenger(page, email, lang, theme) {
  await page.goto(`${PROD}/login.html?next=${encodeURIComponent("/chat.html")}`, {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.evaluate(
    ({ lang, theme }) => {
      localStorage.setItem("havkar_language", lang);
      localStorage.setItem("selectedLanguage", lang);
      localStorage.setItem("havkar_messenger_theme", theme);
      localStorage.setItem("havkar_appearance", theme);
      document.documentElement.setAttribute("data-hm-theme", theme);
    },
    { lang, theme }
  );
  await page.fill("#email, input[type=email]", email);
  await page.fill("#password, input[type=password]", password);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(7000);
  if (!/chat\.html/.test(page.url())) {
    await page.goto(`${PROD}/chat.html?v=${MARKER}`, {
      waitUntil: "domcontentloaded",
      timeout: 120000
    });
    await page.waitForTimeout(3000);
  }
  const cont = page.locator("#accountContinueMessenger");
  if (await cont.count()) {
    if (await cont.isVisible().catch(() => false)) await cont.click();
    await page.waitForTimeout(1500);
  }
  await page.evaluate(({ theme }) => {
    document.documentElement.setAttribute("data-hm-theme", theme);
    try {
      document.body.setAttribute("data-hm-theme", theme);
    } catch (_e) {}
  }, { theme });
}

function auditDom() {
  const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let uuidPublic = 0;
  while (walker.nextNode()) {
    const t = walker.currentNode.textContent || "";
    if (!uuidRe.test(t)) continue;
    uuidRe.lastIndex = 0;
    const el = walker.currentNode.parentElement;
    if (!el) continue;
    if (el.closest(".hm-admin-only, .hm-owner-call-history-detail, [hidden]")) continue;
    if (el.closest("code.hm-call-row-id")) continue;
    uuidPublic += 1;
  }
  const adminShown = document.querySelectorAll(
    ".hm-admin-only:not([hidden]), .hm-build-badge:not([hidden])"
  ).length;
  const nav = document.querySelector(".bottom-nav.hm-main-nav");
  const fab = document.querySelector(".hm-fab");
  let navFabOverlap = false;
  if (nav && fab) {
    const a = nav.getBoundingClientRect();
    const b = fab.getBoundingClientRect();
    navFabOverlap = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  }
  const mic = document.getElementById("hmMicButton");
  const send = document.getElementById("sendButton") || document.querySelector("#sendButton");
  const bar = document.querySelector(".message-input-area");
  let composerClip = false;
  if (bar && mic && send) {
    const br = bar.getBoundingClientRect();
    const mr = mic.getBoundingClientRect();
    const sr = send.getBoundingClientRect();
    composerClip = mr.right > br.right + 2 || sr.right > br.right + 2 || mr.left < br.left - 2;
  }
  return {
    lang: document.documentElement.lang,
    dir: document.documentElement.getAttribute("dir") || document.body?.dir,
    theme: document.documentElement.getAttribute("data-hm-theme"),
    uuidPublic,
    adminShown,
    navFabOverlap,
    composerClip,
    ui: typeof hmUiLang === "function" ? hmUiLang() : null
  };
}

async function showPanel(page, panelId, navId) {
  await page.evaluate(
    ({ panelId, navId }) => {
      if (panelId === "hmChatsScreen" || navId === "hmNavChats") {
        window.HAVKAR_MESSENGER_SCREENS?.goChats?.({ inbox: "personal" });
        return;
      }
      window.HAVKAR_MESSENGER_SCREENS?.showPanel?.(panelId, navId);
      if (panelId === "hmCallsScreen") {
        window.HAVKAR_MESSENGER_SCREENS?.refreshCallsHub?.();
      }
    },
    { panelId, navId }
  );
  await page.waitForTimeout(panelId === "hmChatsScreen" || navId === "hmNavChats" ? 3500 : 1200);
}

async function main() {
  const tipHtml = await (await fetch(`${PROD}/chat.html?nocache=${Date.now()}`)).text();
  const liveTip = (tipHtml.match(/hm-wa-2026121[34][a-z]/) || [])[0];
  check("live_tip", !!liveTip, { liveTip, expect: MARKER });

  const sessA = await loginRpc(IDS.email_a);
  const dmRes = await fetch(
    "https://gispovnciifgikvgpzck.supabase.co/rest/v1/rpc/havkar_get_or_create_personal_dm",
    {
      method: "POST",
      headers: {
        apikey: "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq",
        Authorization: "Bearer " + sessA.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_peer_id: IDS.b })
    }
  );
  const dmJson = await dmRes.json();
  const dmId = dmJson?.id || dmJson?.conversation_id || null;
  check("dm_id", !!dmId, { dmId });

  const browser = await chromium.launch({ headless: true });
  const panels = [
    ["chats", "hmChatsScreen", "hmNavChats"],
    ["contacts", "hmContactsScreen", "hmNavContacts"],
    ["channels", "hmChannelsScreen", "hmNavChannels"],
    ["communities", "hmCommunitiesScreen", "hmNavCommunities"],
    ["calls", "hmCallsScreen", "hmNavCalls"],
    ["settings", "hmSettingsScreen", "hmNavSettings"],
    ["notifications", "hmNotificationsScreen", "hmNavSettings"],
    ["privacy", "hmPrivacyScreen", "hmNavSettings"]
  ];

  for (const layout of LAYOUTS) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({
        viewport: { width: layout.width, height: layout.height },
        deviceScaleFactor: 2
      });
      const page = await ctx.newPage();
      try {
        await openMessenger(page, IDS.email_a, "en", theme);
        for (const [slug, panelId, navId] of panels) {
          await showPanel(page, panelId, navId);
          const audit = await page.evaluate(auditDom);
          const file = `${layout.id}-${theme}-${slug}.png`;
          await page.screenshot({
            path: path.join(MEDIA, file),
            fullPage: slug === "settings" || slug === "calls"
          });
          results.shots.push(file);
          check(`uuid_${layout.id}_${theme}_${slug}`, audit.uuidPublic === 0, audit);
          check(`admin_hidden_${layout.id}_${theme}_${slug}`, audit.adminShown === 0, audit);
          if (slug === "chats") {
            check(`navfab_${layout.id}_${theme}`, !audit.navFabOverlap, audit);
          }
        }
        // Media manager (needs DM)
        if (dmId) {
          await page.evaluate((id) => {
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
            window.HAVKAR_MESSENGER_DATA_MEDIA?.ensureChatMediaButton?.();
          }, dmId);
          await page.waitForTimeout(2000);
          const mb = page.locator("#hmOpenMediaManager");
          if (await mb.count()) {
            await mb.click();
            await page.waitForTimeout(1000);
            const file = `${layout.id}-${theme}-media-mgr.png`;
            await page.screenshot({ path: path.join(MEDIA, file) });
            results.shots.push(file);
          }
        }
        // Stories
        await page.evaluate(async () => {
          try {
            await window.HAVKAR_MESSENGER_SOCIAL?.openStoriesPanel?.();
          } catch (_e) {}
        });
        await page.waitForTimeout(800);
        const file = `${layout.id}-${theme}-stories.png`;
        await page.screenshot({ path: path.join(MEDIA, file) });
        results.shots.push(file);
      } catch (err) {
        check(`layout_${layout.id}_${theme}`, false, String(err).slice(0, 300));
      } finally {
        await ctx.close();
      }
    }
  }

  for (const lang of LANGS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    try {
      const theme = ["fa", "ckb", "kmr"].includes(lang) ? "dark" : "light";
      await openMessenger(page, IDS.email_a, lang, theme);
      await showPanel(page, "hmChatsScreen", "hmNavChats");
      const audit = await page.evaluate(auditDom);
      // Kurmanji (kmr) is Latin LTR — never expect RTL (fixes false FAIL dir_kmr).
      const rtl = ["fa", "ckb", "ar", "ur"].includes(lang);
      const expectDir = rtl ? "rtl" : "ltr";
      check(`lang_${lang}`, audit.ui === lang || audit.lang === lang, audit);
      check(
        `dir_${lang}`,
        String(audit.dir || "").toLowerCase() === expectDir,
        Object.assign({}, audit, { expectDir })
      );
      await page.screenshot({
        path: path.join(MEDIA, `lang-${lang}-chats.png`)
      });
    } catch (err) {
      check(`lang_${lang}`, false, String(err).slice(0, 200));
    } finally {
      await ctx.close();
    }
  }

  await browser.close();
  results.summary = {
    passed: results.checks.filter((c) => c.ok).length,
    failed: results.checks.filter((c) => !c.ok).length
  };
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.summary));
  if (results.summary.failed > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(String(e).slice(0, 400));
  process.exit(1);
});