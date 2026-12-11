"use strict";

/**
 * HAS-133 — Aruba PEC configuration + secret key catalog (names only).
 * Official params from guide.aruba.it (PEC client configuration).
 * Never logs or returns secret values.
 */

const OWNER_PEC_ADDRESS = "amirjalilnia@pec.it";
const OFFICIAL_SDI_FIRST = "sdi01@pec.fatturapa.it";

const ARUBA_OFFICIAL = Object.freeze({
  smtp_host: "smtps.pec.aruba.it",
  smtp_port: 465,
  smtp_tls_mode: "ssl", // implicit TLS on connect (SSL/TLS per Aruba guide)
  imap_host: "imaps.pec.aruba.it",
  imap_port: 993,
  imap_tls_mode: "ssl",
  auth: "password", // casella password OR "password per programmi di posta" when 2FA
  username_is_full_pec_address: true,
  app_password_validity_months: 6,
  app_password_extend_window_weeks: 2,
  max_message_mb_aruba: 100,
  // SdI PEC limits (AdE / fatturapa) are stricter than Aruba mailbox limits:
  max_message_mb_sdi: 30,
  max_single_invoice_mb_sdi: 5,
  sources: Object.freeze([
    {
      id: "aruba_pec_client_config",
      url: "https://guide.aruba.it/pec/configurazione-programmi-di-posta/client-posta-e-dispositivi-mobili"
    },
    {
      id: "aruba_app_password_2fa",
      url: "https://guide.aruba.it/pec/account-e-sicurezza/password/generare-password-programmi-posta"
    },
    {
      id: "aruba_smtp_must_be_aruba",
      url: "https://guide.aruba.it/faq/pec/utilizzo-gestione/configurazione-programmi-posta"
    },
    {
      id: "aruba_attachment_limits",
      url: "https://guide.aruba.it/pec/webmail-pec/gestione-messaggi/allegati"
    }
  ]),
  notes: Object.freeze([
    "Per inviare PEC certificata occorre SMTP Aruba (smtps.pec.aruba.it) — altri SMTP non certificano.",
    "Con 2FA attiva: usare password dedicata programmi di posta (validità 6 mesi; proroga +6 mesi da 2 settimane prima; non recuperabile).",
    "IMAP consigliato: imaps.pec.aruba.it:993 SSL/TLS.",
    "Limite Aruba messaggio in uscita 100MB; SdI tipicamente più basso (≤30MB messaggio / ≤5MB fattura singola per canale PEC SdI)."
  ])
});

/**
 * Exact independent secret/config keys for Vercel (Production + Preview).
 * Non-secret samples are safe to show Owner. Never invent live passwords.
 */
function listPecSecretKeyCatalog() {
  return Object.freeze([
    {
      key: "HAVKAR_PEC_SMTP_HOST",
      secret: false,
      needs: "Aruba SMTP hostname",
      sample: "smtps.pec.aruba.it",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_SMTP_PORT",
      secret: false,
      needs: "SMTP port (SSL)",
      sample: "465",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_SMTP_TLS_MODE",
      secret: false,
      needs: "ssl (implicit TLS on 465) | starttls (not used for Aruba 465)",
      sample: "ssl",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_SMTP_USER",
      secret: false,
      needs: "Full PEC address (username)",
      sample: OWNER_PEC_ADDRESS,
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_SMTP_APP_PASSWORD",
      secret: true,
      needs: "Aruba app password for mail programs (2FA) — NEVER main PEC password in chat",
      sample: "(set in Vercel encrypted env — never commit)",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_IMAP_HOST",
      secret: false,
      needs: "Aruba IMAP hostname",
      sample: "imaps.pec.aruba.it",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_IMAP_PORT",
      secret: false,
      needs: "IMAP port",
      sample: "993",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_IMAP_TLS_MODE",
      secret: false,
      needs: "ssl",
      sample: "ssl",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_IMAP_USER",
      secret: false,
      needs: "Full PEC address",
      sample: OWNER_PEC_ADDRESS,
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_IMAP_APP_PASSWORD",
      secret: true,
      needs: "Same Aruba app password (or dedicated if Aruba issues separate — usually same)",
      sample: "(set in Vercel encrypted env — never commit)",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_IMAP_FOLDER",
      secret: false,
      needs: "Mailbox folder to poll for receipts/esiti",
      sample: "INBOX",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_FROM",
      secret: false,
      needs: "From address for SdI sends",
      sample: OWNER_PEC_ADDRESS,
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_SDI_TO",
      secret: false,
      needs: "SdI destination (first send or assigned sdiXX)",
      sample: OFFICIAL_SDI_FIRST,
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_APP_PASSWORD_EXPIRES_AT",
      secret: false,
      needs: "ISO-8601 expiry of current app password (Owner-maintained; Aruba = 6 months)",
      sample: "2026-06-09T00:00:00.000Z",
      env: ["Vercel Production", "Vercel Preview"]
    },
    {
      key: "HAVKAR_PEC_WORKER_SECRET",
      secret: true,
      needs: "Shared secret for Vercel cron worker Authorization header",
      sample: "(random 32+ bytes — Vercel encrypted env)",
      env: ["Vercel Production", "Vercel Preview"]
    }
  ]);
}

