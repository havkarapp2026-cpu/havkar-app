/**
 * HAVKAR Messenger — staging-only 1:1 E2EE wire (Double Ratchet via privacyresearch).
 * Production public flag stays OFF; server flag e2ee_staging_wire must be true.
 */
"use strict";

const webcrypto =
  typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle
    ? globalThis.crypto
    : require("crypto").webcrypto;
const signalLib = require("@privacyresearch/libsignal-protocol-typescript");
if (typeof signalLib.setWebCrypto === "function") {
  signalLib.setWebCrypto(webcrypto);
}
const {
  KeyHelper,
  SignalProtocolAddress,
  SessionBuilder,
  SessionCipher,
  FingerprintGenerator
} = signalLib;

const WIRE_BUILD = "hm-e2ee-wire-20261213g";
const E2EE_PROTOCOL_V = 1;
const PREVIEW_TOKEN = "[havkar-e2ee:v1]";

/** Never true in Production bundles — staging wire uses STAGING_WIRE_ENABLED at runtime. */
const PRODUCTION_PUBLIC_E2EE = false;

function b64(buf) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(buf).toString("base64");
  }
  const u8 =
    buf instanceof Uint8Array
      ? buf
      : new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer || buf);
  let bin = "";
  for (let i = 0; i < u8.length; i += 1) bin += String.fromCharCode(u8[i]);
  return globalThis.btoa(bin);
}

function fromB64(s) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(String(s || ""), "base64");
  }
  const bin = globalThis.atob(String(s || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** Libsignal ciphertext.body is a binary string (not UTF-8). */
function encodeCipherBody(body) {
  if (typeof body === "string") {
    if (typeof Buffer !== "undefined") {
      return Buffer.from(body, "binary").toString("base64");
    }
    return globalThis.btoa(body);
  }
  return b64(new Uint8Array(body));
}

function decodeCipherBody(b64Text) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(String(b64Text || ""), "base64").toString("binary");
  }
  return globalThis.atob(String(b64Text || ""));
}

