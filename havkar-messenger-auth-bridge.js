/**
 * HAVKAR Messenger — auth return bridge (Production-safe).
 * On Production hosts: same-origin, Production DB (no forced staging).
 * On Preview / staging.havkar.online: pin / bounce for Messenger delivery.
 * Never prints tokens.
 */
(function (root) {
  "use strict";

  var RETURN_KEY = "havkar_messenger_return_v1";
  var INTENT_KEY = "havkar_messenger_auth_intent_v1";
  /** Legacy tip-o Preview alias — used only when still on Preview hosts. */
  var PREVIEW_ALIAS =
    "https://havkar-app-git-cursor-messe-5d57ea-havkarapp2026-4055s-projects.vercel.app";
  var PRODUCTION_ORIGIN = "https://havkar.online";
  var STALE_PREVIEW_RE = /daca79|fec6f7|havkar-app-git-cursor-messe-(?!5d57ea)/i;
  var BUILD_DELIVERY = "hm-wa-20261213x";
  var PREVIEW_OAUTH_WINNAME_PREFIX = "havkar_preview_oauth:v1:";
  var PREVIEW_ORIGIN_PARAM = "hm_preview_origin";
  var PREVIEW_ORIGIN_SESSION_KEY = "havkar_preview_oauth_origin_v1";

  function isPreviewHost(host) {
    host = String(host || "").toLowerCase();
    if (!host) return false;
    if (host === "havkar-app.vercel.app") return false;
    return host.endsWith(".vercel.app");
  }

  function isProductionHost(host) {
    host = String(host || "").toLowerCase();
    return (
      host === "havkar.online" ||
      host === "www.havkar.online" ||
      host === "havkar-app.vercel.app"
    );
  }

  function isPinnedPreviewHost(host) {
    try {
      return String(host || "").toLowerCase() === new URL(PREVIEW_ALIAS).hostname;
    } catch (_e) {
      return false;
    }
  }

  function wantsStagingDb() {
    try {
      var params = new URLSearchParams(location.search || "");
      if (params.get("havkar_db") === "staging") return true;
      if (sessionStorage.getItem("havkar_db") === "staging") return true;
      if (localStorage.getItem("havkar_db") === "staging") return true;
    } catch (_e) {}
    var host = String(location.hostname || "").toLowerCase();
    return host === "staging.havkar.online" || isPreviewHost(host);
  }

  function messengerOrigin() {
    var host = String(location.hostname || "").toLowerCase();
    if (isProductionHost(host)) return PRODUCTION_ORIGIN;
    if (isPreviewHost(host)) return location.origin;
    if (host === "staging.havkar.online") return PRODUCTION_ORIGIN;
    return PRODUCTION_ORIGIN;
  }

  function publicProductionLoginUrl(nextPath) {
    var next = String(nextPath || "/chat.html");
    if (next.charAt(0) !== "/") next = "/" + next.replace(/^\.\//, "");
    return (
      PRODUCTION_ORIGIN +
      "/login.html?next=" +
      encodeURIComponent(next)
    );
  }

  function isStalePreviewUrl(url) {
    var text = String(url || "");
    if (STALE_PREVIEW_RE.test(text)) return true;
    try {
      var parsed = new URL(text, PRODUCTION_ORIGIN);
      if (isPreviewHost(parsed.hostname) && isProductionHost(location.hostname)) {
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function defaultMessengerPath() {
    if (wantsStagingDb() && !isProductionHost(location.hostname)) {
      return (
        "/chat.html?havkar_db=staging&hm_deliv=" +
        encodeURIComponent(BUILD_DELIVERY)
      );
    }
    if (wantsStagingDb() && isProductionHost(location.hostname)) {
      return (
        "/chat.html?havkar_db=staging&hm_deliv=" +
        encodeURIComponent(BUILD_DELIVERY)
      );
    }
    return "/chat.html?hm_deliv=" + encodeURIComponent(BUILD_DELIVERY);
  }

  function rememberReturn(absoluteOrPath) {
    try {
      var url;
      if (/^https?:\/\//i.test(String(absoluteOrPath || ""))) {
        url = String(absoluteOrPath);
      } else {
        var path = String(absoluteOrPath || defaultMessengerPath());
        if (path.charAt(0) !== "/") path = "/" + path;
        url = messengerOrigin() + path;
      }
      if (isStalePreviewUrl(url) && isProductionHost(location.hostname)) {
        url = PRODUCTION_ORIGIN + defaultMessengerPath();
      } else if (isStalePreviewUrl(url) || STALE_PREVIEW_RE.test(url)) {
        url = messengerOrigin() + defaultMessengerPath();
      }
      localStorage.setItem(RETURN_KEY, url);
      sessionStorage.setItem(RETURN_KEY, url);
      sessionStorage.setItem(INTENT_KEY, "messenger");
      localStorage.setItem(INTENT_KEY, "messenger");
      if (wantsStagingDb()) {
        sessionStorage.setItem("havkar_db", "staging");
      }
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

  function safePreviewOrigin(candidate) {
    try {
      var parsed = new URL(String(candidate || ""));
      if (!isPreviewHost(parsed.hostname)) return "";
      return parsed.origin;
    } catch (_e) {
      return "";
    }
  }

  function readStashedPreviewOAuthOrigin() {
    try {
      var fromName = String(root.name || "");
      if (fromName.indexOf(PREVIEW_OAUTH_WINNAME_PREFIX) === 0) {
        var fromWin = safePreviewOrigin(
          decodeURIComponent(fromName.slice(PREVIEW_OAUTH_WINNAME_PREFIX.length))
        );
        if (fromWin) return fromWin;
      }
    } catch (_name) {}
    try {
      var pageSearch = "";
      try {
        if (root.location && root.location.search) {
          pageSearch = String(root.location.search);
        } else if (typeof location !== "undefined" && location && location.search) {
          pageSearch = String(location.search);
        }
      } catch (_ps) {}
      var params = new URLSearchParams(pageSearch);
      var fromQuery = safePreviewOrigin(params.get(PREVIEW_ORIGIN_PARAM) || "");
      if (fromQuery) return fromQuery;
    } catch (_q) {}
    try {
      var fromSession = safePreviewOrigin(
        sessionStorage.getItem(PREVIEW_ORIGIN_SESSION_KEY) || ""
      );
      if (fromSession) return fromSession;
    } catch (_s) {}
    return "";
  }

  function clearStashedPreviewOAuthOrigin() {
    try {
      if (String(root.name || "").indexOf(PREVIEW_OAUTH_WINNAME_PREFIX) === 0) {
        root.name = "";
      }
    } catch (_w) {}
    try {
      sessionStorage.removeItem(PREVIEW_ORIGIN_SESSION_KEY);
    } catch (_s) {}
  }

  function persistPreviewOAuthOriginBeforeRedirect() {
    if (!isPreviewHost(location.hostname)) return;
    var origin = safePreviewOrigin(location.origin);
    if (!origin) return;
    try {
      root.name =
        PREVIEW_OAUTH_WINNAME_PREFIX + encodeURIComponent(origin);
    } catch (_w) {}
    try {
      sessionStorage.setItem(PREVIEW_ORIGIN_SESSION_KEY, origin);
    } catch (_s) {}
  }

  function hasAuthCallback() {
    var page = pageLoc();
    if (!page) return false;
    if (hasAuthHash(page.hash)) return true;
    try {
      return new URLSearchParams(page.search || "").has("code");
    } catch (_e) {
      return false;
    }
  }

  function buildPreviewLoginReturnUrl(previewOrigin, suffix) {
    var base =
      previewOrigin +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY) +
      "&" +
      PREVIEW_ORIGIN_PARAM +
      "=" +
      encodeURIComponent(previewOrigin);
    return base + String(suffix || "");
  }

  /**
   * When Staging Supabase Auth falls back to Site URL (staging.havkar.online),
   * bounce the OAuth callback back to the Vercel Preview that started sign-in.
   * Uses window.name (survives Google redirect) + optional hm_preview_origin query.
   */
  function pageLoc() {
    return root.location ||
      (typeof location !== "undefined" ? location : null);
  }

  function bounceOAuthReturnToPreviewIfNeeded() {
    var page = pageLoc();
    if (!page) return false;
    var previewOrigin = readStashedPreviewOAuthOrigin();
    if (!previewOrigin) return false;
    if (safePreviewOrigin(page.origin) === previewOrigin) return false;

    var host = String(page.hostname || "").toLowerCase();
    var shouldBounce =
      host === "staging.havkar.online" ||
      (isProductionHost(host) && hasAuthCallback());
    if (!shouldBounce) return false;

    var tail = page.hash || "";
    if (!tail && /[?&]code=/.test(String(page.search || ""))) {
      tail = page.search || "";
    } else if (!tail && hasAuthCallback()) {
      tail = page.hash || "";
    }
    if (!hasAuthCallback() && host === "staging.havkar.online") {
      var messengerLike =
        /chat\.html|login\.html|messenger/i.test(page.pathname || "") ||
        /havkar_db=staging|hm_deliv|next=.*chat/i.test(String(page.search || ""));
      if (!messengerLike) return false;
    }
    if (!hasAuthCallback() && isProductionHost(host)) return false;

    location.replace(buildPreviewLoginReturnUrl(previewOrigin, tail));
    return true;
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

  function ensureMessengerQuery(pathWithQuery) {
    var path = String(pathWithQuery || defaultMessengerPath());
    if (path.charAt(0) !== "/") path = "/" + path;
    try {
      var u = new URL(path, messengerOrigin());
      if (wantsStagingDb() && u.searchParams.get("havkar_db") !== "staging") {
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
        if (isStalePreviewUrl(u.href) || STALE_PREVIEW_RE.test(u.href)) {
          return defaultMessengerPath();
        }
        if (isProductionHost(location.hostname) && isPreviewHost(u.hostname)) {
          return defaultMessengerPath();
        }
        if (
          u.origin === messengerOrigin() ||
          u.hostname === location.hostname ||
          (isProductionHost(location.hostname) && isProductionHost(u.hostname))
        ) {
          return ensureMessengerQuery(u.pathname + u.search + u.hash);
        }
      } catch (_e2) {}
    }
    if (intent === "messenger" || params.get("havkar_db") === "staging") {
      if (!next || next === "/" || /index\.html$/i.test(next)) {
        return defaultMessengerPath();
      }
    }
    if (next && !/index\.html$/i.test(next)) return ensureMessengerQuery(next);
    return ensureMessengerQuery(next || defaultMessengerPath());
  }

  function pinnedMessengerUrl(pathWithQuery) {
    var path = ensureMessengerQuery(pathWithQuery || defaultMessengerPath());
    return messengerOrigin() + path;
  }

  /**
   * Rescue auth hash onto a usable Messenger host.
   * Production hosts never bounce to Preview.
   */
  function rescueHashToPreviewIfNeeded() {
    if (!hasAuthHash(location.hash)) return false;
    var host = String(location.hostname || "").toLowerCase();
    if (isProductionHost(host)) return false;
    if (isPinnedPreviewHost(host)) return false;
    if (isPreviewHost(host)) return false;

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
      host === "staging.havkar.online";
    if (!force) return false;

    var previewOrigin = readStashedPreviewOAuthOrigin();
    if (previewOrigin) {
      location.replace(
        buildPreviewLoginReturnUrl(previewOrigin, location.hash || "")
      );
      return true;
    }

    var dest =
      PRODUCTION_ORIGIN +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY) +
      location.hash;
    location.replace(dest);
    return true;
  }

  function leaveStalePreviewIfNeeded() {
    var host = String(location.hostname || "").toLowerCase();
    if (!host) return false;
    if (isProductionHost(host)) return false;
    if (isPinnedPreviewHost(host)) return false;
    if (host !== "staging.havkar.online") return false;

    var path = location.pathname || "/";
    var nextParam = "";
    try {
      nextParam = String(new URLSearchParams(location.search || "").get("next") || "");
    } catch (_next) {}
    if (/^\/?health(?:-[a-z0-9-]+)?\.html(?:[?#].*)?$/i.test(nextParam)) {
      return false;
    }
    var messengerLike =
      /chat\.html|login\.html|messenger/i.test(path) ||
      /havkar_db=staging|hm_deliv|next=.*chat/i.test(String(location.search || ""));
    if (!messengerLike) return false;

    var previewOrigin = readStashedPreviewOAuthOrigin();
    if (previewOrigin) {
      location.replace(
        buildPreviewLoginReturnUrl(
          previewOrigin,
          location.hash || location.search || ""
        )
      );
      return true;
    }

    var destPath =
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY);
    location.replace(PRODUCTION_ORIGIN + destPath + (location.hash || ""));
    return true;
  }

  function goMessengerAfterAuth() {
    var targetPath = resolvePostLoginTarget();
    clearReturn();
    try {
      if (wantsStagingDb()) {
        sessionStorage.setItem("havkar_db", "staging");
      }
      localStorage.setItem(INTENT_KEY, "messenger");
    } catch (_e) {}
    var previewOrigin = readStashedPreviewOAuthOrigin();
    var host = String(location.hostname || "").toLowerCase();
    if (previewOrigin && safePreviewOrigin(location.origin) !== previewOrigin) {
      clearStashedPreviewOAuthOrigin();
      location.replace(previewOrigin + targetPath);
      return;
    }
    if (isProductionHost(host) || isPreviewHost(host)) {
      clearStashedPreviewOAuthOrigin();
      location.replace(location.origin + targetPath);
      return;
    }
    clearStashedPreviewOAuthOrigin();
    location.replace(pinnedMessengerUrl(targetPath));
  }

  /**
   * OAuth return URL for Messenger Staging (default) OR allowlisted Owner Finance next.
   * - No args / non-finance next: unchanged Messenger behaviour
     (Production origin when invoked from Preview, next=chat).
   - Allowlisted /owner-finance.html (or /finance.html): same-origin Preview/host
     login so Google OAuth does not discard finance next.
   */
  function previewLoginUrl(nextOverride) {
    var financeNext = "";
    try {
      if (
        root.HAVKAR_CANONICAL &&
        typeof root.HAVKAR_CANONICAL.safeNextPath === "function" &&
        typeof root.HAVKAR_CANONICAL.isAllowedOwnerFinanceNext === "function"
      ) {
        var cleaned = root.HAVKAR_CANONICAL.safeNextPath(nextOverride || "");
        if (root.HAVKAR_CANONICAL.isAllowedOwnerFinanceNext(cleaned)) {
          financeNext = cleaned;
        }
      }
    } catch (_e) {}

    if (financeNext) {
      var financeOrigin = location.origin;
      var financeLogin =
        financeOrigin +
        "/login.html?next=" +
        encodeURIComponent(financeNext);
      if (wantsStagingDb()) {
        financeLogin += "&havkar_db=staging";
      }
      return financeLogin;
    }

    if (isPreviewHost(location.hostname)) {
      return (
        location.origin +
        "/login.html?havkar_db=staging&next=" +
        encodeURIComponent(defaultMessengerPath()) +
        "&hm_deliv=" +
        encodeURIComponent(BUILD_DELIVERY) +
        "&" +
        PREVIEW_ORIGIN_PARAM +
        "=" +
        encodeURIComponent(location.origin)
      );
    }
    try {
      var params = new URLSearchParams(location.search || "");
      if (params.get("havkar_db") === "staging") {
        return (
          PRODUCTION_ORIGIN +
          "/login.html?havkar_db=staging&next=" +
          encodeURIComponent("/chat.html?havkar_db=staging")
        );
      }
    } catch (_st) {}
    return publicProductionLoginUrl("/chat.html");
  }

  function hasStoredMessengerSession() {
    try {
      var i;
      for (i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (/^sb-.*-auth-token$/i.test(String(key || "")) && localStorage.getItem(key)) {
          return true;
        }
      }
    } catch (_e) {}
    return false;
  }

  function officialMessengerChatUrl() {
    var host = String(location.hostname || "").toLowerCase();
    if (isProductionHost(host)) {
      return PRODUCTION_ORIGIN + "/chat.html";
    }
    return location.origin + defaultMessengerPath();
  }

  function bouncePublicPreviewPagesIfNeeded() {
    var host = String(location.hostname || "").toLowerCase();
    var path = String(location.pathname || "");
    if (
      !/\/(?:messenger-welcome|messenger-preview-login|messenger-owner-entry)\.html$/i.test(
        path
      )
    ) {
      return false;
    }
    if (hasStoredMessengerSession()) {
      location.replace(officialMessengerChatUrl());
      return true;
    }
    if (!isProductionHost(host)) return false;
    location.replace(publicProductionLoginUrl("/chat.html"));
    return true;
  }

  root.HAVKAR_MESSENGER_AUTH = {
    rememberReturn: rememberReturn,
    readReturn: readReturn,
    clearReturn: clearReturn,
    resolvePostLoginTarget: resolvePostLoginTarget,
    goMessengerAfterAuth: goMessengerAfterAuth,
    rescueHashToPreviewIfNeeded: rescueHashToPreviewIfNeeded,
    bounceOAuthReturnToPreviewIfNeeded: bounceOAuthReturnToPreviewIfNeeded,
    persistPreviewOAuthOriginBeforeRedirect:
      persistPreviewOAuthOriginBeforeRedirect,
    readStashedPreviewOAuthOrigin: readStashedPreviewOAuthOrigin,
    safePreviewOrigin: safePreviewOrigin,
    leaveStalePreviewIfNeeded: leaveStalePreviewIfNeeded,
    hasAuthHash: hasAuthHash,
    defaultMessengerPath: defaultMessengerPath,
    pinnedMessengerUrl: pinnedMessengerUrl,
    previewLoginUrl: previewLoginUrl,
    publicProductionLoginUrl: publicProductionLoginUrl,
    bouncePublicPreviewPagesIfNeeded: bouncePublicPreviewPagesIfNeeded,
    hasStoredMessengerSession: hasStoredMessengerSession,
    officialMessengerChatUrl: officialMessengerChatUrl,
    wantsStagingDb: wantsStagingDb,
    isProductionHost: isProductionHost,
    PREVIEW_ALIAS: PREVIEW_ALIAS,
    PRODUCTION_ORIGIN: PRODUCTION_ORIGIN,
    BUILD_DELIVERY: BUILD_DELIVERY
  };
  try {
    bouncePublicPreviewPagesIfNeeded();
  } catch (_bounce) {}
})(typeof window !== "undefined" ? window : globalThis);
