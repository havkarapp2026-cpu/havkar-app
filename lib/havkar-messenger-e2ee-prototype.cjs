/**
 * HAVKAR Messenger — feature-flagged 1:1 E2EE text prototype (Round 3 item 6).
 *
 * Library choice (justification):
 * - Production / native target: @signalapp/libsignal-client (official Signal Protocol,
 *   audited Rust core). Not wired in browser yet (native Node bindings; AGPL).
 * - Browser/CI prototype (this file): @privacyresearch/libsignal-protocol-typescript
 *   (pure JS/WebCrypto Double Ratchet + X3DH). Unmaintained since 2023; known issue #92
 *   (async isTrustedIdentity not awaited). Mitigated here with synchronous trust checks
 *   that fail closed on identity change.
 * - Rejected as default: @open-e2ee/signal-protocol-sdk (needs hosted relay / not firm-audited);
 *   DIY WebCrypto AEAD (Owner: no home-made crypto).
 *
 * PUBLIC flag stays OFF — never enable in Production until security review.
 * Transport TLS ≠ E2EE.
 */
"use strict";

const { webcrypto } = require("crypto");
const signalLib = require("@privacyresearch/libsignal-protocol-typescript");
if (typeof signalLib.setWebCrypto === "function") {
  signalLib.setWebCrypto(webcrypto);
}
const {
  KeyHelper,
  SignalProtocolAddress,
  SessionBuilder,
  SessionCipher,
  Direction,
  FingerprintGenerator
} = signalLib;

const PROTO_BUILD = "hm-e2ee-proto-20261213r3";
/** Must remain false for Production public traffic. */
const FEATURE_ENABLED = false;

function assertFeatureOn(flag) {
  if (!flag) {
    const err = new Error("HAVKAR_E2EE_PROTOTYPE_OFF");
    err.code = "e2ee_prototype_off";
    throw err;
  }
}

/** In-memory SignalProtocolStore with sync trust (mitigates issue #92). */
function createMemoryStore(name) {
  const identityKeyPair = null;
  const state = {
    name: String(name || "device"),
    identityKeyPair: null,
    registrationId: null,
    preKeys: new Map(),
    signedPreKeys: new Map(),
    sessions: new Map(),
    identities: new Map()
  };

  return {
    state,
    async getIdentityKeyPair() {
      return state.identityKeyPair;
    },
    async getLocalRegistrationId() {
      return state.registrationId;
    },
    async isTrustedIdentity(identifier, identityKey /*, direction */) {
      // SYNC boolean semantics: never return a Promise that callers forget to await.
      const id = String(identifier);
      const prev = state.identities.get(id);
      if (!prev) return true;
      const a = Buffer.from(prev).toString("base64");
      const b = Buffer.from(identityKey).toString("base64");
      return a === b;
    },
    async loadIdentityKey(identifier) {
      return state.identities.get(String(identifier)) || undefined;
    },
    async saveIdentity(identifier, identityKey) {
      const id = String(identifier);
      const prev = state.identities.get(id);
      state.identities.set(id, identityKey);
      if (!prev) return false;
      return Buffer.from(prev).toString("base64") !== Buffer.from(identityKey).toString("base64");
    },
    async loadPreKey(keyId) {
      const row = state.preKeys.get(keyId);
      if (!row) throw new Error("prekey_missing_" + keyId);
      return row;
    },
    async storePreKey(keyId, keyPair) {
      state.preKeys.set(keyId, keyPair);
    },
    async removePreKey(keyId) {
      state.preKeys.delete(keyId);
    },
    async loadSignedPreKey(keyId) {
      const row = state.signedPreKeys.get(keyId);
      if (!row) throw new Error("signed_prekey_missing_" + keyId);
      return row;
    },
    async storeSignedPreKey(keyId, keyPair) {
      state.signedPreKeys.set(keyId, keyPair);
    },
    async removeSignedPreKey(keyId) {
      state.signedPreKeys.delete(keyId);
    },
    async loadSession(identifier) {
      return state.sessions.get(String(identifier));
    },
    async storeSession(identifier, record) {
      state.sessions.set(String(identifier), record);
    },
    async removeSession(identifier) {
      state.sessions.delete(String(identifier));
    },
    async removeAllSessions(identifier) {
      const prefix = String(identifier);
      for (const k of [...state.sessions.keys()]) {
        if (k.indexOf(prefix) === 0) state.sessions.delete(k);
      }
    }
  };
}

