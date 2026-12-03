/**
 * Ephemeral TURN credential helpers for Messenger calls.
 * Permanent HAVKAR_TURN_USERNAME / HAVKAR_TURN_CREDENTIAL must never be
 * returned to browsers. Prefer short-lived minting, or server-side probe only.
 */

const crypto = require("crypto");
const dgram = require("dgram");
const net = require("net");
const { URL } = require("url");

function envStr(env, name) {
  return String((env && env[name]) || "").trim();
}

function flagTrue(env, name) {
  return envStr(env, name).toLowerCase() === "true";
}

function turnConfigured(env = process.env) {
  return Boolean(
    envStr(env, "HAVKAR_TURN_URL") &&
      envStr(env, "HAVKAR_TURN_USERNAME") &&
      envStr(env, "HAVKAR_TURN_CREDENTIAL")
  );
}

function ephemeralMintAvailable(env = process.env) {
  if (envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY")) {
    return { ok: true, mode: "metered_api" };
  }
  if (envStr(env, "HAVKAR_TURN_AUTH_MODE").toLowerCase() === "hmac") {
    return { ok: true, mode: "hmac" };
  }
  return {
    ok: false,
    mode: "none",
    error: "ephemeral_turn_required",
    note:
      "Permanent HAVKAR_TURN_USERNAME/CREDENTIAL stay server-only. Bind HAVKAR_TURN_API_SECRET (Metered secretKey) or set HAVKAR_TURN_AUTH_MODE=hmac for short-lived client ICE."
  };
}

function parseTurnUrl(turnUrl) {
  const raw = String(turnUrl || "").trim();
  if (!raw) return null;
  const normalized = raw.includes("://") ? raw : `turn://${raw}`;
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch (_e) {
    return null;
  }
  const host = parsed.hostname;
  const port = Number(parsed.port || 3478);
  const proto = (parsed.protocol || "turn:").replace(":", "").toLowerCase();
  return { host, port, proto, href: raw };
}

function mintHmacCredentials(env = process.env, ttlSec = 600) {
  const turnUrl = envStr(env, "HAVKAR_TURN_URL");
  const secret = envStr(env, "HAVKAR_TURN_CREDENTIAL");
  if (!turnUrl || !secret) {
    return { ok: false, error: "turn_hmac_secret_missing" };
  }
  const ttl = Math.max(60, Math.min(Number(ttlSec) || 600, 3600));
  const expiry = Math.floor(Date.now() / 1000) + ttl;
  const username = `${expiry}:havkar`;
  const credential = crypto
    .createHmac("sha1", secret)
    .update(username)
    .digest("base64");
  return {
    ok: true,
    mode: "hmac",
    expires_in_sec: ttl,
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      {
        urls: turnUrl,
        username,
        credential
      }
    ]
  };
}

async function mintMeteredCredentials(env = process.env, ttlSec = 600) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const apiBase =
    envStr(env, "HAVKAR_TURN_API_BASE") ||
    envStr(env, "HAVKAR_METERED_API_BASE");
  if (!secret) {
    return { ok: false, error: "metered_secret_missing" };
  }
  if (!apiBase) {
    return {
      ok: false,
      error: "metered_api_base_missing",
      note: "Set HAVKAR_TURN_API_BASE to https://<app>.metered.live (no secret in URL)."
    };
  }
  const ttl = Math.max(60, Math.min(Number(ttlSec) || 600, 3600));
  const endpoint = `${apiBase.replace(/\/$/, "")}/api/v1/turn/credential?secretKey=${encodeURIComponent(
    secret
  )}&expiryInSeconds=${ttl}`;
  let res;
  try {
    res = await fetch(endpoint, { method: "POST" });
  } catch (err) {
    return { ok: false, error: "metered_mint_network_failed" };
  }
  if (!res.ok) {
    return { ok: false, error: "metered_mint_http_failed", status: res.status };
  }
  const body = await res.json().catch(() => null);
  const username = body && (body.username || body.userName);
  const credential = body && (body.password || body.credential);
  const urls =
    (body && (body.uris || body.urls || (body.iceServers && body.iceServers[0] && body.iceServers[0].urls))) ||
    envStr(env, "HAVKAR_TURN_URL");
  if (!username || !credential || !urls) {
    return { ok: false, error: "metered_mint_incomplete" };
  }
  return {
    ok: true,
    mode: "metered_api",
    expires_in_sec: ttl,
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      {
        urls,
        username,
        credential
      }
    ]
  };
}

