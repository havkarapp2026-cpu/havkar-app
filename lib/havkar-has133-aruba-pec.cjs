"use strict";

/**
 * HAS-133 — Aruba PEC automation status snapshot (no secrets, no live claims without probes).
 */

const {
  ARUBA_OFFICIAL,
  listPecSecretKeyCatalog,
  publicConfigView,
  OWNER_PEC_ADDRESS
} = require("./havkar-aruba-pec-config.cjs");
const { probeSmtpAuth } = require("./havkar-aruba-pec-smtp.cjs");
const { probeImapAuth } = require("./havkar-aruba-pec-imap.cjs");
const { describeChannelDecision } = require("./havkar-sdi-transmitter.cjs");
const { listOneTimeLegalConfirmations } = require("./havkar-auto-einvoice-issuance.cjs");

const HAS133_VERSION = "has133-aruba-pec-1";

function conservazioneStatus(gates) {
  const g = gates || {};
  return {
    local_xml_archive_is_legal_conservazione: false,
    note:
      "Storing XML in Supabase/HAVKAR is operational backup/metadata only — NOT conservazione a norma (CAD / art.39 DPR 633/1972).",
    ade_free_conservazione: {
      available: true,
      adesione_recorded_in_gates: Boolean(g.conservazione_ade_adesione_at),
      owner_action_exact:
        "Agenzia delle Entrate → Portale Fatture e Corrispettivi (SPID/CIE) → Fatturazione elettronica e Conservazione → Accedi alla sezione conservazione → leggere Manuale + Accordo → Adesione.",
      official_url:
        "https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/i-servizi-dell-agenzia-fe/servizio-conservazione-elettronica"
    }
  };
}

function buildHas133Report(gates, env, options) {
  const opts = options || {};
  const g = gates || {};
  const cfg = publicConfigView(env);
  const channel = describeChannelDecision(env);
  return {
    ok: true,
    version: HAS133_VERSION,
    pec_address: OWNER_PEC_ADDRESS,
    provider: "Aruba PEC",
    aruba_official: ARUBA_OFFICIAL,
    config: cfg,
    secret_catalog: listPecSecretKeyCatalog(),
    channel: channel,
    tax_one_time: listOneTimeLegalConfirmations(),
    conservazione: conservazioneStatus(g),
    gates: {
      tax_invoicing_enabled: g.tax_invoicing_enabled === true,
      sdi_enabled: g.sdi_enabled === true,
      sdi_live_submit: false,
      regime_fiscale_confirmed: g.regime_fiscale_confirmed === true,
      natura_policy_confirmed: g.natura_policy_confirmed === true,
      bollo_policy_confirmed: g.bollo_policy_confirmed === true,
      accountant_approved: Boolean(g.accountant_approved_at)
    },
    probes: {
      smtp: opts.smtp_probe || null,
      imap: opts.imap_probe || null,
      note: "Real probes only when credentials present in env; never send to SdI during probe."
    },
    safety: {
      no_real_invoice: true,
      no_sdi_send_in_has133_default: true,
      no_secrets_printed: true,
      migration_not_auto_applied: true
    },
    can_enter_secrets_in_vercel_now: true,
    vercel_secret_entry:
      "Vercel → Project havkar-app → Settings → Environment Variables → add keys from secret_catalog for Production and Preview (mark APP_PASSWORD + WORKER_SECRET as Sensitive).",
    vercel_cron_note:
      "Hobby plan: max 2 daily Cron Jobs (already used by jobs-xlm-auto-settle + travel-life). PEC worker is on-demand via Bearer HAVKAR_PEC_WORKER_SECRET at /api/havkar-pec-worker (rewrite into create-event-checkout — Hobby max 12 serverless functions; dedicated api file would exceed). No vercel.json cron until Pro or a daily slot is freed.",
    vercel_function_note:
      "Hobby max 12 Serverless Functions per deployment. PEC handler lives in lib/havkar-pec-worker-api.cjs and is reached via rewrite, not a 13th api/*.js entry."
  };
}

async function runConnectionProbesIfCredsPresent(env) {
  const cfg = publicConfigView(env);
  const out = {
    smtp: null,
    imap: null,
    attempted: false,
    skipped_reason: null
  };
  if (!cfg.smtp_ready && !cfg.imap_ready) {
    out.skipped_reason = "credentials_not_present_in_environment";
    return out;
  }
  out.attempted = true;
  if (cfg.smtp_ready) {
    out.smtp = await probeSmtpAuth(env, { timeout_ms: 15000 });
  } else {
    out.smtp = { ok: false, skipped: true, error: "smtp_not_ready" };
  }
  if (cfg.imap_ready) {
    out.imap = await probeImapAuth(env, { timeout_ms: 15000 });
  } else {
    out.imap = { ok: false, skipped: true, error: "imap_not_ready" };
  }
  return out;
}

module.exports = {
  HAS133_VERSION,
  conservazioneStatus,
  buildHas133Report,
  runConnectionProbesIfCredsPresent
};