function envName(name, env) {
  const e = env || process.env || {};
  return String(e[name] || "").trim();
}

function redactConfig(cfg) {
  const c = Object.assign({}, cfg || {});
  if (c.smtp_password_present != null) {
    /* keep boolean only */
  }
  delete c.smtp_password;
  delete c.imap_password;
  delete c.password;
  return c;
}

/**
 * Load config from discrete env keys. Prefers APP_PASSWORD over legacy URL/token.
 * Returns presence flags only for secrets.
 */
function loadArubaPecConfig(env) {
  const e = env || process.env || {};
  const smtpPass = envName("HAVKAR_PEC_SMTP_APP_PASSWORD", e);
  const imapPass =
    envName("HAVKAR_PEC_IMAP_APP_PASSWORD", e) || smtpPass;
  const legacyUrl = envName("HAVKAR_PEC_SMTP_URL", e);
  const legacyToken = envName("HAVKAR_PEC_API_TOKEN", e);

  const expiresAt = envName("HAVKAR_PEC_APP_PASSWORD_EXPIRES_AT", e);
  let expiry = { ok: true, expired: false, soon: false, expires_at: expiresAt || null };
  if (expiresAt) {
    const t = Date.parse(expiresAt);
    if (Number.isFinite(t)) {
      const now = Date.now();
      const twoWeeks = 14 * 24 * 3600 * 1000;
      expiry.expired = now >= t;
      expiry.soon = !expiry.expired && t - now <= twoWeeks;
      if (expiry.expired) {
        expiry.ok = false;
        expiry.error = "pec_app_password_expired";
        expiry.owner_alert =
          "Aruba app password expired (6-month cycle). Generate/extend in Gestione account PEC → Password per programmi di posta, then rotate Vercel HAVKAR_PEC_*_APP_PASSWORD.";
      } else if (expiry.soon) {
        expiry.owner_alert =
          "Aruba app password expires within 2 weeks — extend or rotate before cutover.";
      }
    }
  }

  const cfg = {
    smtp_host: envName("HAVKAR_PEC_SMTP_HOST", e) || ARUBA_OFFICIAL.smtp_host,
    smtp_port: Number(envName("HAVKAR_PEC_SMTP_PORT", e) || ARUBA_OFFICIAL.smtp_port),
    smtp_tls_mode: (envName("HAVKAR_PEC_SMTP_TLS_MODE", e) || ARUBA_OFFICIAL.smtp_tls_mode).toLowerCase(),
    smtp_user: envName("HAVKAR_PEC_SMTP_USER", e) || OWNER_PEC_ADDRESS,
    smtp_password_present: Boolean(smtpPass),
    imap_host: envName("HAVKAR_PEC_IMAP_HOST", e) || ARUBA_OFFICIAL.imap_host,
    imap_port: Number(envName("HAVKAR_PEC_IMAP_PORT", e) || ARUBA_OFFICIAL.imap_port),
    imap_tls_mode: (envName("HAVKAR_PEC_IMAP_TLS_MODE", e) || ARUBA_OFFICIAL.imap_tls_mode).toLowerCase(),
    imap_user: envName("HAVKAR_PEC_IMAP_USER", e) || OWNER_PEC_ADDRESS,
    imap_password_present: Boolean(imapPass),
    imap_folder: envName("HAVKAR_PEC_IMAP_FOLDER", e) || "INBOX",
    from_address: envName("HAVKAR_PEC_FROM", e) || OWNER_PEC_ADDRESS,
    sdi_to: envName("HAVKAR_PEC_SDI_TO", e) || OFFICIAL_SDI_FIRST,
    worker_secret_present: Boolean(envName("HAVKAR_PEC_WORKER_SECRET", e)),
    legacy_smtp_url_present: Boolean(legacyUrl),
    legacy_api_token_present: Boolean(legacyToken),
    transport: "smtp_imap_discrete_keys",
    why_not_api_token:
      "Aruba official mail-program path is SMTP/IMAP with username+password (or app password). No official Aruba public REST API for PEC send/receive is used; HAVKAR_PEC_API_TOKEN remains legacy unused for transport.",
    expiry: expiry,
    official: ARUBA_OFFICIAL
  };

  // Attach passwords only on private object for callers that need them — never serialize to JSON responses.
  cfg.__secrets = {
    smtp_password: smtpPass || null,
    imap_password: imapPass || null,
    worker_secret: envName("HAVKAR_PEC_WORKER_SECRET", e) || null
  };

  cfg.smtp_ready =
    Boolean(cfg.smtp_host && cfg.smtp_port && cfg.smtp_user && smtpPass) &&
    expiry.expired !== true;
  cfg.imap_ready =
    Boolean(cfg.imap_host && cfg.imap_port && cfg.imap_user && imapPass) &&
    expiry.expired !== true;

  return cfg;
}

function publicConfigView(env) {
  const cfg = loadArubaPecConfig(env);
  delete cfg.__secrets;
  return redactConfig(cfg);
}

module.exports = {
  OWNER_PEC_ADDRESS,
  OFFICIAL_SDI_FIRST,
  ARUBA_OFFICIAL,
  listPecSecretKeyCatalog,
  loadArubaPecConfig,
  publicConfigView,
  redactConfig
};
