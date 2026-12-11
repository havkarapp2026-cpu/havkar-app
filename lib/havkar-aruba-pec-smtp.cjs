"use strict";

/**
 * HAS-133 — Aruba PEC SMTP send (implicit TLS :465) + connection probe.
 * Builds MIME with FatturaPA XML attachment. Never logs passwords.
 * Live send to SdI requires sdi_live_submit + tax gates; probe never sends mail.
 */

const net = require("net");
const tls = require("tls");
const crypto = require("crypto");
const { loadArubaPecConfig, redactConfig } = require("./havkar-aruba-pec-config.cjs");

const HAS133_SMTP_VERSION = "has133-aruba-pec-smtp-1";

function assertSafeFilename(name) {
  const n = String(name || "").trim();
  if (!/^IT\d{11}_[A-Za-z0-9]{1,20}\.xml$/i.test(n)) {
    return {
      ok: false,
      error: "invalid_sdi_attachment_name",
      expected: "IT{partita11}_{progressivo}.xml"
    };
  }
  return { ok: true, filename: n };
}

function buildSdiAttachmentFilename(partitaIva, progressive) {
  const p = String(partitaIva || "").replace(/\D/g, "");
  const prog = String(progressive || "1").replace(/[^A-Za-z0-9]/g, "").slice(0, 20) || "1";
  if (p.length !== 11) {
    return { ok: false, error: "partita_iva_must_be_11_digits" };
  }
  return assertSafeFilename("IT" + p + "_" + prog + ".xml");
}

function buildMimeMessage(opts) {
  const o = opts || {};
  const boundary = "havkar_" + crypto.randomBytes(12).toString("hex");
  const from = o.from;
  const to = o.to;
  const subject = o.subject || "FatturaPA";
  const bodyText = o.bodyText || "Invio FatturaPA XML.";
  const filename = o.filename;
  const xml = o.xml;
  const messageId =
    o.messageId ||
    "<" + crypto.randomBytes(16).toString("hex") + "@havkar.pec.local>";

  const xmlB64 = Buffer.from(String(xml || ""), "utf8").toString("base64");
  const wrapped = xmlB64.replace(/(.{76})/g, "$1\r\n");

  const headers = [
    "From: " + from,
    "To: " + to,
    "Subject: " + subject,
    "MIME-Version: 1.0",
    "Message-ID: " + messageId,
    "Date: " + new Date().toUTCString(),
    "Content-Type: multipart/mixed; boundary=\"" + boundary + "\""
  ].join("\r\n");

  const parts =
    "--" +
    boundary +
    "\r\n" +
    "Content-Type: text/plain; charset=UTF-8\r\n" +
    "Content-Transfer-Encoding: 8bit\r\n\r\n" +
    bodyText +
    "\r\n\r\n" +
    "--" +
    boundary +
    "\r\n" +
    "Content-Type: application/xml; name=\"" +
    filename +
    "\"\r\n" +
    "Content-Transfer-Encoding: base64\r\n" +
    "Content-Disposition: attachment; filename=\"" +
    filename +
    "\"\r\n\r\n" +
    wrapped +
    "\r\n\r\n" +
    "--" +
    boundary +
    "--\r\n";

  return { raw: headers + "\r\n\r\n" + parts, messageId: messageId, boundary: boundary };
}

function smtpRead(socket) {
  return new Promise(function (resolve, reject) {
    let buf = "";
    function onData(chunk) {
      buf += chunk.toString("utf8");
      // SMTP multiline: lines starting with code- until final code SP
      const lines = buf.split(/\r?\n/);
      if (!lines.length) return;
      // Wait until we have a complete reply (last non-empty line matches /^\d{3} /)
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i]) continue;
        if (/^\d{3} /.test(lines[i])) {
          socket.removeListener("data", onData);
          socket.removeListener("error", onErr);
          resolve(buf);
          return;
        }
        break;
      }
    }
    function onErr(err) {
      socket.removeListener("data", onData);
      reject(err);
    }
    socket.on("data", onData);
    socket.on("error", onErr);
  });
}

function smtpWrite(socket, line) {
  socket.write(line + "\r\n");
}

