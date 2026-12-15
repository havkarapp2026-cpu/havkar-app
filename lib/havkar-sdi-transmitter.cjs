"use strict";

/**
 * HAS-132 — SdI transmitter abstraction (adapter interface).
 *
 * Chosen lawful low-cost channel for HAVKAR (impresa individuale, Vercel serverless):
 *   Official free PEC → first send sdi01@pec.fatturapa.it (AdE / fatturapa.gov.it).
 * NOT chosen as primary: SdICoop / SdIFTP (accreditation + certs + continuous ops —
 *   AdE advises against for low volume). Portale = manual free fallback.
 * Intermediary API = optional future paid adapter (NOT purchased / NOT enabled).
 *
 * Mock adapter is TEST-ONLY and must never be selected when sdi_live_submit is true.
 * No credentials values are read into logs; only env NAME presence is checked.
 */

const crypto = require("crypto");
const {
  OFFICIAL_SDI_PEC,
  OWNER_PEC,
  detectTransmitterCredentials,
  buildPecSdiMessagePackage
} = require("./havkar-sdi-submission-ops.cjs");
const {
  loadArubaPecConfig,
  listPecSecretKeyCatalog,
  publicConfigView
} = require("./havkar-aruba-pec-config.cjs");
const { sendFatturaPaViaPecSmtp } = require("./havkar-aruba-pec-smtp.cjs");

const HAS132_TRANSMITTER_VERSION = "has132-sdi-transmitter-1";

/** Official sources (channel choice evidence). */
const OFFICIAL_CHANNEL_SOURCES = Object.freeze([
  {
    id: "ade_come_inviare",
    url: "https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/come-predisporre-inviare-ricevere-fe/come-inviare-fe-al-cliente"
  },
  {
    id: "fatturapa_accreditamento",
    url: "https://www.fatturapa.gov.it/it/SistemaAccreditamento/cose-il-sistema-di-accreditamento/"
  },
  {
    id: "ade_assistenza_canali",
    url: "https://assistenza.agenziaentrate.gov.it/FatturazioneUIKIT/KanaFattElettr.asp?St=500%2CE%3D0000000000560367596%2CK%3D2671%2CSxi%3D19%2Ct%3Dcase%2Ccase%3Dref%28Fatture_Elettroniche_Utilizzare_i_Canali_SdI%29"
  },
  {
    id: "accreditamento_portal",
    url: "https://accreditamento.fatturapa.gov.it"
  },
  {
    id: "allegato_a_specifiche",
    url: "https://www.agenziaentrate.gov.it/portale/documents/d/guest/allegato-a-specifiche-tecniche-vers-1-9-1"
  },
  {
    id: "ade_conservazione_gratuita",
    url: "https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/i-servizi-dell-agenzia-fe/servizio-conservazione-elettronica"
  }
]);

const CHANNEL_IDS = Object.freeze({
  PEC: "pec_sdi_official",
  PORTALE: "ade_portale_manual",
  SDICOOP: "sdicoop_ws_accredited",
  SDIFTP: "sdiftp_accredited",
  INTERMEDIARY: "accredited_intermediary_api",
  MOCK: "mock_sandbox_test_only"
});

/**
 * @typedef {object} TransmitRequest
 * @property {string} idempotency_key
 * @property {string} document_number
 * @property {string} xml
 * @property {string} [assigned_sdi_pec]
 * @property {string} [partita_iva]
 * @property {object} [meta]
 */

/**
 * @typedef {object} TransmitResult
 * @property {boolean} ok
 * @property {string} channel_id
 * @property {string} status  // queued|submitted|blocked|error|mock_accepted
 * @property {string} [error]
 * @property {string} [provider_message_id]
 * @property {boolean} [test_only]
 * @property {boolean} [live]
 */

