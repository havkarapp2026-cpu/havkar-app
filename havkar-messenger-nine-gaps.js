/**
 * HAVKAR Messenger — nine-gaps client helpers (Preview #371 tip j+)
 * Multi-select + message pin + chat pin/mute/archive + call multi-tab lease.
 */
(function (global) {
  "use strict";

  var BUILD = "hm-wa-20261213r";
  var selectedIds = Object.create(null);
  var selectMode = false;
  var callLeaseChannel = null;
  var callLeaseId = "lease-" + Math.random().toString(36).slice(2);
  var callLeaseLeader = true;
  var callLeaseActiveElsewhere = false;
  var flagsCache = Object.create(null);

  function sc() {
    return global.supabaseClient || null;
  }

  function toast(msg, kind) {
    if (typeof global.showToast === "function") global.showToast(msg, kind || "info");
  }

  function selectedCount() {
    return Object.keys(selectedIds).length;
  }

  function clearSelection() {
    selectedIds = Object.create(null);
    selectMode = false;
    document.querySelectorAll(".message.hm-msg-selected").forEach(function (el) {
      el.classList.remove("hm-msg-selected");
    });
    syncSelectBar();
  }

  function syncSelectBar() {
    var bar = document.getElementById("hmMsgSelectBar");
    if (!bar) return;
    var n = selectedCount();
    if (!selectMode || n === 0) {
      bar.hidden = true;
      bar.setAttribute("aria-hidden", "true");
      return;
    }
    bar.hidden = false;
    bar.setAttribute("aria-hidden", "false");
    var countEl = document.getElementById("hmMsgSelectCount");
    if (countEl) countEl.textContent = String(n) + " انتخاب";
  }

  function ensureSelectBar() {
    if (document.getElementById("hmMsgSelectBar")) return;
    var host = document.getElementById("chatScreen") || document.body;
    var bar = document.createElement("div");
    bar.id = "hmMsgSelectBar";
    bar.className = "hm-msg-select-bar";
    bar.hidden = true;
    bar.innerHTML =
      '<span id="hmMsgSelectCount">0 انتخاب</span>' +
      '<button type="button" id="hmMsgSelectForward">ارسال</button>' +
      '<button type="button" id="hmMsgSelectDelete">حذف</button>' +
      '<button type="button" id="hmMsgSelectPin">سنجاق</button>' +
      '<button type="button" id="hmMsgSelectClear">لغو</button>';
    host.appendChild(bar);
    bar.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.id) return;
      if (t.id === "hmMsgSelectClear") {
        clearSelection();
        return;
      }
      if (t.id === "hmMsgSelectForward") {
        bulkForward();
        return;
      }
      if (t.id === "hmMsgSelectDelete") {
        bulkDelete();
        return;
      }
      if (t.id === "hmMsgSelectPin") {
        bulkPin(true);
      }
    });
  }

  function enterSelectMode(messageId) {
    ensureSelectBar();
    selectMode = true;
    if (messageId) toggleSelect(messageId, true);
    syncSelectBar();
  }

  function toggleSelect(messageId, forceOn) {
    var id = String(messageId || "");
    if (!id) return;
    var row = document.querySelector('[data-message-id="' + id + '"]');
    if (forceOn || !selectedIds[id]) {
      selectedIds[id] = true;
      if (row) row.classList.add("hm-msg-selected");
    } else {
      delete selectedIds[id];
      if (row) row.classList.remove("hm-msg-selected");
    }
    if (!selectedCount()) {
      selectMode = false;
    } else {
      selectMode = true;
    }
    syncSelectBar();
  }

  function bulkDelete() {
    var client = sc();
    if (!client) return;
    var ids = Object.keys(selectedIds);
    if (!ids.length) return;
    if (!window.confirm("حذف " + ids.length + " پیام برای همه؟")) return;
    var done = 0;
    var fail = 0;
    ids.forEach(function (id) {
      client
        .rpc("havkar_soft_delete_chat_message", { p_message_id: id })
        .then(function (res) {
          if (res.error) fail += 1;
          else {
            done += 1;
            var row = document.querySelector('[data-message-id="' + id + '"]');
            if (row) {
              var text = row.querySelector(".message-text");
              if (text) text.textContent = "این پیام حذف شد";
            }
          }
          if (done + fail >= ids.length) {
            toast(fail ? "برخی پیام‌ها حذف نشدند (ACL)" : "حذف گروهی انجام شد", fail ? "error" : "success");
            clearSelection();
          }
        });
    });
  }

  function bulkForward() {
    var ids = Object.keys(selectedIds);
    if (!ids.length) return;
    var messaging = global.HAVKAR_MESSENGER_MESSAGING;
    if (messaging && typeof messaging.openForwardPicker === "function" && ids.length === 1) {
      messaging.openForwardPicker(ids[0]);
      clearSelection();
      return;
    }
    /* Multi-select: queue texts then open picker for the first id if available. */
    if (messaging && typeof messaging.openForwardPicker === "function") {
      var joined = ids
        .map(function (id) {
          var row = document.querySelector('[data-message-id="' + id + '"]');
          var t = row && row.querySelector(".message-text");
          return t && t.textContent ? String(t.textContent).trim() : "";
        })
        .filter(Boolean)
        .join("\n");
      try {
        global.__hmBulkForwardText = joined;
      } catch (_e) {}
      messaging.openForwardPicker(ids[0]);
      clearSelection();
      return;
    }
    var texts = [];
    ids.forEach(function (id) {
      var row = document.querySelector('[data-message-id="' + id + '"]');
      var t = row && row.querySelector(".message-text");
      if (t && t.textContent) texts.push(t.textContent.trim());
    });
    var input = document.getElementById("messageInput");
    if (input) {
      input.value =
        (input.value ? input.value + "\n" : "") +
        texts.map(function (t) {
          return "↪️ " + t;
        }).join("\n");
      input.focus();
      toast("آماده ارسال مجدد — گفت‌وگوی مقصد را باز کنید و بفرستید", "info");
    }
    clearSelection();
  }

  function bulkPin(pin) {
    var client = sc();
    if (!client) return;
    var ids = Object.keys(selectedIds);
    if (!ids.length) return;
    var first = ids[0];
    client
      .rpc("havkar_pin_chat_message", { p_message_id: first, p_pin: !!pin })
      .then(function (res) {
        if (res.error) {
          toast(res.error.message || "سنجاق نشد", "error");
          return;
        }
        toast(pin ? "پیام سنجاق شد" : "سنجاق برداشته شد", "success");
        refreshPinnedStrip();
        clearSelection();
      });
  }

  function pinOne(messageId, pin) {
    var client = sc();
    if (!client || !messageId) return Promise.resolve(null);
    return client
      .rpc("havkar_pin_chat_message", {
        p_message_id: messageId,
        p_pin: pin !== false
      })
      .then(function (res) {
        if (res.error) {
          toast(res.error.message || "سنجاق نشد", "error");
          return null;
        }
        toast(pin === false ? "سنجاق برداشته شد" : "پیام سنجاق شد", "success");
        refreshPinnedStrip();
        return res.data;
      });
  }

  function refreshPinnedStrip() {
    var client = sc();
    var strip = document.getElementById("hmPinnedStrip");
    if (!strip) {
      var chatBody = document.getElementById("messages") || document.getElementById("chatMessages");
      if (!chatBody || !chatBody.parentNode) return;
      strip = document.createElement("div");
      strip.id = "hmPinnedStrip";
      strip.className = "hm-pinned-strip";
      strip.hidden = true;
      chatBody.parentNode.insertBefore(strip, chatBody);
    }
    var convId =
      (global.state && global.state.activeConversationId) ||
      (global.state && global.state.currentConversationId) ||
      "";
    if (!client || !convId) {
      strip.hidden = true;
      return;
    }
    client
      .from("messenger_message_pins")
      .select("message_id, pinned_at, messages(message_text)")
      .eq("conversation_id", convId)
      .order("pinned_at", { ascending: false })
      .limit(5)
      .then(function (res) {
        if (res.error || !Array.isArray(res.data) || !res.data.length) {
          strip.hidden = true;
          strip.innerHTML = "";
          return;
        }
        strip.hidden = false;
        strip.innerHTML = res.data
          .map(function (row) {
            var raw =
              (row.messages && row.messages.message_text) ||
              String(row.message_id || "").slice(0, 8);
            var txt = raw;
            try {
              if (
                global.HAVKAR_MESSENGER_RICH &&
                typeof global.HAVKAR_MESSENGER_RICH.formatCallPreview === "function"
              ) {
                var callPreview = global.HAVKAR_MESSENGER_RICH.formatCallPreview(raw);
                if (callPreview) txt = callPreview;
              } else if (
                typeof global.formatMessagePreviewText === "function"
              ) {
                txt = global.formatMessagePreviewText(raw);
              }
            } catch (_pinPrev) {}
            return (
              '<div class="hm-pinned-item" data-pin-msg="' +
              String(row.message_id) +
              '"><i class="fas fa-thumbtack"></i> ' +
              String(txt).slice(0, 80) +
              ' <button type="button" data-unpin="' +
              String(row.message_id) +
              '">برداشتن</button></div>'
            );
          })
          .join("");
      });
  }

  function setConversationFlags(conversationId, opts) {
    var client = sc();
    if (!client || !conversationId) return Promise.resolve(null);
    opts = opts || {};
    return client
      .rpc("havkar_set_conversation_flags", {
        p_conversation_id: conversationId,
        p_pinned: typeof opts.pinned === "boolean" ? opts.pinned : null,
        p_muted_minutes: typeof opts.mutedMinutes === "number" ? opts.mutedMinutes : null,
        p_archived: typeof opts.archived === "boolean" ? opts.archived : null
      })
      .then(function (res) {
        if (res.error) {
          toast(res.error.message || "به‌روزرسانی گفت‌وگو نشد", "error");
          return null;
        }
        var row = Array.isArray(res.data) ? res.data[0] : res.data;
        if (row) flagsCache[String(conversationId)] = row;
        return row;
      });
  }

  function loadParticipantFlags(userId) {
    var client = sc();
    if (!client || !userId) return Promise.resolve({});
    return client
      .from("conversation_participants")
      .select("conversation_id, pinned_at, muted_until, archived_at, role")
      .eq("user_id", userId)
      .then(function (res) {
        if (res.error || !Array.isArray(res.data)) return flagsCache;
        res.data.forEach(function (row) {
          flagsCache[String(row.conversation_id)] = row;
        });
        return flagsCache;
      });
  }

  function getFlags(conversationId) {
    return flagsCache[String(conversationId)] || null;
  }

  function sortConversationsWithFlags(list) {
    var rows = Array.isArray(list) ? list.slice() : [];
    rows.sort(function (a, b) {
      var fa = getFlags(a && a.id) || {};
      var fb = getFlags(b && b.id) || {};
      var pa = fa.pinned_at ? Date.parse(fa.pinned_at) || 1 : 0;
      var pb = fb.pinned_at ? Date.parse(fb.pinned_at) || 1 : 0;
      if (pa !== pb) return pb - pa;
      var ta = Date.parse((a && (a.updated_at || a.created_at)) || 0) || 0;
      var tb = Date.parse((b && (b.updated_at || b.created_at)) || 0) || 0;
      return tb - ta;
    });
    return rows.filter(function (c) {
      var f = getFlags(c && c.id);
      return !(f && f.archived_at);
    });
  }

  function archivedConversationIds() {
    return Object.keys(flagsCache).filter(function (id) {
      return flagsCache[id] && flagsCache[id].archived_at;
    });
  }

  function showChatActionsMenu(conversationId, anchor) {
    var existing = document.getElementById("hmChatActionsMenu");
    if (existing) existing.remove();
    var flags = getFlags(conversationId) || {};
    var menu = document.createElement("div");
    menu.id = "hmChatActionsMenu";
    menu.className = "hm-chat-actions-menu";
    menu.innerHTML =
      '<button type="button" data-act="pin">' +
      (flags.pinned_at ? "برداشتن سنجاق" : "سنجاق گفت‌وگو") +
      "</button>" +
      '<button type="button" data-act="mute">' +
      (flags.muted_until && Date.parse(flags.muted_until) > Date.now()
        ? "فعال‌سازی صدا"
        : "بی‌صدا (۸ ساعت)") +
      "</button>" +
      '<button type="button" data-act="archive">' +
      (flags.archived_at ? "خروج از بایگانی" : "بایگانی") +
      "</button>" +
      '<button type="button" data-act="close">بستن</button>';
    document.body.appendChild(menu);
    if (anchor && anchor.getBoundingClientRect) {
      var r = anchor.getBoundingClientRect();
      menu.style.top = Math.min(window.innerHeight - 160, r.bottom + 4) + "px";
      menu.style.left = Math.max(8, Math.min(window.innerWidth - 180, r.left)) + "px";
    }
    menu.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest("[data-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      if (act === "close") {
        menu.remove();
        return;
      }
      if (act === "pin") {
        setConversationFlags(conversationId, { pinned: !flags.pinned_at }).then(function () {
          menu.remove();
          if (typeof global.loadConversations === "function") global.loadConversations();
        });
      } else if (act === "mute") {
        var muted =
          flags.muted_until && Date.parse(flags.muted_until) > Date.now();
        setConversationFlags(conversationId, {
          mutedMinutes: muted ? 0 : 480
        }).then(function () {
          menu.remove();
          toast(muted ? "صدا فعال شد" : "گفت‌وگو ۸ ساعت بی‌صدا شد", "success");
        });
      } else if (act === "archive") {
        setConversationFlags(conversationId, { archived: !flags.archived_at }).then(function () {
          menu.remove();
          if (typeof global.loadConversations === "function") global.loadConversations();
        });
      }
    });
  }

  function initCallLease() {
    if (callLeaseChannel || typeof BroadcastChannel === "undefined") return;
    try {
      callLeaseChannel = new BroadcastChannel("havkar-call-lease");
    } catch (_e) {
      return;
    }
    callLeaseChannel.onmessage = function (ev) {
      var d = (ev && ev.data) || {};
      if (!d || d.from === callLeaseId) return;
      if (d.type === "claim" || d.type === "heartbeat") {
        if (d.callId) {
          callLeaseActiveElsewhere = true;
          callLeaseLeader = false;
          var note = document.getElementById("hmCallOtherTabNote");
          if (note) {
            note.hidden = false;
            note.textContent = "تماس در تب دیگر فعال است";
          }
        }
      }
      if (d.type === "release") {
        callLeaseActiveElsewhere = false;
        callLeaseLeader = true;
        var note2 = document.getElementById("hmCallOtherTabNote");
        if (note2) note2.hidden = true;
      }
    };
  }

  function claimCallLease(callId) {
    initCallLease();
    if (!callLeaseChannel) return true;
    if (callLeaseActiveElsewhere && !callLeaseLeader) return false;
    callLeaseLeader = true;
    try {
      callLeaseChannel.postMessage({
        type: "claim",
        callId: callId || "",
        from: callLeaseId
      });
    } catch (_e) {}
    return true;
  }

  function releaseCallLease(callId) {
    if (!callLeaseChannel) return;
    try {
      callLeaseChannel.postMessage({
        type: "release",
        callId: callId || "",
        from: callLeaseId
      });
    } catch (_e) {}
    callLeaseActiveElsewhere = false;
    callLeaseLeader = true;
  }

  function isCallLeaseLeader() {
    return callLeaseLeader;
  }

  function wireDom() {
    ensureSelectBar();
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t) return;
      var unpin = t.closest && t.closest("[data-unpin]");
      if (unpin) {
        pinOne(unpin.getAttribute("data-unpin"), false);
        return;
      }
      var selBtn = t.closest && t.closest("[data-hm-select]");
      if (selBtn) {
        enterSelectMode(selBtn.getAttribute("data-hm-select"));
        return;
      }
      var pinBtn = t.closest && t.closest("[data-hm-pin]");
      if (pinBtn) {
        pinOne(pinBtn.getAttribute("data-hm-pin"), true);
        return;
      }
      if (selectMode) {
        var msg = t.closest && t.closest(".message[data-message-id]");
        if (msg) {
          ev.preventDefault();
          toggleSelect(msg.getAttribute("data-message-id"));
        }
      }
      if (!t.closest || !t.closest("#hmChatActionsMenu")) {
        var menu = document.getElementById("hmChatActionsMenu");
        if (menu && !t.closest("#hmChatActionsMenu")) menu.remove();
      }
    });
    document.addEventListener("contextmenu", function (ev) {
      var item = ev.target && ev.target.closest && ev.target.closest(".chat-item, .conversation-item");
      if (!item) return;
      var id = item.getAttribute("data-conversation-id") || item.getAttribute("data-id");
      if (!id) return;
      ev.preventDefault();
      showChatActionsMenu(id, item);
    });
  }

  global.HAVKAR_MESSENGER_NINE = {
    BUILD: BUILD,
    clearSelection: clearSelection,
    enterSelectMode: enterSelectMode,
    toggleSelect: toggleSelect,
    pinOne: pinOne,
    refreshPinnedStrip: refreshPinnedStrip,
    setConversationFlags: setConversationFlags,
    loadParticipantFlags: loadParticipantFlags,
    getFlags: getFlags,
    sortConversationsWithFlags: sortConversationsWithFlags,
    archivedConversationIds: archivedConversationIds,
    showChatActionsMenu: showChatActionsMenu,
    claimCallLease: claimCallLease,
    releaseCallLease: releaseCallLease,
    isCallLeaseLeader: isCallLeaseLeader,
    initCallLease: initCallLease,
    wireDom: wireDom
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireDom);
  } else {
    wireDom();
  }
})(typeof window !== "undefined" ? window : this);
