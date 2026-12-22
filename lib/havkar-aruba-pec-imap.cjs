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

const SDI_FILE_CODE_RE =
  /_(RC|NS|MC|MT|NE|DT|AT|EC|SE)_([A-Za-z0-9]{1,3})(?:\.xml)?(?:\.p7m)?/i;
const FPR12_TRANSMITTER_CODES = Object.freeze({ RC: true, NS: true, MC: true });
const FPA12_FLOW_CODES = Object.freeze({ NE: true, DT: true, AT: true });

function extractSdiFileCode(text) {
  const m = String(text || "").match(SDI_FILE_CODE_RE);
  return m ? m[1].toUpperCase() : null;
}

function isSdiMailbox(from) {
  const f = String(from || "").toLowerCase();
  return f.indexOf("pec.fatturapa.it") >= 0 || /(?:^|[<\s])sdi\d{0,2}@/.test(f);
}

function isPostalPecManager(from) {
  return /posta-?certificata@/i.test(String(from || ""));
}

/**
 * Classify postal PEC transport receipts separately from official SdI XML receipts.
 * Postal accettazione/avvenuta consegna never become SdI RC.
 * FPR12 transmitter outcomes are RC/NS/MC. NE/DT/AT stay PA-flow codes.
 * Does not claim legal acceptance without Owner/mapped esito registration.
 */
function classifyPecOrSdiHeader(input) {
  const i = input || {};
  const subject = String(i.subject || "");
  const from = String(i.from || "");
  const fileName = String(i.file_name || i.filename || "");
  const blob = subject + " " + fileName;
  const sdiFrom = isSdiMailbox(from);
  const postalFrom = isPostalPecManager(from);
  const fileCode = extractSdiFileCode(blob);

  let kind = "unknown";
  let receipt_code = null;
  let receipt_layer = "unknown";
  let invoice_flow = null;
  let ingest_as_sdi_esito = false;

  const postalAccettazione = /ACCETTAZIONE/i.test(subject);
  const postalAvvenuta = /AVVENUTA\s+CONSEGNA/i.test(subject);
  const postalMancata = /MANCATA\s+CONSEGNA|ERRORE\s+CONSEGNA/i.test(subject);
  const sdiRicevutaConsegna = /RICEVUTA\s+DI\s+CONSEGNA/i.test(subject);
  const sdiScarto = /NOTIFICA\s+DI\s+SCARTO|RICEVUTA\s+DI\s+SCARTO/i.test(subject);
  const sdiMancata =
    /NOTIFICA\s+DI\s+MANCATA\s+CONSEGNA|IMPOSSIBILIT[AÀ]\s+DI\s+RECAPITO/i.test(
      subject
    );
  const sdiMetadata = /FILE\s+DEI\s+METADATI|NOTIFICA\s+METADATI/i.test(subject);
  const sdiEsito = /NOTIFICA\s+DI\s+ESITO/i.test(subject);
  const sdiDecorrenza = /DECORRENZA\s+TERMINI/i.test(subject);
  const sdiAttestazione =
    /ATTESTAZIONE\s+DI\s+AVVENUTA\s+TRASMISSIONE|IMPOSSIBILIT[AÀ]\s+DI\s+RECAPITO/i.test(
      subject
    );

  const looksPostal =
    !sdiFrom &&
    !fileCode &&
    !sdiRicevutaConsegna &&
    !sdiScarto &&
    (postalFrom ||
      postalAccettazione ||
      postalAvvenuta ||
      (/POSTA\s+CERTIFICATA/i.test(subject) && postalMancata && !sdiFrom));

  if (looksPostal && postalAccettazione) {
    kind = "pec_accettazione";
    receipt_layer = "pec_postal";
  } else if (looksPostal && postalAvvenuta) {
    kind = "pec_avvenuta_consegna";
    receipt_layer = "pec_postal";
  } else if (looksPostal && postalMancata && !sdiFrom) {
    kind = "pec_mancata_consegna";
    receipt_layer = "pec_postal";
  } else if (!sdiFrom && !fileCode && postalMancata && !sdiMancata) {
    // Bare "mancata consegna" is used by both PEC managers and SdI.
    // Without an SdI sender or official filename, do not treat it as MC.
    kind = postalFrom ? "pec_mancata_consegna" : "ambiguous_mancata_consegna";
    receipt_layer = postalFrom ? "pec_postal" : "ambiguous";
  }

  if (receipt_layer !== "pec_postal" && receipt_layer !== "ambiguous") {
    if (fileCode) receipt_code = fileCode;
    else if (sdiScarto) receipt_code = "NS";
    else if (sdiRicevutaConsegna) receipt_code = "RC";
    else if (sdiMancata || (sdiFrom && postalMancata)) receipt_code = "MC";
    else if (sdiMetadata) receipt_code = "MT";
    else if (sdiEsito) receipt_code = "NE";
    else if (sdiDecorrenza) receipt_code = "DT";
    else if (sdiAttestazione && /PUBBLICA|PA\b|FPA12/i.test(subject))
      receipt_code = "AT";

    if (!receipt_code) {
      const word = (" " + blob.toUpperCase() + " ").match(
        /(?:^|[^A-Z0-9_])(RC|NS|MC|NE|DT|AT)(?:[^A-Z0-9_]|$)/
      );
      if (word && (sdiFrom || sdiRicevutaConsegna || sdiScarto || fileName)) {
        receipt_code = word[1];
      }
    }

    if (receipt_code === "MT") {
      kind = "sdi_metadati";
      receipt_layer = "sdi_official";
      invoice_flow = "recipient_metadata";
      ingest_as_sdi_esito = false;
      receipt_code = null;
    } else if (receipt_code && FPA12_FLOW_CODES[receipt_code]) {
      kind = "sdi_esito_" + receipt_code.toLowerCase();
      receipt_layer = "sdi_official";
      invoice_flow = "FPA12";
      ingest_as_sdi_esito = false;
    } else if (receipt_code && FPR12_TRANSMITTER_CODES[receipt_code]) {
      kind = "sdi_esito_" + receipt_code.toLowerCase();
      receipt_layer = "sdi_official";
      invoice_flow = "FPR12";
      // Header/sender/filename may mark a candidate only.
      // Confirmation requires XML attachment validation elsewhere.
      ingest_as_sdi_esito = false;
    } else if (receipt_code) {
      kind = "sdi_other_" + receipt_code.toLowerCase();
      receipt_layer = "sdi_official";
      invoice_flow = "other";
      ingest_as_sdi_esito = false;
      receipt_code = null;
    }
  }

  const parsed =
    ingest_as_sdi_esito && receipt_code
      ? parseEsitoNotificationDescriptor({
          receipt_code: receipt_code,
          evidence_ref: i.message_id || null,
          test_only: false
        })
      : { ok: false };

  return {
    uid: i.uid,
    subject: subject.slice(0, 200),
    from: from.slice(0, 120),
    message_id: i.message_id || null,
    file_name: fileName ? fileName.slice(0, 80) : null,
    kind: kind,
    receipt_code: receipt_code,
    receipt_layer: receipt_layer,
    invoice_flow: invoice_flow,
    ingest_as_sdi_esito: ingest_as_sdi_esito,
    esito_parse: parsed.ok ? parsed : null
  };
}

module.exports = {
  HAS133_IMAP_VERSION,
  probeImapAuth,
  pollPecReceiptHeaders,
  classifyPecOrSdiHeader
};
