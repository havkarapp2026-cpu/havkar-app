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

    var params = new URLSearchParams(location.search || "");
    var previewOrigin = "";
    try {
      var po = params.get("hm_preview_origin") || "";
      if (po) {
        var parsed = new URL(po);
        if (
          parsed.hostname &&
          /\.vercel\.app$/i.test(parsed.hostname) &&
          parsed.hostname !== "havkar-app.vercel.app"
        ) {
          previewOrigin = parsed.origin;
        }
      }
    } catch (_po) {}
    if (!previewOrigin) {
      var winName = String(window.name || "");
      var prefix = "havkar_preview_oauth:v1:";
      if (winName.indexOf(prefix) === 0) {
        try {
          var fromWin = decodeURIComponent(winName.slice(prefix.length));
          var parsedWin = new URL(fromWin);
          if (
            /\.vercel\.app$/i.test(parsedWin.hostname) &&
            parsedWin.hostname !== "havkar-app.vercel.app"
          ) {
            previewOrigin = parsedWin.origin;
          }
        } catch (_win) {}
      }
    }

    var BUILD = "hm-wa-20261213x";
    var dest =
      params.get("hm_dest") ||
      "/chat.html?havkar_db=staging&hm_deliv=" + encodeURIComponent(BUILD);
    if (dest.charAt(0) !== "/") {
      dest =
        "/chat.html?havkar_db=staging&hm_deliv=" + encodeURIComponent(BUILD);
    }

    var targetOrigin = previewOrigin || "https://havkar.online";
    var target =
      targetOrigin +
      "/login.html?havkar_db=staging&hm_deliv=" +
      encodeURIComponent(BUILD) +
      "&next=" +
      encodeURIComponent(dest) +
      (previewOrigin
        ? "&hm_preview_origin=" + encodeURIComponent(previewOrigin)
        : "") +
      hash;

    location.replace(target);
  } catch (_e) {}
})();
