/**
 * HAVKAR — Google One Tap for the Staging site only.
 *
 * Google checks the page origin against the OAuth client. Only
 * https://staging.havkar.online is registered for the Staging client, so Preview
 * hosts keep only the "Continue with Google" button and Production never starts this.
 * The button stays the fallback whenever Google does not show the prompt.
 * Never logs credentials.
 */
(function (root) {
  "use strict";

  var ONE_TAP_HOST = "staging.havkar.online";
  var GSI_SRC = "https://accounts.google.com/gsi/client";
  var started = false;

  function clientId() {
    var staging = root.HAVKAR_SUPABASE_STAGING_CONFIG;
    return (staging && staging.googleClientId) || "";
  }

  function isEnabled() {
    return (
      String(root.location.hostname || "").toLowerCase() === ONE_TAP_HOST &&
      Boolean(clientId())
    );
  }

  function toHex(bytes) {
    return Array.from(bytes, function (b) {
      return b.toString(16).padStart(2, "0");
    }).join("");
  }

  /* Google receives the SHA-256 hash; Supabase receives the raw value and compares. */
  async function createNonce() {
    var raw = toHex(root.crypto.getRandomValues(new Uint8Array(32)));
    var digest = await root.crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return { raw: raw, hashed: toHex(new Uint8Array(digest)) };
  }

  function loadGoogle() {
    return new Promise(function (resolve, reject) {
      var script = root.document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      script.onload = resolve;
      script.onerror = function () {
        reject(new Error("Google Identity Services could not be loaded."));
      };
      root.document.head.appendChild(script);
    });
  }

  /**
   * @param {{supabase: object, context: "signin"|"signup",
   *          onSignedIn: function(): void, onError: function(): void}} options
   * @returns {Promise<boolean>} whether the prompt was requested
   */
  async function start(options) {
    if (started || !isEnabled()) return false;
    started = true;
    try {
      var nonce = await createNonce();
      await loadGoogle();
      root.google.accounts.id.initialize({
        client_id: clientId(),
        context: options.context,
        nonce: nonce.hashed,
        auto_select: false,
        cancel_on_tap_outside: false,
        itp_support: true,
        use_fedcm_for_prompt: true,
        callback: async function (response) {
          try {
            var result = await options.supabase.auth.signInWithIdToken({
              provider: "google",
              token: response.credential,
              nonce: nonce.raw
            });
            if (result.error) throw result.error;
          } catch (error) {
            console.error("HAVKAR Google One Tap Error:", (error && error.code) || "unspecified");
            options.onError();
            return;
          }
          options.onSignedIn();
        }
      });
      root.google.accounts.id.prompt();
      return true;
    } catch (error) {
      console.warn("HAVKAR Google One Tap unavailable:", (error && error.message) || "unspecified");
      return false;
    }
  }

  root.HAVKAR_GOOGLE_ONE_TAP = { isEnabled: isEnabled, start: start };
})(typeof window !== "undefined" ? window : globalThis);
