(function (root) {
  "use strict";
  function cfg() {
    if (typeof root.HAVKAR_RESOLVE_SUPABASE_CONFIG === "function") {
      return root.HAVKAR_RESOLVE_SUPABASE_CONFIG() || {};
    }
    return root.HAVKAR_SUPABASE_CONFIG || {};
  }
  function client() {
    var c = cfg();
    var key = c.publishableKey || c.anonKey;
    if (!(root.supabase && c.url && key)) return null;
    return root.supabase.createClient(c.url, key);
  }
  function countryCode(value) {
    return String(value || "").trim().toUpperCase().slice(0, 2);
  }
  function setLiveText(el, text) {
    if (!el) return;
    el.removeAttribute("data-i18n");
    el.textContent = text == null ? "" : String(text);
  }
  function setLiveHtml(el, html) {
    if (!el) return;
    el.removeAttribute("data-i18n");
    el.innerHTML = html == null ? "" : String(html);
  }
  function statusLabel(value) {
    var raw = String(value || "").trim();
    var key = {
      pending: "health.status_pending",
      pending_review: "health.status_pending_review",
      published: "health.status_published",
      verified: "health.status_verified",
      rejected: "health.status_rejected",
      suspended: "health.status_suspended",
      requested: "health.appt_requested",
      confirmed: "health.appt_confirmed",
      cancelled: "health.appt_cancelled"
    }[raw];
    var i18n = root.HAVKAR_HEALTH_I18N;
    if (key && i18n && i18n.t) {
      var text = i18n.t(key);
      if (text && text !== key) return text;
    }
    return raw;
  }
  root.HAVKAR_HEALTH_UI = {
    cfg: cfg,
    client: client,
    countryCode: countryCode,
    setLiveText: setLiveText,
    setLiveHtml: setLiveHtml,
    statusLabel: statusLabel
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
