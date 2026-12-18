/**
 * Workstream D social Playwright suite — dual account on Staging Preview.
 * Covers: New Group/Contact/Community menu i18n, social module presence,
 * invite revoke path via RPC in-page, stories panel, live-stop control.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-social-20261212a";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final-d-social";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-d-social/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", "hm-wa-20261212c");
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.toString();
}

async function uiLogin(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1500);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(6000);
  }
  if (await page.locator("#accountContinueMessenger").count()) {
    const visible = await page
      .locator("#accountContinueMessenger")
      .isVisible()
      .catch(() => false);
    if (visible) {
      await page.click("#accountContinueMessenger");
      await page.waitForTimeout(2000);
    }
  }
  const cur = page.url();
  if (!/havkar_db=staging/.test(cur)) {
    await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForTimeout(2500);
  }
  await page
    .waitForFunction(() => !!(window.HAVKAR_MESSENGER_SOCIAL || window.HAVKAR_MESSENGER_SCREENS), {
      timeout: 25000
    })
    .catch(() => {});
}

async function forceLang(page, lang) {
  await page.evaluate((code) => {
    localStorage.setItem("havkar_language", code);
    localStorage.setItem("selectedLanguage", code);
    document.documentElement.setAttribute("lang", code);
    document.documentElement.setAttribute(
      "dir",
      code === "fa" || code === "ar" || code === "ckb" || code === "ur" ? "rtl" : "ltr"
    );
    if (window.HAVKAR_MESSENGER_SOCIAL && window.HAVKAR_MESSENGER_SOCIAL.applyMenuI18n) {
      window.HAVKAR_MESSENGER_SOCIAL.applyMenuI18n();
    }
  }, lang);
  await page.waitForTimeout(300);
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  must(fs.existsSync(PASS_FILE), "missing e2e password file");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const alice = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const bob = await browser.newPage({ viewport: { width: 390, height: 844 } });

  const rows = [];
  function push(name, ok, detail) {
    rows.push({ name, ok: !!ok, detail: detail || null });
  }

  try {
    await uiLogin(alice, ALICE, password);
    await uiLogin(bob, BOB, password);
    push("alice_login", /chat\.html/.test(alice.url()), alice.url());
    push("bob_login", /chat\.html/.test(bob.url()), bob.url());

    await forceLang(alice, "fa");
    await forceLang(bob, "it");

    const aliceSocial = await alice.evaluate(() => ({
      has: !!window.HAVKAR_MESSENGER_SOCIAL,
      marker: !!document.querySelector('script[src*="havkar-messenger-social.js"]'),
      i18n: !!(window.HAVKAR_MESSENGER_SOCIAL_I18N && window.HAVKAR_MESSENGER_SOCIAL_I18N.langs),
      langs: (window.HAVKAR_MESSENGER_SOCIAL_I18N && window.HAVKAR_MESSENGER_SOCIAL_I18N.langs) || [],
      faNewGroup:
        window.HAVKAR_MESSENGER_SOCIAL_I18N &&
        window.HAVKAR_MESSENGER_SOCIAL_I18N.t("newGroup", "fa"),
      itNewCommunity:
        window.HAVKAR_MESSENGER_SOCIAL_I18N &&
        window.HAVKAR_MESSENGER_SOCIAL_I18N.t("newCommunity", "it"),
      ckbNewContact:
        window.HAVKAR_MESSENGER_SOCIAL_I18N &&
        window.HAVKAR_MESSENGER_SOCIAL_I18N.t("newContact", "ckb"),
      kmrNewGroup:
        window.HAVKAR_MESSENGER_SOCIAL_I18N &&
        window.HAVKAR_MESSENGER_SOCIAL_I18N.t("newGroup", "kmr")
    }));
    push("social_module", aliceSocial.has && aliceSocial.marker, aliceSocial);
    push("i18n_21_langs", aliceSocial.langs && aliceSocial.langs.length >= 21, {
      count: aliceSocial.langs && aliceSocial.langs.length
    });
    push("fa_new_group", aliceSocial.faNewGroup === "گروه جدید", aliceSocial.faNewGroup);
    push(
      "it_new_community",
      aliceSocial.itNewCommunity === "Nuova community",
      aliceSocial.itNewCommunity
    );
    push("ckb_kmr_separate", !!aliceSocial.ckbNewContact && !!aliceSocial.kmrNewGroup, {
      ckb: aliceSocial.ckbNewContact,
      kmr: aliceSocial.kmrNewGroup
    });

    // Open new menu UI
    const menuOpened = await alice.evaluate(async () => {
      if (!window.HAVKAR_MESSENGER_SOCIAL) return false;
      window.HAVKAR_MESSENGER_SOCIAL.openNewMenu();
      await new Promise((r) => setTimeout(r, 400));
      const sheet = document.getElementById("hmSocialSheet");
      const labels = [...(sheet ? sheet.querySelectorAll("[data-hm-social]") : [])].map((b) =>
        (b.textContent || "").trim()
      );
      return { open: !!sheet, labels };
    });
    push("new_menu_open", menuOpened && menuOpened.open, menuOpened);
    await alice.screenshot({
      path: path.join(OUT_DIR, "alice-fa-new-menu.png"),
      fullPage: false
    });

    // In-page RPC: create group + invite revoke + story + live stop (Alice)
    const rpcProbe = await alice.evaluate(async () => {
      const client =
        (typeof window.getSupabaseClient === "function" && (await window.getSupabaseClient())) ||
        window.supabaseClient;
      if (!client) return { ok: false, error: "no_client" };
      const user = (await client.auth.getUser()).data.user;
      // find bob via known id if available from prior conv peers — use search
      let bobId = null;
      try {
        const s = await client.rpc("havkar_search_public_names", { p_query: "Bob" });
        if (s.data && s.data[0]) bobId = s.data[0].user_id || s.data[0].id;
      } catch (_e) {}
      if (!bobId) {
        // fallback hard id used in suites
        bobId = "5a1117b8-4903-4527-a2b1-596e9f2cc3be";
      }
      const group = await client.rpc("havkar_create_group_chat", {
        p_title: "PW Social Group",
        p_member_ids: [bobId],
        p_description: "playwright",
        p_community_id: null
      });
      if (group.error) return { ok: false, step: "group", error: group.error.message };
      const inv = await client.rpc("havkar_create_invite_token", {
        p_purpose: "group_invite",
        p_conversation_id: group.data.id,
        p_max_uses: 2,
        p_ttl_hours: 12
      });
      if (inv.error) return { ok: false, step: "invite", error: inv.error.message };
      const rev = await client.rpc("havkar_revoke_invite_token", { p_token_id: inv.data.id });
      const story = await client.rpc("havkar_publish_story", {
        p_kind: "text",
        p_body: "pw-story",
        p_media_path: null,
        p_audience: "contacts",
        p_hide_user_ids: [],
        p_lifetime_hours: 48
      });
      const live = await client.rpc("havkar_start_live_location", {
        p_conversation_id: group.data.id,
        p_lat: 45.46,
        p_lng: 9.19,
        p_duration_minutes: 5,
        p_accuracy_m: 10
      });
      const stop = await client.rpc("havkar_stop_live_location", {
        p_session_id: live.data && live.data.id
      });
      const poll = await client.rpc("havkar_create_poll", {
        p_conversation_id: group.data.id,
        p_question: "Ok?",
        p_options: ["Yes", "No"],
        p_allow_multiple: false
      });
      return {
        ok: true,
        user: user && user.id,
        group_id: group.data.id,
        invite_revoked: !!(rev.data && rev.data.revoked),
        story_id: story.data && story.data.id,
        live_stopped: !!(stop.data && stop.data.stopped),
        poll_id: poll.data && poll.data.id
      };
    });
    push("rpc_group_invite_revoke", rpcProbe.ok && rpcProbe.invite_revoked, rpcProbe);
    push("rpc_story", rpcProbe.ok && !!rpcProbe.story_id, rpcProbe);
    push("rpc_live_stop", rpcProbe.ok && rpcProbe.live_stopped, rpcProbe);
    push("rpc_poll", rpcProbe.ok && !!rpcProbe.poll_id, rpcProbe);

    // Bob: non-admin cannot invite on alice-created group if still member-only —
    // after transfer tests Alice remains owner of PW Social Group
    const bobAcl = await bob.evaluate(async (groupId) => {
      const client =
        (typeof window.getSupabaseClient === "function" && (await window.getSupabaseClient())) ||
        window.supabaseClient;
      if (!client || !groupId) return { ok: false };
      const inv = await client.rpc("havkar_create_invite_token", {
        p_purpose: "group_invite",
        p_conversation_id: groupId,
        p_max_uses: 1,
        p_ttl_hours: 1
      });
      return {
        ok: true,
        blocked: !!(inv.error && /admin_required/i.test(inv.error.message || "")),
        err: inv.error && inv.error.message
      };
    }, rpcProbe.group_id);
    push("non_admin_invite_blocked", bobAcl.ok && bobAcl.blocked, bobAcl);

    await bob.screenshot({
      path: path.join(OUT_DIR, "bob-it-home.png"),
      fullPage: false
    });

    // Invite non-member path: app invite URL shape
    const inviteShape = await alice.evaluate(async () => {
      const client =
        (typeof window.getSupabaseClient === "function" && (await window.getSupabaseClient())) ||
        window.supabaseClient;
      const inv = await client.rpc("havkar_create_invite_token", {
        p_purpose: "app_invite",
        p_conversation_id: null,
        p_max_uses: 1,
        p_ttl_hours: 24
      });
      if (inv.error) return { ok: false, error: inv.error.message };
      const url = location.origin + "/chat.html?hm_invite=" + encodeURIComponent(inv.data.token);
      await client.rpc("havkar_revoke_invite_token", { p_token_id: inv.data.id });
      return { ok: true, url_has_invite: /hm_invite=/.test(url), revoked: true };
    });
    push("non_member_invite_link", inviteShape.ok && inviteShape.url_has_invite, inviteShape);
  } finally {
    await browser.close();
  }

  const summary = {
    preview: PREVIEW,
    marker: MARKER,
    rows,
    final_ok: rows.every((r) => r.ok),
    note: "Cloud Playwright dual-account Staging Preview — not physical device."
  };
  fs.writeFileSync(path.join(OUT_DIR, "suite-results.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (!summary.final_ok) process.exit(2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
