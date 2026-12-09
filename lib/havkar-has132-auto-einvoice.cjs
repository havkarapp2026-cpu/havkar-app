"use strict";

/**
 * HAS-132 — Automatic Italian e-invoice system snapshot (issue → submit → track → archive).
 * Does NOT arm gates. Does NOT purchase services. Does NOT send real invoices.
 */

const { describeChannelDecision, CHANNEL_IDS } = require("./havkar-sdi-transmitter.cjs");
const {
  HAS132_QUEUE_VERSION,
  buildIdempotencyKey,
  isResendAllowed
} = require("./havkar-sdi-outbound-queue.cjs");
const { describeEsitoIngest } = require("./havkar-sdi-esito-ingest.cjs");
const {
  HAS132_ISSUANCE_VERSION,
  listOneTimeLegalConfirmations,
  REVENUE_STREAMS,
  EXCLUDED_STREAMS
} = require("./havkar-auto-einvoice-issuance.cjs");
const { buildConservazionePolicy } = require("./havkar-fatturapa-issuance-ops.cjs");

const HAS132_VERSION = "has132-auto-einvoice-1";

/**
 * Readiness percentage — explicit criteria (each weight listed).
 * Max 100. Live send / fiscal confirmations intentionally keep score below 100.
 */
function computeReadinessPercent(input) {
  const i = input || {};
  const criteria = [
    {
      id: "transmitter_abstraction",
      weight: 10,
      met: true,
      detail: "Adapter interface + PEC/Portale/Mock/SdICoop stub"
    },
    {
      id: "outbound_queue_idempotency",
      weight: 10,
      met: true,
      detail: "Queue + idempotency + backoff + NS/MC resend rules"
    },
    {
      id: "esito_ingest_mapping",
      weight: 10,
      met: true,
      detail: "RC/NS/MC/NE/DT/AT → receipt events + lifecycle"
    },
    {
      id: "revenue_stream_prep_ads_commission",
      weight: 10,
      met: true,
      detail: "Ads + Events 5% commission prep; GMV excluded"
    },
    {
      id: "retention_audit_design",
      weight: 8,
      met: true,
      detail: "XML sha256 + conservazione metadata + audit log schema in migration"
    },
    {
      id: "mock_sandbox_tests",
      weight: 7,
      met: i.tests_green === true,
      detail: "HAS-132 node:test scenarios"
    },
    {
      id: "migration_in_repo_not_applied",
      weight: 5,
      met: i.migration_in_repo === true,
      detail: "New HAS-132 migration present; Prod/Staging apply Owner-gated"
    },
    {
      id: "one_time_confirmations_documented",
      weight: 5,
      met: true,
      detail: "Consolidated Giovanni/Owner checklist"
    },
    {
      id: "pec_credentials_bound",
      weight: 8,
      met: i.pec_credentials_present === true,
      detail: "HAVKAR_PEC_SMTP_URL or HAVKAR_PEC_API_TOKEN present"
    },
    {
      id: "fiscal_gates_confirmed",
      weight: 12,
      met: i.fiscal_gates_confirmed === true,
      detail: "regime/natura/bollo/footer + accountant_approved + tax_invoicing_enabled"
    },
    {
      id: "conservazione_ade_adesione",
      weight: 5,
      met: i.conservazione_ade_adesione === true,
      detail: "Owner completed free AdE Conservazione adesione"
    },
    {
      id: "sdi_live_submit_armed",
      weight: 5,
      met: i.sdi_live_submit === true,
      detail: "Explicit Owner arm for live send (separate)"
    },
    {
      id: "pec_live_transport_wired",
      weight: 5,
      met: i.pec_live_transport_wired === true,
      detail: "SMTP/API send path wired after credential binding"
    }
  ];
  let earned = 0;
  let total = 0;
  criteria.forEach(function (c) {
    total += c.weight;
    if (c.met) earned += c.weight;
  });
  const percent = Math.round((earned / total) * 1000) / 10;
  return { percent: percent, earned: earned, total: total, criteria: criteria };
}

function buildHas132Report(gates, env, options) {
  const g = gates || {};
  const opts = options || {};
  const channel = describeChannelDecision(env);
  const readiness = computeReadinessPercent({
    tests_green: opts.tests_green === true,
    migration_in_repo: opts.migration_in_repo !== false,
    pec_credentials_present: channel.pec_credentials_ready === true,
    fiscal_gates_confirmed:
      g.tax_invoicing_enabled === true &&
      Boolean(g.accountant_approved_at) &&
      g.regime_fiscale_confirmed === true &&
      (g.natura_policy_confirmed === true || Boolean(g.natura_code)) &&
      g.bollo_policy_confirmed === true &&
      Boolean(g.legal_footer_text),
    conservazione_ade_adesione: Boolean(g.conservazione_ade_adesione_at),
    sdi_live_submit: opts.sdi_live_submit === true || g.sdi_live_submit === true,
    pec_live_transport_wired: opts.pec_live_transport_wired === true
  });

  return {
    ok: true,
    version: HAS132_VERSION,
    queue_version: HAS132_QUEUE_VERSION,
    issuance_version: HAS132_ISSUANCE_VERSION,
    prior: {
      has126_xsd_issuance: true,
      has128_staging_migration: true,
      has129_ui: true,
      has130_backup: true,
      has131_prod_migration: "20261209201056",
      gates_remain_off_by_default: true
    },
    channel: channel,
    channels: CHANNEL_IDS,
    esiti: describeEsitoIngest(),
    revenue: {
      included: Object.values(REVENUE_STREAMS),
      excluded: EXCLUDED_STREAMS,
      events_commission_bps: 500
    },
    one_time_confirmations: listOneTimeLegalConfirmations(),
    conservazione: buildConservazionePolicy({}),
    resend_example_ns: isResendAllowed("NS"),
    resend_example_rc: isResendAllowed("RC"),
    idempotency_example: buildIdempotencyKey({
      document_kind: "tax_invoice",
      document_number: "FT-2026-000001",
      source_object_id: "pi_test",
      progressivo_invio: "1",
      attempt_group: "initial"
    }),
    readiness: readiness,
    safety: {
      no_real_invoice_sent: true,
      no_sdi_live: true,
      no_paid_service_purchased: true,
      no_prod_migration_apply_in_has132: true,
      no_secrets_printed: true
    }
  };
}

module.exports = {
  HAS132_VERSION,
  computeReadinessPercent,
  buildHas132Report
};
