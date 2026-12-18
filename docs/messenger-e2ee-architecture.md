# HAVKAR Messenger E2EE architecture (Round 3 item 6)

Status: **engineering started · Production public flag OFF**  
Date: 2026-12-13 · Tip context: `hm-wa-20261213n`  
Honesty: TLS + RLS ≠ end-to-end encryption. Do not label transport crypto as E2EE.

## Library selection

| Option | Role | Verdict |
|--------|------|---------|
| `@signalapp/libsignal-client` | Official Signal Protocol (audited Rust) | **Production target** for native/Node. No easy browser WASM yet; AGPL. |
| `@privacyresearch/libsignal-protocol-typescript@0.0.16` | Pure JS Double Ratchet + X3DH | **Prototype only** (CI / feature-flagged). Unmaintained; mitigate issue #92 with sync trust. |
| `@open-e2ee/signal-protocol-sdk` | Maintained TS Signal-profile + PQ | Deferred — hosted relay coupling / not firm-audited. Candidate for later groups. |
| DIY WebCrypto AEAD | — | **Rejected** (Owner: no home-made crypto). |

**Pick for now:** prototype with privacyresearch (pure JS), production roadmap to `@signalapp/libsignal-client` (and/or open-e2ee after Owner security review).

## Key storage

- Device identity + signed prekeys + one-time prekeys in **non-extractable** WebCrypto keys where possible; IndexedDB for serialized session records.
- Server may store **public** prekey bundles only (never private identity keys).
- Prototype today uses in-memory stores (tests only).

## Backup / recovery

- Preferred: user passphrase seals identity backup (AES-GCM wrapping) for restore on a new device.
- Alternative: accept device loss → new identity + safety-number change UX.
- Not implemented in Production yet.

## Multi-device

- Each device = Signal Protocol address `(userId, deviceId)`.
- Fan-out ciphertext per device session; linked-device list via authenticated RPC later.
- Groups later: MLS (RFC 9420) preferred over ad-hoc sender keys.

## Safety numbers

- Fingerprint from local + remote identity public keys (libsignal FingerprintGenerator / DisplayableFingerprint).
- UI must show change warnings; never silent accept (especially given privacyresearch #92).

## Feature flag

- `PUBLIC_ENABLED=false` / `FEATURE_ENABLED=false` until Owner-authorized security test.
- Dual-read: `e2ee_v` null/0 → plaintext `message_text`; encrypted rows refuse decrypt when inactive.

## Prototype proof

- `lib/havkar-messenger-e2ee-prototype.cjs` + `tests/messenger-round3-security.test.mjs` encrypt/decrypt 1:1 text offline.
- `lib/havkar-messenger-e2ee-wire.cjs` + `havkar-messenger-e2ee-staging.js` — staging send path when **`e2ee_staging_wire`** server flag is true (Production `e2ee_public` stays **false**).
- Browser bundle: `havkar-messenger-e2ee-wire.bundle.js` (build: `node scripts/build-messenger-e2ee-wire.mjs`).