async function smtpExpect(socket, okCodes) {
  const raw = await smtpRead(socket);
  const m = raw.match(/^(\d{3})/m);
  const code = m ? Number(m[1]) : 0;
  if (okCodes.indexOf(code) < 0) {
    const err = new Error("smtp_unexpected_code_" + code);
    err.smtp_code = code;
    err.smtp_preview = String(raw).slice(0, 180).replace(/[^\x20-\x7E]/g, "?");
    throw err;
  }
  return { code: code, raw: raw };
}

/**
 * Connection-only test: TLS connect + EHLO + AUTH LOGIN + NOOP + QUIT.
 * Does NOT send any message.
 */
async function probeSmtpAuth(env, options) {
  const opts = options || {};
  const cfg = loadArubaPecConfig(env);
  if (cfg.expiry && cfg.expiry.expired) {
    return {
      ok: false,
      error: "pec_app_password_expired",
      owner_alert: cfg.expiry.owner_alert,
      live_send: false,
      probe_only: true
    };
  }
  if (!cfg.smtp_ready) {
    return {
      ok: false,
      error: "smtp_credentials_incomplete",
      config: redactConfig(publicStrip(cfg)),
      probe_only: true,
      live_send: false
    };
  }
  const password = cfg.__secrets && cfg.__secrets.smtp_password;
  const timeoutMs = Number(opts.timeout_ms || 15000);
  let socket;
  try {
    socket = await connectTls(cfg.smtp_host, cfg.smtp_port, timeoutMs);
    await smtpExpect(socket, [220]);
    smtpWrite(socket, "EHLO havkar.local");
    await smtpExpect(socket, [250]);
    smtpWrite(socket, "AUTH LOGIN");
    await smtpExpect(socket, [334]);
    smtpWrite(socket, Buffer.from(cfg.smtp_user, "utf8").toString("base64"));
    await smtpExpect(socket, [334]);
    smtpWrite(socket, Buffer.from(password, "utf8").toString("base64"));
    await smtpExpect(socket, [235]);
    smtpWrite(socket, "NOOP");
    await smtpExpect(socket, [250]);
    smtpWrite(socket, "QUIT");
    try {
      await smtpExpect(socket, [221]);
    } catch (_) {
      /* ignore quit race */
    }
    socket.end();
    return {
      ok: true,
      probe_only: true,
      live_send: false,
      authenticated: true,
      host: cfg.smtp_host,
      port: cfg.smtp_port,
      user: cfg.smtp_user,
      noop: true,
      message_sent: false,
      sdi_contacted: false
    };
  } catch (err) {
    if (socket) {
      try {
        socket.destroy();
      } catch (_) {}
    }
    const code = err && err.smtp_code;
    const authFail = code === 535 || code === 534 || /auth/i.test(String(err && err.message));
    return {
      ok: false,
      probe_only: true,
      live_send: false,
      error: authFail ? "smtp_auth_failed" : "smtp_probe_failed",
      smtp_code: code || null,
      detail: String((err && err.message) || err).slice(0, 120),
      owner_alert: authFail
        ? "SMTP auth failed — rotate Aruba app password in Vercel HAVKAR_PEC_SMTP_APP_PASSWORD (do not paste in chat)."
        : null
    };
  }
}

function publicStrip(cfg) {
  const c = Object.assign({}, cfg);
  delete c.__secrets;
  return c;
}

function connectTls(host, port, timeoutMs) {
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
      reject(new Error("smtp_tls_timeout"));
    });
    socket.on("error", reject);
  });
}

/**
 * Send FatturaPA XML via PEC SMTP. Blocked unless runtime.sdi_live_submit === true.
 */
