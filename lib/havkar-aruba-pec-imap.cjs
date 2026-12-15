"use strict";

/**
 * HAS-133 — Short-lived IMAP poll for Aruba PEC (serverless-safe).
 * Connect → LOGIN → SELECT → SEARCH/FETCH headers → LOGOUT.
 * Never keeps persistent connections. Never logs passwords.
 */

const tls = require("tls");
const { loadArubaPecConfig, redactConfig } = require("./havkar-aruba-pec-config.cjs");
const { parseEsitoNotificationDescriptor } = require("./havkar-sdi-esito-ingest.cjs");

const HAS133_IMAP_VERSION = "has133-aruba-pec-imap-1";

function connectImapTls(host, port, timeoutMs) {
  return new Promise(function (resolve, reject) {
    const socket = tls.connect(
      {
        host: host,
        port: port,
        servername: host,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true
      },
      function () {
        resolve(socket);
      }
    );
    socket.setTimeout(timeoutMs, function () {
      socket.destroy();
      reject(new Error("imap_tls_timeout"));
    });
    socket.on("error", reject);
  });
}

function imapSession(socket) {
  let buf = "";
  let tagSeq = 0;
  const waiters = [];

  socket.on("data", function (chunk) {
    buf += chunk.toString("utf8");
    // Process complete lines
    while (true) {
      const idx = buf.indexOf("\r\n");
      if (idx < 0) break;
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      if (!waiters.length) continue;
      const w = waiters[0];
      w.lines.push(line);
      // Untagged greeting *
      if (w.mode === "greeting" && /^\* OK/i.test(line)) {
        waiters.shift();
        w.resolve(w.lines);
        continue;
      }
      if (w.tag && line.indexOf(w.tag + " ") === 0) {
        waiters.shift();
        w.resolve(w.lines);
      }
    }
  });

  function awaitGreeting() {
    return new Promise(function (resolve, reject) {
      waiters.push({
        mode: "greeting",
        tag: null,
        lines: [],
        resolve: resolve,
        reject: reject
      });
    });
  }

  function command(cmd) {
    tagSeq += 1;
    const tag = "A" + tagSeq;
    return new Promise(function (resolve, reject) {
      waiters.push({
        mode: "cmd",
        tag: tag,
        lines: [],
        resolve: resolve,
        reject: reject
      });
      socket.write(tag + " " + cmd + "\r\n");
    });
  }

  return { awaitGreeting: awaitGreeting, command: command, socket: socket };
}

/**
 * Connection-only: LOGIN + SELECT INBOX + NOOP + LOGOUT. No FETCH of bodies to SdI, no send.
 */
async function probeImapAuth(env, options) {
  const opts = options || {};
  const cfg = loadArubaPecConfig(env);
  if (cfg.expiry && cfg.expiry.expired) {
    return {
      ok: false,
      error: "pec_app_password_expired",
      owner_alert: cfg.expiry.owner_alert,
      probe_only: true
    };
  }
  if (!cfg.imap_ready) {
    return {
      ok: false,
      error: "imap_credentials_incomplete",
      probe_only: true,
      config: redactConfig(Object.assign({}, cfg, { __secrets: undefined }))
    };
  }
  const password = cfg.__secrets.imap_password;
  const timeoutMs = Number(opts.timeout_ms || 15000);
  let socket;
  try {
    socket = await connectImapTls(cfg.imap_host, cfg.imap_port, timeoutMs);
    const sess = imapSession(socket);
    await sess.awaitGreeting();
    const loginLines = await sess.command(
      "LOGIN \"" + escapeImap(cfg.imap_user) + "\" \"" + escapeImap(password) + "\""
    );
    if (!loginLines.some(function (l) {
      return / OK /i.test(l);
    })) {
      throw Object.assign(new Error("imap_login_failed"), { imap_preview: safePreview(loginLines) });
    }
    const sel = await sess.command("SELECT \"" + escapeImap(cfg.imap_folder) + "\"");
    if (!sel.some(function (l) {
      return / OK /i.test(l);
    })) {
      throw new Error("imap_select_failed");
    }
    await sess.command("NOOP");
    await sess.command("LOGOUT");
    socket.end();
    return {
      ok: true,
      probe_only: true,
      authenticated: true,
      host: cfg.imap_host,
      port: cfg.imap_port,
      folder: cfg.imap_folder,
      user: cfg.imap_user,
      noop: true,
      messages_fetched: 0,
      sdi_contacted: false
    };
  } catch (err) {
    if (socket) {
      try {
        socket.destroy();
      } catch (_) {}
    }
    const msg = String((err && err.message) || err);
    const authFail = /login_failed|AUTHENTICATIONFAILED|\[AUTHENTICATIONFAILED\]/i.test(msg);
    return {
      ok: false,
      probe_only: true,
      error: authFail ? "imap_auth_failed" : "imap_probe_failed",
      detail: msg.slice(0, 120),
      owner_alert: authFail
        ? "IMAP auth failed — rotate HAVKAR_PEC_IMAP_APP_PASSWORD in Vercel (no chat paste)."
        : null
    };
  }
}