function createMemoryStore(label) {
  const state = {
    label: String(label || "device"),
    identityKeyPair: null,
    registrationId: null,
    preKeys: new Map(),
    signedPreKeys: new Map(),
    sessions: new Map(),
    identities: new Map()
  };

  const store = {
    state,
    async getIdentityKeyPair() {
      return state.identityKeyPair;
    },
    async getLocalRegistrationId() {
      return state.registrationId;
    },
    async isTrustedIdentity(identifier, identityKey) {
      const id = String(identifier);
      const prev = state.identities.get(id);
      if (!prev) return true;
      return b64(prev) === b64(identityKey);
    },
    async loadIdentityKey(identifier) {
      return state.identities.get(String(identifier)) || undefined;
    },
    async saveIdentity(identifier, identityKey) {
      const id = String(identifier);
      const prev = state.identities.get(id);
      state.identities.set(id, identityKey);
      if (!prev) return false;
      return b64(prev) !== b64(identityKey);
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
    async loadSession(identifier) {
      return state.sessions.get(String(identifier));
    },
    async storeSession(identifier, record) {
      state.sessions.set(String(identifier), record);
    },
    async removeSession(identifier) {
      state.sessions.delete(String(identifier));
    }
  };
  return store;
}

async function bootstrapDevice(userId, deviceId, existingStore) {
  const store = existingStore || createMemoryStore(userId + "." + deviceId);
  if (store.state.identityKeyPair) {
    const address = new SignalProtocolAddress(String(userId), Number(deviceId) || 1);
    return {
      userId: String(userId),
      deviceId: Number(deviceId) || 1,
      address,
      store,
      preKeyBundle: null,
      already_bootstrapped: true
    };
  }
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

function exportPublicBundle(device) {
  if (!device || !device.preKeyBundle) {
    throw new Error("device_bundle_not_ready");
  }
  const b = device.preKeyBundle;
  return {
    build: WIRE_BUILD,
    user_id: device.userId,
    device_id: device.deviceId,
    registration_id: b.registrationId,
    identity_key_b64: b64(b.identityKey),
    signed_pre_key: {
      key_id: b.signedPreKey.keyId,
      public_key_b64: b64(b.signedPreKey.publicKey),
      signature_b64: b64(b.signedPreKey.signature)
    },
    one_time_pre_keys: [
      {
        key_id: b.preKey.keyId,
        public_key_b64: b64(b.preKey.publicKey)
      }
    ]
  };
}

function toArrayBuffer(buf) {
  if (buf instanceof ArrayBuffer) return buf;
  if (buf instanceof Uint8Array) {
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  if (typeof Buffer !== "undefined") {
    const b = Buffer.from(buf);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  return new Uint8Array(buf).buffer;
}

function importRemoteBundle(bundleRow) {
  if (!bundleRow || !bundleRow.identity_key_b64) {
    throw new Error("invalid_remote_bundle");
  }
  const pre = (bundleRow.one_time_pre_keys && bundleRow.one_time_pre_keys[0]) || {};
  return {
    identityKey: toArrayBuffer(fromB64(bundleRow.identity_key_b64)),
    registrationId: Number(bundleRow.registration_id) || 1,
    preKey: {
      keyId: Number(pre.key_id) || 100,
      publicKey: toArrayBuffer(fromB64(pre.public_key_b64))
    },
    signedPreKey: {
      keyId: Number(bundleRow.signed_pre_key.key_id) || 1,
      publicKey: toArrayBuffer(fromB64(bundleRow.signed_pre_key.public_key_b64)),
      signature: toArrayBuffer(fromB64(bundleRow.signed_pre_key.signature_b64))
    }
  };
}

async function ensureSessionWithPeer(localDevice, remoteUserId, remoteBundleRow) {
  const remoteAddress = new SignalProtocolAddress(
    String(remoteUserId),
    Number(remoteBundleRow.device_id) || 1
  );
  const existing = await localDevice.store.loadSession(remoteAddress.toString());
  if (existing) {
    return { remoteAddress, created: false };
  }
  const builder = new SessionBuilder(localDevice.store, remoteAddress);
  await builder.processPreKey(importRemoteBundle(remoteBundleRow));
  return { remoteAddress, created: true };
}

async function encryptPlaintext(localDevice, remoteUserId, remoteBundleRow, plaintext) {
  const { remoteAddress } = await ensureSessionWithPeer(
    localDevice,
    remoteUserId,
    remoteBundleRow
  );
  const cipher = new SessionCipher(localDevice.store, remoteAddress);
  const plainBytes = new TextEncoder().encode(String(plaintext));
  const ciphertext = await cipher.encrypt(plainBytes.buffer);
  return {
    e2ee_v: E2EE_PROTOCOL_V,
    preview_text: PREVIEW_TOKEN,
    ciphertext: encodeCipherBody(ciphertext.body),
    e2ee_envelope: {
      build: WIRE_BUILD,
      type: ciphertext.type,
      sender_user_id: String(localDevice.userId),
      sender_device_id: localDevice.deviceId,
      recipient_user_id: String(remoteUserId),
      recipient_device_id: Number(remoteBundleRow.device_id) || 1
    }
  };
}

async function decryptPayload(localDevice, remoteUserId, envelope, ciphertextB64) {
  const remoteAddress = new SignalProtocolAddress(
    String(remoteUserId),
    Number(
      (envelope && envelope.sender_device_id) ||
        (envelope && envelope.remote_device_id)
    ) || 1
  );
  const cipher = new SessionCipher(localDevice.store, remoteAddress);
  const body = decodeCipherBody(ciphertextB64);
  const type = Number(envelope && envelope.type) || 1;
  let plaintextBuf;
  if (type === 3) {
    plaintextBuf = await cipher.decryptPreKeyWhisperMessage(body, "binary");
  } else {
    plaintextBuf = await cipher.decryptWhisperMessage(body, "binary");
  }
  return new TextDecoder().decode(
    plaintextBuf instanceof ArrayBuffer ? plaintextBuf : Uint8Array.from(plaintextBuf).buffer
  );
}

async function safetyNumberDisplay(localIdentityPub, remoteIdentityPub) {
  const gen = new FingerprintGenerator(5200);
  return gen.createFor("local", localIdentityPub, "remote", remoteIdentityPub);
}

/** Passphrase-sealed export of serialized store state (recovery prototype). */
async function sealStorePassphrase(store, passphrase) {
  const raw = JSON.stringify({
    registrationId: store.state.registrationId,
    identityKeyPair: {
      pubKey: b64(store.state.identityKeyPair.pubKey),
      privKey: b64(store.state.identityKeyPair.privKey)
    }
  });
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(passphrase)),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await webcrypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 120000,
      hash: "SHA-256"
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const ct = await webcrypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(raw)
  );
  return {
    v: 1,
    salt_b64: b64(salt),
    iv_b64: b64(iv),
    ciphertext_b64: b64(new Uint8Array(ct))
  };
}

function bundleRowFromDevice(device) {
  const ex = exportPublicBundle(device);
  return {
    device_id: ex.device_id,
    identity_key_b64: ex.identity_key_b64,
    registration_id: ex.registration_id,
    signed_pre_key: {
      key_id: ex.signed_pre_key.key_id,
      public_key_b64: ex.signed_pre_key.public_key_b64,
      signature_b64: ex.signed_pre_key.signature_b64
    },
    one_time_pre_keys: ex.one_time_pre_keys
  };
}

async function roundTripStaging(plaintext) {
  const alice = await bootstrapDevice("alice_rt", 1);
  const bob = await bootstrapDevice("bob_rt", 1);
  const enc = await encryptPlaintext(
    alice,
    bob.userId,
    bundleRowFromDevice(bob),
    plaintext
  );
  const out = await decryptPayload(bob, alice.userId, enc.e2ee_envelope, enc.ciphertext);
  return { ok: out === String(plaintext), plaintext: out, enc };
}

function wireStatus() {
  return {
    build: WIRE_BUILD,
    production_public_e2ee: PRODUCTION_PUBLIC_E2EE,
    protocol_v: E2EE_PROTOCOL_V,
    preview_token: PREVIEW_TOKEN,
    library: "@privacyresearch/libsignal-protocol-typescript@0.0.16",
    claims_e2ee: false,
    note: "Staging wire only when client staging + server e2ee_staging_wire."
  };
}

module.exports = {
  WIRE_BUILD,
  E2EE_PROTOCOL_V,
  PREVIEW_TOKEN,
  PRODUCTION_PUBLIC_E2EE,
  wireStatus,
  createMemoryStore,
  bootstrapDevice,
  exportPublicBundle,
  importRemoteBundle,
  ensureSessionWithPeer,
  encryptPlaintext,
  decryptPayload,
  safetyNumberDisplay,
  sealStorePassphrase,
  bundleRowFromDevice,
  roundTripStaging,
  encodeCipherBody,
  decodeCipherBody,
  b64,
  fromB64
};