function createTransmitterInterface(impl) {
  const i = impl || {};
  return {
    id: String(i.id || ""),
    name: String(i.name || ""),
    cost_eur_official_sdi: Number(i.cost_eur_official_sdi || 0),
    requires_accreditation: i.requires_accreditation === true,
    live_capable: i.live_capable === true,
    test_only: i.test_only === true,
    credential_env_names: Object.freeze([].concat(i.credential_env_names || [])),
    hasCredentials: typeof i.hasCredentials === "function" ? i.hasCredentials : function () {
      return false;
    },
    submit: typeof i.submit === "function" ? i.submit : async function () {
      return { ok: false, channel_id: String(i.id || ""), status: "error", error: "submit_not_implemented", live: false };
    },
    describe: typeof i.describe === "function" ? i.describe : function () {
      return { id: i.id, name: i.name };
    }
  };
}

/** TEST-ONLY mock — never select for production live submit. */
function createMockSandboxTransmitter(options) {
  const opts = options || {};
  const failures = new Set((opts.fail_idempotency_keys || []).map(String));
  return createTransmitterInterface({
    id: CHANNEL_IDS.MOCK,
    name: "Mock SdI sandbox (TEST-ONLY — not a real transmitter)",
    cost_eur_official_sdi: 0,
    requires_accreditation: false,
    live_capable: false,
    test_only: true,
    credential_env_names: [],
    hasCredentials: function () {
      return true;
    },
    submit: async function (req) {
      const r = req || {};
      if (!r.xml || !r.idempotency_key) {
        return {
          ok: false,
          channel_id: CHANNEL_IDS.MOCK,
          status: "error",
          error: "xml_and_idempotency_key_required",
          test_only: true,
          live: false
        };
      }
      if (failures.has(String(r.idempotency_key))) {
        return {
          ok: false,
          channel_id: CHANNEL_IDS.MOCK,
          status: "error",
          error: "mock_forced_failure",
          test_only: true,
          live: false
        };
      }
      const msgId =
        "MOCK-" +
        crypto.createHash("sha256").update(String(r.idempotency_key)).digest("hex").slice(0, 16);
      return {
        ok: true,
        channel_id: CHANNEL_IDS.MOCK,
        status: "mock_accepted",
        provider_message_id: msgId,
        test_only: true,
        live: false,
        warning: "TEST_ONLY_NOT_A_REAL_SDI_SUBMISSION"
      };
    },
    describe: function () {
      return {
        id: CHANNEL_IDS.MOCK,
        test_only: true,
        never_for_production_live: true,
        legal_value: false
      };
    }
  });
}

/**
 * Official free PEC adapter — ready when HAVKAR_PEC_SMTP_URL or HAVKAR_PEC_API_TOKEN present.
 * Does NOT send unless explicitly invoked with live=true AND sdi_live_submit gate AND credentials.
 */
