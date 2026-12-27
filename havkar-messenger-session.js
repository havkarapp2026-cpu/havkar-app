/**
 * HAVKAR Messenger session helpers:
 * jump-to-latest, durable outbox, presence heartbeat, translation prefs,
 * image compression, receipt rank. No secrets. No message bodies in logs.
 */
(function (root) {
  "use strict";

  var OUTBOX_KEY = "havkar_chat_outbox_v2";
  var OUTBOX_KEY_V1 = "havkar_chat_outbox_v1";
  var PREFS_KEY = "havkar_chat_conv_translate_v1";
  var DEVICE_KEY = "havkar_messenger_device_id";
  var HEARTBEAT_MS = 3000;
  var STALE_MS = 7000;
  var PRESENCE_POLL_MS = 1000;
  var NEAR_BOTTOM_PX = 72;

  var jumpUnread = 0;
  var jumpWired = false;
  var heartbeatTimer = null;
  var presencePollTimer = null;
  var presenceClient = null;
  var presenceUserId = null;
  var lastPeerPresence = null;
  var presenceReq = 0;
  var presenceApplied = 0;
  var presenceClosing = false;
  var presenceSeqKey = "havkar_presence_heartbeat_seq";

  function $(id) {
    return document.getElementById(id);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function deviceId() {
    try {
      var existing = localStorage.getItem(DEVICE_KEY);
      if (existing) return existing;
      var created =
        (root.crypto && crypto.randomUUID && crypto.randomUUID()) ||
        "dev-" + Date.now() + "-" + Math.random().toString(16).slice(2);
      localStorage.setItem(DEVICE_KEY, created);
      return created;
    } catch (_e) {
      return "dev-session";
    }
  }

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (_e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_e) {}
  }

  function migrateOutboxV1() {
    var v2 = readJson(OUTBOX_KEY, []);
    if (!Array.isArray(v2)) v2 = [];
    var v1 = readJson(OUTBOX_KEY_V1, []);
    if (Array.isArray(v1) && v1.length) {
      v1.forEach(function (item) {
        if (!item || !item.conversationId || !item.text) return;
        v2.push({
          clientMessageId:
            item.clientMessageId ||
            ((root.crypto && crypto.randomUUID && crypto.randomUUID()) ||
              "legacy-" + Date.now()),
          conversationId: String(item.conversationId),
          text: String(item.text),
          queuedAt: item.queuedAt || nowIso(),
          status: "pending"
        });
      });
      try {
        localStorage.removeItem(OUTBOX_KEY_V1);
      } catch (_e) {}
    }
    writeJson(OUTBOX_KEY, v2.slice(-80));
    return v2;
  }

  function readOutbox() {
    var rows = readJson(OUTBOX_KEY, null);
    if (!Array.isArray(rows)) rows = migrateOutboxV1();
    return rows.filter(function (row) {
      return row && row.conversationId && row.text && row.clientMessageId;
    });
  }

  function writeOutbox(rows) {
    writeJson(OUTBOX_KEY, (rows || []).slice(-80));
  }

  function upsertOutbox(item) {
    var rows = readOutbox();
    var found = false;
    rows = rows.map(function (row) {
      if (String(row.clientMessageId) === String(item.clientMessageId)) {
        found = true;
        return Object.assign({}, row, item);
      }
      return row;
    });
    if (!found) rows.push(item);
    writeOutbox(rows);
    return rows;
  }

  function removeOutbox(clientMessageId) {
    writeOutbox(
      readOutbox().filter(function (row) {
        return String(row.clientMessageId) !== String(clientMessageId);
      })
    );
  }

  function receiptRank(state) {
    if (state === "failed") return -1;
    if (state === "sending") return 0;
    if (state === "sent") return 1;
    if (state === "delivered") return 2;
    if (state === "read") return 3;
    return 1;
  }

  function mergeReceipt(prev, next) {
    var a = receiptRank(prev);
    var b = receiptRank(next);
    return b >= a ? next : prev;
  }

  function messagesBox() {
    return $("chatMessages");
  }

  function isNearBottom(box) {
    box = box || messagesBox();
    if (!box) return true;
    return box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_BOTTOM_PX;
  }

  function jumpButton() {
    return $("hmJumpLatest");
  }

  function renderJump() {
    var btn = jumpButton();
    var countEl = $("hmJumpLatestCount");
    if (!btn) return;
    var away = !isNearBottom();
    btn.hidden = !away;
    btn.setAttribute("aria-hidden", away ? "false" : "true");
    if (countEl) {
      if (away && jumpUnread > 0) {
        countEl.hidden = false;
        countEl.textContent = jumpUnread > 99 ? "99+" : String(jumpUnread);
      } else {
        countEl.hidden = true;
        countEl.textContent = "";
      }
    }
    placeJumpForKeyboard();
  }

  function placeJumpForKeyboard() {
    var btn = jumpButton();
    if (!btn) return;
    var offset = 84;
    try {
      var vv = root.visualViewport;
      if (vv) {
        var covered = Math.max(0, root.innerHeight - vv.height - vv.offsetTop);
        offset = 84 + covered;
      }
    } catch (_e) {}
    btn.style.bottom = offset + "px";
  }

  function jumpToLatest() {
    var box = messagesBox();
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    jumpUnread = 0;
    renderJump();
    try {
      root.dispatchEvent(new CustomEvent("havkar-jump-latest"));
    } catch (_e) {}
  }

  function noteIncoming(fromSelf) {
    if (fromSelf) {
      if (isNearBottom()) jumpToLatest();
      else renderJump();
      return;
    }
    if (isNearBottom()) {
      jumpUnread = 0;
    } else {
      jumpUnread += 1;
    }
    renderJump();
  }

  function wireJump() {
    if (jumpWired) return;
    var box = messagesBox();
    var btn = jumpButton();
    if (!box || !btn) return;
    jumpWired = true;
    box.addEventListener(
      "scroll",
      function () {
        if (isNearBottom(box)) jumpUnread = 0;
        renderJump();
      },
      { passive: true }
    );
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      jumpToLatest();
    });
    if (root.visualViewport) {
      root.visualViewport.addEventListener("resize", placeJumpForKeyboard);
      root.visualViewport.addEventListener("scroll", placeJumpForKeyboard);
    }
    root.addEventListener("resize", placeJumpForKeyboard);
    renderJump();
  }

  function prefsStore() {
    var all = readJson(PREFS_KEY, {});
    return all && typeof all === "object" ? all : {};
  }

  function prefsId(userId, conversationId) {
    return String(userId || "anon") + ":" + String(conversationId || "");
  }

  function defaultPrefs(uiLang) {
    return {
      writeLang: uiLang || "fa",
      targetLang: uiLang || "fa",
      autoDetectSource: true,
      useContactLangTarget: false,
      autoTranslate: true
    };
  }

  function loadLocalPrefs(userId, conversationId, uiLang) {
    var all = prefsStore();
    var saved = all[prefsId(userId, conversationId)];
    var base = defaultPrefs(uiLang);
    if (!saved || typeof saved !== "object") return base;
    return {
      writeLang: saved.writeLang || base.writeLang,
      targetLang: saved.targetLang || base.targetLang,
      autoDetectSource: saved.autoDetectSource !== false,
      useContactLangTarget: saved.useContactLangTarget === true,
      autoTranslate: saved.autoTranslate !== false
    };
  }

  function saveLocalPrefs(userId, conversationId, prefs) {
    var all = prefsStore();
    all[prefsId(userId, conversationId)] = {
      writeLang: prefs.writeLang,
      targetLang: prefs.targetLang,
      autoDetectSource: prefs.autoDetectSource !== false,
      useContactLangTarget: prefs.useContactLangTarget === true,
      autoTranslate: prefs.autoTranslate !== false
    };
    writeJson(PREFS_KEY, all);
  }

  async function loadServerPrefs(client, userId, conversationId) {
    if (!client || !userId || !conversationId) return null;
    try {
      var q = await client
        .from("messenger_conversation_prefs")
        .select(
          "write_lang,target_lang,auto_detect_source,use_contact_lang_target,auto_translate"
        )
        .eq("user_id", userId)
        .eq("conversation_id", conversationId)
        .maybeSingle();
      if (q.error || !q.data) return null;
      return {
        writeLang: q.data.write_lang,
        targetLang: q.data.target_lang,
        autoDetectSource: q.data.auto_detect_source !== false,
        useContactLangTarget: q.data.use_contact_lang_target === true,
        autoTranslate: q.data.auto_translate !== false
      };
    } catch (_e) {
      return null;
    }
  }

  var prefsSaveChain = Promise.resolve();
  var prefsSaveLatest = {};

  function saveServerPrefs(client, userId, conversationId, prefs) {
    if (!client || !userId || !conversationId) return Promise.resolve();
    var key = prefsId(userId, conversationId);
    var snapshot = {
      writeLang: prefs && prefs.writeLang,
      targetLang: prefs && prefs.targetLang,
      autoDetectSource: !prefs || prefs.autoDetectSource !== false,
      useContactLangTarget: !!(prefs && prefs.useContactLangTarget),
      autoTranslate: !prefs || prefs.autoTranslate !== false
    };
    prefsSaveLatest[key] = snapshot;
    prefsSaveChain = prefsSaveChain.catch(function () {}).then(function () {
      var latest = prefsSaveLatest[key];
      if (!latest) return null;
      return client.from("messenger_conversation_prefs").upsert({
        user_id: userId,
        conversation_id: conversationId,
        write_lang: latest.writeLang || null,
        target_lang: latest.targetLang || null,
        auto_detect_source: latest.autoDetectSource !== false,
        use_contact_lang_target: latest.useContactLangTarget === true,
        auto_translate: latest.autoTranslate !== false,
        updated_at: nowIso()
      });
    }).catch(function () {});
    return prefsSaveChain;
  }

  function compressImageFile(file) {
    return new Promise(function (resolve) {
      if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || "")) {
        resolve(file);
        return;
      }
      if (file.size < 280 * 1024) {
        resolve(file);
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var maxEdge = 1920;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, maxEdge / Math.max(w, h, 1));
          var canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          var outType = file.type === "image/png" ? "image/jpeg" : file.type || "image/jpeg";
          var quality = file.size > 2.5 * 1024 * 1024 ? 0.8 : 0.86;
          canvas.toBlob(
            function (blob) {
              URL.revokeObjectURL(url);
              if (!blob || blob.size >= file.size * 0.98) {
                resolve(file);
                return;
              }
              var name = String(file.name || "photo.jpg").replace(/\.(png|webp)$/i, ".jpg");
              resolve(
                new File([blob], name, {
                  type: blob.type || outType,
                  lastModified: Date.now()
                })
              );
            },
            outType,
            quality
          );
        } catch (_err) {
          URL.revokeObjectURL(url);
          resolve(file);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  function supabaseConfig() {
    try {
      if (typeof root.HAVKAR_RESOLVE_SUPABASE_CONFIG === "function") {
        return root.HAVKAR_RESOLVE_SUPABASE_CONFIG();
      }
    } catch (_e) {}
    return root.HAVKAR_SUPABASE_CONFIG || null;
  }

  function accessToken() {
    try {
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (!key || key.indexOf("-auth-token") === -1) continue;
        var parsed = JSON.parse(localStorage.getItem(key) || "null");
        var token =
          (parsed && parsed.access_token) ||
          (parsed && parsed.currentSession && parsed.currentSession.access_token) ||
          "";
        if (token) return token;
      }
    } catch (_e) {}
    return "";
  }

  function nextHeartbeatSeq() {
    var next = 1;
    try {
      next = Number(localStorage.getItem(presenceSeqKey) || "0") + 1;
      if (!isFinite(next) || next < 1) next = 1;
      localStorage.setItem(presenceSeqKey, String(next));
    } catch (_e) {}
    return next;
  }

  function heartbeatKeepalive(offline) {
    var cfg = supabaseConfig();
    var token = accessToken();
    if (!token || !presenceUserId) return;
    var seq = nextHeartbeatSeq();
    var payload = {
      p_device_id: deviceId(),
      p_offline: !!offline,
      p_seq: seq
    };
    try {
      root.fetch("/api/messenger-presence", {
        method: "POST",
        keepalive: true,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          deviceId: payload.p_device_id,
          offline: payload.p_offline,
          seq: payload.p_seq
        })
      }).catch(function () {});
    } catch (_sameOrigin) {}
    if (!cfg || !cfg.url || !cfg.publishableKey) return;
    try {
      root.fetch(String(cfg.url).replace(/\/$/, "") + "/rest/v1/rpc/havkar_presence_heartbeat", {
        method: "POST",
        keepalive: true,
        headers: {
          apikey: cfg.publishableKey,
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      }).catch(function () {});
    } catch (_e) {}
  }

  async function heartbeat(offline) {
    if (!presenceClient || !presenceUserId) return;
    if (!offline && presenceClosing) return;
    try {
      await presenceClient.rpc("havkar_presence_heartbeat", {
        p_device_id: deviceId(),
        p_offline: !!offline,
        p_seq: nextHeartbeatSeq()
      });
    } catch (_e) {}
  }

  function markPresenceClosing() {
    presenceClosing = true;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startPresence(client, userId) {
    presenceClient = client;
    presenceUserId = userId;
    presenceClosing = false;
    heartbeat(false);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(function () {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        heartbeat(false);
      }
    }, HEARTBEAT_MS);
  }

  function stopPresence(markOffline) {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (presencePollTimer) {
      clearInterval(presencePollTimer);
      presencePollTimer = null;
    }
    if (markOffline) {
      heartbeatKeepalive(true);
      heartbeat(true);
    }
  }

  async function fetchPeerPresence(peerId) {
    if (!presenceClient || !peerId) return null;
    try {
      var res = await presenceClient.rpc("havkar_get_peer_presence", {
        p_peer_id: peerId
      });
      if (res.error) return null;
      return res.data || null;
    } catch (_e) {
      return null;
    }
  }

  function peerLooksOnline(row) {
    if (!row || row.online !== true || row.hidden === true) return false;
    var seen = Date.parse(row.last_seen_at || "");
    if (seen && Date.now() - seen > STALE_MS) return false;
    return true;
  }

  function formatLastSeen(iso, lang) {
    if (!iso) return "";
    var then = new Date(iso).getTime();
    if (!then) return "";
    var delta = Math.max(0, Date.now() - then);
    var mins = Math.round(delta / 60000);
    function ui(key, fallback) {
      try {
        if (typeof root.hmUiText === "function") return root.hmUiText(key, fallback);
      } catch (_ui) {}
      var pack = root.HAVKAR_MESSENGER_UI_I18N && root.HAVKAR_MESSENGER_UI_I18N[lang];
      return (pack && pack[key]) || fallback;
    }
    function fill(template, token, value) {
      return String(template || "").replace(token, String(value));
    }
    if (mins < 1) return ui("lastSeenJustNow", lang === "fa" ? "آخرین بازدید همین الان" : "Last seen just now");
    if (mins < 60) {
      return fill(
        ui("lastSeenMinutes", lang === "fa" ? "آخرین بازدید {n} دقیقه پیش" : "Last seen {n} min ago"),
        "{n}",
        mins
      );
    }
    var hours = Math.round(mins / 60);
    if (hours < 24) {
      return fill(
        ui("lastSeenHours", lang === "fa" ? "آخرین بازدید {n} ساعت پیش" : "Last seen {n} h ago"),
        "{n}",
        hours
      );
    }
    var locale = lang === "fa" ? "fa-IR" : undefined;
    return fill(
      ui("lastSeenDate", lang === "fa" ? "آخرین بازدید {when}" : "Last seen {when}"),
      "{when}",
      new Date(iso).toLocaleString(locale)
    );
  }

  function staleOnlineAfterOffline(row) {
    if (!lastPeerPresence || lastPeerPresence.online !== false || !row || row.online !== true) return false;
    var prev = Date.parse(lastPeerPresence.last_seen_at || "") || 0;
    var next = Date.parse(row.last_seen_at || "") || 0;
    return !next || next <= prev;
  }

  function refreshPeerPresence(peerId, onUpdate) {
    var req = ++presenceReq;
    return fetchPeerPresence(peerId).then(function (row) {
      if (!row || req < presenceApplied) return row;
      if (staleOnlineAfterOffline(row)) return lastPeerPresence;
      presenceApplied = req;
      lastPeerPresence = row;
      if (typeof onUpdate === "function") onUpdate(row);
      return row;
    });
  }

  function startPeerPresencePoll(peerId, onUpdate) {
    if (presencePollTimer) clearInterval(presencePollTimer);
    if (!peerId) return;
    var tick = function () {
      refreshPeerPresence(peerId, onUpdate);
    };
    tick();
    presencePollTimer = setInterval(tick, PRESENCE_POLL_MS);
  }

  function bindLifecycle() {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        markPresenceClosing();
        heartbeatKeepalive(true);
        heartbeat(true);
      } else if (presenceClient && presenceUserId) {
        startPresence(presenceClient, presenceUserId);
      } else {
        presenceClosing = false;
        heartbeat(false);
      }
    });
    root.addEventListener("pagehide", function () {
      markPresenceClosing();
      heartbeatKeepalive(true);
      heartbeat(true);
    });
    root.addEventListener("beforeunload", function () {
      markPresenceClosing();
      heartbeatKeepalive(true);
    });
    root.addEventListener("online", function () {
      presenceClosing = false;
      heartbeat(false);
    });
    root.addEventListener("offline", function () {
      markPresenceClosing();
      heartbeatKeepalive(true);
      heartbeat(true);
    });
  }

  function boot() {
    migrateOutboxV1();
    wireJump();
    bindLifecycle();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  root.HAVKAR_MESSENGER_SESSION = {
    NEAR_BOTTOM_PX: NEAR_BOTTOM_PX,
    STALE_MS: STALE_MS,
    peerLooksOnline: peerLooksOnline,
    isNearBottom: isNearBottom,
    noteIncoming: noteIncoming,
    jumpToLatest: jumpToLatest,
    renderJump: renderJump,
    wireJump: wireJump,
    readOutbox: readOutbox,
    upsertOutbox: upsertOutbox,
    removeOutbox: removeOutbox,
    receiptRank: receiptRank,
    mergeReceipt: mergeReceipt,
    loadLocalPrefs: loadLocalPrefs,
    saveLocalPrefs: saveLocalPrefs,
    loadServerPrefs: loadServerPrefs,
    saveServerPrefs: saveServerPrefs,
    compressImageFile: compressImageFile,
    startPresence: startPresence,
    stopPresence: stopPresence,
    fetchPeerPresence: fetchPeerPresence,
    refreshPeerPresence: refreshPeerPresence,
    startPeerPresencePoll: startPeerPresencePoll,
    formatLastSeen: formatLastSeen,
    heartbeat: heartbeat,
    deviceId: deviceId,
    lastPeerPresence: function () {
      return lastPeerPresence;
    }
  };
})(window);
