/**
 * HAVKAR Messages-simple mode (Owner 2026-12-14).
 * Hard-disables messenger calls / voice notes / stories / communities / groups
 * entry points. Hiding UI alone is not enough — this file no-ops call boot,
 * TURN mint, ring catch-up, and SW call actions.
 */
(function (global) {
  "use strict";

  global.HAVKAR_MESSAGES_SIMPLE = true;
  global.HAVKAR_MESSAGES_ONLY = true;

  function noop() {
    return undefined;
  }
  function asyncNoop() {
    return Promise.resolve({ ok: false, error: "messages_only_calls_disabled" });
  }
  function blockedToast() {
    try {
      if (typeof global.showToast === "function") {
        global.showToast(
          "تماس در Messages غیرفعال است · فقط پیام متنی، عکس و PDF",
          "info"
        );
      }
    } catch (_e) {}
  }

  /* Neutralize WebRTC client if already loaded or when it loads. */
  function stubCallsApi(api) {
    if (!api || api.__messagesSimpleStubbed) return api;
    var names = [
      "startCall",
      "acceptCall",
      "hangup",
      "getPeerConnection",
      "getLocalStream",
      "getRemoteStream",
      "acquireLocalMedia",
      "applyModalityChange",
      "setCameraOff",
      "toggleCamera",
      "reconnect",
      "handleSystemInterference"
    ];
    names.forEach(function (n) {
      api[n] = typeof api[n] === "function" ? asyncNoop : api[n];
    });
    api.__messagesSimpleStubbed = true;
    return api;
  }

  try {
    if (global.HAVKAR_MESSENGER_CALLS) {
      stubCallsApi(global.HAVKAR_MESSENGER_CALLS);
    }
    Object.defineProperty(global, "HAVKAR_MESSENGER_CALLS", {
      configurable: true,
      enumerable: true,
      get: function () {
        return global.__HM_CALLS_STUB__ || null;
      },
      set: function (v) {
        global.__HM_CALLS_STUB__ = stubCallsApi(v || {});
      }
    });
  } catch (_def) {
    global.HAVKAR_MESSENGER_CALLS = stubCallsApi(global.HAVKAR_MESSENGER_CALLS || {});
  }

  /* Screens: refuse call shell / accept / ring catch-up. */
  function patchScreens(api) {
    if (!api || api.__messagesSimplePatched) return api;
    [
      "openCallShell",
      "acceptIncomingCall",
      "rejectIncomingCall",
      "reconnectActiveCall",
      "ensureIncomingListener",
      "prewarmOutboundUserChannel",
      "showIncomingBanner"
    ].forEach(function (n) {
      api[n] = function () {
        blockedToast();
        return n === "ensureIncomingListener" ? Promise.resolve(false) : undefined;
      };
    });
    api.getPendingIncoming = function () {
      return null;
    };
    api.__messagesSimplePatched = true;
    return api;
  }

  try {
    if (global.HAVKAR_MESSENGER_SCREENS) {
      patchScreens(global.HAVKAR_MESSENGER_SCREENS);
    }
    var _screens = global.HAVKAR_MESSENGER_SCREENS;
    Object.defineProperty(global, "HAVKAR_MESSENGER_SCREENS", {
      configurable: true,
      enumerable: true,
      get: function () {
        return _screens;
      },
      set: function (v) {
        _screens = patchScreens(v || {});
      }
    });
  } catch (_s) {}

  /* Social: no groups / communities / stories composers. */
  function patchSocial(api) {
    if (!api || api.__messagesSimplePatched) return api;
    ["openNewGroup", "openNewCommunity", "openStoriesPanel", "openCreatePoll"].forEach(
      function (n) {
        api[n] = function () {
          blockedToast();
        };
      }
    );
    api.__messagesSimplePatched = true;
    return api;
  }
  try {
    if (global.HAVKAR_MESSENGER_SOCIAL) {
      patchSocial(global.HAVKAR_MESSENGER_SOCIAL);
    }
    var _social = global.HAVKAR_MESSENGER_SOCIAL;
    Object.defineProperty(global, "HAVKAR_MESSENGER_SOCIAL", {
      configurable: true,
      enumerable: true,
      get: function () {
        return _social;
      },
      set: function (v) {
        _social = patchSocial(v || {});
      }
    });
  } catch (_so) {}

  /* SW call actions → ignore */
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
      navigator.serviceWorker.addEventListener("message", function (ev) {
        var data = (ev && ev.data) || {};
        if (
          data.type === "havkar_open_incoming_call" ||
          data.type === "havkar_sw_call_action"
        ) {
          try {
            ev.stopImmediatePropagation();
          } catch (_e) {}
        }
      });
    }
  } catch (_sw) {}

  /* DOM: hide call / story / group / extra-attach chrome after paint. */
  function hideCallChrome() {
    var hideIds = [
      "chatVoiceCallButton",
      "chatVideoCallButton",
      "actionVoice",
      "actionVideo",
      "actionGroup",
      "hmCallsScreen",
      "hmCallShell",
      "hmIncomingCall",
      "hmNavCalls",
      "hmNavChannels",
      "hmNavCommunities",
      "hmCreateChannelBtn",
      "hmCreateGroupBtn",
      "hmNewGroupBtn",
      "hmNewContactBtn",
      "hmHomeStoryRail",
      "hmChannelsScreen",
      "hmCommunitiesScreen",
      "hmSetCallNotif",
      "attachAudioBtn",
      "attachLocationBtn",
      "attachLiveLocationBtn",
      "attachTray",
      "hmSheetAudio",
      "hmSheetVoiceRec",
      "hmSheetVideo",
      "hmSheetLoc",
      "hmSheetLive",
      "hmSheetContact",
      "hmSheetCall",
      "hmSheetPoll",
      "hmSheetPay",
      "hmSheetCamera",
      "hmVoiceRecorder",
      "voiceCallButton",
      "videoCallButton",
      "hmMicButton",
      "hmStickerButton",
      "hmCallsScreen",
      "hmNavCalls"
    ];
    hideIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      try {
        if (el.parentNode) el.parentNode.removeChild(el);
      } catch (_rm) {
        el.hidden = true;
        el.setAttribute("aria-hidden", "true");
        try {
          el.style.setProperty("display", "none", "important");
        } catch (_st) {
          el.style.display = "none";
        }
      }
    });
    try {
      document
        .querySelectorAll(
          '[data-contact-action="voice"], [data-contact-action="video"], [data-open-call-shell], [data-call-requires-chat]'
        )
        .forEach(function (el) {
          if (el && el.parentNode) el.parentNode.removeChild(el);
        });
    } catch (_callBtns) {}
    /* Filter tabs: groups / channels (keep all + unread). */
    try {
      var tabs = document.querySelectorAll(
        '#hmFilterTabs [data-hm-filter="groups"], #hmFilterTabs [data-hm-filter="channels"]'
      );
      tabs.forEach(function (el) {
        el.hidden = true;
        el.setAttribute("aria-hidden", "true");
        try {
          el.style.setProperty("display", "none", "important");
        } catch (_t) {
          el.style.display = "none";
        }
      });
    } catch (_tabs) {}
    document.documentElement.setAttribute("data-hm-messages-simple", "1");
    if (document.body) {
      document.body.setAttribute("data-hm-messages-simple", "1");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hideCallChrome);
  } else {
    hideCallChrome();
  }
  setTimeout(hideCallChrome, 500);
  setTimeout(hideCallChrome, 2000);

  global.HAVKAR_MESSAGES_SIMPLE_API = {
    blockedToast: blockedToast,
    hideCallChrome: hideCallChrome,
    isEnabled: function () {
      return true;
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
