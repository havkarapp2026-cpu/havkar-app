/**
 * HAVKAR — Staging Site-URL OAuth hash bridge (surgical).
 *
 * When Supabase Staging Auth rejects a Preview redirect_to and falls back to
 * Site URL https://staging.havkar.online/#access_token=..., this script
 * immediately forwards the hash to Messenger Preview login so the Staging
 * session is established on the Preview origin.
 *
 * Does not alter home tiles, logos, Stripe, or Stellar.
 * Never logs tokens.
 */
(function () {
  "use strict";
  try {
    var hash = String(location.hash || "");
    if (
      hash.indexOf("access_token=") === -1 &&
      hash.indexOf("refresh_token=") === -1 &&
      hash.indexOf("error=") === -1
    ) {
      return;
    }

    var host = String(location.hostname || "").toLowerCase();
    if (host !== "staging.havkar.online") {
      return;
    }

    /* MUST stay on fec6f7 (#371). Production previously shipped daca79 here and
       delivered Owner the OLD Messenger (Buyer/Seller, no badge) after Google. */
    var PREVIEW =
      "https://havkar-app-git-cursor-messe-fec6f7-havkarapp2026-4055s-projects.vercel.app";
    var params = new URLSearchParams(location.search || "");
    var dest = params.get("hm_dest") || "/chat.html?havkar_db=staging&hm_deliv=hm-deliv-20261206c";
    if (dest.charAt(0) !== "/") {
      dest = "/chat.html?havkar_db=staging&hm_deliv=hm-deliv-20261206c";
    }

    var target =
      PREVIEW +
      "/login.html?havkar_db=staging&hm_deliv=hm-deliv-20261206c&next=" +
      encodeURIComponent(dest) +
      hash;

    location.replace(target);
  } catch (_e) {}
})();
