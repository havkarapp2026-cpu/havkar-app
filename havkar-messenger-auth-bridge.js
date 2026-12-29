/**
 * HAVKAR Messenger — auth return bridge (Production-safe).
 * On Production hosts: same-origin, Production DB (no forced staging).
 * On Preview: same-origin. On staging.havkar.online: same-origin Staging DB,
 * except Owner Finance, which still returns to Production login.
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
  /** Retired Vercel deployment ids only — do not mark current PR preview aliases stale. */
  var STALE_PREVIEW_RE = /daca79|fec6f7/i;
  var BUILD_DELIVERY = "hm-wa-20261213x";
  /** Supabase Staging Auth allow list (project keglioewbkgdabsizvys). Production Auth unchanged. */
  var STAGING_SUPABASE_VERCEL_REDIRECT_GLOB =
    "https://*-havkarapp2026-4055s-projects.vercel.app/**";

  function isPreviewHost(host) {
    host = String(host || "").toLowerCase();
    if (!host) return false;
    if (host === "havkar-app.vercel.app") return false;
    return host.endsWith(".vercel.app");
  }

  function isStagingHost(host) {
    return String(host || "").toLowerCase() === "staging.havkar.online";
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
    return isStagingHost(host) || isPreviewHost(host);
  }

  function messengerOrigin() {
    var host = String(location.hostname || "").toLowerCase();
    if (isProductionHost(host)) return PRODUCTION_ORIGIN;
    if (isPreviewHost(host) || isStagingHost(host)) return location.origin;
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

  /** Staging reset links must open the new-password form here, not on Production. */
  function isStagingRecoveryPage() {
    return (
      String(location.hostname || "").toLowerCase() === "staging.havkar.online" &&
      /\/login\.html$/i.test(location.pathname || "") &&
      /[?&#]type=recovery(?:[&#]|$)/.test(
        String(location.search || "") + String(location.hash || "")
      )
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
        if (isPreviewHost(location.hostname) && u.hostname !== location.hostname) {
          /* Drop Staging Site URL return pins when testing on Vercel Preview. */
        } else if (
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
    if (isStagingRecoveryPage()) return false;
    var host = String(location.hostname || "").toLowerCase();
    if (isProductionHost(host)) return false;
    if (isPinnedPreviewHost(host)) return false;
    if (isPreviewHost(host) || isStagingHost(host)) return false;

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
      STALE_PREVIEW_RE.test(String(location.hostname || ""));
    if (!force) return false;

    var destOrigin = PRODUCTION_ORIGIN;
    var dest =
      destOrigin +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY) +
      location.hash;
    location.replace(dest);
    return true;
  }

  /**
   * Staging sign-in and Messenger stay on Staging.
   * Owner Finance still returns to Production login, because those pages
   * use the Production database on this host.
   */
  function leaveStalePreviewIfNeeded() {
    if (!isStagingHost(location.hostname)) return false;
    if (isStagingRecoveryPage()) return false;

    var nextParam = "";
    try {
      nextParam = String(new URLSearchParams(location.search || "").get("next") || "");
    } catch (_next) {}
    if (
      !root.HAVKAR_CANONICAL ||
      typeof root.HAVKAR_CANONICAL.isAllowedOwnerFinanceNext !== "function" ||
      !root.HAVKAR_CANONICAL.isAllowedOwnerFinanceNext(nextParam)
    ) {
      return false;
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
    var host = String(location.hostname || "").toLowerCase();
    if (isProductionHost(host) || isPreviewHost(host) || isStagingHost(host)) {
      location.replace(location.origin + targetPath);
      return;
    }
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

    if (isPreviewHost(location.hostname) || isStagingHost(location.hostname)) {
      /* Google redirectTo for Staging Auth — must match Redirect URLs
         (Preview: store doc PR539; Staging host: Site URL). */
      return (
        location.origin +
        "/login.html?havkar_db=staging&next=" +
        encodeURIComponent(defaultMessengerPath()) +
        "&hm_deliv=" +
        encodeURIComponent(BUILD_DELIVERY)
      );
    }
    try {
      var params = new URLSearchParams(location.search || "");
      var host = String(location.hostname || "").toLowerCase();
      if (
        params.get("havkar_db") === "staging" &&
        !isProductionHost(host) &&
        (host === "staging.havkar.online" || isPreviewHost(host))
      ) {
        return (
          location.origin +
          "/login.html?havkar_db=staging&next=" +
          encodeURIComponent(defaultMessengerPath()) +
          "&hm_deliv=" +
          encodeURIComponent(BUILD_DELIVERY)
        );
      }
      if (params.get("havkar_db") === "staging" && isProductionHost(host)) {
        return (
          PRODUCTION_ORIGIN +
          "/login.html?havkar_db=staging&next=" +
          encodeURIComponent("/chat.html?havkar_db=staging")
        );
      }
    } catch (_st) {}
    return publicProductionLoginUrl("/chat.html");
  }

  /** Same-origin Google redirectTo for Messenger on Vercel Preview (PR testing). */
  function vercelPreviewMessengerOAuthLoginUrl() {
    if (!isPreviewHost(location.hostname)) return "";
    return (
      location.origin +
      "/login.html?havkar_db=staging&next=" +
      encodeURIComponent(defaultMessengerPath()) +
      "&hm_deliv=" +
      encodeURIComponent(BUILD_DELIVERY)
    );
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

  /**
   * Keep Vercel Preview messenger/login on the same preview host.
   * Does not navigate to staging.havkar.online.
   */
  function pinPreviewMessengerHostIfNeeded() {
    var host = String(location.hostname || "").toLowerCase();
    if (!isPreviewHost(host)) return false;
    var path = String(location.pathname || "");
    if (!/^\/(chat|login)\.html$/i.test(path)) return false;
    try {
      var remembered = readReturn();
      if (remembered) {
        var rememberedHost = new URL(remembered).hostname;
        if (rememberedHost !== host) {
          clearReturn();
          rememberReturn(defaultMessengerPath());
        }
      }
    } catch (_rem) {}
    try {
      var params = new URLSearchParams(location.search || "");
      if (params.get("havkar_db") !== "staging") {
        params.set("havkar_db", "staging");
        history.replaceState(
          {},
          "",
          path + "?" + params.toString() + (location.hash || "")
        );
      }
      sessionStorage.setItem("havkar_db", "staging");
    } catch (_pin) {}
    return false;
  }

  function parseAuthorizeRedirectOrigin(authorizeUrl) {
    try {
      var auth = new URL(String(authorizeUrl || ""));
      var raw =
        auth.searchParams.get("redirect_to") ||
        auth.searchParams.get("redirect_to_url") ||
        "";
      if (!raw) return "";
      return new URL(raw).origin;
    } catch (_e) {
      return "";
    }
  }

  function assertOAuthRedirectStaysOnPreview(redirectToUrl) {
    if (!isPreviewHost(location.hostname)) return true;
    try {
      return new URL(String(redirectToUrl || "")).origin === location.origin;
    } catch (_e) {
      return false;
    }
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
    leaveStalePreviewIfNeeded: leaveStalePreviewIfNeeded,
    hasAuthHash: hasAuthHash,
    defaultMessengerPath: defaultMessengerPath,
    pinnedMessengerUrl: pinnedMessengerUrl,
    previewLoginUrl: previewLoginUrl,
    vercelPreviewMessengerOAuthLoginUrl: vercelPreviewMessengerOAuthLoginUrl,
    pinPreviewMessengerHostIfNeeded: pinPreviewMessengerHostIfNeeded,
    parseAuthorizeRedirectOrigin: parseAuthorizeRedirectOrigin,
    assertOAuthRedirectStaysOnPreview: assertOAuthRedirectStaysOnPreview,
    isPreviewHost: isPreviewHost,
    isStagingHost: isStagingHost,
    publicProductionLoginUrl: publicProductionLoginUrl,
    bouncePublicPreviewPagesIfNeeded: bouncePublicPreviewPagesIfNeeded,
    hasStoredMessengerSession: hasStoredMessengerSession,
    officialMessengerChatUrl: officialMessengerChatUrl,
    wantsStagingDb: wantsStagingDb,
    isProductionHost: isProductionHost,
    PREVIEW_ALIAS: PREVIEW_ALIAS,
    PRODUCTION_ORIGIN: PRODUCTION_ORIGIN,
    BUILD_DELIVERY: BUILD_DELIVERY,
    STAGING_SUPABASE_VERCEL_REDIRECT_GLOB: STAGING_SUPABASE_VERCEL_REDIRECT_GLOB
  };
  try {
    pinPreviewMessengerHostIfNeeded();
    bouncePublicPreviewPagesIfNeeded();
  } catch (_bounce) {}
})(typeof window !== "undefined" ? window : globalThis);