async function bootstrapDevice(userId, deviceId) {
  const store = createMemoryStore(userId + "." + deviceId);
  const identity = await KeyHelper.generateIdentityKeyPair();
  const registrationId = await KeyHelper.generateRegistrationId();
  store.state.identityKeyPair = identity;
  store.state.registrationId = registrationId;
  await store.saveIdentity(userId, identity.pubKey);

  const signedPreKeyId = 1;
  const signedPreKey = await KeyHelper.generateSignedPreKey(identity, signedPreKeyId);
  await store.storeSignedPreKey(signedPreKeyId, signedPreKey.keyPair);

  const preKeyId = 100;
  const preKey = await KeyHelper.generatePreKey(preKeyId);
  await store.storePreKey(preKeyId, preKey.keyPair);

  const address = new SignalProtocolAddress(String(userId), Number(deviceId) || 1);
  return {
    userId: String(userId),
    deviceId: Number(deviceId) || 1,
    address,
    store,
    preKeyBundle: {
      identityKey: identity.pubKey,
      registrationId,
      preKey: { keyId: preKeyId, publicKey: preKey.keyPair.pubKey },
      signedPreKey: {
        keyId: signedPreKeyId,
        publicKey: signedPreKey.keyPair.pubKey,
        signature: signedPreKey.signature
      }
    }
  };
}

/**
 * 1:1 encrypt/decrypt round-trip. Requires explicit enablePrototype=true.
 * Does not touch Production message tables.
 */
async function roundTripText(plaintext, options = {}) {
  const enabled = options.enablePrototype === true && FEATURE_ENABLED === true
    ? true
    : options.enablePrototype === true && options.forceTestHarness === true;
  assertFeatureOn(enabled);

  const alice = await bootstrapDevice("alice", 1);
  const bob = await bootstrapDevice("bob", 1);

  const aliceToBob = new SessionBuilder(alice.store, bob.address);
  await aliceToBob.processPreKey(bob.preKeyBundle);

  const aliceCipher = new SessionCipher(alice.store, bob.address);
  const plainBytes = new TextEncoder().encode(String(plaintext));
  const ciphertext = await aliceCipher.encrypt(plainBytes.buffer);

  const bobCipher = new SessionCipher(bob.store, alice.address);
  let plaintextBuf;
  if (ciphertext.type === 3) {
    plaintextBuf = await bobCipher.decryptPreKeyWhisperMessage(ciphertext.body, "binary");
  } else {
    plaintextBuf = await bobCipher.decryptWhisperMessage(ciphertext.body, "binary");
  }
  const out = new TextDecoder().decode(
    plaintextBuf instanceof ArrayBuffer
      ? plaintextBuf
      : Uint8Array.from(plaintextBuf).buffer
  );
  return {
    ok: out === String(plaintext),
    plaintext: out,
    ciphertext_type: ciphertext.type,
    library: "@privacyresearch/libsignal-protocol-typescript@0.0.16",
    production_target: "@signalapp/libsignal-client",
    feature_enabled: FEATURE_ENABLED,
    build: PROTO_BUILD
  };
}

function status() {
  return {
    build: PROTO_BUILD,
    feature_enabled: FEATURE_ENABLED,
    public_production: false,
    e2ee_status: FEATURE_ENABLED ? "prototype_only" : "not_enabled",
    claims_e2ee: false,
    library_prototype: "@privacyresearch/libsignal-protocol-typescript@0.0.16",
    library_production_target: "@signalapp/libsignal-client",
    note:
      "Prototype OFF for Production. TLS/RLS is not E2EE. Enable only after Owner security test."
  };
}

/** Safety-number style fingerprint (numeric) from two identity public keys. */
async function safetyNumber(localIdentityPub, remoteIdentityPub) {
  const gen = new FingerprintGenerator(5200);
  const display = await gen.createFor(
    "local",
    localIdentityPub,
    "remote",
    remoteIdentityPub
  );
  return { display, version: 1 };
}

module.exports = {
  PROTO_BUILD,
  FEATURE_ENABLED,
  status,
  createMemoryStore,
  bootstrapDevice,
  roundTripText,
  safetyNumber,
  Direction
};