function escapeImap(s) {
  return String(s || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function safePreview(lines) {
  return (lines || [])
    .join(" | ")
    .slice(0, 160)
    .replace(/[^\x20-\x7E]/g, "?");
}

/**
 * Poll recent message headers and map likely SdI/PEC receipt descriptors.
 * Does not delete messages. Caps results for serverless time budget.
 */
async function pollPecReceiptHeaders(env, options) {
  const opts = options || {};
  const cfg = loadArubaPecConfig(env);
  if (!cfg.imap_ready) {
    return { ok: false, error: "imap_credentials_incomplete", items: [] };
  }
  if (cfg.expiry && cfg.expiry.expired) {
    return {
      ok: false,
      error: "pec_app_password_expired",
      owner_alert: cfg.expiry.owner_alert,
      items: [],
      retryable: false
    };
  }
  const password = cfg.__secrets.imap_password;
  const limit = Math.min(50, Number(opts.limit || 20));
  let socket;
  try {
    socket = await connectImapTls(cfg.imap_host, cfg.imap_port, Number(opts.timeout_ms || 20000));
    const sess = imapSession(socket);
    await sess.awaitGreeting();
    const loginLines = await sess.command(
      "LOGIN \"" + escapeImap(cfg.imap_user) + "\" \"" + escapeImap(password) + "\""
    );
    if (!loginLines.some(function (l) {
      return / OK /i.test(l);
    })) {
      throw new Error("imap_login_failed");
    }
    await sess.command("SELECT \"" + escapeImap(cfg.imap_folder) + "\"");
    // Search ALL then take last N via FETCH — for large mailboxes prefer SINCE
    const search = await sess.command("SEARCH ALL");
    const ids = [];
    search.forEach(function (line) {
      const m = line.match(/^\* SEARCH(?: (.+))?$/i);
      if (m && m[1]) {
        m[1].trim().split(/\s+/).forEach(function (id) {
          if (/^\d+$/.test(id)) ids.push(Number(id));
        });
      }
    });
    const slice = ids.slice(-limit);
    const items = [];
    for (let i = 0; i < slice.length; i++) {
      const id = slice[i];
      const fetched = await sess.command(
        "FETCH " + id + " (BODY.PEEK[HEADER.FIELDS (SUBJECT FROM TO MESSAGE-ID DATE)])"
      );
      const headerText = fetched.join("\n");
      const subject = extractHeader(headerText, "Subject");
      const messageId = extractHeader(headerText, "Message-ID");
      const from = extractHeader(headerText, "From");
      const classified = classifyPecOrSdiHeader({
        subject: subject,
        from: from,
        message_id: messageId,
        uid: id
      });
      items.push(classified);
    }
    await sess.command("LOGOUT");
    socket.end();
    return {
      ok: true,
      folder: cfg.imap_folder,
      scanned: slice.length,
      items: items
    };
  } catch (err) {
    if (socket) {
      try {
        socket.destroy();
      } catch (_) {}
    }
    return {
      ok: false,
      error: "imap_poll_failed",
      detail: String((err && err.message) || err).slice(0, 120),
      items: []
    };
  }
}

function extractHeader(blob, name) {
  const re = new RegExp("^" + name + ":\\s*(.+)$", "im");
  const m = String(blob || "").match(re);
  return m ? m[1].trim() : "";
}

/**
 * Heuristic classification of PEC ricevute + SdI notification subjects.
 * Does not claim legal acceptance without Owner/mapped esito registration.
 */
function classifyPecOrSdiHeader(input) {
  const i = input || {};
  const subject = String(i.subject || "");
  const upper = subject.toUpperCase();
  let kind = "unknown";
  let receipt_code = null;

  if (/ACCETTAZIONE/i.test(subject)) kind = "pec_accettazione";
  else if (/AVVENUTA\s+CONSEGNA|CONSEGNA/i.test(subject) && /PEC/i.test(subject))
    kind = "pec_avvenuta_consegna";
  else if (/MANCATA\s+CONSEGNA/i.test(subject)) {
    kind = "pec_mancata_consegna";
  }

  // SdI esito codes often appear in notification subjects/filenames
  const codeMatch = upper.match(/\b(RC|NS|MC|NE|DT|AT)\b/);
  if (codeMatch) {
    receipt_code = codeMatch[1];
    kind = "sdi_esito_" + receipt_code.toLowerCase();
  }
  if (/NOTIFICA\s+DI\s+SCARTO|SCARTO/i.test(subject)) {
    receipt_code = receipt_code || "NS";
    kind = "sdi_esito_ns";
  }
  if (/RICEVUTA\s+DI\s+CONSEGNA/i.test(subject) && /SDI|FATTURA/i.test(subject)) {
    receipt_code = receipt_code || "RC";
    kind = "sdi_esito_rc";
  }

  const parsed = receipt_code
    ? parseEsitoNotificationDescriptor({
        receipt_code: receipt_code,
        evidence_ref: i.message_id || null,
        test_only: false
      })
    : { ok: false };

  return {
    uid: i.uid,
    subject: subject.slice(0, 200),
    from: String(i.from || "").slice(0, 120),
    message_id: i.message_id || null,
    kind: kind,
    receipt_code: receipt_code,
    esito_parse: parsed.ok ? parsed : null
  };
}

module.exports = {
  HAS133_IMAP_VERSION,
  probeImapAuth,
  pollPecReceiptHeaders,
  classifyPecOrSdiHeader
};
