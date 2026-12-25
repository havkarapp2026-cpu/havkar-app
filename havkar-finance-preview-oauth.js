/**
 * Owner Finance Preview OAuth return.
 * Production and Staging Auth reject *.vercel.app redirect_to and fall back
 * to the Site URL. Finance sign-in therefore returns to the allowlisted
 * Production login URL, then immediately returns the same query and hash to
 * the originating Preview login. The PKCE verifier stays on that Preview origin.
 * Messenger Preview login is unchanged. No tokens are logged.
 */
(function (root) {
  "use strict";

  var PRODUCTION_LOGIN = "https://havkar.online/login.html";
  var FINANCE_NEXT = {
    "/owner-finance.html": true,
    "/finance.html": true
  };

  function financeNextPath(raw) {
    var text = String(raw || "").trim();
    if (!text) return "";
    if (text.charAt(0) !== "/") text = "/" + text;
    if (text.indexOf("?") !== -1) text = text.split("?")[0];
    if (text.indexOf("#") !== -1) text = text.split("#")[0];
    if (text.indexOf("..") !== -1 || text.indexOf("//") !== -1) return "";
    return FINANCE_NEXT[text] ? text : "";
  }

  function previewOrigin(value) {
    try {
      var parsed = new URL(String(value || ""));
      if (parsed.protocol !== "https:") return "";
      if (parsed.username || parsed.password || parsed.port) return "";
      var host = String(parsed.hostname || "").toLowerCase();
      if (!host || host === "havkar-app.vercel.app") return "";
      if (!host.endsWith(".vercel.app")) return "";
      if (host.indexOf("havkar") === -1) return "";
      if (host.indexOf("havkarapp2026-4055s-projects") === -1) return "";
      return parsed.origin;
    } catch (_e) {
      return "";
    }
  }

  function isPreviewHost(hostname) {
    return Boolean(previewOrigin("https://" + String(hostname || "").toLowerCase()));
  }

  function oauthRedirectUrl(nextPath, currentHref) {
    var next = financeNextPath(nextPath);
    if (!next) return "";
    var href = String(
      currentHref ||
        (typeof location !== "undefined" ? location.href : PRODUCTION_LOGIN)
    );
    var current;
    try {
      current = new URL(href);
    } catch (_e) {
      return "";
    }
    var origin = previewOrigin(current.origin);
    if (!origin) {
      var same = new URL("/login.html", current.origin);
      same.searchParams.set("next", next);
      return same.href;
    }
    var bounce = new URL(PRODUCTION_LOGIN);
    bounce.searchParams.set("next", next);
    bounce.searchParams.set("havkar_preview_return", origin);
    return bounce.href;
  }

  function bouncePreviewReturnIfNeeded() {
    try {
      var host = String(location.hostname || "").toLowerCase();
      if (host !== "havkar.online" && host !== "www.havkar.online") return false;
      var params = new URLSearchParams(location.search || "");
      var origin = previewOrigin(params.get("havkar_preview_return"));
      var next = financeNextPath(params.get("next"));
      if (!origin || !next) return false;
      var dest = new URL(origin + "/login.html");
      dest.searchParams.set("next", next);
      params.forEach(function (value, key) {
        if (key === "havkar_preview_return" || key === "next" || key === "havkar_db") {
          return;
        }
        dest.searchParams.set(key, value);
      });
      location.replace(dest.href + String(location.hash || ""));
      return true;
    } catch (_e) {
      return false;
    }
  }

  root.HAVKAR_FINANCE_PREVIEW_OAUTH = {
    financeNextPath: financeNextPath,
    previewOrigin: previewOrigin,
    isPreviewHost: isPreviewHost,
    oauthRedirectUrl: oauthRedirectUrl,
    bouncePreviewReturnIfNeeded: bouncePreviewReturnIfNeeded
  };

  if (typeof location !== "undefined") {
    bouncePreviewReturnIfNeeded();
  }
})(typeof window !== "undefined" ? window : globalThis);
