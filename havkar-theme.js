/**
 * HAVKAR Theme API — Appearance: light | dark | system (default).
 * Persistence: localStorage (all tiles) + auth user_metadata when signed in
 * (survives logout/login for that account). Night = deep emerald, never black.
 */
(function (root) {
  "use strict";

  var boot = root.HAVKAR_THEME_BOOT || null;
  var STORAGE_KEY = (boot && boot.STORAGE_KEY) || "havkar_appearance";
  var PROFILE_SETTINGS_KEY =
    (boot && boot.PROFILE_SETTINGS_KEY) || "havkar_profile_settings";
  var ACCOUNT_META_KEY =
    (boot && boot.ACCOUNT_META_KEY) || "havkar_appearance";
  var MEDIA_QUERY = "(prefers-color-scheme: dark)";
  var listeners = [];
  var media = null;
  var accountSyncReady = false;
  var accountSyncBusy = false;
  var pendingAccountPref = null;
  var ICON_SUN =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5h1.2v3.2H12V2Zm0 16.8h1.2V22H12v-3.2ZM2 12h3.2v1.2H2V12Zm16.8 0H22v1.2h-3.2V12ZM4.9 4.9l2.3 2.3-.9.9-2.3-2.3.9-.9Zm12.8 12.8 2.3 2.3-.9.9-2.3-2.3.9-.9Zm0-12.8.9.9-2.3 2.3-.9-.9 2.3-2.3ZM4.9 19.1l.9-.9 2.3 2.3-.9.9-2.3-2.3Z"/></svg>';
  var ICON_MOON =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M14 3a8 8 0 1 0 7 12 7 7 0 0 1-7-12Z"/></svg>';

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

  function mirrorMessengerTheme(resolved) {
    try {
      root.localStorage.setItem("havkar_messenger_theme", resolved);
    } catch (_) {}
    try {
      var html = root.document.documentElement;
      html.setAttribute("data-hm-theme", resolved);
      if (root.document.body) {
        root.document.body.setAttribute("data-hm-theme", resolved);
      }
    } catch (_) {}
  }

  function syncToggleIcons(resolved) {
    var nodes = root.document.querySelectorAll(
      "#hkThemeToggle, #themeToggle, [data-hk-theme-toggle]"
    );
    Array.prototype.forEach.call(nodes, function (btn) {
      var dark = resolved === "dark";
      btn.setAttribute("aria-pressed", dark ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        dark ? "Switch to light appearance" : "Switch to dark appearance"
      );
      btn.setAttribute("title", dark ? "Day" : "Night");
      /* In night show sun (tap → day); in day show moon (tap → night). */
      btn.innerHTML = dark ? ICON_SUN : ICON_MOON;
    });
  }

  function apply(pref, opts) {
    var options = opts || {};
    var preference = normalizePref(pref || readPreference());
    var resolved = resolveTheme(preference);
    try {
      root.localStorage.setItem(STORAGE_KEY, preference);
    } catch (_) {}
    mirrorProfileSettings(preference, resolved);
    mirrorMessengerTheme(resolved);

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

    try {
      root.document.documentElement.setAttribute("data-appearance", preference);
    } catch (_) {}

    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i]({ preference: preference, theme: resolved });
      } catch (_) {}
    }

    syncAppearanceControls(preference);
    syncToggleIcons(resolved);

    if (!options.skipAccountSync) {
      persistToAccount(preference);
    }
    return { preference: preference, theme: resolved };
  }

  function setPreference(pref) {
    return apply(normalizePref(pref));
  }

  function toggleDayNight() {
    var next = resolveTheme(readPreference()) === "dark" ? "light" : "dark";
    return setPreference(next);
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
          if (btn.checked) {
            setPreference(btn.value || btn.getAttribute("data-hk-appearance"));
          }
        });
      }
    });
    syncAppearanceControls(readPreference());
  }

  function bindThemeToggles(rootEl) {
    var scope = rootEl || root.document;
    var toggles = scope.querySelectorAll(
      "#hkThemeToggle, #themeToggle, [data-hk-theme-toggle]"
    );
    Array.prototype.forEach.call(toggles, function (btn) {
      /* #themeToggle may already have a page-owned click handler (HAVKAR AI).
         Only sync icons there unless explicitly opted in via data-hk-theme-toggle. */
      var pageOwned =
        btn.id === "themeToggle" && !btn.hasAttribute("data-hk-theme-toggle");
      if (pageOwned) return;
      if (btn.getAttribute("data-hk-theme-toggle-bound") === "1") return;
      btn.setAttribute("data-hk-theme-toggle-bound", "1");
      btn.addEventListener("click", function (ev) {
        ev.preventDefault();
        toggleDayNight();
      });
    });
    syncToggleIcons(resolveTheme(readPreference()));
  }

  function mountHeaderToggle() {
    if (!root.document || !root.document.body) return null;
    if (root.document.getElementById("hkThemeToggle")) {
      bindThemeToggles();
      return root.document.getElementById("hkThemeToggle");
    }
    /* Pages that already own an AI-style #themeToggle — reuse, do not duplicate. */
    if (root.document.getElementById("themeToggle")) {
      bindThemeToggles();
      return root.document.getElementById("themeToggle");
    }
    if (root.document.documentElement.getAttribute("data-hk-theme-toggle") === "off") {
      return null;
    }

    var btn = root.document.createElement("button");
    btn.type = "button";
    btn.id = "hkThemeToggle";
    btn.className = "hk-theme-toggle";
    btn.setAttribute("data-hk-theme-toggle", "1");

    var slot = root.document.querySelector("[data-hk-theme-slot]");
    var actions =
      root.document.querySelector(".top-actions") ||
      root.document.querySelector(".header-actions") ||
      root.document.querySelector(".hm-header-actions");
    if (slot) {
      btn.classList.add("hk-theme-toggle--inline");
      slot.appendChild(btn);
    } else if (actions) {
      btn.classList.add("hk-theme-toggle--inline");
      actions.insertBefore(btn, actions.firstChild);
    } else {
      btn.classList.add("hk-theme-toggle--float");
      root.document.body.appendChild(btn);
    }

    bindThemeToggles();
    return btn;
  }

  function getSupabaseClient() {
    try {
      if (root.supabase && typeof root.supabase.auth === "object") {
        return root.supabase;
      }
    } catch (_) {}
    try {
      if (
        root.HAVKAR_SUPABASE &&
        root.HAVKAR_SUPABASE.auth &&
        typeof root.HAVKAR_SUPABASE.auth.getSession === "function"
      ) {
        return root.HAVKAR_SUPABASE;
      }
    } catch (_) {}
    return null;
  }

  function persistToAccount(pref) {
    var client = getSupabaseClient();
    if (!client || !client.auth || typeof client.auth.updateUser !== "function") {
      return Promise.resolve({ ok: false, reason: "no-client" });
    }
    var preference = normalizePref(pref);
    if (accountSyncBusy) {
      /* Keep latest preference; flush after in-flight update finishes. */
      pendingAccountPref = preference;
      return Promise.resolve({ ok: false, reason: "busy_queued" });
    }
    accountSyncBusy = true;
    pendingAccountPref = null;
    var payload = {};
    payload[ACCOUNT_META_KEY] = preference;
    return client.auth
      .updateUser({ data: payload })
      .then(function (res) {
        accountSyncBusy = false;
        if (res && res.error) return { ok: false, error: res.error };
        accountSyncReady = true;
        updateSyncHints(true);
        if (pendingAccountPref && pendingAccountPref !== preference) {
          var next = pendingAccountPref;
          pendingAccountPref = null;
          return persistToAccount(next);
        }
        pendingAccountPref = null;
        return { ok: true };
      })
      .catch(function (err) {
        accountSyncBusy = false;
        return { ok: false, error: err };
      });
  }

  function hydrateFromAccount() {
    var client = getSupabaseClient();
    if (!client || !client.auth || typeof client.auth.getSession !== "function") {
      return Promise.resolve(null);
    }
    return client.auth
      .getSession()
      .then(function (res) {
        var session = res && res.data && res.data.session;
        var user = session && session.user;
        if (!user) {
          updateSyncHints(false);
          return null;
        }
        var meta = user.user_metadata || {};
        /* Raw meta must be checked BEFORE normalizePref — normalize always
           returns light|dark|system, so empty account meta used to become
           "system" and overwrite a real local preference on sign-in. */
        var rawMeta = meta[ACCOUNT_META_KEY] || meta.appearance || "";
        accountSyncReady = true;
        updateSyncHints(true);
        if (!String(rawMeta || "").trim()) {
          /* Push current local preference so logout/login restores it.
             Must await — otherwise a later hydrate can race and treat the
             still-empty meta as missing again, or tests/UI read stale meta. */
          return persistToAccount(readPreference()).then(function () {
            return null;
          });
        }
        var fromAccount = normalizePref(rawMeta);
        if (fromAccount !== readPreference()) {
          apply(fromAccount, { skipAccountSync: true });
        }
        return fromAccount;
      })
      .catch(function () {
        return null;
      });
  }

  function watchAuth() {
    var client = getSupabaseClient();
    if (!client || !client.auth || typeof client.auth.onAuthStateChange !== "function") {
      return;
    }
    try {
      client.auth.onAuthStateChange(function (event) {
        var name = String(event || "");
        if (
          name === "SIGNED_IN" ||
          name === "TOKEN_REFRESHED" ||
          name === "USER_UPDATED" ||
          name === "INITIAL_SESSION"
        ) {
          hydrateFromAccount();
        } else if (name === "SIGNED_OUT") {
          updateSyncHints(false);
        }
      });
    } catch (_) {}
  }

  function watchCrossTabStorage() {
    try {
      root.addEventListener("storage", function (ev) {
        if (!ev || ev.key !== STORAGE_KEY) return;
        if (!ev.newValue) return;
        apply(ev.newValue, { skipAccountSync: true });
      });
    } catch (_) {}
  }

  function updateSyncHints(signedIn) {
    var nodes = root.document.querySelectorAll(
      '[data-i18n="appearanceSyncNote"], .hk-appearance-hint'
    );
    Array.prototype.forEach.call(nodes, function (node) {
      if (node.getAttribute("data-i18n") !== "appearanceSyncNote" &&
          !node.classList.contains("hk-appearance-hint")) {
        return;
      }
      if (node.getAttribute("data-i18n") === "appearanceSyncNote" ||
          node.classList.contains("hk-appearance-hint")) {
        if (signedIn) {
          node.textContent =
            "Preference is saved on this device and to your HAVKAR account (survives logout/login).";
        } else {
          node.textContent =
            "Preference is stored on this device. Sign in to keep it across logout/login on other browsers.";
        }
      }
    });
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
    apply(readPreference(), { skipAccountSync: true });
    bindAppearanceControls();
    mountHeaderToggle();
    bindThemeToggles();
    watchSystem();
    watchCrossTabStorage();
    watchAuth();
    markReady();
    /* Account hydrate is async — does not block first paint. */
    hydrateFromAccount();
    /* Retry hydrate after auth scripts finish loading (late supabase). */
    root.setTimeout(function () {
      watchAuth();
      hydrateFromAccount();
    }, 1200);
    root.setTimeout(function () {
      hydrateFromAccount();
    }, 3500);
  }

  if (root.document.readyState === "loading") {
    root.document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  root.HAVKAR_THEME = {
    STORAGE_KEY: STORAGE_KEY,
    ACCOUNT_META_KEY: ACCOUNT_META_KEY,
    getPreference: readPreference,
    setPreference: setPreference,
    toggleDayNight: toggleDayNight,
    resolveTheme: resolveTheme,
    getTheme: function () {
      return resolveTheme(readPreference());
    },
    apply: apply,
    onChange: onChange,
    bindAppearanceControls: bindAppearanceControls,
    syncAppearanceControls: syncAppearanceControls,
    mountHeaderToggle: mountHeaderToggle,
    bindThemeToggles: bindThemeToggles,
    hydrateFromAccount: hydrateFromAccount,
    persistToAccount: persistToAccount,
    isDark: function () {
      return resolveTheme(readPreference()) === "dark";
    },
    syncSupported: true,
    syncNote:
      "Appearance is stored in this browser and, when signed in, in your HAVKAR account metadata so it survives logout/login."
  };
})(typeof window !== "undefined" ? window : this);
