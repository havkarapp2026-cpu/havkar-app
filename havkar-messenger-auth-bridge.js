/**
 * HAVKAR Messenger — Preview auth return bridge.
 * Keeps Staging Auth sessions on the Messenger Preview origin.
 * Never prints tokens. No Production Site-URL bounce for Messenger intent.
 */
(function (root) {
  "use strict";

  var RETURN_KEY = "havkar_messenger_return_v1";
  var INTENT_KEY = "havkar_messenger_auth_intent_v1";
  var PREVIEW_ALIAS =
    "https://havkar-app-git-cursor-messe-daca79-havkarapp2026-4055s-projects.vercel.app";

  function isPreviewHost(host) {
    host = String(host || "").toLowerCase();
    if (!host) return false;
    if (host === "havkar-app.vercel.app") return false;
    return host.endsWith(".vercel.app");
  }

  function defaultMessengerPath() {
    return "/chat.html?havkar_db=staging";
  }

  function rememberReturn(absoluteOrPath) {
    try {
      var url;
      if (/^https?:\/\//i.test(String(absoluteOrPath || ""))) {
        url = String(absoluteOrPath);
      } else {
        var path = String(absoluteOrPath || defaultMessengerPath());
        if (path.charAt(0) !== "/") path = "/" + path;
        url = location.origin + path;
      }
      localStorage.setItem(RETURN_KEY, url);
      sessionStorage.setItem(RETURN_KEY, url);
      sessionStorage.setItem(INTENT_KEY, "messenger");
      sessionStorage.setItem("havkar_db", "staging");
    } catch (_e) {}
  }

  function readReturn() {
    try {
      return (
        sessionStorage.getItem(RETURN_KEY) ||
        localStorage.getItem(RETURN_KEY) ||
        ""
      );
    } catch (_e) {
      return "";
    }
  }

  function clearReturn() {
    try {
      sessionStorage.removeItem(RETURN_KEY);
      localStorage.removeItem(RETURN_KEY);
      sessionStorage.removeItem(INTENT_KEY);
    } catch (_e) {}
  }

  function hasAuthHash(hash) {
    var h = String(hash || "");
    return (
      h.indexOf("access_token=") !== -1 ||
      h.indexOf("refresh_token=") !== -1 ||
      h.indexOf("type=recovery") !== -1 ||
      h.indexOf("type=signup") !== -1 ||
      h.indexOf("type=magiclink") !== -1
    );
  }

  function safeMessengerNext(raw) {
    if (root.HAVKAR_CANONICAL && typeof root.HAVKAR_CANONICAL.safeNextPath === "function") {
      var cleaned = root.HAVKAR_CANONICAL.safeNextPath(raw);
      if (cleaned) return cleaned;
    }
    var text = String(raw || "").trim();
    if (!text) return defaultMessengerPath();
    if (text.charAt(0) !== "/") text = "/" + text.replace(/^\.\//, "");
    if (text.indexOf("//") !== -1 || text.indexOf(":") !== -1) return defaultMessengerPath();
    return text;
  }

  function resolvePostLoginTarget() {
    var params = new URLSearchParams(location.search || "");
    var next = safeMessengerNext(params.get("next"));
    var intent = "";
    try {
      intent = sessionStorage.getItem(INTENT_KEY) || "";
    } catch (_e) {}
    var remembered = readReturn();
    if (remembered && isPreviewHost(location.hostname)) {
      try {
        var u = new URL(remembered);
        if (u.origin === location.origin) {
          return u.pathname + u.search + u.hash;
        }
      } catch (_e2) {}
    }
    if (intent === "messenger" || params.get("havkar_db") === "staging") {
      if (!next || next === "/" || /index\.html$/i.test(next)) {
        return defaultMessengerPath();
      }
    }
    if (next && !/index\.html$/i.test(next)) return next;
    if (isPreviewHost(location.hostname)) return defaultMessengerPath();
    return next || defaultMessengerPath();
  }

  function absoluteSameOrigin(pathWithQuery) {
    if (root.HAVKAR_CANONICAL && typeof root.HAVKAR_CANONICAL.sameOriginPathUrl === "function") {
      return root.HAVKAR_CANONICAL.sameOriginPathUrl(pathWithQuery);
    }
    return new URL(pathWithQuery, location.origin).href;
  }

  /**
   * If auth tokens landed on a non-Preview host (e.g. staging.havkar.online Site URL),
   * bounce the hash to the Messenger Preview login so the session is established there.
   */
  function rescueHashToPreviewIfNeeded() {
    if (!hasAuthHash(location.hash)) return false;
    if (isPreviewHost(location.hostname)) return false;
    // Only rescue when Messenger intent was recorded OR path looks like auth callback.
    var intent = "";
    try {
      intent = localStorage.getItem(INTENT_KEY) || sessionStorage.getItem(INTENT_KEY) || "";
    } catch (_e) {}
    var force =
      intent === "messenger" ||
      /messenger|chat\.html|havkar_db=staging/.test(String(location.search || ""));
    if (!force) return false;
    var dest =
      PREVIEW_ALIAS +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      location.hash;
    location.replace(dest);
    return true;
  }

  function goMessengerAfterAuth() {
    var targetPath = resolvePostLoginTarget();
    clearReturn();
    try {
      sessionStorage.setItem("havkar_db", "staging");
    } catch (_e) {}
    location.replace(absoluteSameOrigin(targetPath));
  }

  root.HAVKAR_MESSENGER_AUTH = {
    rememberReturn: rememberReturn,
    readReturn: readReturn,
    clearReturn: clearReturn,
    resolvePostLoginTarget: resolvePostLoginTarget,
    goMessengerAfterAuth: goMessengerAfterAuth,
    rescueHashToPreviewIfNeeded: rescueHashToPreviewIfNeeded,
    hasAuthHash: hasAuthHash,
    defaultMessengerPath: defaultMessengerPath,
    PREVIEW_ALIAS: PREVIEW_ALIAS
  };
})(typeof window !== "undefined" ? window : globalThis);
