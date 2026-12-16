/**
 * HAVKAR Messenger social layer (Workstream D):
 * contacts/invites/QR, groups/communities/polls, stories, live location sessions.
 * Minimal hooks into chat.html — does not rewrite chat core (owned by C).
 * Group CALLS are owned by A — never enabled here.
 */
(function (global) {
  "use strict";

  var LIVE_SESSION = null;
  var LIVE_WATCH = null;
  var STYLE_ID = "hm-social-style-v1";

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg, kind) {
    if (typeof global.showToast === "function") global.showToast(msg, kind || "info");
  }

  function uiLang() {
    if (global.HAVKAR_MESSENGER_SCREENS && typeof global.HAVKAR_MESSENGER_SCREENS.currentUiLang === "function") {
      return global.HAVKAR_MESSENGER_SCREENS.currentUiLang();
    }
    try {
      return (
        localStorage.getItem("havkar_language") ||
        localStorage.getItem("selectedLanguage") ||
        "fa"
      );
    } catch (_e) {
      return "fa";
    }
  }

  function t(key) {
    var i18n = global.HAVKAR_MESSENGER_SOCIAL_I18N;
    if (i18n && typeof i18n.t === "function") return i18n.t(key, uiLang());
    return key;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function getClient() {
    if (typeof global.getSupabaseClient === "function") {
      return global.getSupabaseClient();
    }
    if (global.supabaseClient) return global.supabaseClient;
    if (global.HAVKAR_MESSENGER_SCREENS && global.HAVKAR_MESSENGER_SCREENS.getClient) {
      return global.HAVKAR_MESSENGER_SCREENS.getClient();
    }
    return null;
  }

  async function currentUser() {
    var client = await getClient();
    if (!client) return null;
    try {
      var res = await client.auth.getUser();
      return (res && res.data && res.data.user) || null;
    } catch (_e) {
      return null;
    }
  }

  function ensureStyles() {
    if ($(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      ".hm-social-backdrop{position:fixed;inset:0;z-index:12000;background:rgba(4,30,18,.45);display:flex;align-items:flex-end;justify-content:center;padding:12px}" +
      ".hm-social-sheet{width:min(520px,100%);max-height:88vh;overflow:auto;background:var(--hm-surface,#f4fff8);color:var(--hm-text,#0b2a1a);border-radius:18px 18px 12px 12px;padding:16px;box-shadow:0 -8px 40px rgba(0,40,20,.18)}" +
      ".hm-social-sheet h3{margin:0 0 8px;font-size:1.15rem;color:var(--hm-accent,#1a7f4b)}" +
      ".hm-social-sheet p.hint{margin:0 0 12px;font-size:.9rem;opacity:.85}" +
      ".hm-social-sheet input,.hm-social-sheet textarea{width:100%;box-sizing:border-box;margin:0 0 10px;padding:10px 12px;border-radius:12px;border:1px solid rgba(26,127,75,.25);background:#fff;font:inherit}" +
      ".hm-social-sheet .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}" +
      ".hm-social-sheet .messenger-cta{flex:1;min-width:120px}" +
      ".hm-social-hit{display:block;width:100%;text-align:start;padding:10px 12px;margin:0 0 6px;border-radius:12px;border:1px solid rgba(26,127,75,.18);background:#fff;cursor:pointer}" +
      ".hm-social-hit.on{border-color:var(--hm-accent,#1a7f4b);background:#e8fff2}" +
      ".hm-social-menu{display:grid;gap:8px}" +
      ".hm-social-menu button{display:flex;align-items:center;gap:10px;width:100%;padding:12px 14px;border-radius:14px;border:1px solid rgba(26,127,75,.2);background:#fff;font:inherit;cursor:pointer;color:inherit}" +
      ".hm-social-menu button i{width:22px;text-align:center;color:var(--hm-accent,#1a7f4b)}" +
      ".hm-story-rail{display:flex;gap:10px;overflow-x:auto;padding:8px 0 12px;scrollbar-width:thin}" +
      ".hm-story-chip{flex:0 0 auto;width:64px;text-align:center;border:0;background:transparent;cursor:pointer;color:inherit;font:inherit}" +
      ".hm-story-chip .av{width:56px;height:56px;border-radius:50%;border:3px solid var(--hm-accent,#1a7f4b);display:grid;place-items:center;background:#dff7ea;margin:0 auto 4px;font-weight:700}" +
      ".hm-story-chip .nm{font-size:.7rem;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      "#hmNewChatMenuBtn{margin-inline-start:4px}" +
      ".hm-qr-box{display:grid;place-items:center;padding:12px;background:#fff;border-radius:12px;margin:8px 0}" +
      ".hm-qr-box canvas,.hm-qr-box img,.hm-qr-box svg{max-width:220px;height:auto}" +
      ".hm-story-media{width:100%;max-height:56vh;object-fit:contain;border-radius:12px;background:#0b2a1a;margin:0 0 10px}" +
      ".hm-qr-scan-video{width:100%;max-height:42vh;border-radius:12px;background:#0b2a1a}" +
      ".hm-story-kind-row{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px}" +
      ".hm-story-kind-row label{flex:1;min-width:90px;padding:8px;border:1px solid rgba(26,127,75,.25);border-radius:12px;text-align:center;cursor:pointer;background:#fff}" +
      ".hm-story-kind-row label.on{outline:2px solid var(--hm-accent,#1a7f4b);background:#e8fff2}";
    document.head.appendChild(style);
  }

  function closeSheet() {
    var el = $("hmSocialSheet");
    if (el) el.remove();
  }

  function openSheet(title, bodyHtml) {
    ensureStyles();
    closeSheet();
    var backdrop = document.createElement("div");
    backdrop.id = "hmSocialSheet";
    backdrop.className = "hm-social-backdrop";
    backdrop.innerHTML =
      '<div class="hm-social-sheet" role="dialog" aria-modal="true">' +
      "<h3>" +
      escapeHtml(title) +
      "</h3>" +
      bodyHtml +
      "</div>";
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) closeSheet();
    });
    document.body.appendChild(backdrop);
    return backdrop;
  }

  async function rpc(name, args) {
    var client = await getClient();
    if (!client) throw new Error("no_client");
    var res = await client.rpc(name, args || {});
    if (res.error) throw res.error;
    return res.data;
  }

  async function searchPublicUsers(q) {
    var client = await getClient();
    if (!client) return [];
    var query = String(q || "").trim();
    if (query.length < 2) return [];
    try {
      var res = await client.rpc("havkar_search_public_names", { p_query: query });
      if (res.error) throw res.error;
      return Array.isArray(res.data) ? res.data : [];
    } catch (_e) {
      try {
        var alt = await client
          .from("profiles")
          .select("id,full_name")
          .ilike("full_name", "%" + query + "%")
          .limit(20);
        if (alt.error) return [];
        return (alt.data || []).map(function (r) {
          return { user_id: r.id, public_name: r.full_name };
        });
      } catch (_e2) {
        return [];
      }
    }
  }

  function inviteUrl(token) {
    var origin = location.origin || "https://havkar.online";
    return origin + "/chat.html?hm_invite=" + encodeURIComponent(token);
  }

  async function createInvite(purpose, conversationId) {
    var data = await rpc("havkar_create_invite_token", {
      p_purpose: purpose || "app_invite",
      p_conversation_id: conversationId || null,
      p_max_uses: 50,
      p_ttl_hours: 720
    });
    return data;
  }

  function renderQr(text, host) {
    if (!host) return;
    host.innerHTML = "";
    host.setAttribute("data-hm-qr-text", String(text || ""));
    if (global.HAVKAR_QR && typeof global.HAVKAR_QR.renderInto === "function") {
      global.HAVKAR_QR.renderInto(host, text, { width: 220 })
        .then(function () {
          host.removeAttribute("data-hm-qr-fallback");
          host.setAttribute("data-hm-qr-ready", "1");
        })
        .catch(function () {
          renderQrFallback(text, host);
        });
      return;
    }
    if (typeof global.QRCode === "function") {
      try {
        // eslint-disable-next-line no-new
        new global.QRCode(host, { text: text, width: 220, height: 220 });
        host.setAttribute("data-hm-qr-ready", "1");
        return;
      } catch (_e) {}
    }
    renderQrFallback(text, host);
  }

  function renderQrFallback(text, host) {
    host.innerHTML = "";
    var canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 200;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 200, 200);
    ctx.fillStyle = "#0b2a1a";
    var seed = 0;
    for (var i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) >>> 0;
    for (var y = 0; y < 20; y++) {
      for (var x = 0; x < 20; x++) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        if (seed & 1) ctx.fillRect(x * 10, y * 10, 10, 10);
      }
    }
    canvas.setAttribute("data-hm-qr-fallback", "1");
    host.appendChild(canvas);
    host.setAttribute("data-hm-qr-fallback", "1");
    var note = document.createElement("p");
    note.className = "hint";
    note.textContent = "QR library unavailable — use the invite link below.";
    host.appendChild(note);
  }

  function extractInviteToken(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    try {
      var u = new URL(s, location.origin);
      var tok = u.searchParams.get("hm_invite") || u.searchParams.get("invite");
      if (tok) return String(tok).trim();
    } catch (_e) {}
    var m = s.match(/[?&#]hm_invite=([a-f0-9]{32,128})/i);
    if (m) return m[1];
    if (/^[a-f0-9]{32,128}$/i.test(s)) return s;
    return "";
  }

  async function redeemInviteToken(token, opts) {
    var tok = extractInviteToken(token);
    if (!tok) throw new Error("invalid_token");
    var data = await rpc("havkar_redeem_invite_token", { p_token: tok });
    if (opts && opts.silent) return data;
    toast(t("inviteRedeemed"), "success");
    try {
      if (data && data.conversation_id && typeof global.openConversation === "function") {
        if (typeof global.loadConversations === "function") {
          await global.loadConversations();
        }
        var conv =
          (global.state &&
            global.state.conversations &&
            global.state.conversations.find(function (c) {
              return String(c.id) === String(data.conversation_id);
            })) ||
          { id: data.conversation_id };
        await global.openConversation(conv);
      }
    } catch (_e) {}
    return data;
  }

  async function consumePendingInviteFromUrl() {
    try {
      var u = new URL(location.href);
      var tok = u.searchParams.get("hm_invite");
      if (!tok) return;
      var user = await currentUser();
      if (!user) {
        try {
          sessionStorage.setItem("hm_pending_invite", tok);
        } catch (_e) {}
        return;
      }
      u.searchParams.delete("hm_invite");
      history.replaceState({}, "", u.pathname + u.search + u.hash);
      await redeemInviteToken(tok);
      try {
        sessionStorage.removeItem("hm_pending_invite");
      } catch (_e) {}
    } catch (err) {
      toast((err && err.message) || t("inviteInvalid"), "error");
    }
  }

  async function consumePendingInviteFromStorage() {
    try {
      var tok = sessionStorage.getItem("hm_pending_invite");
      if (!tok) return;
      var user = await currentUser();
      if (!user) return;
      sessionStorage.removeItem("hm_pending_invite");
      await redeemInviteToken(tok);
    } catch (_e) {}
  }

  function stopQrScanTracks(video) {
    try {
      var stream = video && video.srcObject;
      if (stream && stream.getTracks) {
        stream.getTracks().forEach(function (tr) {
          tr.stop();
        });
      }
      if (video) video.srcObject = null;
    } catch (_e) {}
  }

  async function openQrScan() {
    var html =
      '<p class="hint">' +
      escapeHtml(t("scanQrHint")) +
      "</p>" +
      '<video id="hmQrScanVideo" class="hm-qr-scan-video" playsinline muted></video>' +
      '<canvas id="hmQrScanCanvas" hidden></canvas>' +
      '<input type="text" id="hmQrScanPaste" placeholder="' +
      escapeHtml(t("pasteInvite")) +
      '" />' +
      '<div class="row">' +
      '<button type="button" class="messenger-cta" id="hmQrScanRedeem">' +
      escapeHtml(t("redeemInvite")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmQrScanClose">' +
      escapeHtml(t("cancel")) +
      "</button></div>";
    var sheet = openSheet(t("scanQr"), html);
    var video = sheet.querySelector("#hmQrScanVideo");
    var canvas = sheet.querySelector("#hmQrScanCanvas");
    var detector = null;
    var timer = null;
    var closed = false;

    function cleanup() {
      closed = true;
      if (timer) clearInterval(timer);
      stopQrScanTracks(video);
    }

    sheet.querySelector("#hmQrScanClose").onclick = function () {
      cleanup();
      closeSheet();
    };
    sheet.querySelector("#hmQrScanRedeem").onclick = async function () {
      try {
        await redeemInviteToken(sheet.querySelector("#hmQrScanPaste").value);
        cleanup();
        closeSheet();
      } catch (err) {
        toast((err && err.message) || t("inviteInvalid"), "error");
      }
    };

    try {
      if (typeof global.BarcodeDetector === "function") {
        detector = new global.BarcodeDetector({ formats: ["qr_code"] });
      }
    } catch (_e) {
      detector = null;
    }

    if (!detector || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      video.hidden = true;
      return;
    }

    try {
      var stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      video.srcObject = stream;
      await video.play();
      timer = setInterval(async function () {
        if (closed || !detector) return;
        try {
          var codes = await detector.detect(video);
          if (!codes || !codes.length) return;
          var raw = codes[0].rawValue || codes[0].rawValue === 0 ? codes[0].rawValue : "";
          if (!raw && codes[0].cornerPoints) raw = "";
          raw = String(codes[0].rawValue || "");
          if (!extractInviteToken(raw)) return;
          cleanup();
          await redeemInviteToken(raw);
          closeSheet();
        } catch (_scanErr) {
          // keep scanning
        }
      }, 700);
    } catch (_camErr) {
      video.hidden = true;
      toast(t("cameraDenied"), "error");
    }
    canvas.setAttribute("data-hm-unused", "1");
  }

  async function openNewMenu() {
    var html =
      '<div class="hm-social-menu">' +
      '<button type="button" data-hm-social="new-contact"><i class="fas fa-user-plus"></i><span data-hm-social-i18n="newContact">' +
      escapeHtml(t("newContact")) +
      "</span></button>" +
      '<button type="button" data-hm-social="new-group"><i class="fas fa-users"></i><span data-hm-social-i18n="newGroup">' +
      escapeHtml(t("newGroup")) +
      "</span></button>" +
      '<button type="button" data-hm-social="new-community"><i class="fas fa-people-group"></i><span data-hm-social-i18n="newCommunity">' +
      escapeHtml(t("newCommunity")) +
      "</span></button>" +
      '<button type="button" data-hm-social="invite"><i class="fas fa-link"></i><span data-hm-social-i18n="inviteFriends">' +
      escapeHtml(t("inviteFriends")) +
      "</span></button>" +
      '<button type="button" data-hm-social="qr"><i class="fas fa-qrcode"></i><span data-hm-social-i18n="qrInvite">' +
      escapeHtml(t("qrInvite")) +
      "</span></button>" +
      '<button type="button" data-hm-social="qr-contact"><i class="fas fa-address-card"></i><span data-hm-social-i18n="qrContact">' +
      escapeHtml(t("qrContact")) +
      "</span></button>" +
      '<button type="button" data-hm-social="qr-scan"><i class="fas fa-camera"></i><span data-hm-social-i18n="scanQr">' +
      escapeHtml(t("scanQr")) +
      "</span></button>" +
      '<button type="button" data-hm-social="stories"><i class="fas fa-circle-notch"></i><span data-hm-social-i18n="stories">' +
      escapeHtml(t("stories")) +
      "</span></button>" +
      "</div>" +
      '<div class="row"><button type="button" class="messenger-cta secondary" id="hmSocialCancel">' +
      escapeHtml(t("cancel")) +
      "</button></div>";
    var sheet = openSheet(t("newContact").replace(/مخاطب|Contact|contatto/i, "HAVKAR"), html);
    // Prefer a neutral title: use New menu keys
    var h = sheet.querySelector("h3");
    if (h) h.textContent = "HAVKAR";
    sheet.querySelector("#hmSocialCancel").onclick = closeSheet;
    sheet.querySelectorAll("[data-hm-social]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-hm-social");
        closeSheet();
        if (act === "new-contact") openNewContact();
        else if (act === "new-group") openNewGroup();
        else if (act === "new-community") openNewCommunity();
        else if (act === "invite") openAppInvite();
        else if (act === "qr") openQrInvite("app_invite");
        else if (act === "qr-contact") openQrInvite("qr");
        else if (act === "qr-scan") openQrScan();
        else if (act === "stories") openStoriesPanel();
      });
    });
  }

  async function openNewContact() {
    var html =
      '<p class="hint">' +
      escapeHtml(t("searchUsers")) +
      "</p>" +
      '<input type="search" id="hmSocialUserQ" placeholder="' +
      escapeHtml(t("searchUsers")) +
      '" autocomplete="off" />' +
      '<div id="hmSocialUserHits"></div>' +
      "<hr style=\"border:0;border-top:1px solid rgba(26,127,75,.15);margin:12px 0\"/>" +
      "<p class=\"hint\">" +
      escapeHtml(t("setPhone")) +
      "</p>" +
      '<input type="tel" id="hmSocialPhone" placeholder="+39…" autocomplete="tel" />' +
      '<div class="row">' +
      '<button type="button" class="messenger-cta" id="hmSocialSavePhone">' +
      escapeHtml(t("setPhone")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmSocialCancelSync">' +
      escapeHtml(t("contactsSyncCancel")) +
      "</button>" +
      "</div>" +
      '<div class="row"><button type="button" class="messenger-cta secondary" id="hmSocialClose">' +
      escapeHtml(t("cancel")) +
      "</button></div>";
    var sheet = openSheet(t("newContact"), html);
    sheet.querySelector("#hmSocialClose").onclick = closeSheet;
    var hits = sheet.querySelector("#hmSocialUserHits");
    var timer = null;
    sheet.querySelector("#hmSocialUserQ").addEventListener("input", function (ev) {
      clearTimeout(timer);
      timer = setTimeout(async function () {
        var rows = await searchPublicUsers(ev.target.value);
        hits.innerHTML = rows
          .map(function (r) {
            var id = r.user_id || r.id;
            var name = r.public_name || r.full_name || "HAVKAR";
            return (
              '<button type="button" class="hm-social-hit" data-uid="' +
              escapeHtml(id) +
              '" data-name="' +
              escapeHtml(name) +
              '"><strong>' +
              escapeHtml(name) +
              "</strong></button>"
            );
          })
          .join("");
        hits.querySelectorAll("[data-uid]").forEach(function (b) {
          b.addEventListener("click", async function () {
            try {
              var client = await getClient();
              var user = await currentUser();
              if (!client || !user) return;
              await client.from("messenger_contacts").upsert(
                {
                  owner_id: user.id,
                  contact_user_id: b.getAttribute("data-uid"),
                  display_name: b.getAttribute("data-name") || "",
                  is_havkar: true,
                  source: "manual",
                  updated_at: new Date().toISOString()
                },
                { onConflict: "owner_id,contact_user_id" }
              );
              toast(t("done"), "success");
              closeSheet();
              if (typeof global.openPersonalDmWithPeer === "function") {
                global.openPersonalDmWithPeer(b.getAttribute("data-uid"), {
                  displayName: b.getAttribute("data-name")
                });
              }
            } catch (err) {
              toast((err && err.message) || t("errorGeneric"), "error");
            }
          });
        });
      }, 280);
    });
    sheet.querySelector("#hmSocialSavePhone").onclick = async function () {
      try {
        var phone = sheet.querySelector("#hmSocialPhone").value;
        await rpc("havkar_set_my_verified_phone", { p_e164: phone });
        toast(t("done"), "success");
      } catch (err) {
        toast((err && err.message) || t("errorGeneric"), "error");
      }
    };
    sheet.querySelector("#hmSocialCancelSync").onclick = async function () {
      try {
        await rpc("havkar_cancel_contact_sync", {});
        try {
          localStorage.removeItem("havkar_contacts_consent_v1");
        } catch (_e) {}
        toast(t("done"), "success");
      } catch (err) {
        toast((err && err.message) || t("errorGeneric"), "error");
      }
    };
  }

  async function openNewGroup() {
    var selected = {};
    var html =
      '<input type="text" id="hmGroupTitle" maxlength="80" placeholder="' +
      escapeHtml(t("groupTitle")) +
      '" />' +
      '<textarea id="hmGroupDesc" rows="2" maxlength="500" placeholder="' +
      escapeHtml(t("description")) +
      '"></textarea>' +
      '<input type="search" id="hmGroupSearch" placeholder="' +
      escapeHtml(t("searchUsers")) +
      '" autocomplete="off" />' +
      '<div id="hmGroupHits"></div>' +
      '<div class="row">' +
      '<button type="button" class="messenger-cta" id="hmGroupCreate">' +
      escapeHtml(t("createGroup")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmGroupCancel">' +
      escapeHtml(t("cancel")) +
      "</button></div>";
    var sheet = openSheet(t("newGroup"), html);
    sheet.querySelector("#hmGroupCancel").onclick = closeSheet;
    var hits = sheet.querySelector("#hmGroupHits");
    var timer = null;
    async function runSearch() {
      var q = sheet.querySelector("#hmGroupSearch").value;
      var rows = await searchPublicUsers(q);
      hits.innerHTML = rows
        .map(function (r) {
          var id = String(r.user_id || r.id);
          var name = r.public_name || r.full_name || "HAVKAR";
          var on = selected[id] ? " on" : "";
          return (
            '<button type="button" class="hm-social-hit' +
            on +
            '" data-uid="' +
            escapeHtml(id) +
            '"><strong>' +
            escapeHtml(name) +
            "</strong></button>"
          );
        })
        .join("");
      hits.querySelectorAll("[data-uid]").forEach(function (b) {
        b.addEventListener("click", function () {
          var id = b.getAttribute("data-uid");
          if (selected[id]) delete selected[id];
          else selected[id] = true;
          runSearch();
        });
      });
    }
    sheet.querySelector("#hmGroupSearch").addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(runSearch, 280);
    });
    sheet.querySelector("#hmGroupCreate").onclick = async function () {
      var ids = Object.keys(selected);
      if (ids.length < 1) {
        toast(t("selectMember"), "error");
        return;
      }
      try {
        var title = sheet.querySelector("#hmGroupTitle").value;
        var desc = sheet.querySelector("#hmGroupDesc").value;
        var conv = await rpc("havkar_create_group_chat", {
          p_title: title || "HAVKAR",
          p_member_ids: ids,
          p_description: desc || "",
          p_community_id: null
        });
        toast(t("done"), "success");
        closeSheet();
        if (typeof global.loadConversations === "function") await global.loadConversations();
        if (conv && conv.id && typeof global.openConversation === "function") {
          global.openConversation(conv.id);
        }
      } catch (err) {
        toast((err && err.message) || t("errorGeneric"), "error");
      }
    };
  }

  async function openNewCommunity() {
    var html =
      '<input type="text" id="hmCommTitle" maxlength="80" placeholder="' +
      escapeHtml(t("communityTitle")) +
      '" />' +
      '<textarea id="hmCommDesc" rows="3" maxlength="500" placeholder="' +
      escapeHtml(t("description")) +
      '"></textarea>' +
      '<div class="row">' +
      '<button type="button" class="messenger-cta" id="hmCommCreate">' +
      escapeHtml(t("createCommunity")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmCommCancel">' +
      escapeHtml(t("cancel")) +
      "</button></div>";
    var sheet = openSheet(t("newCommunity"), html);
    sheet.querySelector("#hmCommCancel").onclick = closeSheet;
    sheet.querySelector("#hmCommCreate").onclick = async function () {
      try {
        var data = await rpc("havkar_create_community", {
          p_title: sheet.querySelector("#hmCommTitle").value,
          p_description: sheet.querySelector("#hmCommDesc").value
        });
        toast(t("done"), "success");
        closeSheet();
        if (typeof global.loadConversations === "function") await global.loadConversations();
        refreshCommunitiesList();
        if (data && data.announce_conversation_id && typeof global.openConversation === "function") {
          global.openConversation(data.announce_conversation_id);
        }
      } catch (err) {
        toast((err && err.message) || t("errorGeneric"), "error");
      }
    };
  }

  var INVITE_CACHE_KEY = "hm_app_invite_cache_v1";

  function inviteCacheKey() {
    var uid = "";
    try {
      uid = String(
        (global.state && global.state.currentUser && global.state.currentUser.id) || ""
      );
    } catch (_e) {}
    return INVITE_CACHE_KEY + (uid ? ":" + uid : "");
  }

  function readInviteCache() {
    try {
      var raw =
        localStorage.getItem(inviteCacheKey()) ||
        sessionStorage.getItem(INVITE_CACHE_KEY) ||
        "null";
      return JSON.parse(raw);
    } catch (_e) {
      return null;
    }
  }

  function writeInviteCache(row) {
    try {
      var key = inviteCacheKey();
      if (!row) {
        localStorage.removeItem(key);
        sessionStorage.removeItem(INVITE_CACHE_KEY);
      } else {
        localStorage.setItem(key, JSON.stringify(row));
      }
    } catch (_e) {}
  }

  async function openAppInvite() {
    try {
      var cached = readInviteCache();
      var active = null;
      try {
        active = await rpc("havkar_get_active_app_invite", {});
      } catch (_act) {
        active = null;
      }
      var data;
      if (
        cached &&
        cached.token &&
        cached.id &&
        active &&
        active.active &&
        String(active.id) === String(cached.id)
      ) {
        data = { id: cached.id, token: cached.token };
      } else {
        data = await createInvite("app_invite", null);
        writeInviteCache({ id: data.id, token: data.token });
      }
      var url = inviteUrl(data.token);
      var html =
        '<p class="hint">' +
        escapeHtml(t("inviteLink")) +
        "</p>" +
        '<textarea id="hmInviteUrl" readonly dir="ltr" rows="3" autocomplete="off">' +
        escapeHtml(url) +
        "</textarea>" +
        '<div class="row">' +
        '<button type="button" class="messenger-cta" id="hmInviteCopy">' +
        escapeHtml(t("copyLink")) +
        "</button>" +
        '<button type="button" class="messenger-cta secondary" id="hmInviteShare">' +
        escapeHtml(t("inviteFriends")) +
        "</button>" +
        '<button type="button" class="messenger-cta secondary" id="hmInviteRevoke" data-id="' +
        escapeHtml(data.id) +
        '">' +
        escapeHtml(t("revokeInvite")) +
        "</button></div>" +
        '<div class="row"><button type="button" class="messenger-cta secondary" id="hmInviteClose">' +
        escapeHtml(t("cancel")) +
        "</button></div>";
      var sheet = openSheet(t("inviteFriends"), html);
      sheet.querySelector("#hmInviteClose").onclick = closeSheet;
      sheet.querySelector("#hmInviteCopy").onclick = function () {
        if (navigator.clipboard) navigator.clipboard.writeText(url);
        toast(t("done"), "success");
      };
      sheet.querySelector("#hmInviteShare").onclick = function () {
        if (navigator.share) {
          navigator.share({ title: "HAVKAR", text: t("nonMemberInvite"), url: url }).catch(function () {});
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(url);
          toast(t("done"), "success");
        }
      };
      sheet.querySelector("#hmInviteRevoke").onclick = async function () {
        try {
          await rpc("havkar_revoke_invite_token", { p_token_id: data.id });
          writeInviteCache(null);
          toast(t("inviteRevoked"), "success");
          closeSheet();
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      };
    } catch (err) {
      toast((err && err.message) || t("errorGeneric"), "error");
    }
  }

  async function openQrInvite(purpose) {
    try {
      var purp = purpose === "app_invite" ? "app_invite" : "qr";
      var data = await createInvite(purp, null);
      var url = inviteUrl(data.token);
      var title = purp === "qr" ? t("qrContact") : t("qrInvite");
      var html =
        '<p class="hint">' +
        escapeHtml(purp === "qr" ? t("qrContactHint") : t("qrInviteHint")) +
        "</p>" +
        '<div class="hm-qr-box" id="hmQrHost"></div>' +
        '<input type="text" readonly value="' +
        escapeHtml(url) +
        '" />' +
        '<div class="row">' +
        '<button type="button" class="messenger-cta" id="hmQrCopy">' +
        escapeHtml(t("copyLink")) +
        "</button>" +
        '<button type="button" class="messenger-cta secondary" id="hmQrScanOpen">' +
        escapeHtml(t("scanQr")) +
        "</button>" +
        '<button type="button" class="messenger-cta secondary" id="hmQrRevoke">' +
        escapeHtml(t("revokeInvite")) +
        "</button>" +
        '<button type="button" class="messenger-cta secondary" id="hmQrClose">' +
        escapeHtml(t("cancel")) +
        "</button></div>";
      var sheet = openSheet(title, html);
      renderQr(url, sheet.querySelector("#hmQrHost"));
      sheet.querySelector("#hmQrClose").onclick = closeSheet;
      sheet.querySelector("#hmQrCopy").onclick = function () {
        if (navigator.clipboard) navigator.clipboard.writeText(url);
        toast(t("done"), "success");
      };
      sheet.querySelector("#hmQrScanOpen").onclick = function () {
        closeSheet();
        openQrScan();
      };
      sheet.querySelector("#hmQrRevoke").onclick = async function () {
        try {
          await rpc("havkar_revoke_invite_token", { p_token_id: data.id });
          toast(t("inviteRevoked"), "success");
          closeSheet();
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      };
    } catch (err) {
      toast((err && err.message) || t("errorGeneric"), "error");
    }
  }

  async function openGroupInviteForConversation(conversationId) {
    try {
      var data = await createInvite("group_invite", conversationId);
      var url = inviteUrl(data.token);
      var html =
        '<p class="hint">' +
        escapeHtml(t("inviteLink")) +
        "</p>" +
        '<input type="text" readonly value="' +
        escapeHtml(url) +
        '" />' +
        '<div class="row">' +
        '<button type="button" class="messenger-cta" id="hmGInvCopy">Copy</button>' +
        '<button type="button" class="messenger-cta secondary" id="hmGInvRevoke">' +
        escapeHtml(t("revokeInvite")) +
        "</button>" +
        '<button type="button" class="messenger-cta secondary" id="hmGInvClose">' +
        escapeHtml(t("cancel")) +
        "</button></div>";
      var sheet = openSheet(t("inviteLink"), html);
      sheet.querySelector("#hmGInvClose").onclick = closeSheet;
      sheet.querySelector("#hmGInvCopy").onclick = function () {
        if (navigator.clipboard) navigator.clipboard.writeText(url);
        toast(t("done"), "success");
      };
      sheet.querySelector("#hmGInvRevoke").onclick = async function () {
        await rpc("havkar_revoke_invite_token", { p_token_id: data.id });
        toast(t("inviteRevoked"), "success");
        closeSheet();
      };
      return data;
    } catch (err) {
      toast((err && err.message) || t("errorGeneric"), "error");
      return null;
    }
  }

  async function openCreatePoll(conversationId) {
    var html =
      '<input type="text" id="hmPollQ" maxlength="240" placeholder="' +
      escapeHtml(t("poll")) +
      '" />' +
      '<input type="text" id="hmPollA" placeholder="A" />' +
      '<input type="text" id="hmPollB" placeholder="B" />' +
      '<input type="text" id="hmPollC" placeholder="C (optional)" />' +
      '<div class="row">' +
      '<button type="button" class="messenger-cta" id="hmPollCreate">' +
      escapeHtml(t("createPoll")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmPollCancel">' +
      escapeHtml(t("cancel")) +
      "</button></div>";
    var sheet = openSheet(t("createPoll"), html);
    sheet.querySelector("#hmPollCancel").onclick = closeSheet;
    sheet.querySelector("#hmPollCreate").onclick = async function () {
      try {
        var opts = [
          sheet.querySelector("#hmPollA").value,
          sheet.querySelector("#hmPollB").value,
          sheet.querySelector("#hmPollC").value
        ].filter(function (x) {
          return String(x || "").trim();
        });
        var poll = await rpc("havkar_create_poll", {
          p_conversation_id: conversationId,
          p_question: sheet.querySelector("#hmPollQ").value,
          p_options: opts,
          p_allow_multiple: false
        });
        var text =
          "[havkar-poll]" +
          JSON.stringify({
            v: 1,
            id: poll.id,
            q: poll.question,
            options: poll.options
          });
        if (typeof global.sendChatMessage === "function") {
          await global.sendChatMessage(text);
        } else if (typeof global.sendMessage === "function") {
          await global.sendMessage(text);
        }
        toast(t("done"), "success");
        closeSheet();
      } catch (err) {
        toast((err && err.message) || t("errorGeneric"), "error");
      }
    };
  }

  async function uploadStoryMedia(file) {
    var client = await getClient();
    var user = await currentUser();
    if (!client || !user || !file) throw new Error("no_client");
    if (file.size > 15 * 1024 * 1024) throw new Error("file_too_large");
    var mime = String(file.type || "").toLowerCase();
    var kind = "photo";
    if (mime.indexOf("video/") === 0) kind = "video";
    else if (mime.indexOf("image/") === 0) kind = "photo";
    else throw new Error("unsupported_media");
    var safe = String(file.name || "story")
      .replace(/[^\w.\-]+/g, "_")
      .slice(0, 80);
    var path = String(user.id) + "/stories/" + Date.now() + "-" + safe;
    var up = await client.storage.from("messenger-social").upload(path, file, {
      upsert: false,
      contentType: file.type || "application/octet-stream"
    });
    if (up.error) throw up.error;
    return { path: path, kind: kind };
  }

  async function signedStoryMediaUrl(mediaPath) {
    if (!mediaPath) return null;
    var client = await getClient();
    if (!client) return null;
    try {
      var signed = await client.storage
        .from("messenger-social")
        .createSignedUrl(mediaPath, 60 * 60);
      return (signed && signed.data && signed.data.signedUrl) || null;
    } catch (_e) {
      return null;
    }
  }

  async function openStoriesPanel() {
    var html =
      '<div class="row">' +
      '<button type="button" class="messenger-cta" data-life="48">' +
      escapeHtml(t("storyLifetime48")) +
      "</button>" +
      '<button type="button" class="messenger-cta" data-life="72">' +
      escapeHtml(t("storyLifetime72")) +
      "</button></div>" +
      '<div class="hm-story-kind-row" id="hmStoryAudience">' +
      '<label class="on" data-aud="contacts">' +
      escapeHtml(t("storyAudienceContacts")) +
      "</label>" +
      '<label data-aud="close">' +
      escapeHtml(t("storyAudienceClose")) +
      "</label>" +
      '<label data-aud="everyone_selected">' +
      escapeHtml(t("storyAudienceSelected")) +
      "</label></div>" +
      '<div class="row"><button type="button" class="messenger-cta secondary" id="hmStoryManageClose">' +
      escapeHtml(t("storyAudienceClose") || "Close friends") +
      "</button></div>" +
      '<div id="hmCloseFriendsList" hidden></div>' +
      '<div class="hm-story-kind-row">' +
      '<label class="on" data-kind="text">' +
      escapeHtml(t("storyText")) +
      '<input type="radio" name="hmStoryKind" value="text" checked hidden /></label>' +
      '<label data-kind="photo">' +
      escapeHtml(t("storyPhoto")) +
      '<input type="radio" name="hmStoryKind" value="photo" hidden /></label>' +
      '<label data-kind="video">' +
      escapeHtml(t("storyVideo")) +
      '<input type="radio" name="hmStoryKind" value="video" hidden /></label>' +
      "</div>" +
      '<textarea id="hmStoryBody" rows="3" maxlength="2000" placeholder="' +
      escapeHtml(t("publishStory")) +
      '"></textarea>' +
      '<input type="file" id="hmStoryMedia" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" hidden />' +
      '<div class="row">' +
      '<button type="button" class="messenger-cta secondary" id="hmStoryPickMedia">' +
      escapeHtml(t("chooseMedia")) +
      "</button>" +
      '<button type="button" class="messenger-cta" id="hmStoryPublish">' +
      escapeHtml(t("publishStory")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmStoryArchiveBtn">' +
      escapeHtml(t("storyArchive")) +
      "</button>" +
      '<button type="button" class="messenger-cta secondary" id="hmStoryClose">' +
      escapeHtml(t("cancel")) +
      "</button></div>" +
      '<p class="hint" id="hmStoryMediaName"></p>' +
      '<div id="hmStoryList" class="hm-story-rail"></div>' +
      '<div id="hmStoryArchiveList"></div>';
    var sheet = openSheet(t("stories"), html);
    var life = 48;
    var kind = "text";
    var audience = "contacts";
    var pickedFile = null;
    sheet.querySelectorAll("[data-aud]").forEach(function (lab) {
      lab.addEventListener("click", function () {
        audience = lab.getAttribute("data-aud") || "contacts";
        if (audience !== "contacts" && audience !== "close" && audience !== "everyone_selected") {
          audience = "contacts";
        }
        sheet.querySelectorAll("[data-aud]").forEach(function (x) {
          x.classList.toggle("on", x === lab);
        });
      });
    });
    async function paintCloseFriends() {
      var host = sheet.querySelector("#hmCloseFriendsList");
      if (!host) return;
      host.hidden = false;
      host.innerHTML = "<p class='hint'>…</p>";
      try {
        var client = await getClient();
        var user = await currentUser();
        if (!client || !user) {
          host.innerHTML = "";
          return;
        }
        var res = await client
          .from("messenger_contacts")
          .select("contact_user_id,display_name,is_close_friend")
          .eq("owner_id", user.id)
          .order("display_name", { ascending: true })
          .limit(80);
        var rows = res.data || [];
        host.innerHTML = rows.length
          ? rows
              .map(function (r) {
                var label = r.display_name || String(r.contact_user_id).slice(0, 8);
                return (
                  '<label class="hm-social-hit" style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
                  "<span>" +
                  escapeHtml(label) +
                  '</span><input type="checkbox" data-close-uid="' +
                  escapeHtml(String(r.contact_user_id)) +
                  '"' +
                  (r.is_close_friend ? " checked" : "") +
                  " /></label>"
                );
              })
              .join("")
          : "<p class='hint'>—</p>";
        host.querySelectorAll("[data-close-uid]").forEach(function (inp) {
          inp.addEventListener("change", async function () {
            try {
              await rpc("havkar_set_close_friend", {
                p_contact_user_id: inp.getAttribute("data-close-uid"),
                p_is_close: !!inp.checked
              });
              toast(t("done"), "success");
            } catch (err) {
              toast((err && err.message) || t("errorGeneric"), "error");
              inp.checked = !inp.checked;
            }
          });
        });
      } catch (err) {
        host.innerHTML =
          "<p class='hint'>" + escapeHtml((err && err.message) || t("errorGeneric")) + "</p>";
      }
    }
    var manageClose = sheet.querySelector("#hmStoryManageClose");
    if (manageClose) {
      manageClose.addEventListener("click", function () {
        paintCloseFriends();
      });
    }
    sheet.querySelectorAll("[data-life]").forEach(function (b) {
      b.addEventListener("click", function () {
        life = Number(b.getAttribute("data-life")) || 48;
        sheet.querySelectorAll("[data-life]").forEach(function (x) {
          x.style.outline = "";
        });
        b.style.outline = "2px solid var(--hm-accent,#1a7f4b)";
      });
    });
    sheet.querySelector('[data-life="48"]').style.outline = "2px solid var(--hm-accent,#1a7f4b)";
    (async function loadStoryPrefs() {
      try {
        var client = await getClient();
        var user = await currentUser();
        if (!client || !user) return;
        var res = await client
          .from("messenger_story_prefs")
          .select("default_lifetime_hours")
          .eq("user_id", user.id)
          .maybeSingle();
        var hours = res && res.data && Number(res.data.default_lifetime_hours);
        if (hours !== 48 && hours !== 72) return;
        life = hours;
        sheet.querySelectorAll("[data-life]").forEach(function (x) {
          x.style.outline =
            String(x.getAttribute("data-life")) === String(hours)
              ? "2px solid var(--hm-accent,#1a7f4b)"
              : "";
        });
      } catch (_loadPrefs) {}
    })();
    sheet.querySelectorAll(".hm-story-kind-row label").forEach(function (lab) {
      lab.addEventListener("click", function () {
        kind = lab.getAttribute("data-kind") || "text";
        sheet.querySelectorAll(".hm-story-kind-row label").forEach(function (x) {
          x.classList.toggle("on", x === lab);
        });
        if (kind === "text") {
          pickedFile = null;
          sheet.querySelector("#hmStoryMedia").value = "";
          sheet.querySelector("#hmStoryMediaName").textContent = "";
        }
      });
    });
    sheet.querySelector("#hmStoryPickMedia").onclick = function () {
      var accept =
        kind === "video"
          ? "video/mp4,video/webm"
          : "image/jpeg,image/png,image/webp,image/gif";
      var input = sheet.querySelector("#hmStoryMedia");
      input.setAttribute("accept", accept);
      input.click();
    };
    sheet.querySelector("#hmStoryMedia").onchange = function (ev) {
      pickedFile = (ev.target.files && ev.target.files[0]) || null;
      sheet.querySelector("#hmStoryMediaName").textContent = pickedFile
        ? pickedFile.name
        : "";
      if (pickedFile) {
        kind =
          String(pickedFile.type || "").indexOf("video/") === 0 ? "video" : "photo";
        sheet.querySelectorAll(".hm-story-kind-row label").forEach(function (x) {
          x.classList.toggle("on", x.getAttribute("data-kind") === kind);
        });
      }
    };
    sheet.querySelector("#hmStoryClose").onclick = closeSheet;
    sheet.querySelector("#hmStoryPublish").onclick = async function () {
      try {
        var body = sheet.querySelector("#hmStoryBody").value;
        var mediaPath = null;
        var pubKind = kind;
        if (kind === "photo" || kind === "video") {
          if (!pickedFile) {
            toast(t("chooseMedia"), "error");
            return;
          }
          var uploaded = await uploadStoryMedia(pickedFile);
          mediaPath = uploaded.path;
          pubKind = uploaded.kind;
        }
        await rpc("havkar_publish_story", {
          p_kind: pubKind,
          p_body: body,
          p_media_path: mediaPath,
          p_audience: audience,
          p_hide_user_ids: [],
          p_lifetime_hours: life
        });
        try {
          var client = await getClient();
          var user = await currentUser();
          if (client && user) {
            await client.from("messenger_story_prefs").upsert(
              {
                user_id: user.id,
                default_lifetime_hours: life,
                archive_enabled: true,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id" }
            );
          }
        } catch (_prefs) {}
        toast(t("done"), "success");
        pickedFile = null;
        sheet.querySelector("#hmStoryMedia").value = "";
        sheet.querySelector("#hmStoryMediaName").textContent = "";
        sheet.querySelector("#hmStoryBody").value = "";
        refreshStoriesRail(sheet.querySelector("#hmStoryList"));
        var homeRail = $("hmHomeStoryRail");
        if (homeRail) refreshStoriesRail(homeRail);
      } catch (err) {
        toast((err && err.message) || t("errorGeneric"), "error");
      }
    };
    sheet.querySelector("#hmStoryArchiveBtn").onclick = function () {
      refreshStoryArchive(sheet.querySelector("#hmStoryArchiveList"));
    };
    refreshStoriesRail(sheet.querySelector("#hmStoryList"));
  }

  async function refreshStoriesRail(host) {
    if (!host) return;
    var client = await getClient();
    var user = await currentUser();
    if (!client || !user) {
      host.innerHTML = "";
      return;
    }
    try {
      // Best-effort expire via API (service) — requires session bearer; non-blocking
      client.auth
        .getSession()
        .then(function (sessRes) {
          var tok =
            sessRes &&
            sessRes.data &&
            sessRes.data.session &&
            sessRes.data.session.access_token;
          if (!tok) return;
          return fetch("/api/messenger-social", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + tok
            },
            body: JSON.stringify({ action: "messenger_social_expire_stories" })
          });
        })
        .catch(function () {});

      var res = await client
        .from("messenger_stories")
        .select("id,owner_id,kind,body,media_path,expires_at,created_at")
        .is("deleted_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(40);
      if (res.error) throw res.error;
      var rows = res.data || [];
      host.innerHTML = rows
        .map(function (s) {
          var leftMs = new Date(s.expires_at).getTime() - Date.now();
          var leftH = Math.max(0, Math.round(leftMs / 3600000));
          var mark =
            s.kind === "photo" ? "📷" : s.kind === "video" ? "🎬" : String(s.body || "?").slice(0, 1).toUpperCase();
          return (
            '<button type="button" class="hm-story-chip" data-story="' +
            escapeHtml(s.id) +
            '"><div class="av">' +
            escapeHtml(mark) +
            '</div><div class="nm">' +
            leftH +
            "h</div></button>"
          );
        })
        .join("");
      host.querySelectorAll("[data-story]").forEach(function (b) {
        b.addEventListener("click", function () {
          openStoryViewer(b.getAttribute("data-story"), rows);
        });
      });
    } catch (_e) {
      host.innerHTML = "";
    }
  }

  async function openStoryViewer(storyId, cache) {
    var story = (cache || []).find(function (s) {
      return String(s.id) === String(storyId);
    });
    var client = await getClient();
    var user = await currentUser();
    if (client && user) {
      try {
        await client.from("messenger_story_views").upsert(
          { story_id: storyId, viewer_id: user.id, viewed_at: new Date().toISOString() },
          { onConflict: "story_id,viewer_id" }
        );
      } catch (_e) {}
    }
    var body = (story && story.body) || "";
    var mediaHtml = "";
    if (story && story.media_path) {
      var url = await signedStoryMediaUrl(story.media_path);
      if (url) {
        if (story.kind === "video") {
          mediaHtml =
            '<video class="hm-story-media" src="' +
            escapeHtml(url) +
            '" controls playsinline autoplay></video>';
        } else {
          mediaHtml =
            '<img class="hm-story-media" src="' +
            escapeHtml(url) +
            '" alt="" />';
        }
      }
    }
    var viewersHtml = "";
    if (story && user && String(story.owner_id) === String(user.id) && client) {
      try {
        var vr = await client
          .from("messenger_story_views")
          .select("viewer_id,viewed_at")
          .eq("story_id", storyId)
          .order("viewed_at", { ascending: false })
          .limit(50);
        viewersHtml =
          "<p class=\"hint\">" +
          escapeHtml(t("viewers")) +
          ": " +
          ((vr.data && vr.data.length) || 0) +
          "</p>";
      } catch (_e) {}
    }
    var ownerActions = "";
    if (story && user && String(story.owner_id) === String(user.id)) {
      ownerActions =
        '<button type="button" class="messenger-cta danger" id="hmStoryDelete">' +
        escapeHtml(t("deleteForever")) +
        "</button>";
    }
    var reactRow =
      '<div class="row hm-story-react-row">' +
      ["👍", "❤️", "😂", "😮", "😢", "🙏"]
        .map(function (em) {
          return (
            '<button type="button" class="messenger-cta secondary hm-story-react" data-story-react="' +
            em +
            '">' +
            em +
            "</button>"
          );
        })
        .join("") +
      "</div>";
  var replyBtn =
      story && user && String(story.owner_id) !== String(user.id)
        ? '<button type="button" class="messenger-cta" id="hmStoryReply">' +
          escapeHtml(t("replyToStory") || "Reply") +
          "</button>"
        : "";
    var html =
      mediaHtml +
      "<p>" +
      escapeHtml(body) +
      "</p>" +
      viewersHtml +
      reactRow +
      '<div class="row">' +
      replyBtn +
      ownerActions +
      '<button type="button" class="messenger-cta secondary" id="hmStoryViewClose">' +
      escapeHtml(t("done")) +
      "</button></div>";
    var sheet = openSheet(t("stories"), html);
    sheet.querySelector("#hmStoryViewClose").onclick = closeSheet;
    sheet.querySelectorAll("[data-story-react]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        try {
          await rpc("havkar_react_messenger_story", {
            p_story_id: storyId,
            p_reaction: btn.getAttribute("data-story-react")
          });
          toast(t("done"), "success");
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      });
    });
    var del = sheet.querySelector("#hmStoryDelete");
    if (del) {
      del.onclick = async function () {
        if (!window.confirm(t("deleteForever") + "?")) return;
        try {
          await rpc("havkar_delete_messenger_story", { p_story_id: storyId });
          toast(t("done"), "success");
          closeSheet();
          var homeRail = $("hmHomeStoryRail");
          if (homeRail) refreshStoriesRail(homeRail);
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      };
    }
    var rep = sheet.querySelector("#hmStoryReply");
    if (rep && story && story.owner_id) {
      rep.onclick = async function () {
        try {
          var dm = await rpc("havkar_get_or_create_personal_dm", {
            p_peer_id: story.owner_id
          });
          var conv =
            (dm && (dm.id || dm.conversation_id)) ||
            (Array.isArray(dm) ? dm[0] && (dm[0].id || dm[0].conversation_id) : null);
          if (!conv) throw new Error("dm_unavailable");
          closeSheet();
          if (typeof global.openConversation === "function") {
            await global.openConversation(conv);
          }
          var input = $("messageInput");
          if (input) {
            input.value =
              (t("replyToStory") ? t("replyToStory") + ": " : "↩ ") +
              String(body || "").slice(0, 200);
            input.focus();
          }
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      };
    }
  }

  async function refreshStoryArchive(host) {
    if (!host) return;
    var client = await getClient();
    var user = await currentUser();
    if (!client || !user) return;
    var res = await client
      .from("messenger_story_archive")
      .select("id,kind,body,media_path,archived_at")
      .is("permanently_deleted_at", null)
      .order("archived_at", { ascending: false })
      .limit(30);
    if (res.error) {
      host.innerHTML = "<p class=\"hint\">" + escapeHtml(res.error.message) + "</p>";
      return;
    }
    host.innerHTML = (res.data || [])
      .map(function (a) {
        var label =
          (a.kind === "photo" || a.kind === "video" ? "[" + a.kind + "] " : "") +
          String(a.body || "").slice(0, 80);
        return (
          '<div class="hm-social-hit"><strong>' +
          escapeHtml(label || a.kind || "story") +
          '</strong><div class="row" style="margin-top:6px">' +
          '<button type="button" class="messenger-cta" data-republish="' +
          escapeHtml(a.id) +
          '" data-life="48">' +
          escapeHtml(t("republish")) +
          " 48h</button>" +
          '<button type="button" class="messenger-cta" data-republish="' +
          escapeHtml(a.id) +
          '" data-life="72">' +
          escapeHtml(t("republish")) +
          " 72h</button>" +
          '<button type="button" class="messenger-cta secondary" data-purge="' +
          escapeHtml(a.id) +
          '">' +
          escapeHtml(t("deleteForever")) +
          "</button></div></div>"
        );
      })
      .join("");
    host.querySelectorAll("[data-republish]").forEach(function (b) {
      b.addEventListener("click", async function () {
        try {
          await rpc("havkar_republish_archived_story", {
            p_archive_id: b.getAttribute("data-republish"),
            p_lifetime_hours: Number(b.getAttribute("data-life")) || 48
          });
          toast(t("done"), "success");
          var homeRail = $("hmHomeStoryRail");
          if (homeRail) refreshStoriesRail(homeRail);
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      });
    });
    host.querySelectorAll("[data-purge]").forEach(function (b) {
      b.addEventListener("click", async function () {
        try {
          await client
            .from("messenger_story_archive")
            .update({ permanently_deleted_at: new Date().toISOString() })
            .eq("id", b.getAttribute("data-purge"));
          toast(t("done"), "success");
          refreshStoryArchive(host);
        } catch (err) {
          toast((err && err.message) || t("errorGeneric"), "error");
        }
      });
    });
  }

  async function refreshCommunitiesList() {
    var grid = $("hmCommunityGrid");
    if (!grid) return;
    var client = await getClient();
    var user = await currentUser();
    if (!client || !user) return;
    try {
      var res = await client
        .from("messenger_communities")
        .select("id,title,description,announce_conversation_id")
        .order("updated_at", { ascending: false })
        .limit(24);
      if (res.error || !(res.data || []).length) return;
      var extra = document.createElement("div");
      extra.id = "hmCommunityLiveList";
      extra.style.cssText = "display:grid;gap:8px;margin-top:12px";
      extra.innerHTML = (res.data || [])
        .map(function (c) {
          return (
            '<div class="hm-community-tile-wrap"><button type="button" class="hm-community-tile" data-hm-live-community="' +
            escapeHtml(c.id) +
            '" data-announce="' +
            escapeHtml(c.announce_conversation_id || "") +
            '" style="--c:#2ee54d"><strong>' +
            escapeHtml(c.title) +
            "</strong><span>" +
            escapeHtml(c.description || "") +
            '</span></button><button type="button" class="hm-community-admin-btn" data-hm-community-admin="' +
            escapeHtml(c.id) +
            '" title="' +
            escapeHtml(t("communityTitle")) +
            '">⚙</button></div>'
          );
        })
        .join("");
      var old = $("hmCommunityLiveList");
      if (old) old.remove();
      grid.parentNode.appendChild(extra);
      extra.querySelectorAll("[data-hm-live-community]").forEach(function (b) {
        b.addEventListener("click", function () {
          var aid = b.getAttribute("data-announce");
          if (aid && typeof global.openConversation === "function") global.openConversation(aid);
        });
      });
      extra.querySelectorAll("[data-hm-community-admin]").forEach(function (b) {
        b.addEventListener("click", function (ev) {
          ev.stopPropagation();
          var cid = b.getAttribute("data-hm-community-admin");
          if (
            cid &&
            global.HAVKAR_MESSENGER_COMMUNITY_ADMIN &&
            typeof global.HAVKAR_MESSENGER_COMMUNITY_ADMIN.openCommunityAdmin === "function"
          ) {
            global.HAVKAR_MESSENGER_COMMUNITY_ADMIN.openCommunityAdmin(cid);
          }
        });
      });
    } catch (_e) {}
  }

  async function startLiveLocationSession(conversationId, lat, lng, durationMin, accuracy) {
    var row = await rpc("havkar_start_live_location", {
      p_conversation_id: conversationId,
      p_lat: lat,
      p_lng: lng,
      p_duration_minutes: durationMin || 15,
      p_accuracy_m: accuracy == null ? null : accuracy
    });
    LIVE_SESSION = row;
    return row;
  }

  async function stopLiveLocationSession(sessionId) {
    var id = sessionId || (LIVE_SESSION && LIVE_SESSION.id);
    if (!id) return { ok: true, stopped: false };
    var out = await rpc("havkar_stop_live_location", { p_session_id: id });
    if (LIVE_WATCH != null && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(LIVE_WATCH);
      } catch (_e) {}
      LIVE_WATCH = null;
    }
    LIVE_SESSION = null;
    return out;
  }

  function patchLiveLocationHooks() {
    // Enhance existing chat.html live location with DB session stop.
    var stopBtn = $("stopLiveLocationBtn");
    if (stopBtn && stopBtn.dataset.hmSocialLive !== "1") {
      stopBtn.dataset.hmSocialLive = "1";
      stopBtn.addEventListener(
        "click",
        function () {
          stopLiveLocationSession().catch(function () {});
        },
        true
      );
    }
  }

  function applyMenuI18n() {
    document.querySelectorAll("[data-hm-social-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-hm-social-i18n");
      if (key) el.textContent = t(key);
    });
    var nc = $("hmNewContactBtn");
    if (nc) nc.setAttribute("aria-label", t("newContact"));
    var ng = $("hmNewGroupBtn");
    if (ng) {
      var span = ng.querySelector("span");
      if (span) span.textContent = t("newGroup");
    }
    var inv = $("hmInviteFriendsBtn");
    if (inv) {
      var s2 = inv.querySelector("span");
      if (s2) s2.textContent = t("inviteFriends");
    }
    var menuBtn = $("hmNewChatMenuBtn");
    if (menuBtn) menuBtn.setAttribute("aria-label", t("newGroup"));
    var pollBtn = $("hmSheetPoll");
    if (pollBtn) {
      pollBtn.hidden = false;
      pollBtn.removeAttribute("aria-hidden");
      pollBtn.title = t("createPoll");
      var pollLabel = pollBtn.childNodes[pollBtn.childNodes.length - 1];
      // keep icon; set text via title only
    }
  }

  function injectNewChatMenuButton() {
    ensureStyles();
    var header =
      document.querySelector("#listScreen .messenger-header, #listScreen .hm-list-header, #conversationList") ||
      null;
    var actions = document.querySelector(".messenger-action-strip");
    if ($("hmNewChatMenuBtn")) {
      applyMenuI18n();
      return;
    }
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "hmNewChatMenuBtn";
    btn.className = "messenger-action-btn";
    btn.innerHTML =
      '<i class="fas fa-pen-to-square" aria-hidden="true"></i><span data-hm-social-i18n="newGroup">' +
      escapeHtml(t("newGroup")) +
      "</span>";
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      openNewMenu();
    });
    if (actions) {
      actions.insertBefore(btn, actions.firstChild);
    } else if (header) {
      header.appendChild(btn);
    }
    applyMenuI18n();
  }

  function wireOverrides() {
    // Replace stub new-contact / new-group handlers with real flows (capture phase).
    document.addEventListener(
      "click",
      function (ev) {
        var tEl = ev.target;
        if (!tEl || !tEl.closest) return;
        if (tEl.closest("#hmNewContactBtn")) {
          ev.preventDefault();
          ev.stopPropagation();
          openNewContact();
          return;
        }
        if (tEl.closest("#hmNewGroupBtn") || tEl.closest("#actionGroup")) {
          ev.preventDefault();
          ev.stopPropagation();
          openNewGroup();
          return;
        }
        if (tEl.closest("#hmInviteFriendsBtn")) {
          ev.preventDefault();
          ev.stopPropagation();
          openAppInvite();
          return;
        }
        if (tEl.closest("#hmSheetPoll")) {
          var convId =
            (global.state && global.state.activeConversationId) ||
            (global.state && global.state.currentConversationId) ||
            null;
          if (!convId) {
            try {
              var q = new URLSearchParams(location.search || "");
              convId = q.get("conversation_id");
            } catch (_e) {}
          }
          if (convId) {
            ev.preventDefault();
            ev.stopPropagation();
            openCreatePoll(convId);
          }
          return;
        }
      },
      true
    );

    // Expose create-group modal override for chat.html openCreateGroupModal
    global.openCreateGroupModal = function () {
      openNewGroup();
    };
  }

  function mountStoryRailOnHome() {
    ensureStyles();
    if ($("hmHomeStoryRail")) return;
    var filters = $("hmFilterTabs");
    if (!filters || !filters.parentNode) return;
    var rail = document.createElement("div");
    rail.id = "hmHomeStoryRail";
    rail.className = "hm-story-rail";
    rail.setAttribute("aria-label", t("stories"));
    filters.parentNode.insertBefore(rail, filters);
    refreshStoriesRail(rail);
  }

  function boot() {
    ensureStyles();
    injectNewChatMenuButton();
    wireOverrides();
    patchLiveLocationHooks();
    applyMenuI18n();
    mountStoryRailOnHome();
    refreshCommunitiesList();
    consumePendingInviteFromUrl();
    setTimeout(consumePendingInviteFromStorage, 2500);
    // Re-apply i18n when language buttons change
    document.addEventListener("click", function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest("[data-hm-lang]")) {
        setTimeout(applyMenuI18n, 50);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  global.HAVKAR_MESSENGER_SOCIAL = {
    openNewMenu: openNewMenu,
    openNewContact: openNewContact,
    openNewGroup: openNewGroup,
    openNewCommunity: openNewCommunity,
    openAppInvite: openAppInvite,
    openQrInvite: openQrInvite,
    openQrScan: openQrScan,
    redeemInviteToken: redeemInviteToken,
    openGroupInviteForConversation: openGroupInviteForConversation,
    openCreatePoll: openCreatePoll,
    openStoriesPanel: openStoriesPanel,
    startLiveLocationSession: startLiveLocationSession,
    stopLiveLocationSession: stopLiveLocationSession,
    refreshStoriesRail: refreshStoriesRail,
    refreshCommunitiesList: refreshCommunitiesList,
    applyMenuI18n: applyMenuI18n,
    t: t
  };
})(typeof window !== "undefined" ? window : globalThis);
