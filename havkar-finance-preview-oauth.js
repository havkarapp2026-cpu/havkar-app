/**
 * Owner Finance Preview OAuth return.
 * Staging Auth accepts only the exact branch login URL, with no query string.
 * Preview finance sign-in therefore returns to that stable branch login,
 * then continues to the finance page on the same Preview origin.
 * Production finance login is unchanged. No tokens are logged.
 */
(function (root) {
  "use strict";

  var FINANCE_NEXT_KEY = "havkar_finance_preview_next";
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

  function isBranchAliasHost(hostname) {
    var host = String(hostname || "").toLowerCase();
    return isPreviewHost(host) && host.indexOf("-git-") !== -1;
  }

  function rememberFinanceNext(nextPath) {
    var next = financeNextPath(nextPath);
    if (!next) return "";
    try {
      sessionStorage.setItem(FINANCE_NEXT_KEY, next);
    } catch (_e) {}
    return next;
  }

  function rememberedFinanceNext() {
    try {
      return financeNextPath(sessionStorage.getItem(FINANCE_NEXT_KEY));
    } catch (_e) {
      return "";
    }
  }

  function restoreFinanceNextInUrl() {
    try {
      if (typeof location === "undefined" || typeof history === "undefined") return "";
      if (!isPreviewHost(location.hostname)) return "";
      var params = new URLSearchParams(location.search || "");
      var current = financeNextPath(params.get("next"));
      var next = current || rememberedFinanceNext();
      if (!next) return "";
      rememberFinanceNext(next);
      if (current) return next;
      params.set("next", next);
      var search = params.toString();
      history.replaceState(
        {},
        document.title,
        location.pathname + (search ? "?" + search : "") + String(location.hash || "")
      );
      return next;
    } catch (_e) {
      return "";
    }
  }

  function oauthRedirectUrl(nextPath, currentHref) {
    var next = financeNextPath(nextPath);
    if (!next) return "";
    var href = String(
      currentHref ||
        (typeof location !== "undefined" ? location.href : "")
    );
    var current;
    try {
      current = new URL(href);
    } catch (_e) {
      return "";
    }
    if (!isPreviewHost(current.hostname)) {
      var same = new URL("/login.html", current.origin);
      same.searchParams.set("next", next);
      return same.href;
    }
    if (!isBranchAliasHost(current.hostname)) return "";
    rememberFinanceNext(next);
    return current.origin + "/login.html";
  }

  function bouncePreviewReturnIfNeeded() {
    return false;
  }

  root.HAVKAR_FINANCE_PREVIEW_OAUTH = {
    financeNextPath: financeNextPath,
    previewOrigin: previewOrigin,
    isPreviewHost: isPreviewHost,
    isBranchAliasHost: isBranchAliasHost,
    rememberFinanceNext: rememberFinanceNext,
    rememberedFinanceNext: rememberedFinanceNext,
    restoreFinanceNextInUrl: restoreFinanceNextInUrl,
    oauthRedirectUrl: oauthRedirectUrl,
    bouncePreviewReturnIfNeeded: bouncePreviewReturnIfNeeded
  };

  if (typeof location !== "undefined") {
    restoreFinanceNextInUrl();
  }
})(typeof window !== "undefined" ? window : globalThis);
