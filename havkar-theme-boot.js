/**
 * HAVKAR theme boot — sync, first in <head>, prevents FOUC.
 * Preference: light | dark | system (default). Stored locally.
 * Account metadata sync (when signed in) is applied later by havkar-theme.js.
 * Night resolved theme uses deep emerald — never pure black.
 */
(function (root) {
  "use strict";

  var STORAGE_KEY = "havkar_appearance";
  var PROFILE_SETTINGS_KEY = "havkar_profile_settings";
  var ACCOUNT_META_KEY = "havkar_appearance";
  var THEME_COLORS = { light: "#f7fbf6", dark: "#0d3b2e" };

  function normalizePref(value) {
    var v = String(value || "").trim().toLowerCase();
    if (v === "light" || v === "dark" || v === "system") return v;
    return "";
  }

  function readLegacyDarkMode() {
    try {
      var raw = root.localStorage.getItem(PROFILE_SETTINGS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.appearance === "string") {
        var fromProfile = normalizePref(parsed.appearance);
        if (fromProfile) return fromProfile;
      }
      if (parsed && parsed.darkMode === true) return "dark";
      if (parsed && parsed.darkMode === false) return "light";
    } catch (_) {}
    return null;
  }

  function readPreference() {
    try {
      var direct = normalizePref(root.localStorage.getItem(STORAGE_KEY));
      if (direct) return direct;
    } catch (_) {}
    var legacy = readLegacyDarkMode();
    if (legacy) return legacy;
    return "system";
  }

  function systemIsDark() {
    try {
      return !!(
        root.matchMedia &&
        root.matchMedia("(prefers-color-scheme: dark)").matches
      );
    } catch (_) {
      return false;
    }
  }

  function resolveTheme(pref) {
    var p = normalizePref(pref) || "system";
    if (p === "light") return "light";
    if (p === "dark") return "dark";
    return systemIsDark() ? "dark" : "light";
  }

  function applyResolved(theme) {
    var html = root.document && root.document.documentElement;
    if (!html) return;
    var resolved = theme === "dark" ? "dark" : "light";
    html.setAttribute("data-theme", resolved);
    html.setAttribute("data-appearance", readPreference());
    html.classList.toggle("hk-theme-dark", resolved === "dark");
    html.classList.toggle("hk-theme-light", resolved === "light");
    html.style.colorScheme = resolved;
    /* Messenger pages also listen to data-hm-theme — keep them aligned. */
    try {
      html.setAttribute("data-hm-theme", resolved);
    } catch (_) {}
    try {
      var meta = root.document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", THEME_COLORS[resolved]);
    } catch (_) {}
    var body = root.document.body;
    if (body) {
      body.classList.toggle("dark-mode", resolved === "dark");
      body.setAttribute("data-theme", resolved);
      try {
        body.setAttribute("data-hm-theme", resolved);
      } catch (_) {}
    }
  }

  function resetFreshScroll() {
    try {
      if (root.location && root.location.hash) return;
    } catch (_h) {}
    try {
      root.scrollTo(0, 0);
    } catch (_s) {}
    try {
      if (root.document.documentElement) root.document.documentElement.scrollTop = 0;
      if (root.document.body) root.document.body.scrollTop = 0;
    } catch (_b) {}
  }

  function installScrollRestore() {
    try {
      if (root.history && "scrollRestoration" in root.history) {
        root.history.scrollRestoration = "manual";
      }
    } catch (_hr) {}
    var navType = "navigate";
    try {
      var nav =
        root.performance &&
        root.performance.getEntriesByType &&
        root.performance.getEntriesByType("navigation")[0];
      if (nav && nav.type) navType = nav.type;
    } catch (_n) {}
    if (navType === "back_forward") return;
    resetFreshScroll();
    if (root.document && root.document.addEventListener) {
      root.document.addEventListener("DOMContentLoaded", resetFreshScroll);
    }
    if (root.addEventListener) {
      root.addEventListener("pageshow", function (ev) {
        if (ev && ev.persisted && navType === "back_forward") return;
        if (navType !== "back_forward") resetFreshScroll();
      });
    }
  }

  function boot() {
    var pref = readPreference();
    applyResolved(resolveTheme(pref));
    installScrollRestore();
    /* Body may be missing when this runs in <head>; re-apply for body.dark-mode sync. */
    if (!root.document.body && root.document.addEventListener) {
      root.document.addEventListener("DOMContentLoaded", function () {
        applyResolved(resolveTheme(readPreference()));
      });
    }
  }

  boot();

  function loadCookieConsent() {
    try {
      if (!root.document) return;
      if (root.document.querySelector('script[src="/havkar-cookie-consent.js"]')) return;
      var script = root.document.createElement("script");
      script.src = "/havkar-cookie-consent.js";
      script.defer = true;
      (root.document.head || root.document.documentElement).appendChild(script);
    } catch (_cookie) {}
  }
  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", loadCookieConsent);
    } else {
      loadCookieConsent();
    }
  }

  root.HAVKAR_THEME_BOOT = {
    STORAGE_KEY: STORAGE_KEY,
    PROFILE_SETTINGS_KEY: PROFILE_SETTINGS_KEY,
    ACCOUNT_META_KEY: ACCOUNT_META_KEY,
    THEME_COLORS: THEME_COLORS,
    readPreference: readPreference,
    resolveTheme: resolveTheme,
    applyResolved: applyResolved,
    systemIsDark: systemIsDark,
    boot: boot
  };
})(typeof window !== "undefined" ? window : this);
