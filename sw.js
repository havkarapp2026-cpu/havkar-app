/* HAVKAR service worker — versioned install + web push display. */
var HAVKAR_SW_VERSION = "havkar-sw-20261216-final-r";
var HAVKAR_SW_VIBRATE = true;
var HAVKAR_SW_PREFS_CACHE = "hm-device-prefs";

function persistVibratePref(on) {
  HAVKAR_SW_VIBRATE = on !== false;
  try {
    caches.open(HAVKAR_SW_PREFS_CACHE).then(function (cache) {
      return cache.put(
        "/hm-vibrate-pref",
        new Response(HAVKAR_SW_VIBRATE ? "1" : "0", {
          headers: { "Content-Type": "text/plain" }
        })
      );
    }).catch(function () {});
  } catch (_p) {}
}

function readVibratePref() {
  return caches
    .open(HAVKAR_SW_PREFS_CACHE)
    .then(function (cache) {
      return cache.match("/hm-vibrate-pref");
    })
    .then(function (res) {
      if (!res) return HAVKAR_SW_VIBRATE;
      return res.text().then(function (txt) {
        HAVKAR_SW_VIBRATE = String(txt || "1") !== "0";
        return HAVKAR_SW_VIBRATE;
      });
    })
    .catch(function () {
      return HAVKAR_SW_VIBRATE;
    });
}
/* Owner 2026-12-14: Messages-simple — never show/open call ring notifications. */
var HAVKAR_MESSAGES_SIMPLE_SW = true;

self.addEventListener("install", function (event) {
  self.skipWaiting();
  console.log("HAVKAR SW installed", HAVKAR_SW_VERSION);
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) {
            return key.indexOf("havkar-") === 0 && key !== HAVKAR_SW_VERSION;
          })
          .map(function (key) {
            return caches.delete(key);
          })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
  console.log("HAVKAR SW activated", HAVKAR_SW_VERSION);
});

self.addEventListener("fetch", function () {
  // Network-first / no offline cache for HTML/API to avoid stale public pages.
});

function closeCallNotifyByTag(tag, callId) {
  var tags = [];
  if (tag) tags.push(String(tag));
  if (callId) tags.push("havkar-call-" + String(callId));
  return Promise.all(
    tags.map(function (t) {
      return self.registration.getNotifications({ tag: t }).then(function (list) {
        list.forEach(function (n) {
          n.close();
        });
      });
    })
  );
}

function appendCallAction(url, action) {
  try {
    var u = new URL(url, self.location.origin);
    if (action) u.searchParams.set("hm_call_action", action);
    return u.pathname + u.search + u.hash;
  } catch (_e) {
    var sep = String(url || "").indexOf("?") >= 0 ? "&" : "?";
    return String(url || "/chat.html") + sep + "hm_call_action=" + encodeURIComponent(action || "");
  }
}

