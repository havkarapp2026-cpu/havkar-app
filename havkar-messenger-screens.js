/**
 * HAVKAR Messenger — full-screen panels (Contacts / Channels / Settings / Call shells)
 * Dual-Inbox list stays the Chats tab. No fake live E2E calling.
 */
(function (global) {
  "use strict";

  var LS_SETTINGS = "havkar_messenger_settings_v1";
  var LS_CHANNELS = "havkar_messenger_channel_ids_v1";

  function $(id) {
    return document.getElementById(id);
  }

  function readSettings() {
    try {
      return JSON.parse(localStorage.getItem(LS_SETTINGS) || "{}") || {};
    } catch (_e) {
      return {};
    }
  }

  function writeSettings(next) {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(next || {}));
    } catch (_e) {}
  }

  function readChannelIds() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_CHANNELS) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_e) {
      return [];
    }
  }

  function writeChannelIds(ids) {
    try {
      localStorage.setItem(LS_CHANNELS, JSON.stringify(ids || []));
    } catch (_e) {}
  }

  function markChannelConversation(id) {
    if (!id) return;
    var ids = readChannelIds();
    if (ids.indexOf(id) === -1) {
      ids.push(id);
      writeChannelIds(ids);
    }
  }

  function isChannelConversation(conv) {
    if (!conv) return false;
    var ids = readChannelIds();
    if (ids.indexOf(conv.id) !== -1) return true;
    var title = String(conv.title || "");
    return /^#/.test(title) || /\[channel\]/i.test(title);
  }

  var panels = [
    "messageList",
    "hmContactsScreen",
    "hmChannelsScreen",
    "hmSettingsScreen",
    "hmCallsScreen"
  ];

  function hideAllPanels() {
    panels.forEach(function (id) {
      var el = $(id);
      if (el) el.hidden = true;
    });
    document.querySelectorAll(".hm-nav-item").forEach(function (btn) {
      btn.classList.remove("active");
      btn.setAttribute("aria-current", "false");
    });
  }

  function showPanel(panelId, navId) {
    hideAllPanels();
    var el = $(panelId);
    if (el) el.hidden = false;
    var nav = $(navId);
    if (nav) {
      nav.classList.add("active");
      nav.setAttribute("aria-current", "page");
    }
    if (panelId === "hmContactsScreen") refreshContacts();
    if (panelId === "hmChannelsScreen") refreshChannels();
    if (panelId === "hmSettingsScreen") refreshSettings();
    if (panelId === "hmCallsScreen") refreshCallsHub();
  }

  function goChats() {
    hideAllPanels();
    var list = $("messageList");
    if (list) list.hidden = false;
    var nav = $("hmNavChats");
    if (nav) {
      nav.classList.add("active");
      nav.setAttribute("aria-current", "page");
    }
  }

  async function getClient() {
    return global.supabaseClient || null;
  }

  async function currentUser() {
    var client = await getClient();
    if (!client) return null;
    try {
      var res = await client.auth.getUser();
      return res && res.data && res.data.user ? res.data.user : null;
    } catch (_e) {
      return null;
    }
  }

  function avatarLetter(name) {
    var s = String(name || "?").trim();
    return (s.charAt(0) || "?").toUpperCase();
  }

  function contactRowHtml(item) {
    var name = item.name || item.email || "کاربر HAVKAR";
    var sub = item.subtitle || item.email || "";
    var online = item.online ? '<span class="hm-online-dot" title="آنلاین"></span>' : "";
    return (
      '<button type="button" class="hm-person-row" data-user-id="' +
      String(item.id || "") +
      '" data-display-name="' +
      String(name).replace(/"/g, "&quot;") +
      '">' +
      '<span class="hm-avatar">' +
      avatarLetter(name) +
      online +
      "</span>" +
      '<span class="hm-person-meta"><strong>' +
      escapeHtml(name) +
      "</strong><span>" +
      escapeHtml(sub) +
      "</span></span>" +
      '<i class="fas fa-comment-dots hm-row-action" aria-hidden="true"></i>' +
      "</button>"
    );
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function refreshContacts() {
    var list = $("hmContactsList");
    var empty = $("hmContactsEmpty");
    if (!list) return;
    list.innerHTML = '<div class="hm-loading"><i class="fas fa-circle-notch fa-spin"></i> در حال بارگذاری مخاطبان…</div>';
    var user = await currentUser();
    if (!user) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent = "برای دیدن مخاطبان وارد شوید.";
      }
      return;
    }
    if (empty) empty.hidden = true;

    var peers = [];
    try {
      var convs =
        (global.state && Array.isArray(global.state.conversations) && global.state.conversations) ||
        [];
      var seen = {};
      convs.forEach(function (c) {
        if (!c || c.is_group) return;
        var other =
          c.buyer_id === user.id ? c.seller_id : c.seller_id === user.id ? c.buyer_id : null;
        if (!other || seen[other]) return;
        seen[other] = true;
        peers.push({
          id: other,
          name: c._peerName || c.title || "مخاطب",
          subtitle: "گفت‌وگوی اخیر · Personal/Market",
          online: false
        });
      });
    } catch (_e) {}

    var q = ($("hmContactsSearch") && $("hmContactsSearch").value) || "";
    q = String(q).trim();
    if (q.length >= 2) {
      try {
        var client = await getClient();
        if (client) {
          var rpc = await client.rpc("havkar_search_messenger_users", { p_query: q });
          if (!rpc.error && Array.isArray(rpc.data)) {
            rpc.data.forEach(function (u) {
              peers.unshift({
                id: u.id || u.user_id,
                name: u.display_name || u.full_name || u.email || "کاربر",
                subtitle: u.email || "نتیجه جست‌وجو",
                online: !!u.is_online
              });
            });
          }
        }
      } catch (_e2) {}
    }

    if (!peers.length) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent =
          "مخاطبی نیست. جست‌وجو کنید یا از «مخاطب جدید» کاربر HAVKAR را پیدا کنید.";
      }
      return;
    }
    if (empty) empty.hidden = true;
    list.innerHTML = peers.map(contactRowHtml).join("");
  }

  async function refreshChannels() {
    var list = $("hmChannelsList");
    var empty = $("hmChannelsEmpty");
    if (!list) return;
    list.innerHTML = '<div class="hm-loading"><i class="fas fa-circle-notch fa-spin"></i> بارگذاری کانال‌ها…</div>';
    var user = await currentUser();
    var rows = [];
    try {
      var convs =
        (global.state && Array.isArray(global.state.conversations) && global.state.conversations) ||
        [];
      convs.forEach(function (c) {
        if (!c) return;
        if (isChannelConversation(c) || (c.is_group && /^#|کانال|channel/i.test(String(c.title || "")))) {
          rows.push({
            id: c.id,
            title: c.title || "کانال",
            members: "گروه/کانال شما",
            verified: false
          });
        }
      });
    } catch (_e) {}

    // Official discover entry — not ref demo data; opens create/follow flow
    rows.unshift({
      id: "__official__",
      title: "HAVKAR Official",
      members: "کانال رسمی · دنبال‌کردن با ساخت گفت‌وگوی کانال",
      verified: true
    });

    if (!user) {
      list.innerHTML =
        '<div class="hm-channel-card official"><div class="hm-channel-icon">H</div><div><strong>HAVKAR Official</strong><span>پس از ورود می‌توانید کانال بسازید یا دنبال کنید</span></div></div>';
      if (empty) empty.hidden = true;
      return;
    }

    list.innerHTML = rows
      .map(function (r) {
        return (
          '<button type="button" class="hm-channel-card' +
          (r.verified ? " official" : "") +
          '" data-channel-id="' +
          escapeHtml(r.id) +
          '">' +
          '<div class="hm-channel-icon">' +
          (r.verified ? "✓" : avatarLetter(r.title)) +
          "</div>" +
          "<div><strong>" +
          escapeHtml(r.title) +
          (r.verified ? ' <i class="fas fa-circle-check" style="color:var(--hm-accent)"></i>' : "") +
          "</strong><span>" +
          escapeHtml(r.members) +
          "</span></div></button>"
        );
      })
      .join("");
    if (empty) empty.hidden = rows.length > 1;
  }

  function refreshSettings() {
    var s = readSettings();
    var map = {
      hmSetMsgNotif: s.msgNotif !== false,
      hmSetCallNotif: s.callNotif !== false,
      hmSetGroupNotif: s.groupNotif !== false,
      hmSetPreview: s.preview !== false,
      hmSetAppLock: !!s.appLock
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) el.checked = map[id];
    });
    var nameEl = $("hmSettingsName");
    var subEl = $("hmSettingsSub");
    currentUser().then(function (user) {
      if (!nameEl) return;
      if (!user) {
        nameEl.textContent = "مهمان";
        if (subEl) subEl.textContent = "وارد نشده · برای همگام‌سازی تنظیمات وارد شوید";
        return;
      }
      nameEl.textContent =
        (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) ||
        user.email ||
        "کاربر HAVKAR";
      if (subEl) subEl.textContent = user.email || user.id;
    });
  }

  async function refreshCallsHub() {
    var statusEl = $("hmCallsHubStatus");
    var hist = $("hmCallHistoryList");
    if (statusEl) statusEl.textContent = "در حال بررسی وضعیت…";
    try {
      var res = await fetch("/api/messenger-calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "messenger_calls_status" })
      });
      var body = await res.json();
      if (statusEl) {
        if (body && body.authorized_test_sessions_allowed) {
          statusEl.innerHTML =
            '<i class="fas fa-vial"></i> Preview allowlist READY · Production OFF · E2E فقط با دستور Owner';
          statusEl.className = "hm-call-status ready";
        } else {
          statusEl.innerHTML =
            '<i class="fas fa-lock"></i> تماس زنده مسدود تا تأیید Owner / E2E';
          statusEl.className = "hm-call-status blocked";
        }
      }
    } catch (_e) {
      if (statusEl) {
        statusEl.textContent = "وضعیت تماس در دسترس نیست";
        statusEl.className = "hm-call-status blocked";
      }
    }

    if (!hist) return;
    hist.innerHTML = '<div class="hm-loading">بارگذاری تاریخچه…</div>';
    var user = await currentUser();
    var rows = [];
    try {
      var client = await getClient();
      if (client && user) {
        var q = await client
          .from("messenger_call_sessions")
          .select("id,modality,status,created_at,ended_at,caller_id,callee_id,conversation_id")
          .order("created_at", { ascending: false })
          .limit(40);
        if (!q.error && Array.isArray(q.data)) rows = q.data;
      }
    } catch (_e2) {}

    if (!rows.length) {
      hist.innerHTML =
        '<div class="hm-empty-block"><i class="fas fa-phone-slash"></i><p>هنوز تاریخچه تماسی نیست. صفحات تماس آمادهٔ ظاهر هستند؛ E2E زنده شروع نمی‌شود مگر Owner بگوید.</p></div>';
      return;
    }
    hist.innerHTML = rows
      .map(function (r) {
        var dir = r.caller_id === (user && user.id) ? "خروجی" : "ورودی";
        var mod = r.modality === "video" ? "تصویری" : "صوتی";
        return (
          '<div class="hm-call-row" data-filter-status="' +
          escapeHtml(r.status || "") +
          '" data-filter-dir="' +
          (r.caller_id === (user && user.id) ? "out" : "in") +
          '">' +
          '<i class="fas ' +
          (r.modality === "video" ? "fa-video" : "fa-phone") +
          '"></i>' +
          "<div><strong>" +
          escapeHtml(mod + " · " + dir) +
          "</strong><span>" +
          escapeHtml(String(r.status || "")) +
          " · " +
          escapeHtml(r.created_at || "") +
          "</span></div></div>"
        );
      })
      .join("");
  }

  function openCallShell(mode) {
    var shell = $("hmCallShell");
    if (!shell) return;
    shell.hidden = false;
    shell.setAttribute("data-mode", mode || "voice");
    var title = $("hmCallShellTitle");
    var grid = $("hmCallShellGrid");
    var pip = $("hmCallShellPip");
    var avatar = $("hmCallShellAvatar");
    if (mode === "video") {
      if (title) title.textContent = "تماس تصویری";
      if (grid) grid.hidden = true;
      if (pip) pip.hidden = false;
      if (avatar) avatar.hidden = true;
    } else if (mode === "group") {
      if (title) title.textContent = "تماس گروهی";
      if (grid) {
        grid.hidden = false;
        grid.innerHTML = [1, 2, 3, 4]
          .map(function (i) {
            return '<div class="hm-call-tile">شرکت‌کننده ' + i + "</div>";
          })
          .join("");
      }
      if (pip) pip.hidden = true;
      if (avatar) avatar.hidden = true;
    } else {
      if (title) title.textContent = "تماس صوتی";
      if (grid) grid.hidden = true;
      if (pip) pip.hidden = true;
      if (avatar) avatar.hidden = false;
    }
    var note = $("hmCallShellNote");
    if (note) {
      note.textContent =
        "پوستهٔ واقعی UI · رسانه زنده E2E فقط پس از دستور Owner · کنترل‌ها محلی کار می‌کنند";
    }
  }

  function closeCallShell() {
    var shell = $("hmCallShell");
    if (shell) shell.hidden = true;
    ["hmCallMute", "hmCallCam", "hmCallSpeaker"].forEach(function (id) {
      var b = $(id);
      if (b) b.classList.remove("off");
    });
  }

  function openAttachSheet() {
    var sheet = $("hmAttachSheet");
    if (sheet) sheet.hidden = false;
  }

  function closeAttachSheet() {
    var sheet = $("hmAttachSheet");
    if (sheet) sheet.hidden = true;
  }

  function openVoiceRecorder() {
    var ov = $("hmVoiceRecorder");
    if (!ov) return;
    ov.hidden = false;
    ov.setAttribute("data-recording", "0");
    var t = $("hmVoiceTimer");
    if (t) t.textContent = "0:00";
  }

  function closeVoiceRecorder() {
    var ov = $("hmVoiceRecorder");
    if (ov) ov.hidden = true;
    stopVoiceCapture();
  }

  var mediaRecorder = null;
  var mediaChunks = [];
  var mediaStream = null;
  var voiceTimer = null;
  var voiceSeconds = 0;

  function stopVoiceCapture() {
    try {
      if (voiceTimer) clearInterval(voiceTimer);
      voiceTimer = null;
      if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
      if (mediaStream) mediaStream.getTracks().forEach(function (t) { t.stop(); });
    } catch (_e) {}
    mediaRecorder = null;
    mediaStream = null;
    mediaChunks = [];
  }

  async function startVoiceCapture() {
    stopVoiceCapture();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (typeof showToast === "function") showToast("ضبط صدا در این مرورگر پشتیبانی نمی‌شود", "error");
      return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaChunks = [];
      mediaRecorder = new MediaRecorder(mediaStream);
      mediaRecorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) mediaChunks.push(ev.data);
      };
      mediaRecorder.onstop = async function () {
        if (!mediaChunks.length) return;
        var blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType || "audio/webm" });
        var file = new File([blob], "voice-" + Date.now() + ".webm", { type: blob.type });
        var input = $("attachAudioInput");
        if (input && typeof DataTransfer !== "undefined") {
          try {
            var dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            input.dispatchEvent(new Event("change", { bubbles: true }));
          } catch (_e) {
            if (typeof showToast === "function") {
              showToast("فایل صوتی آماده شد ولی اتصال خودکار آپلود ممکن نشد — از منوی پیوست Voice استفاده کنید", "info");
            }
          }
        }
        closeVoiceRecorder();
      };
      mediaRecorder.start();
      voiceSeconds = 0;
      var ov = $("hmVoiceRecorder");
      if (ov) ov.setAttribute("data-recording", "1");
      voiceTimer = setInterval(function () {
        voiceSeconds += 1;
        var m = Math.floor(voiceSeconds / 60);
        var s = voiceSeconds % 60;
        var t = $("hmVoiceTimer");
        if (t) t.textContent = m + ":" + String(s).padStart(2, "0");
      }, 1000);
    } catch (_e2) {
      if (typeof showToast === "function") showToast("دسترسی میکروفون رد شد", "error");
    }
  }

  function bind() {
    document.body.addEventListener("click", function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest("[data-hm-nav]") : null;
      if (t) {
        var tab = t.getAttribute("data-hm-nav");
        if (tab === "chats") goChats();
        else if (tab === "calls") showPanel("hmCallsScreen", "hmNavCalls");
        else if (tab === "contacts") showPanel("hmContactsScreen", "hmNavContacts");
        else if (tab === "channels") showPanel("hmChannelsScreen", "hmNavChannels");
        else if (tab === "settings") showPanel("hmSettingsScreen", "hmNavSettings");
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmContactsSearchBtn")) {
        refreshContacts();
        return;
      }
      var crow = ev.target.closest && ev.target.closest(".hm-person-row");
      if (crow && crow.getAttribute("data-user-id")) {
        var uid = crow.getAttribute("data-user-id");
        if (typeof openOrCreateDirectConversation === "function") {
          openOrCreateDirectConversation(uid);
          goChats();
        } else if (typeof showToast === "function") {
          showToast("گفت‌وگو با این کاربر از فهرست اصلی باز می‌شود", "info");
        }
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmNewContactBtn")) {
        var search = $("hmContactsSearch");
        if (search) {
          search.focus();
          if (typeof showToast === "function") showToast("نام یا ایمیل HAVKAR را جست‌وجو کنید", "info");
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmInviteFriendsBtn")) {
        var shareData = {
          title: "HAVKAR Messenger",
          text: "به پیام‌رسان HAVKAR بپیوندید",
          url: location.origin + "/chat.html"
        };
        if (navigator.share) navigator.share(shareData).catch(function () {});
        else if (navigator.clipboard) {
          navigator.clipboard.writeText(shareData.url);
          if (typeof showToast === "function") showToast("لینک کپی شد", "success");
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmNewGroupBtn")) {
        if ($("actionGroup")) $("actionGroup").click();
        goChats();
        return;
      }

      var ch = ev.target.closest && ev.target.closest(".hm-channel-card");
      if (ch) {
        var cid = ch.getAttribute("data-channel-id");
        if (cid && cid !== "__official__" && typeof openConversation === "function") {
          openConversation(cid);
        } else if (typeof showToast === "function") {
          showToast("برای ساخت کانال واقعی از «کانال جدید» استفاده کنید", "info");
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCreateChannelBtn")) {
        createChannelFlow();
        return;
      }

      document.querySelectorAll(".hm-settings-toggle input").forEach(function () {});
      var toggle = ev.target.closest && ev.target.closest(".hm-settings-toggle input");
      if (toggle && toggle.id) {
        var s = readSettings();
        if (toggle.id === "hmSetMsgNotif") s.msgNotif = toggle.checked;
        if (toggle.id === "hmSetCallNotif") s.callNotif = toggle.checked;
        if (toggle.id === "hmSetGroupNotif") s.groupNotif = toggle.checked;
        if (toggle.id === "hmSetPreview") s.preview = toggle.checked;
        if (toggle.id === "hmSetAppLock") s.appLock = toggle.checked;
        writeSettings(s);
        if (toggle.id === "hmSetMsgNotif" && toggle.checked && global.Notification) {
          Notification.requestPermission().catch(function () {});
        }
        return;
      }

      if (ev.target.closest && ev.target.closest("[data-open-call-shell]")) {
        openCallShell(ev.target.closest("[data-open-call-shell]").getAttribute("data-open-call-shell"));
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallShellEnd")) {
        closeCallShell();
        return;
      }
      ["hmCallMute", "hmCallCam", "hmCallSpeaker"].forEach(function (id) {
        if (ev.target.closest && ev.target.closest("#" + id)) {
          var b = $(id);
          if (b) b.classList.toggle("off");
        }
      });

      if (ev.target.closest && ev.target.closest("#hmAttachSheetClose")) closeAttachSheet();
      if (ev.target.closest && ev.target.closest("#hmAttachSheetBackdrop")) closeAttachSheet();

      if (ev.target.closest && ev.target.closest("#hmVoiceRecClose")) closeVoiceRecorder();
      if (ev.target.closest && ev.target.closest("#hmVoiceRecStart")) startVoiceCapture();
      if (ev.target.closest && ev.target.closest("#hmVoiceRecSend")) {
        if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
        else closeVoiceRecorder();
      }
      if (ev.target.closest && ev.target.closest("#hmVoiceRecDelete")) {
        stopVoiceCapture();
        closeVoiceRecorder();
      }

      var filterBtn = ev.target.closest && ev.target.closest("[data-call-filter]");
      if (filterBtn) {
        var f = filterBtn.getAttribute("data-call-filter");
        document.querySelectorAll("[data-call-filter]").forEach(function (b) {
          b.classList.toggle("on", b === filterBtn);
        });
        document.querySelectorAll(".hm-call-row").forEach(function (row) {
          var st = row.getAttribute("data-filter-status") || "";
          var dir = row.getAttribute("data-filter-dir") || "";
          var show = true;
          if (f === "missed") show = /missed|rejected|failed/i.test(st);
          else if (f === "out") show = dir === "out";
          else if (f === "in") show = dir === "in";
          row.hidden = !show;
        });
      }
    });

    var search = $("hmContactsSearch");
    if (search) {
      var timer = null;
      search.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(refreshContacts, 280);
      });
    }

    // Enhance existing attach button to open rich sheet
    var attachBtn = $("attachMenuButton");
    if (attachBtn) {
      attachBtn.addEventListener(
        "click",
        function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          openAttachSheet();
        },
        true
      );
    }

    // Mic button next to send — open recorder
    var mic = $("hmMicButton");
    if (mic) {
      mic.addEventListener("click", function () {
        openVoiceRecorder();
      });
    }

    // Sheet actions map to existing attach handlers
    var map = [
      ["hmSheetPhoto", "attachImageBtn"],
      ["hmSheetFile", "attachFileBtn"],
      ["hmSheetAudio", "attachAudioBtn"],
      ["hmSheetLoc", "attachLocationBtn"],
      ["hmSheetLive", "attachLiveLocationBtn"]
    ];
    map.forEach(function (pair) {
      var a = $(pair[0]);
      var b = $(pair[1]);
      if (a && b) {
        a.addEventListener("click", function () {
          closeAttachSheet();
          b.click();
        });
      }
    });
    var cam = $("hmSheetCamera");
    if (cam) {
      cam.addEventListener("click", function () {
        closeAttachSheet();
        var input = $("attachImageInput");
        if (input) {
          input.setAttribute("capture", "environment");
          input.click();
          setTimeout(function () {
            input.removeAttribute("capture");
          }, 500);
        }
      });
    }
    var sheetVoice = $("hmSheetVoiceRec");
    if (sheetVoice) {
      sheetVoice.addEventListener("click", function () {
        closeAttachSheet();
        openVoiceRecorder();
      });
    }

    // Chat header call buttons open shells (no E2E auto-start)
    ["chatVoiceCallButton", "actionVoice"].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener(
          "click",
          function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            openCallShell("voice");
          },
          true
        );
      }
    });
    ["chatVideoCallButton", "actionVideo"].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener(
          "click",
          function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            openCallShell("video");
          },
          true
        );
      }
    });
  }

  async function createChannelFlow() {
    var user = await currentUser();
    if (!user) {
      if (typeof showToast === "function") showToast("برای ساخت کانال وارد شوید", "info");
      return;
    }
    var title = window.prompt("نام کانال (با # شروع شود)", "#HAVKAR");
    if (!title) return;
    title = String(title).trim();
    if (!/^#/.test(title)) title = "#" + title;
    var client = await getClient();
    if (!client) return;
    try {
      var ins = await client
        .from("conversations")
        .insert({
          is_group: true,
          title: title,
          buyer_id: user.id,
          seller_id: user.id,
          inbox_kind: "personal"
        })
        .select("id,title,is_group")
        .single();
      if (ins.error) throw ins.error;
      markChannelConversation(ins.data.id);
      try {
        await client.from("conversation_participants").insert({
          conversation_id: ins.data.id,
          user_id: user.id,
          role: "owner"
        });
      } catch (_e) {}
      if (typeof loadConversations === "function") await loadConversations();
      refreshChannels();
      if (typeof showToast === "function") showToast("کانال ساخته شد", "success");
    } catch (err) {
      if (typeof showToast === "function") {
        showToast((err && err.message) || "ساخت کانال ممکن نشد", "error");
      }
    }
  }

  // Expose channel marker for list filters
  global.HAVKAR_MESSENGER_SCREENS = {
    goChats: goChats,
    showPanel: showPanel,
    isChannelConversation: isChannelConversation,
    markChannelConversation: markChannelConversation,
    openCallShell: openCallShell,
    openAttachSheet: openAttachSheet,
    openVoiceRecorder: openVoiceRecorder
  };

    function watchChatScreen() {
    var chat = document.getElementById('chatScreen');
    if (!chat) return;
    var sync = function () {
      var open = false;
      try {
        var st = window.getComputedStyle(chat);
        open = st.display === 'flex' || st.display === 'block';
        if (chat.hidden) open = false;
      } catch (_e) {}
      document.body.classList.toggle('hm-chat-open', !!open);
    };
    sync();
    new MutationObserver(sync).observe(chat, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  }

  function applyDeepLink() {
    try {
      var params = new URLSearchParams(location.search || "");
      var panel = String(params.get("panel") || "").toLowerCase();
      if (!panel && location.hash) panel = String(location.hash.replace(/^#/, "")).toLowerCase();
      if (panel === "contacts") showPanel("hmContactsScreen", "hmNavContacts");
      else if (panel === "channels") showPanel("hmChannelsScreen", "hmNavChannels");
      else if (panel === "settings") showPanel("hmSettingsScreen", "hmNavSettings");
      else if (panel === "calls") showPanel("hmCallsScreen", "hmNavCalls");
    } catch (_e) {}
  }

  function boot() {
    bind();
    applyDeepLink();
    watchChatScreen();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
