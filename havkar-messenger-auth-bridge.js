/**
 * HAVKAR Messenger — Preview auth return bridge.
 * Pins Messenger delivery to the current PR #371 Preview alias.
 * Avoids stale staging.havkar.online OAuth bridge (historically pointed at
 * an old daca79 Preview with Buyer/Seller UI and no build badge).
 * Never prints tokens.
 */
(function (root) {
  "use strict";

  var RETURN_KEY = "havkar_messenger_return_v1";
  var INTENT_KEY = "havkar_messenger_auth_intent_v1";
  /** Current Owner-final unify Preview (#371). Do not point at older aliases. */
  var PREVIEW_ALIAS =
    "https://havkar-app-git-cursor-messe-fec6f7-havkarapp2026-4055s-projects.vercel.app";
  var STALE_PREVIEW_RE = /daca79|havkar-app-git-cursor-messe-(?!fec6f7)/i;
  var BUILD_DELIVERY = "hm-wa-20261207l";

  function isPreviewHost(host) {
    host = String(host || "").toLowerCase();
    if (!host) return false;
    if (host === "havkar-app.vercel.app") return false;
    return host.endsWith(".vercel.app");
  }

  function isPinnedPreviewHost(host) {
    try {
      return String(host || "").toLowerCase() === new URL(PREVIEW_ALIAS).hostname;
    } catch (_e) {
      return false;
    }
  }

  function defaultMessengerPath() {
    return (
      "/chat.html?havkar_db=staging&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY)
    );
  }

  function rememberReturn(absoluteOrPath) {
    try {
      var url;
      if (/^https?:\/\//i.test(String(absoluteOrPath || ""))) {
        url = String(absoluteOrPath);
      } else {
        var path = String(absoluteOrPath || defaultMessengerPath());
        if (path.charAt(0) !== "/") path = "/" + path;
        url = PREVIEW_ALIAS + path;
      }
      // Never remember a stale Preview alias (daca79 etc.).
      if (STALE_PREVIEW_RE.test(url)) {
        url = PREVIEW_ALIAS + defaultMessengerPath();
      }
      localStorage.setItem(RETURN_KEY, url);
      sessionStorage.setItem(RETURN_KEY, url);
      sessionStorage.setItem(INTENT_KEY, "messenger");
      localStorage.setItem(INTENT_KEY, "messenger");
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
      localStorage.removeItem(INTENT_KEY);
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
    if (text.indexOf("//") !== -1 || text.indexOf(":") !== -1) {
      return defaultMessengerPath();
    }
    return text;
  }

  function ensureStagingQuery(pathWithQuery) {
    var path = String(pathWithQuery || defaultMessengerPath());
    if (path.charAt(0) !== "/") path = "/" + path;
    try {
      var u = new URL(path, PREVIEW_ALIAS);
      if (u.searchParams.get("havkar_db") !== "staging") {
        u.searchParams.set("havkar_db", "staging");
      }
      if (!u.searchParams.get("hm_deliv")) {
        u.searchParams.set("hm_deliv", BUILD_DELIVERY);
      }
      return u.pathname + u.search + u.hash;
    } catch (_e) {
      return defaultMessengerPath();
    }
  }

  function resolvePostLoginTarget() {
    var params = new URLSearchParams(location.search || "");
    var next = safeMessengerNext(params.get("next"));
    var intent = "";
    try {
      intent =
        sessionStorage.getItem(INTENT_KEY) ||
        localStorage.getItem(INTENT_KEY) ||
        "";
    } catch (_e) {}
    var remembered = readReturn();
    if (remembered) {
      try {
        var u = new URL(remembered);
        if (STALE_PREVIEW_RE.test(u.href) || !isPinnedPreviewHost(u.hostname)) {
          return defaultMessengerPath();
        }
        if (u.origin === PREVIEW_ALIAS || u.hostname === location.hostname) {
          return ensureStagingQuery(u.pathname + u.search + u.hash);
        }
      } catch (_e2) {}
    }
    if (intent === "messenger" || params.get("havkar_db") === "staging") {
      if (!next || next === "/" || /index\.html$/i.test(next)) {
        return defaultMessengerPath();
      }
    }
    if (next && !/index\.html$/i.test(next)) return ensureStagingQuery(next);
    if (isPreviewHost(location.hostname)) return defaultMessengerPath();
    return ensureStagingQuery(next || defaultMessengerPath());
  }

  function pinnedMessengerUrl(pathWithQuery) {
    var path = ensureStagingQuery(pathWithQuery || defaultMessengerPath());
    return PREVIEW_ALIAS + path;
  }

  /**
   * If auth tokens landed on a non-Preview host (e.g. staging.havkar.online Site URL),
   * bounce the hash to the CURRENT Messenger Preview login (fec6f7), never a stale alias.
   */
  function rescueHashToPreviewIfNeeded() {
    if (!hasAuthHash(location.hash)) return false;
    if (isPinnedPreviewHost(location.hostname)) return false;
    // Rescue from staging / production / stale Preview aliases.
    var intent = "";
    try {
      intent =
        localStorage.getItem(INTENT_KEY) ||
        sessionStorage.getItem(INTENT_KEY) ||
        "";
    } catch (_e) {}
    var force =
      intent === "messenger" ||
      /messenger|chat\.html|havkar_db=staging|hm_deliv|hm_return|hm_dest/.test(
        String(location.search || "")
      ) ||
      STALE_PREVIEW_RE.test(String(location.hostname || "")) ||
      String(location.hostname || "").toLowerCase() === "staging.havkar.online";
    if (!force && isPreviewHost(location.hostname) && !isPinnedPreviewHost(location.hostname)) {
      // Any other vercel Preview with auth hash during messenger work → pin to #371.
      force = true;
    }
    if (!force) return false;
    var dest =
      PREVIEW_ALIAS +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY) +
      location.hash;
    location.replace(dest);
    return true;
  }

  /**
   * Leave hosts that cannot keep a Supabase session on the Messenger Preview.
   * staging.havkar.online must bounce (with hash) to fec6f7.
   * Vercel Preview hosts that already serve this BUILD stay put — cross-origin
   * hops drop localStorage session and resurrect “Continue → old UI” failures
   * when the user logged in on another alias.
   */
  function leaveStalePreviewIfNeeded() {
    var host = String(location.hostname || "").toLowerCase();
    if (!host) return false;
    if (isPinnedPreviewHost(host)) return false;
    var path = location.pathname || "/";
    var messengerLike =
      /chat\.html|login\.html|messenger/i.test(path) ||
      /havkar_db=staging|hm_deliv|next=.*chat/i.test(String(location.search || ""));
    // Only leave non-Preview Site URL / production staging bridge host.
    // daca79 alias is repointed to current #371 deploy — same-origin session OK.
    if (host !== "staging.havkar.online") {
      return false;
    }
    if (!messengerLike && host !== "staging.havkar.online") return false;
    var destPath =
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY);
    var target = PREVIEW_ALIAS + destPath + (location.hash || "");
    location.replace(target);
    return true;
  }

  function goMessengerAfterAuth() {
    var targetPath = resolvePostLoginTarget();
    clearReturn();
    try {
      sessionStorage.setItem("havkar_db", "staging");
      localStorage.setItem(INTENT_KEY, "messenger");
    } catch (_e) {}
    var host = String(location.hostname || "").toLowerCase();
    // Preserve session: same-origin when already on a Vercel Preview that serves
    // this Messenger build (fec6f7 or repointed aliases like daca79).
    // Cross-pin only from staging.havkar.online / non-preview hosts.
    if (isPreviewHost(host) && host.indexOf("vercel.app") !== -1) {
      location.replace(location.origin + targetPath);
      return;
    }
    location.replace(pinnedMessengerUrl(targetPath));
  }

  function previewLoginUrl() {
    return (
      PREVIEW_ALIAS +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY)
    );
  }

  root.HAVKAR_MESSENGER_AUTH = {
    rememberReturn: rememberReturn,
    readReturn: readReturn,
    clearReturn: clearReturn,
    resolvePostLoginTarget: resolvePostLoginTarget,
    goMessengerAfterAuth: goMessengerAfterAuth,
    rescueHashToPreviewIfNeeded: rescueHashToPreviewIfNeeded,
    leaveStalePreviewIfNeeded: leaveStalePreviewIfNeeded,
    hasAuthHash: hasAuthHash,
    defaultMessengerPath: defaultMessengerPath,
    pinnedMessengerUrl: pinnedMessengerUrl,
    previewLoginUrl: previewLoginUrl,
    PREVIEW_ALIAS: PREVIEW_ALIAS,
    BUILD_DELIVERY: BUILD_DELIVERY
  };
})(typeof window !== "undefined" ? window : globalThis);
