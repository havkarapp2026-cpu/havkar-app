"use strict";

/**
 * HAS-126 — Italian e-invoice (FatturaPA / SdI) completion snapshot.
 * Builds on HAS-71/78. Never arms live tax/SdI. Never invents Visura secrets.
 */

const {
  buildFatturaPaXmlSample,
  validateFatturaPaXml,
  detectDuplicateTaxInvoice
} = require("./havkar-finance-einvoice.cjs");
const {
  validateFatturaPaXmlAgainstXsd,
  schemaFilesPresent,
  SCHEMA_VERSION,
  SCHEMA_SOURCE
} = require("./havkar-fatturapa-xsd.cjs");
const {
  buildHas126CapabilitySnapshot,
  buildConservazionePolicy,
  describeSdiEsitoCatalog,
  allocateDocumentNumber,
  assertIssuanceIdempotent,
  describeHas126DbSchemaStatus,
  CONSERVAZIONE_YEARS,
  HAS126_VERSION
} = require("./havkar-fatturapa-issuance-ops.cjs");
const {
  buildSdiOpsInventory,
  detectTransmitterCredentials,
  OFFICIAL_SDI_PEC,
  OWNER_PEC
} = require("./havkar-sdi-submission-ops.cjs");

function buildHas126Report(gates, env) {
  const g = gates || {};
  const sample = buildFatturaPaXmlSample({
    amount_cents: 1000,
    with_bollo: false,
    validate_xsd: true
  });
  const sampleBollo = buildFatturaPaXmlSample({
    amount_cents: 10000,
    with_bollo: true,
    validate_xsd: true
  });
  const ops = buildSdiOpsInventory(env);
  const creds = detectTransmitterCredentials(env);
  const seq = allocateDocumentNumber({}, "tax_invoice", { year: 2026 });
  const idem = assertIssuanceIdempotent([], {
    document_kind: "tax_invoice",
    source_object_id: "pi_sample_test_only"
  });
  const dup = detectDuplicateTaxInvoice(
    [{ document_kind: "tax_invoice", source_object_id: "pi_x", status: "issued" }],
    "pi_x"
  );

  return {
    ok: true,
    version: HAS126_VERSION,
    prior_work: {
      has71_legal_readiness: true,
      has78_pec_path: true,
      has78_merged: true
    },
    sdi_connection: {
      intermediary_api: false,
      transmitter_credentials_present: creds.any_present,
      transmitter_env_names: creds.present_env_names,
      values_exposed: false,
      codice_destinatario_customer_collection:
        "ads_ui_validated_stripe_metadata_has129",
      owner_pec: OWNER_PEC,
      official_sdi_pec_first: OFFICIAL_SDI_PEC.first_send_address,
      sandbox_api: false,
      production_live_submit: false,
      preferred_free_path: "owner_pec_manual",
      secondary_free_path: "ade_portale_spid"
    },
    implemented: {
      issuance_xml_fpr12: true,
      official_xsd_validation: sample.xsd_validation && sample.xsd_validation.ok === true,
      xsd_version: SCHEMA_VERSION,
      xsd_source: SCHEMA_SOURCE,
      xsd_files: schemaFilesPresent(),
      receive_inbound_auto: false,
      esito_registration_rc_ns_mc_ne_dt_at: true,
      conservazione_metadata_10y: true,
      conservazione_accredited_provider: false,
      lifecycle_finance: true,
      idempotency: idem.ok === true,
      continuous_numbering: seq.ok === true,
      // RLS owner-read for HAS-126 tables is defined in migration (Owner-only SELECT).
      rls_owner_read: true,
      rls_owner_read_planned_with_migration: true,
      db_schema_deferred: false,
      db_migration_in_repo: true,
      duplicate_prevention: dup.duplicate === true
    },
    db_schema: describeHas126DbSchemaStatus(),
    sample_xml: {
      ok: sample.ok === true,
      xsd_ok: sample.xsd_validation && sample.xsd_validation.ok === true,
      structural_ok: sample.validation && sample.validation.ok === true,
      never_for_sdi: true,
      parties_fictional: true,
      bollo_sample_ok: sampleBollo.ok === true
    },
    capabilities: buildHas126CapabilitySnapshot(g),
    conservazione: buildConservazionePolicy({}),
    esiti: describeSdiEsitoCatalog(),
    sdi_ops: {
      live_submit: ops.live_submit,
      preferred_path: ops.preferred_path && ops.preferred_path.id,
      cost_eur: ops.cost_eur
    },
    gates_honesty: {
      tax_invoicing_enabled: g.tax_invoicing_enabled === true,
      sdi_enabled: g.sdi_enabled === true,
      regime_fiscale_confirmed: g.regime_fiscale_confirmed === true,
      natura_policy_confirmed: g.natura_policy_confirmed === true,
      bollo_policy_confirmed: g.bollo_policy_confirmed === true,
      live_invoice_blocked_until_owner_preconditions: true
    },
    retention_years: CONSERVAZIONE_YEARS,
    validate_helpers: {
      validateFatturaPaXml: typeof validateFatturaPaXml === "function",
      validateFatturaPaXmlAgainstXsd:
        typeof validateFatturaPaXmlAgainstXsd === "function"
    }
  };
}

module.exports = {
  HAS126_VERSION,
  buildHas126Report
};
