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
  root.HAVKAR_HEALTH_UI = {
    cfg: cfg,
    client: client,
    countryCode: countryCode,
    setLiveText: setLiveText,
    setLiveHtml: setLiveHtml
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