/**
 * Build short-lived ICE servers for an authorized client session.
 * Never returns permanent HAVKAR_TURN_USERNAME / HAVKAR_TURN_CREDENTIAL.
 */
async function issueEphemeralIceServers(env = process.env, ttlSec = 600) {
  const availability = ephemeralMintAvailable(env);
  if (!availability.ok) {
    return {
      ok: false,
      error: availability.error,
      note: availability.note,
      permanent_credentials_exposed: false
    };
  }
  if (availability.mode === "metered_api") {
    return mintMeteredCredentials(env, ttlSec);
  }
  return mintHmacCredentials(env, ttlSec);
}

function stunXorMappedOrError() {
  // helper placeholder for clarity in probe responses
  return null;
}

function buildStunMessage(type, attrs = Buffer.alloc(0)) {
  const txn = crypto.randomBytes(12);
  const header = Buffer.alloc(20);
  header.writeUInt16BE(type, 0);
  header.writeUInt16BE(attrs.length, 2);
  header.writeUInt32BE(0x2112a442, 4);
  txn.copy(header, 8);
  return { packet: Buffer.concat([header, attrs]), txn };
}

function readAttr(buf, typeWanted) {
  let offset = 20;
  while (offset + 4 <= buf.length) {
    const type = buf.readUInt16BE(offset);
    const len = buf.readUInt16BE(offset + 2);
    const value = buf.slice(offset + 4, offset + 4 + len);
    if (type === typeWanted) return value;
    offset += 4 + len;
    if (len % 4 !== 0) offset += 4 - (len % 4);
  }
  return null;
}

function udpExchange(host, port, packet, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket("udp4");
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      try {
        socket.close();
      } catch (_e) {}
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, error: "udp_timeout" }), timeoutMs);
    socket.on("message", (msg) => {
      clearTimeout(timer);
      finish({ ok: true, msg });
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      finish({ ok: false, error: "udp_error", detail: String(err && err.message) });
    });
    socket.send(packet, port, host, (err) => {
      if (err) {
        clearTimeout(timer);
        finish({ ok: false, error: "udp_send_failed", detail: String(err.message) });
      }
    });
  });
}

function longTermKey(username, realm, password) {
  return crypto
    .createHash("md5")
    .update(`${username}:${realm}:${password}`)
    .digest();
}

function addMessageIntegrity(msgWithoutMi, key) {
  // MESSAGE-INTEGRITY attribute length is 24; header length includes it.
  const attrHeader = Buffer.alloc(4);
  attrHeader.writeUInt16BE(0x0008, 0); // MESSAGE-INTEGRITY
  attrHeader.writeUInt16BE(20, 2);
  const lengthWithoutMi = msgWithoutMi.length - 20;
  const withLength = Buffer.from(msgWithoutMi);
  withLength.writeUInt16BE(lengthWithoutMi + 24, 2);
  const hmac = crypto.createHmac("sha1", key).update(withLength).digest();
  return Buffer.concat([withLength, attrHeader, hmac]);
}

function buildAllocateRequest({ username, realm, nonce, key }) {
  const attrs = [];
  const pushAttr = (type, value) => {
    const len = value.length;
    const header = Buffer.alloc(4);
    header.writeUInt16BE(type, 0);
    header.writeUInt16BE(len, 2);
    const pad = len % 4 === 0 ? 0 : 4 - (len % 4);
    attrs.push(header, value, Buffer.alloc(pad));
  };
  // REQUESTED-TRANSPORT UDP = 17
  const transport = Buffer.alloc(4);
  transport[0] = 17;
  pushAttr(0x0019, transport);
  if (username) pushAttr(0x0006, Buffer.from(String(username), "utf8"));
  if (realm) pushAttr(0x0014, Buffer.from(String(realm), "utf8"));
  if (nonce) pushAttr(0x0015, Buffer.from(String(nonce), "utf8"));
  const body = Buffer.concat(attrs);
  const base = buildStunMessage(0x0003, body); // Allocate
  if (!key) return base.packet;
  return addMessageIntegrity(base.packet, key);
}