self.addEventListener("push", function (event) {
  event.waitUntil(readVibratePref());
  /* Do not hardcode havkar_db=staging — host resolver picks Production on
     havkar.online and Staging on Preview/staging hosts. */
  var data = {
    title: "HAVKAR",
    body: "پیام جدید",
    url: "/chat.html",
    kind: "message",
    tag: "havkar-chat"
  };
  try {
    if (event.data) {
      var parsed = event.data.json();
      data.title = parsed.title || data.title;
      data.body = parsed.body || data.body;
      data.kind = parsed.kind || data.kind;
      data.action = parsed.action || null;
      data.call_id = parsed.call_id || null;
      data.tag =
        parsed.tag ||
        (data.kind === "call" || data.kind === "call_clear"
          ? "havkar-call-" + String(parsed.call_id || "unknown")
          : data.kind === "missed_call"
            ? "havkar-missed-" + String(parsed.call_id || "unknown")
            : parsed.message_id
              ? "havkar-msg-" + String(parsed.message_id)
              : "havkar-chat");
      if (parsed.url) {
        data.url = parsed.url;
      } else if (parsed.conversation_id) {
        data.url =
          "/chat.html?conversation_id=" +
          encodeURIComponent(parsed.conversation_id) +
          (data.kind === "call"
            ? "&hm_incoming_call=1&call_id=" +
              encodeURIComponent(parsed.call_id || "")
            : "");
      }
    }
  } catch (_e) {
    try {
      data.body = event.data ? event.data.text() : data.body;
    } catch (_e2) {}
  }

  // Closed-browser clear: drop ringing tray without inventing a new call UI.
  if (data.kind === "call_clear" || data.action === "clear") {
    event.waitUntil(closeCallNotifyByTag(data.tag, data.call_id));
    return;
  }

  /* Messages-simple: suppress call / missed-call pushes so reopen cannot resurface rings. */
  if (
    HAVKAR_MESSAGES_SIMPLE_SW &&
    (data.kind === "call" || data.kind === "missed_call")
  ) {
    event.waitUntil(closeCallNotifyByTag(data.tag, data.call_id));
    return;
  }

  event.waitUntil(
    readVibratePref().then(function () {
      var notifyOpts = {
        body: data.body,
        icon: "/assets/icons/havkar-icon-192-20261022-v3.png",
        badge: "/assets/icons/havkar-icon-192-20261022-v3.png",
        vibrate: HAVKAR_SW_VIBRATE
          ? data.kind === "call"
            ? [180, 80, 180, 80, 180]
            : [120, 60, 120]
          : [],
        data: {
          url: data.url,
          kind: data.kind,
          call_id: data.call_id || null
        },
        renotify: true,
        requireInteraction: data.kind === "call",
        tag: data.tag
      };
      if (!HAVKAR_SW_VIBRATE) {
        notifyOpts.vibrate = [];
        notifyOpts.silent = true;
      }
      if (data.kind === "call") {
        notifyOpts.actions = [
          { action: "answer", title: "قبول" },
          { action: "decline", title: "رد" }
        ];
      }
      if (data.kind === "missed_call" && data.call_id) {
        return closeCallNotifyByTag("havkar-call-" + String(data.call_id), data.call_id).then(
          function () {
            return self.registration.showNotification(data.title, notifyOpts);
          }
        );
      }
      return self.registration.showNotification(data.title, notifyOpts);
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var nData = (event.notification && event.notification.data) || {};
  var action = event.action || "";
  var target =
    nData.url ||
    "/chat.html";
  var isCall = nData.kind === "call" || Boolean(nData.call_id);
  /* Messages-simple: never post call open/answer to clients; open chat as messages only. */
  if (HAVKAR_MESSAGES_SIMPLE_SW && isCall) {
    target = "/chat.html";
    isCall = false;
    action = "";
  }
  if (isCall && (action === "answer" || action === "decline")) {
    target = appendCallAction(target, action);
  }
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      function wakeClient(client) {
        try {
          if (isCall && client && typeof client.postMessage === "function") {
            client.postMessage({
              type: action === "answer" || action === "decline"
                ? "havkar_sw_call_action"
                : "havkar_open_incoming_call",
              call_id: nData.call_id || null,
              action: action === "answer" || action === "decline" ? action : null,
              url: target
            });
          }
        } catch (_pm) {}
        if (client && "navigate" in client) {
          try {
            client.navigate(target);
          } catch (_nav) {}
        }
        if (client && "focus" in client) return client.focus();
        return client;
      }
      for (var i = 0; i < list.length; i += 1) {
        var client = list[i];
        if (client.url) {
          return wakeClient(client);
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(target);
      }
      return undefined;
    })
  );
});

/* Close ringing call notification when a later push asks — clients also clear on accept/reject. */
self.addEventListener("message", function (event) {
  var data = (event && event.data) || {};
  if (data && data.type === "havkar_clear_call_notify" && data.call_id) {
    event.waitUntil(
      closeCallNotifyByTag("havkar-call-" + String(data.call_id), data.call_id)
    );
  }
  if (data && data.type === "havkar_vibrate_pref") {
    persistVibratePref(data.on !== false);
  }
});