function createPecSdiTransmitter(env) {
  const e = env || process.env || {};
  const discreteKeys = [
    "HAVKAR_PEC_SMTP_HOST",
    "HAVKAR_PEC_SMTP_PORT",
    "HAVKAR_PEC_SMTP_USER",
    "HAVKAR_PEC_SMTP_APP_PASSWORD",
    "HAVKAR_PEC_SMTP_TLS_MODE",
    "HAVKAR_PEC_FROM",
    "HAVKAR_PEC_SDI_TO"
  ];
  const legacyKeys = ["HAVKAR_PEC_SMTP_URL", "HAVKAR_PEC_API_TOKEN"];
  function hasCredentials() {
    const cfg = loadArubaPecConfig(e);
    return cfg.smtp_ready === true;
  }
  return createTransmitterInterface({
    id: CHANNEL_IDS.PEC,
    name: "Owner PEC Aruba → SdI ufficiale (SMTP TLS)",
    cost_eur_official_sdi: 0,
    requires_accreditation: false,
    live_capable: true,
    test_only: false,
    credential_env_names: discreteKeys.concat(legacyKeys),
    hasCredentials: hasCredentials,
    submit: async function (req, runtime) {
      const r = req || {};
      const rt = runtime || {};
      if (rt.allow_mock_only === true) {
        return {
          ok: false,
          channel_id: CHANNEL_IDS.PEC,
          status: "blocked",
          error: "pec_live_blocked_in_mock_only_runtime",
          live: false
        };
      }
      if (rt.sdi_live_submit !== true) {
        return {
          ok: false,
          channel_id: CHANNEL_IDS.PEC,
          status: "blocked",
          error: "sdi_live_submit_gate_off",
          live: false,
          package: buildPecSdiMessagePackage(
            { document_number: r.document_number },
            {
              partita_iva: r.partita_iva,
              assigned_sdi_pec: r.assigned_sdi_pec,
              xml: r.xml
            }
          ),
          aruba_config: publicConfigView(e)
        };
      }
      if (!hasCredentials()) {
        return {
          ok: false,
          channel_id: CHANNEL_IDS.PEC,
          status: "blocked",
          error: "pec_credentials_missing",
          credential_env_names_needed: discreteKeys,
          secret_catalog: listPecSecretKeyCatalog(),
          live: false
        };
      }
      const sent = await sendFatturaPaViaPecSmtp(
        {
          xml: r.xml,
          document_number: r.document_number,
          partita_iva: r.partita_iva,
          progressivo_invio: r.progressivo_invio || r.meta && r.meta.progressivo_invio,
          to: r.assigned_sdi_pec || undefined,
          message_id: r.message_id
        },
        e,
        { sdi_live_submit: true }
      );
      return Object.assign(
        {
          channel_id: CHANNEL_IDS.PEC
        },
        sent
      );
    },
    describe: function () {
      const cfg = publicConfigView(e);
      return {
        id: CHANNEL_IDS.PEC,
        from_pec: OWNER_PEC,
        to_first: OFFICIAL_SDI_PEC.first_send_address,
        accreditation_required: false,
        cost_eur: 0,
        credentials_present: hasCredentials(),
        smtp_ready: cfg.smtp_ready === true,
        imap_ready: cfg.imap_ready === true,
        transport: "aruba_smtp_imap",
        sources: OFFICIAL_CHANNEL_SOURCES
      };
    }
  });
}

/** Manual AdE Portale path — prepares upload package only (never auto). */
function createAdePortaleTransmitter() {
  return createTransmitterInterface({
    id: CHANNEL_IDS.PORTALE,
    name: "AdE Fatture e Corrispettivi portale (manual SPID/CIE)",
    cost_eur_official_sdi: 0,
    requires_accreditation: false,
    live_capable: false,
    test_only: false,
    credential_env_names: [],
    hasCredentials: function () {
      return true;
    },
    submit: async function (req) {
      return {
        ok: false,
        channel_id: CHANNEL_IDS.PORTALE,
        status: "blocked",
        error: "portale_is_manual_only",
        live: false,
        manual_upload_required: true,
        document_number: req && req.document_number
      };
    }
  });
}

/** SdICoop stub — documented, not selected for HAVKAR primary. */
function createSdiCoopTransmitterStub() {
  return createTransmitterInterface({
    id: CHANNEL_IDS.SDICOOP,
    name: "SdICoop Web Service (accredited) — NOT primary for HAVKAR",
    cost_eur_official_sdi: 0,
    requires_accreditation: true,
    live_capable: false,
    test_only: false,
    credential_env_names: [
      "HAVKAR_SDICOOP_CLIENT_CERT_PEM",
      "HAVKAR_SDICOOP_CLIENT_KEY_PEM"
    ],
    hasCredentials: function () {
      return false;
    },
    submit: async function () {
      return {
        ok: false,
        channel_id: CHANNEL_IDS.SDICOOP,
        status: "blocked",
        error: "sdicoop_not_selected_for_havkar_low_volume",
        live: false,
        note:
          "AdE: accreditation for WS/SFTP intended for high volume with continuous ops presence."
      };
    }
  });
}

