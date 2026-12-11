/**
 * HAVKAR — Staging Site-URL OAuth hash bridge (surgical).
 *
 * When Supabase Staging Auth rejects a Preview redirect_to and falls back to
 * Site URL https://staging.havkar.online/#access_token=..., this script
 * immediately forwards the hash to Production Messenger login with staging DB
 * so disposable Staging sessions establish on the published Messenger UI.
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

    /* After Messenger Production publish: bounce staging Site URL → havkar.online */
    var TARGET = "https://havkar.online";
    var params = new URLSearchParams(location.search || "");
    var dest = params.get("hm_dest") || "/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261211x";
    if (dest.charAt(0) !== "/") {
      dest = "/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261211x";
    }

    var target =
      TARGET +
      "/login.html?havkar_db=staging&hm_deliv=hm-wa-20261211x&next=" +
      encodeURIComponent(dest) +
      hash;

    location.replace(target);
  } catch (_e) {}
})();
