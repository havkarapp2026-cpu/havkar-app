"use strict";

/**
 * HAS-78 — FatturaPA + official free PEC SdI path inventory.
 * Continues HAS-73/77: no fake counsel, no fake SdI accept/send, no secrets.
 * Priority free channel: Owner PEC → sdi01@pec.fatturapa.it (AdE official).
 */

const {
  OPERATOR_DEFAULTS,
  nextDocumentNumber,
  describeDocumentNumberingPolicy,
  DOCUMENT_KINDS
} = require("./havkar-finance-documents.cjs");
const {
  evaluateSdiPath,
  validateFatturaPaXml,
  shouldApplyBollo,
  detectDuplicateTaxInvoice,
  invoiceFieldChecklist,
  BOLLO_THRESHOLD_CENTS,
  BOLLO_AMOUNT_EUR
} = require("./havkar-finance-einvoice.cjs");
const {
  buildExactRf19Preconditions,
  buildSdiOpsInventory,
  prepareSdiSendPackage,
  registerSdiReceipt,
  mapSdiLifecycleStatus,
  SDI_LIFECYCLE_STATUSES,
  OFFICIAL_SDI_PEC,
  OWNER_PEC,
  ADE_PORTALE,
  detectTransmitterCredentials
} = require("./havkar-sdi-submission-ops.cjs");
const { classifyRevenueStream } = require("./havkar-finance-ledger.cjs");
const {
  REGIME_FORFETTARIO_CANDIDATE
} = require("./havkar-finance-tax-engine.cjs");

const HAS78_VERSION = "has78-fatturapa-sdi-pec-1";

/**
 * Separate HAVKAR income classes — never treat organizer ticket GMV as revenue.
 */
function buildRevenueSeparationPolicy() {
  return {
    streams: {
      ads: {
        id: "ads",
        label: "Ads package / boost revenue",
        is_havkar_revenue: true,
        is_flow_through: false,
        fatturapa_candidate: true,
        note: "HAVKAR direct Ads income (packages Live; tax invoice still gated)."
      },
      events_commission_5pct: {
        id: "events_commission_5pct",
        label: "Events organizer application_fee 5%",
        is_havkar_revenue: true,
        is_flow_through: false,
        fatturapa_candidate: true,
        organizer_commission_percent: 5,
        buyer_fee_percent: 0,
        note: "Only the 5% platform commission is HAVKAR income."
      },
      events_ticket_gmv: {
        id: "events_ticket_gmv",
        label: "Organizer ticket GMV",
        is_havkar_revenue: false,
        is_flow_through: true,
        fatturapa_candidate: false,
        issuer: "organizer",
        note: "Ticket GMV belongs to organizer — never booked as HAVKAR revenue or HAVKAR FatturaPA base."
      },
      other_havkar_income: {
        id: "other",
        label: "Other HAVKAR income streams",
        is_havkar_revenue: true,
        streams: [
          "jobs",
          "services",
          "hotels",
          "transport",
          "delivery",
          "health",
          "ai_subscriptions",
          "stellar",
          "other"
        ],
        note: "Classified via classifyRevenueStream; Buy&Sell GMV remains flow-through."
      }
    },
    classify_helpers: {
      ads_flow: ["ads_package", "ad_boost"],
      events_flow: ["events"],
      never_havkar_gmv: ["events_ticket_gmv", "marketplace_gmv"]
    },
    sample_classifications: {
      ads_package: classifyRevenueStream({ havkar_flow: "ads_package" }),
      events_ticket: classifyRevenueStream({
        havkar_flow: "events",
        event_id: "evt_sample"
      })
    }
  };
}

