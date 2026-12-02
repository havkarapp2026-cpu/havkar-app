/**
 * HAVKAR Theme API — Appearance: light | dark | system (default).
 * Persistence: localStorage only (no secure cross-device sync infra for theme).
 */
(function (root) {
  "use strict";

  var boot = root.HAVKAR_THEME_BOOT || null;
  var STORAGE_KEY = (boot && boot.STORAGE_KEY) || "havkar_appearance";
  var PROFILE_SETTINGS_KEY =
    (boot && boot.PROFILE_SETTINGS_KEY) || "havkar_profile_settings";
  var MEDIA_QUERY = "(prefers-color-scheme: dark)";
  var listeners = [];
  var media = null;

  function normalizePref(value) {
    var v = String(value || "").trim().toLowerCase();
    if (v === "light" || v === "dark" || v === "system") return v;
    return "system";
  }

  function readPreference() {
    if (boot && typeof boot.readPreference === "function") {
      return normalizePref(boot.readPreference());
    }
    try {
      var direct = root.localStorage.getItem(STORAGE_KEY);
      if (direct) return normalizePref(direct);
    } catch (_) {}
    return "system";
  }

  function systemIsDark() {
    if (boot && typeof boot.systemIsDark === "function") {
      return !!boot.systemIsDark();
    }
    try {
      return !!(root.matchMedia && root.matchMedia(MEDIA_QUERY).matches);
    } catch (_) {
      return false;
    }
  }

  function resolveTheme(pref) {
    var p = normalizePref(pref || readPreference());
    if (p === "light") return "light";
    if (p === "dark") return "dark";
    return systemIsDark() ? "dark" : "light";
  }

  function mirrorProfileSettings(pref, resolved) {
    try {
      var raw = root.localStorage.getItem(PROFILE_SETTINGS_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== "object") parsed = {};
      parsed.appearance = pref;
      parsed.darkMode = resolved === "dark";
      root.localStorage.setItem(PROFILE_SETTINGS_KEY, JSON.stringify(parsed));
    } catch (_) {}
  }

  function apply(pref) {
    var preference = normalizePref(pref || readPreference());
    var resolved = resolveTheme(preference);
    try {
      root.localStorage.setItem(STORAGE_KEY, preference);
    } catch (_) {}
    mirrorProfileSettings(preference, resolved);

    if (boot && typeof boot.applyResolved === "function") {
      boot.applyResolved(resolved);
    } else {
      var html = root.document.documentElement;
      html.setAttribute("data-theme", resolved);
      html.setAttribute("data-appearance", preference);
      html.classList.toggle("hk-theme-dark", resolved === "dark");
      html.classList.toggle("hk-theme-light", resolved === "light");
      html.style.colorScheme = resolved;
      if (root.document.body) {
        root.document.body.classList.toggle("dark-mode", resolved === "dark");
        root.document.body.setAttribute("data-theme", resolved);
      }
    }

    // Keep html data-appearance accurate even when boot.applyResolved ran.
    try {
      root.document.documentElement.setAttribute("data-appearance", preference);
    } catch (_) {}

    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i]({ preference: preference, theme: resolved });
      } catch (_) {}
    }

    syncAppearanceControls(preference);
    return { preference: preference, theme: resolved };
  }

  function setPreference(pref) {
    return apply(normalizePref(pref));
  }

  function onChange(fn) {
    if (typeof fn !== "function") return function () {};
    listeners.push(fn);
    return function unsubscribe() {
      listeners = listeners.filter(function (x) {
        return x !== fn;
      });
    };
  }

  function syncAppearanceControls(pref) {
    var preference = normalizePref(pref || readPreference());
    var nodes = root.document.querySelectorAll("[data-hk-appearance]");
    Array.prototype.forEach.call(nodes, function (node) {
      var value = normalizePref(node.getAttribute("data-hk-appearance"));
      var active = value === preference;
      node.classList.toggle("is-active", active);
      node.setAttribute("aria-checked", active ? "true" : "false");
      if (node.tagName === "INPUT" && node.type === "radio") {
        node.checked = active;
      }
    });
    var group = root.document.getElementById("hkAppearanceGroup");
    if (group) {
      group.setAttribute("data-current", preference);
    }
  }

  function bindAppearanceControls(rootEl) {
    var scope = rootEl || root.document;
    var buttons = scope.querySelectorAll("[data-hk-appearance]");
    Array.prototype.forEach.call(buttons, function (btn) {
      if (btn.getAttribute("data-hk-appearance-bound") === "1") return;
      btn.setAttribute("data-hk-appearance-bound", "1");
      btn.addEventListener("click", function () {
        var value = btn.getAttribute("data-hk-appearance");
        setPreference(value);
      });
      if (btn.tagName === "INPUT" && btn.type === "radio") {
        btn.addEventListener("change", function () {
          if (btn.checked) setPreference(btn.value || btn.getAttribute("data-hk-appearance"));
        });
      }
    });
    syncAppearanceControls(readPreference());
  }

  function watchSystem() {
    try {
      if (!root.matchMedia) return;
      media = root.matchMedia(MEDIA_QUERY);
      var handler = function () {
        if (readPreference() === "system") apply("system");
      };
      if (typeof media.addEventListener === "function") {
        media.addEventListener("change", handler);
      } else if (typeof media.addListener === "function") {
        media.addListener(handler);
      }
    } catch (_) {}
  }

  function markReady() {
    try {
      root.document.documentElement.classList.add("hk-theme-ready");
    } catch (_) {}
  }

  function init() {
    apply(readPreference());
    bindAppearanceControls();
    watchSystem();
    markReady();
  }

  if (root.document.readyState === "loading") {
    root.document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  root.HAVKAR_THEME = {
    STORAGE_KEY: STORAGE_KEY,
    getPreference: readPreference,
    setPreference: setPreference,
    resolveTheme: resolveTheme,
    getTheme: function () {
      return resolveTheme(readPreference());
    },
    apply: apply,
    onChange: onChange,
    bindAppearanceControls: bindAppearanceControls,
    syncAppearanceControls: syncAppearanceControls,
    isDark: function () {
      return resolveTheme(readPreference()) === "dark";
    },
    syncSupported: false,
    syncNote:
      "Appearance is stored in this browser (localStorage). Cross-device account sync for theme is not available yet."
  };
})(typeof window !== "undefined" ? window : this);