/**
 * Server-side TURN probe using permanent env credentials.
 * Returns only boolean/status fields — never username/credential/values.
 */
async function probeTurnFromEnv(env = process.env) {
  if (!turnConfigured(env)) {
    return {
      ok: false,
      turn_configured: false,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_env_incomplete"
    };
  }
  const parsed = parseTurnUrl(envStr(env, "HAVKAR_TURN_URL"));
  if (!parsed || !parsed.host) {
    return {
      ok: false,
      turn_configured: true,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_url_invalid"
    };
  }
  const username = envStr(env, "HAVKAR_TURN_USERNAME");
  const password = envStr(env, "HAVKAR_TURN_CREDENTIAL");

  // Step 1: unauthenticated Allocate → expect 401 with realm/nonce
  const unauth = buildAllocateRequest({});
  const first = await udpExchange(parsed.host, parsed.port, unauth);
  if (!first.ok) {
    return {
      ok: false,
      turn_configured: true,
      auth_ok: false,
      relay_allocated: false,
      error: first.error || "turn_unreachable",
      transport: "udp",
      host_checked: true
    };
  }
  const msg = first.msg;
  const msgType = msg.readUInt16BE(0);
  // 0x0111 = Allocate Error Response
  if (msgType !== 0x0111 && msgType !== 0x0103) {
    // Some servers may answer differently; still try TCP reachability note.
  }
  const realmBuf = readAttr(msg, 0x0014);
  const nonceBuf = readAttr(msg, 0x0015);
  if (!realmBuf || !nonceBuf) {
    // Fallback: TCP connect check only
    const tcpOk = await new Promise((resolve) => {
      const socket = net.connect({ host: parsed.host, port: parsed.port }, () => {
        socket.end();
        resolve(true);
      });
      socket.setTimeout(2500, () => {
        socket.destroy();
        resolve(false);
      });
      socket.on("error", () => resolve(false));
    });
    return {
      ok: false,
      turn_configured: true,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_challenge_missing",
      tcp_reachable: tcpOk,
      host_checked: true
    };
  }
  const realm = realmBuf.toString("utf8");
  const nonce = nonceBuf.toString("utf8");
  const key = longTermKey(username, realm, password);
  const authedPacket = buildAllocateRequest({ username, realm, nonce, key });
  const second = await udpExchange(parsed.host, parsed.port, authedPacket);
  if (!second.ok) {
    return {
      ok: false,
      turn_configured: true,
      auth_ok: false,
      relay_allocated: false,
      error: second.error || "turn_auth_timeout",
      host_checked: true
    };
  }
  const msg2 = second.msg;
  const type2 = msg2.readUInt16BE(0);
  // 0x0103 = Allocate Success Response
  if (type2 === 0x0103) {
    const xorRelayed = readAttr(msg2, 0x0016); // XOR-RELAYED-ADDRESS
    return {
      ok: true,
      turn_configured: true,
      auth_ok: true,
      relay_allocated: Boolean(xorRelayed && xorRelayed.length),
      host_checked: true,
      transport: "udp"
    };
  }
  // 0x0111 error — likely 401/438/etc
  const errCodeBuf = readAttr(msg2, 0x0009);
  let stunErrorClass = null;
  if (errCodeBuf && errCodeBuf.length >= 4) {
    stunErrorClass = errCodeBuf[2] * 100 + errCodeBuf[3];
  }
  return {
    ok: false,
    turn_configured: true,
    auth_ok: false,
    relay_allocated: false,
    error: "turn_allocate_rejected",
    stun_error_code: stunErrorClass,
    host_checked: true
  };
}

module.exports = {
  turnConfigured,
  ephemeralMintAvailable,
  issueEphemeralIceServers,
  mintHmacCredentials,
  mintMeteredCredentials,
  probeTurnFromEnv,
  parseTurnUrl,
  stunXorMappedOrError
};