async function sendFatturaPaViaPecSmtp(input, env, runtime) {
  const i = input || {};
  const rt = runtime || {};
  const cfg = loadArubaPecConfig(env);

  if (rt.sdi_live_submit !== true) {
    return {
      ok: false,
      status: "blocked",
      error: "sdi_live_submit_gate_off",
      live: false
    };
  }
  if (cfg.expiry && cfg.expiry.expired) {
    return {
      ok: false,
      status: "blocked",
      error: "pec_app_password_expired",
      owner_alert: cfg.expiry.owner_alert,
      live: false,
      retryable: false
    };
  }
  if (!cfg.smtp_ready) {
    return {
      ok: false,
      status: "blocked",
      error: "smtp_credentials_incomplete",
      live: false
    };
  }
  if (!i.xml) {
    return { ok: false, status: "error", error: "xml_required", live: false };
  }

  const xmlBytes = Buffer.byteLength(String(i.xml), "utf8");
  if (xmlBytes > 5 * 1024 * 1024) {
    return {
      ok: false,
      status: "error",
      error: "xml_exceeds_sdi_single_invoice_5mb",
      live: false,
      retryable: false
    };
  }

  const fn =
    i.filename ||
    buildSdiAttachmentFilename(i.partita_iva, i.progressivo_invio).filename;
  const nameCheck = assertSafeFilename(fn);
  if (!nameCheck.ok) {
    return { ok: false, status: "error", error: nameCheck.error, live: false };
  }

  const to = String(i.to || cfg.sdi_to).trim().toLowerCase();
  if (!/^sdi\d{2}@pec\.fatturapa\.it$/.test(to) && to !== "sdi01@pec.fatturapa.it") {
    // allow sdi01 explicitly; pattern covers sdiXX
    if (!/^sdi\d{2}@pec\.fatturapa\.it$/.test(to)) {
      return {
        ok: false,
        status: "error",
        error: "invalid_sdi_destination",
        live: false
      };
    }
  }

  const mime = buildMimeMessage({
    from: cfg.from_address,
    to: to,
    subject: i.subject || "FatturaPA " + String(i.document_number || ""),
    bodyText:
      i.bodyText ||
      "Invio file FatturaPA XML al Sistema di Interscambio. Documento " +
        String(i.document_number || "") +
        ".",
    filename: nameCheck.filename,
    xml: i.xml,
    messageId: i.message_id
  });

  // Size gate vs SdI 30MB envelope
  if (Buffer.byteLength(mime.raw, "utf8") > 30 * 1024 * 1024) {
    return {
      ok: false,
      status: "error",
      error: "mime_exceeds_sdi_30mb",
      live: false,
      retryable: false
    };
  }

  const password = cfg.__secrets.smtp_password;
  let socket;
  try {
    socket = await connectTls(cfg.smtp_host, cfg.smtp_port, 20000);
    await smtpExpect(socket, [220]);
    smtpWrite(socket, "EHLO havkar.local");
    await smtpExpect(socket, [250]);
    smtpWrite(socket, "AUTH LOGIN");
    await smtpExpect(socket, [334]);
    smtpWrite(socket, Buffer.from(cfg.smtp_user, "utf8").toString("base64"));
    await smtpExpect(socket, [334]);
    smtpWrite(socket, Buffer.from(password, "utf8").toString("base64"));
    await smtpExpect(socket, [235]);
    smtpWrite(socket, "MAIL FROM:<" + cfg.from_address + ">");
    await smtpExpect(socket, [250]);
    smtpWrite(socket, "RCPT TO:<" + to + ">");
    await smtpExpect(socket, [250]);
    smtpWrite(socket, "DATA");
    await smtpExpect(socket, [354]);
    // Dot-stuff lines starting with .
    const data = mime.raw.replace(/^\./gm, "..");
    socket.write(data);
    if (!data.endsWith("\r\n")) socket.write("\r\n");
    socket.write(".\r\n");
    await smtpExpect(socket, [250]);
    smtpWrite(socket, "QUIT");
    try {
      await smtpExpect(socket, [221]);
    } catch (_) {}
    socket.end();
    return {
      ok: true,
      status: "submitted",
      live: true,
      channel_id: "pec_sdi_official",
      provider_message_id: mime.messageId,
      to: to,
      from: cfg.from_address,
      attachment: nameCheck.filename,
      smtp_host: cfg.smtp_host
    };
  } catch (err) {
    if (socket) {
      try {
        socket.destroy();
      } catch (_) {}
    }
    const code = err && err.smtp_code;
    const authFail = code === 535 || code === 534;
    return {
      ok: false,
      status: authFail ? "blocked" : "error",
      error: authFail ? "smtp_auth_failed" : "smtp_send_failed",
      smtp_code: code || null,
      retryable: !authFail,
      live: false,
      owner_alert: authFail
        ? "Stop retries: rotate Aruba app password in Vercel; do not storm AUTH."
        : null
    };
  }
}

module.exports = {
  HAS133_SMTP_VERSION,
  assertSafeFilename,
  buildSdiAttachmentFilename,
  buildMimeMessage,
  probeSmtpAuth,
  sendFatturaPaViaPecSmtp
};
