window.HAVKAR_SUPABASE_CONFIG = {
  url: "https://gispovnciifgikvgpzck.supabase.co",
  publishableKey: "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq"
};

/* Staging project — Dual-Inbox experimental only. Never the default on Production hosts. */
window.HAVKAR_SUPABASE_STAGING_CONFIG = {
  url: "https://keglioewbkgdabsizvys.supabase.co",
  publishableKey: "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8",
  /* Public OAuth client id that Staging Auth already sends to Google. Not a secret. */
  googleClientId: "377587503361-kaeb52040ninutbme484qt7pn1knkljm.apps.googleusercontent.com"
};

/**
 * Resolve which Supabase project the page should use.
 * Production remains default on Production hosts.
 * Staging activates when:
 * - hostname staging.havkar.online
 * - ?havkar_db=staging (or sessionStorage)
 * - Vercel Preview host (*.vercel.app except production alias havkar-app.vercel.app)
 */
window.HAVKAR_RESOLVE_SUPABASE_CONFIG = function HAVKAR_RESOLVE_SUPABASE_CONFIG() {
  var prod = window.HAVKAR_SUPABASE_CONFIG;
  var staging = window.HAVKAR_SUPABASE_STAGING_CONFIG;
  try {
    var host = String((location && location.hostname) || "").toLowerCase();
    var params = new URLSearchParams((location && location.search) || "");
    var fromQuery = String(params.get("havkar_db") || "").toLowerCase();
    var fromStore = "";
    try {
      fromStore = String(sessionStorage.getItem("havkar_db") || "").toLowerCase();
    } catch (_e) {}
    if (fromQuery === "staging" || fromQuery === "production") {
      try {
        sessionStorage.setItem("havkar_db", fromQuery);
      } catch (_e2) {}
    }
    var isVercelPreview =
      host.endsWith(".vercel.app") &&
      host !== "havkar-app.vercel.app";
    var wantStaging =
      host === "staging.havkar.online" ||
      fromQuery === "staging" ||
      fromStore === "staging" ||
      (isVercelPreview && fromQuery !== "production" && fromStore !== "production");
    if (wantStaging && staging && staging.url && staging.publishableKey) {
      return {
        url: staging.url,
        publishableKey: staging.publishableKey,
        env: "staging"
      };
    }
  } catch (_err) {}
  return {
    url: prod.url,
    publishableKey: prod.publishableKey,
    env: "production"
  };
};