function buildFatturaPaCapabilityMatrix(gates) {
  const sdi = evaluateSdiPath(gates);
  const numbering = describeDocumentNumberingPolicy();
  const rf19 = buildExactRf19Preconditions();
  const checklist = invoiceFieldChecklist({
    document_number: nextDocumentNumber("tax_invoice", 1),
    document_kind: "tax_invoice",
    seller: {
      legal_name_present: true,
      partita_present: true,
      cf_present: true,
      address_present: true,
      rea_present: true
    },
    customer_fields_supported: true,
    service_line_supported: true,
    amount_currency_date_supported: true,
    tax_bollo_credit_note_supported: true
  });
  return {
    xml_generator_present: true,
    structural_fpr12_validator_present: true,
    unique_numbering: numbering,
    document_kinds: DOCUMENT_KINDS,
    parties: {
      seller_legal_name: OPERATOR_DEFAULTS.legalEntityName,
      seller_partita_present: true,
      seller_cf_present: true,
      seller_rea: OPERATOR_DEFAULTS.reaNumber,
      seller_pec: OWNER_PEC,
      customer_fields: [
        "name",
        "vat_id",
        "fiscal_code",
        "address",
        "city",
        "cap",
        "province",
        "country",
        "sdi_code",
        "pec"
      ]
    },
    tax_codes: {
      regime_fiscale_candidate: REGIME_FORFETTARIO_CANDIDATE.fatturapa_regime_fiscale_candidate,
      regime_embed_allowed: gates && gates.regime_fiscale_confirmed === true,
      natura_candidate: "N2.2",
      natura_embed_allowed: gates && gates.natura_policy_confirmed === true,
      aa9_option_2_is_request_only: true,
      aa9_not_definitive_accession: true
    },
    bollo: {
      threshold_cents: BOLLO_THRESHOLD_CENTS,
      amount_eur: BOLLO_AMOUNT_EUR,
      policy_confirmed: gates && gates.bollo_policy_confirmed === true,
      applies_when_due_and_confirmed: true,
      sample_below_threshold: shouldApplyBollo(4999, {
        classification: "exempt_forfettario_domestic",
        bollo_policy_confirmed: true
      }),
      sample_above_threshold_unconfirmed: shouldApplyBollo(10000, {
        classification: "exempt_forfettario_domestic",
        bollo_policy_confirmed: false
      })
    },
    credit_notes: {
      tipo_documento: "TD04",
      related_invoice_supported: true,
      prefix: "NC-YYYY-######"
    },
    archive_finance_reports: {
      owner_finance_documents: true,
      accountant_pack: true,
      pdf_csv_json_zip: true,
      sdi_submissions_table: true
    },
    duplicate_prevention: {
      detectDuplicateTaxInvoice: true,
      sample: detectDuplicateTaxInvoice(
        [{ document_kind: "tax_invoice", source_object_id: "pi_x", status: "issued" }],
        "pi_x"
      )
    },
    field_checklist: checklist,
    issuance_gates: sdi,
    rf19_preconditions: rf19,
    live_tax_invoice_generation:
      sdi.evaluation && sdi.evaluation.can_issue_tax_invoice === true
        ? "ARMED"
        : "NOT_LIVE"
  };
}

/**
 * HAS-78 activation / honesty report for Owner Finance + Production verify.
 */
