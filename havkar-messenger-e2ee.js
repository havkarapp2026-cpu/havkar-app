/**
 * HAVKAR Messenger — E2EE scaffold (Workstream G / item 3).
 *
 * HONESTY CONTRACT:
 * - This module does NOT provide end-to-end encryption for live traffic.
 * - PUBLIC flag stays OFF until an audited protocol is wired, verified, and
 *   compatible with legacy plaintext messages.
 * - Never claim "E2EE" / "رمزنگاری سرتاسری" in UI while isActive() === false.
 * - Do not invent ciphertext, fake seals, or cosmetic padlock states.
 *
 * Planned direction (assessment; not implemented here):
 * - DM: Signal-style X3DH + Double Ratchet (audited libsignal / WebCrypto+libsodium primitives)
 * - Groups: MLS (RFC 9420) preferred over ad-hoc sender keys
 * - Files: client-side AEAD before upload; opaque storage object
 * - Calls: 1:1 P2P DTLS-SRTP ≠ SFU E2EE; SFU needs Insertable Streams / SFrame
 */
(function (global) {
  "use strict";

  var BUILD = "hm-e2ee-20261213f";

  /** Must remain false for public until PROTOCOL_READY and Owner verification. */
  var PUBLIC_ENABLED = false;

  /**
   * Flip only after: audited library integration, multi-device, group keys,
   * file/call paths, legacy dual-read, recovery UX, and regression suite pass.
   */
  var PROTOCOL_READY = false;

  var PLANNED = {
    dm_protocol: "signal_x3dh_double_ratchet",
    group_protocol: "mls_rfc9420",
    primitives: ["x25519", "ed25519", "aes-256-gcm", "hkdf-sha256"],
    libraries_candidates: [
      {
        name: "@signalapp/libsignal-client",
        role: "Official Signal Protocol (audited Rust) — Production native target",
        status: "selected_production_target"
      },
      {
        name: "@privacyresearch/libsignal-protocol-typescript",
        role: "Pure-JS prototype (feature-flagged OFF; mitigate trust issue #92)",
        status: "prototype_wired_offline"
      },
      {
        name: "@open-e2ee/signal-protocol-sdk",
        role: "Maintained TS Signal-profile — deferred (hosted relay / review)",
        status: "candidate_deferred"
      },
      {
        name: "OpenMLS (WASM)",
        role: "MLS groups later",
        status: "candidate_not_wired"
      }
    ],
    key_storage: "nonextractable_IndexedDB_CryptoKey_plus_device_identity",
    recovery: "passphrase_sealed_backup_or_accept_device_loss",
    calls: "insertable_streams_sframe_for_sfu_else_p2p_dtls_srtp_only",
    architecture_doc: "docs/messenger-e2ee-architecture.md",
    prototype_module: "lib/havkar-messenger-e2ee-prototype.cjs"
  };

  function webCryptoAvailable() {
    try {
      return !!(
        global.crypto &&
        global.crypto.subtle &&
        typeof global.crypto.getRandomValues === "function"
      );
    } catch (_e) {
      return false;
    }
  }

  function isPublicEnabled() {
    return PUBLIC_ENABLED === true;
  }

  function isProtocolReady() {
    return PROTOCOL_READY === true;
  }

  /** True only when both gates pass — currently always false. */
  function isActive() {
    return isPublicEnabled() && isProtocolReady();
  }

  function status() {
    return {
      build: BUILD,
      e2ee_status: "staging_wire_available_when_flagged",
      staging_wire_module: "havkar-messenger-e2ee-staging.js",
      public_enabled: isPublicEnabled(),
      protocol_ready: isProtocolReady(),
      active: isActive(),
      webcrypto_available: webCryptoAvailable(),
      plaintext_at_rest: true,
      transport: "tls_plus_rls_only",
      claims_e2ee: false,
      planned: PLANNED,
      note_fa:
        "رمزنگاری سرتاسری برای عموم فعال نیست. پروتوتایپ ۱:۱ فقط پشت پرچم و آفلاین؛ پیام‌های Production هنوز TLS+RLS و متن‌خام هستند.",
      note_en:
        "Public E2EE is OFF. A flagged offline 1:1 prototype exists; Production messages remain TLS+RLS plaintext at rest."
    };
  }

  /**
   * Refuse outbound encryption until active. Call sites must keep plaintext path.
   * @returns {never}
   */
  function encryptOutbound(_plaintext, _context) {
    throw new Error(
      "HAVKAR_E2EE_DISABLED: refusing encryptOutbound (public flag OFF / protocol not ready)"
    );
  }

  /**
   * Refuse decrypt of claimed ciphertext until active.
   * Legacy plaintext must be read via the normal message_text path, not here.
   * @returns {never}
   */
  function decryptInbound(_envelope, _context) {
    throw new Error(
      "HAVKAR_E2EE_DISABLED: refusing decryptInbound (public flag OFF / protocol not ready)"
    );
  }

  /** Opaque placeholder used later for encrypted rows; never treat as ciphertext. */
  function legacyPlaintextMarker() {
    return null;
  }

  /**
   * Dual-read helper for future rows. Today every message is plaintext.
   * When e2ee_v is null/0 → return message_text as plaintext.
   * When e2ee_v >= 1 and !isActive() → do NOT invent decrypt; surface locked stub.
   */
  function resolveDisplayText(message) {
    if (!message || typeof message !== "object") return "";
    var v = message.e2ee_v;
    if (v == null || v === 0) {
      return String(message.message_text || "");
    }
    if (!isActive()) {
      return "[encrypted — E2EE not enabled on this client]";
    }
    return decryptInbound(message.e2ee_envelope || message.ciphertext, {
      message_id: message.id,
      conversation_id: message.conversation_id
    });
  }

  function assertNotClaimingE2ee(uiLabel) {
    var label = String(uiLabel || "");
    if (/e2ee|end-to-end|سرتاسر|رمزنگاری\s*سرتاسری/i.test(label) && !isActive()) {
      throw new Error(
        "HAVKAR_E2EE_HONESTY: refused to claim E2EE while inactive: " + label
      );
    }
  }

  var api = {
    BUILD: BUILD,
    PUBLIC_ENABLED: PUBLIC_ENABLED,
    PROTOCOL_READY: PROTOCOL_READY,
    isPublicEnabled: isPublicEnabled,
    isProtocolReady: isProtocolReady,
    isActive: isActive,
    status: status,
    encryptOutbound: encryptOutbound,
    decryptInbound: decryptInbound,
    resolveDisplayText: resolveDisplayText,
    legacyPlaintextMarker: legacyPlaintextMarker,
    assertNotClaimingE2ee: assertNotClaimingE2ee,
    webCryptoAvailable: webCryptoAvailable
  };

  global.HavkarMessengerE2EE = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : typeof global !== "undefined"
        ? global
        : this
);