function createIntermediaryTransmitterStub(env) {
  const e = env || process.env || {};
  const keys = [
    "HAVKAR_SDI_TRANSMITTER_API_KEY",
    "HAVKAR_SDI_TRANSMITTER_TOKEN",
    "ARUBA_FE_USERNAME",
    "FATTUREINCLOUD_ACCESS_TOKEN",
    "OPENAPI_SDI_TOKEN"
  ];
  function hasCredentials() {
    return keys.some(function (k) {
      return Boolean(String(e[k] || "").trim());
    });
  }
  return createTransmitterInterface({
    id: CHANNEL_IDS.INTERMEDIARY,
    name: "Accredited intermediary API (optional paid — NOT purchased)",
    cost_eur_official_sdi: 0,
    requires_accreditation: false,
    live_capable: false,
    test_only: false,
    credential_env_names: keys,
    hasCredentials: hasCredentials,
    submit: async function () {
      return {
        ok: false,
        channel_id: CHANNEL_IDS.INTERMEDIARY,
        status: "blocked",
        error: "intermediary_not_purchased_or_enabled",
        live: false,
        paid_service: false
      };
    }
  });
}

/**
 * Select transmitter. Live path never returns MOCK.
 * When forceMock=true (tests), returns mock only.
 */
function selectTransmitter(env, options) {
  const opts = options || {};
  if (opts.forceMock === true || opts.test_only === true) {
    return createMockSandboxTransmitter(opts.mock || {});
  }
  const pec = createPecSdiTransmitter(env);
  if (pec.hasCredentials()) return pec;
  const inter = createIntermediaryTransmitterStub(env);
  if (inter.hasCredentials()) return inter;
  // Default preferred adapter object for HAVKAR (ready, may lack creds).
  return pec;
}

function describeChannelDecision(env) {
  const creds = detectTransmitterCredentials(env);
  return {
    version: HAS132_TRANSMITTER_VERSION,
    chosen_primary: CHANNEL_IDS.PEC,
    chosen_reason:
      "Official free PEC channel needs no SdICoop/SdIFTP accreditation; fits impresa individuale + serverless; AdE recommends PEC/portale for non-high-volume senders.",
    cost_eur_sdi_official: 0,
    cost_notes: [
      "AdE/SdI transmission via PEC or Portale: €0",
      "Owner PEC mailbox already exists (provider subscription separate; not purchased in this task)",
      "SdICoop/SdIFTP: €0 AdE fees but high ops cost (certs, accreditation, continuous presence) — rejected as primary",
      "Intermediary SaaS: paid (market pricing) — NOT purchased / NOT enabled"
    ],
    secondary_manual: CHANNEL_IDS.PORTALE,
    rejected_as_primary: [CHANNEL_IDS.SDICOOP, CHANNEL_IDS.SDIFTP],
    credentials_present_env_names: creds.present_env_names,
    pec_credentials_ready: createPecSdiTransmitter(env).hasCredentials(),
    aruba_config: publicConfigView(env),
    secret_catalog: listPecSecretKeyCatalog(),
    mock_never_for_live: true,
    sources: OFFICIAL_CHANNEL_SOURCES,
    owner_steps: [
      "Keep Owner PEC active (Aruba)",
      "Set discrete Vercel env keys from listPecSecretKeyCatalog (APP_PASSWORD only as secret)",
      "One-time AdE Conservazione gratuita adesione via Fatture e Corrispettivi (SPID)",
      "Do NOT accredit SdICoop/SdIFTP unless volume/ops justify it later"
    ]
  };
}

module.exports = {
  HAS132_TRANSMITTER_VERSION,
  OFFICIAL_CHANNEL_SOURCES,
  CHANNEL_IDS,
  createTransmitterInterface,
  createMockSandboxTransmitter,
  createPecSdiTransmitter,
  createAdePortaleTransmitter,
  createSdiCoopTransmitterStub,
  createIntermediaryTransmitterStub,
  selectTransmitter,
  describeChannelDecision
};