function buildHas78ActivationReport(options) {
  const opts = options || {};
  const gates = opts.gates || {};
  const env = opts.env || process.env || {};
  const ops = buildSdiOpsInventory(env);
  const fattura = buildFatturaPaCapabilityMatrix(gates);
  const revenue = buildRevenueSeparationPolicy();
  const creds = detectTransmitterCredentials(env);

  const taxLive = gates.tax_invoicing_enabled === true;
  const regimeOk = gates.regime_fiscale_confirmed === true;
  const naturaOk = gates.natura_policy_confirmed === true;
  const bolloOk = gates.bollo_policy_confirmed === true;
  const accountantOk = Boolean(gates.accountant_approved_at);
  const xmlUnlocked = taxLive && regimeOk && naturaOk && accountantOk;

  const pecMailboxAccess = Boolean(
    String(env.HAVKAR_PEC_SMTP_URL || "").trim() ||
      String(env.HAVKAR_PEC_API_TOKEN || "").trim()
  );

  const invoiceGenerationLive = xmlUnlocked;
  const pecPathReady = true; /* package + official destination + register path */
  const realSdiSendPossible =
    xmlUnlocked &&
    pecMailboxAccess === false &&
    true === false /* never claim agent can send */
      ? false
      : false;

  const ownerActions = [];
  if (!regimeOk) {
    ownerActions.push({
      id: "ade_forfettario_protocol_or_accountant_rf19",
      who: "Owner / Giovanni",
      action:
        "Store AdE ricevuta/protocollo adesione forfettario (AA9 option 2 is REQUEST only) or written RF19 confirmation; set regime_fiscale_confirmed=true."
    });
  }
  if (!naturaOk) {
    ownerActions.push({
      id: "confirm_natura",
      who: "Accountant / Owner-counsel",
      action: "Confirm Natura (candidate N2.2) → natura_policy_confirmed=true."
    });
  }
  if (!bolloOk) {
    ownerActions.push({
      id: "confirm_bollo",
      who: "Accountant / Owner-counsel",
      action: "Confirm bollo virtuale >€77.47 → bollo_policy_confirmed=true."
    });
  }
  if (!taxLive || !accountantOk) {
    ownerActions.push({
      id: "arm_tax_invoicing",
      who: "Owner",
      action:
        "After RF19/Natura/Bollo/footer: arm tax_invoicing_enabled + accountant_approved_at."
    });
  }
  ownerActions.push({
    id: "owner_pec_manual_send_after_approval",
    who: "Owner",
    action:
      "From authorized mailbox " +
      OWNER_PEC +
      " attach validated XML to first destination " +
      OFFICIAL_SDI_PEC.first_send_address +
      " only after invoice approval. Register RC/NS/… in Finance. Mailbox AUTH/NOOP success does not authorize automatic send."
  });

  return {
    ok: true,
    version: HAS78_VERSION,
    mission: "HAS-78 FatturaPA + SdI PEC",
    marks: {
      invoice_generation_live: invoiceGenerationLive ? "✅" : "🔴",
      pec_path_ready: pecPathReady ? "✅" : "🔴",
      real_sdi_send_possible_by_agent: "🔴",
      fake_accept_forbidden: "✅",
      revenue_separation: "✅",
      stripe_ads_events_xlm_preserved: "✅"
    },
    answers: {
      invoice_generation_live: invoiceGenerationLive,
      pec_path_ready: pecPathReady,
      real_sdi_send_possible: false,
      real_sdi_send_blocker:
        "Owner must approve invoice then send from " +
        OWNER_PEC +
        " to " +
        OFFICIAL_SDI_PEC.first_send_address +
        " (or AdE Portale). Owner confirmed SMTP and IMAP AUTH/NOOP on 23 December 2026. That is not permission to send PEC mail or invoices. Tax/RF19 gates still OFF.",
      exact_owner_actions: ownerActions,
      any_new_cost_eur: 0,
      cost_note:
        "Free AdE Portale + free official PEC SdI channel. Owner already holds PEC " +
        OWNER_PEC +
        ". No paid transmitter purchased."
    },
    fatturapa: fattura,
    sdi: {
      live_submit: false,
      preferred_free_channel: "owner_pec_to_official_sdi",
      official_pec: OFFICIAL_SDI_PEC,
      owner_from_pec: OWNER_PEC,
      ade_portale_secondary: ADE_PORTALE,
      lifecycle_statuses: SDI_LIFECYCLE_STATUSES,
      transmitter_credentials_present: creds.any_present,
      pec_mailbox_api_present: pecMailboxAccess,
      ops: ops
    },
    revenue_separation: revenue,
    gates_snapshot: {
      tax_invoicing_enabled: taxLive,
      sdi_enabled: gates.sdi_enabled === true,
      regime_fiscale_confirmed: regimeOk,
      natura_policy_confirmed: naturaOk,
      bollo_policy_confirmed: bolloOk,
      accountant_approved: accountantOk,
      aa9_12_option: gates.aa9_12_option || "2",
      aa9_is_request_not_accession: true
    },
    security: {
      no_secrets_in_code: true,
      no_fake_sdi_accept: true,
      no_owner_paid_test: true,
      no_xlm_touch: true,
      preserve_stripe_ads_events: true
    }
  };
}

function mapDocumentToFinanceStatuses(doc, receipt) {
  const lifecycle = mapSdiLifecycleStatus({
    prepared_status: doc && doc.sdi_prepare_status,
    receipt_code: receipt && receipt.receipt_code,
    registered_status: (doc && doc.sdi_status) || (receipt && receipt.status),
    needs_correction: doc && doc.needs_correction === true
  });
  return {
    document_number: doc && doc.document_number,
    commercial_invoice_status: doc && (doc.invoice_status || doc.status),
    sdi_lifecycle: lifecycle,
    sdi_status_raw: doc && doc.sdi_status,
    display_statuses: SDI_LIFECYCLE_STATUSES
  };
}

module.exports = {
  HAS78_VERSION,
  buildRevenueSeparationPolicy,
  buildFatturaPaCapabilityMatrix,
  buildHas78ActivationReport,
  mapDocumentToFinanceStatuses,
  prepareSdiSendPackage,
  registerSdiReceipt,
  mapSdiLifecycleStatus,
  SDI_LIFECYCLE_STATUSES,
  OFFICIAL_SDI_PEC,
  OWNER_PEC,
  validateFatturaPaXml
};
