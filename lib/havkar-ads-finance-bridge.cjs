"use strict";

/**
 * HAS-72 — Ads paid webhook → HAVKAR ledger + payment_receipt + FatturaPA attempt.
 *
 * Honesty rules:
 * - Always post ledger + payment_receipt after successful Ads publish (when store available).
 * - Attempt FatturaPA XML only via existing gated builder (RF19/Natura/tax gates).
 * - NEVER mark SdI accepted / transmitted without real AdE acceptance.
 * - NEVER invent RF19/N2.2 as definitive when regime/natura_confirmed are false.
 * - Prefer free AdE Portale path: archive pending blockers for manual Owner/Giovanni upload.
 */

const {
  buildEntryFromStripeEvent
} = require("./havkar-finance-ledger.cjs");
const {
  buildReceiptFromPayment,
  nextDocumentNumber,
  evaluateIssuanceGates,
  OPERATOR_DEFAULTS
} = require("./havkar-finance-documents.cjs");
const {
  buildFatturaPaXmlDraft,
  validateFatturaPaXml,
  detectDuplicateTaxInvoice
} = require("./havkar-finance-einvoice.cjs");
const {
  ADE_PORTALE,
  prepareSdiSendPackage
} = require("./havkar-sdi-submission-ops.cjs");

const ADE_PORTALE_PATH = ADE_PORTALE;

function fatturaPaBlockersFromGates(gates, draftResult) {
  const g = gates || {};
  const blockers = [];
  if (g.tax_invoicing_enabled !== true) blockers.push("tax_invoicing_enabled_false");
  if (!g.accountant_approved_at) blockers.push("accountant_approved_absent");
  if (g.regime_fiscale_confirmed !== true) {
    blockers.push("regime_fiscale_unconfirmed_rf19_not_embedded");
  }
  if (g.natura_policy_confirmed !== true) {
    blockers.push("natura_policy_unconfirmed");
  }
  if (g.bollo_policy_confirmed !== true) {
    blockers.push("bollo_policy_unconfirmed");
  }
  if (g.sdi_enabled !== true) blockers.push("sdi_enabled_false");
  if (draftResult && draftResult.error) blockers.push(String(draftResult.error));
  return Array.from(new Set(blockers));
}

/**
 * Post Ads package finance side-effects after publish (or refund accounting).
 * Safe to call even when FatturaPA gates are OFF — archives honest pending state.
 */
async function postAdsPackageFinanceBridge({
  store,
  event,
  session,
  adsOutcome,
  financeGates,
  operator
}) {
  const outcome = {
    ok: true,
    bridge: "ads_to_finance_has72",
    ledger: null,
    payment_receipt: null,
    fatturapa: null,
    sdi: {
      live_submit: false,
      accepted: false,
      fake_acceptance_forbidden: true,
      ade_portale: ADE_PORTALE_PATH
    }
  };

  if (!store || typeof store.postFinanceJournal !== "function") {
    outcome.ok = false;
    outcome.error = "store_missing_postFinanceJournal";
    return outcome;
  }

  if (!event || !adsOutcome || adsOutcome.ok !== true) {
    outcome.ok = false;
    outcome.error = "ads_outcome_not_ok";
    return outcome;
  }

  /* Skip duplicate publish accounting — still allow refund path via event type. */
  if (adsOutcome.duplicate === true && String(event.type || "").indexOf("refund") < 0) {
    outcome.skipped = true;
    outcome.reason = "duplicate_ads_publish";
    return outcome;
  }

  const built = buildEntryFromStripeEvent(event);
  if (!built || built.skipped || !built.ok) {
    outcome.ledger = {
      skipped: true,
      reason: (built && built.reason) || "no_entry"
    };
  } else {
    const posted = await store.postFinanceJournal(built);
    outcome.ledger = {
      ok: Boolean(posted && (posted.ok !== false)),
      posted: Boolean(posted && posted.posted),
      entry_id: posted && posted.entry_id,
      amount_cents: posted && posted.amount_cents,
      skipped: Boolean(posted && posted.skipped),
      error: posted && posted.error
    };

    if (
      posted &&
      posted.posted &&
      typeof store.insertFinanceDocument === "function" &&
      !String(event.type || "").startsWith("charge.refund")
    ) {
      const amount =
        Number(posted.amount_cents) ||
        (built.lines || []).reduce(
          (sum, line) => sum + Number(line.debit_cents || 0),
          0
        );
      const seq =
        typeof store.nextFinanceDocumentSequence === "function"
          ? await store.nextFinanceDocumentSequence("payment_receipt")
          : Date.now() % 1000000;
      const details = (session && session.customer_details) || {};
      const meta = (session && session.metadata) || {};
      const receipt = buildReceiptFromPayment({
        document_number: nextDocumentNumber("payment_receipt", seq),
        amount_cents: amount,
        currency: (built.entry && built.entry.currency) || "EUR",
        source_object_id: built.entry && built.entry.source_object_id,
        payment_reference: built.entry && built.entry.source_object_id,
        journal_entry_id: posted.entry_id,
        description:
          "HAVKAR Ads package — " +
          String(meta.package_id || meta.sku || "package"),
        customer_email: details.email || null,
        customer_user_id: meta.user_id || null,
        gates: financeGates || null,
        operator: operator || OPERATOR_DEFAULTS,
        line_items: [
          {
            description:
              "Ads " +
              String(meta.package_id || "package") +
              " (" +
              String(meta.duration_days || "") +
              "d)",
            amount_cents: amount
          }
        ],
        metadata: {
          stripe_event_id: event.id,
          havkar_flow: "ads_package",
          ad_id: adsOutcome.ad_id || meta.ad_id || null,
          ads_payment_intent_id: meta.ads_payment_intent_id || null,
          stripe_invoice_id:
            typeof session.invoice === "string"
              ? session.invoice
              : session.invoice && session.invoice.id
                ? session.invoice.id
                : null,
          not_a_tax_invoice: true,
          italian_sdi_claimed: false
        }
      });
      if (receipt.ok) {
        const inserted = await store.insertFinanceDocument(receipt.document);
        outcome.payment_receipt = {
          ok: true,
          document_number: receipt.document.document_number,
          inserted: inserted,
          not_a_tax_invoice: true
        };
      } else {
        outcome.payment_receipt = { ok: false, error: "receipt_build_failed" };
      }
    }
  }

  /* FatturaPA attempt — honest gated draft; never fake SdI accept. */
  const issuance = evaluateIssuanceGates(financeGates, operator || OPERATOR_DEFAULTS);
  const meta = (session && session.metadata) || {};
  const details = (session && session.customer_details) || {};
  const amountCents = Number(
    (session && session.amount_total) ||
      (outcome.ledger && outcome.ledger.amount_cents) ||
      0
  );
  if (typeof store.listFinanceDocumentsBySource === "function") {
    const existing = await store.listFinanceDocumentsBySource(session && session.id);
    const dup = detectDuplicateTaxInvoice(existing, session && session.id);
    if (dup.duplicate) {
      outcome.fatturapa = {
        ok: false,
        blocked: true,
        duplicate_prevented: true,
        existing_document_number: dup.existing_document_number,
        sdi_accepted: false,
        note: "Duplicate tax_invoice for same Checkout session refused."
      };
      return outcome;
    }
  }
  const fixtureDoc = {
    document_number: nextDocumentNumber(
      "tax_invoice",
      typeof store.nextFinanceDocumentSequence === "function"
        ? await store.nextFinanceDocumentSequence("tax_invoice")
        : Date.now() % 1000000
    ),
    document_kind: "tax_invoice",
    amount_cents: amountCents,
    currency: String((session && session.currency) || "eur").toUpperCase(),
    issue_date: new Date().toISOString().slice(0, 10),
    customer_email: details.email || null,
    customer_user_id: meta.user_id || null,
    source_object_id: session && session.id,
    payment_reference: session && session.id,
    line_items: [
      {
        description:
          "HAVKAR Ads " + String(meta.package_id || "package") + " digital advertising",
        amount_cents: amountCents
      }
    ],
    metadata: {
      customer_country: meta.customer_country || (details.address && details.address.country),
      customer_type: meta.customer_type || null,
      vat_id: meta.vat_id || null,
      company_name: meta.company_name || null,
      havkar_flow: "ads_package",
      ad_id: adsOutcome.ad_id || null,
      not_a_commercial_receipt: true,
      commercial_receipt_separate: true
    }
  };

  const classification = {
    customer_country: fixtureDoc.metadata.customer_country,
    customer_type: fixtureDoc.metadata.customer_type,
    vat_id: fixtureDoc.metadata.vat_id,
    /* Do NOT force RF19/N2.2 — builder embeds only when gates confirmed. */
    regime_fiscale_code: null,
    natura_code: null
  };

  const draft = buildFatturaPaXmlDraft(
    fixtureDoc,
    financeGates || {},
    classification
  );
  const blockers = fatturaPaBlockersFromGates(financeGates, draft);

  if (draft && draft.ok === true && draft.xml) {
    const validation = validateFatturaPaXml(draft.xml, {
      require_natura_when_zero_iva: true
    });
    const taxDoc = Object.assign({}, fixtureDoc, {
      status: "draft_xml_archived",
      xml_body: draft.xml,
      sdi_status: "not_submitted",
      sdi_ready: false,
      sdi_submitted: false,
      internal_pdf_not_sdi: true,
      regime_fiscale: draft.regime_fiscale || null,
      natura_code: draft.natura_code || null,
      metadata: Object.assign({}, fixtureDoc.metadata, {
        fatturapa_validation: validation,
        sdi_accepted: false,
        ade_portale: ADE_PORTALE_PATH,
        italian_sdi_claimed: false
      })
    });
    if (typeof store.insertFinanceDocument === "function") {
      await store.insertFinanceDocument(taxDoc);
    }
    const prepared = prepareSdiSendPackage(taxDoc, validation, {
      env: process.env,
      tax_invoicing_enabled: financeGates && financeGates.tax_invoicing_enabled,
      regime_fiscale_confirmed: financeGates && financeGates.regime_fiscale_confirmed,
      natura_policy_confirmed: financeGates && financeGates.natura_policy_confirmed,
      xml: draft.xml
    });
    outcome.fatturapa = {
      ok: true,
      issued: false,
      archived_draft: true,
      sdi_accepted: false,
      validation_ok: validation && validation.ok === true,
      document_number: taxDoc.document_number,
      sdi_prepare: prepared,
      note:
        "XML draft archived — NOT SdI accepted. Owner Finance download → AdE Portale upload after SPID; PEC ops inbox for esiti only."
    };
  } else {
    /* Archive honest pending tax-invoice placeholder (no fake XML / no SdI accept). */
    const pendingDoc = Object.assign({}, fixtureDoc, {
      status: "blocked_pending_legal_preconditions",
      xml_body: null,
      sdi_status: "blocked",
      sdi_ready: false,
      sdi_submitted: false,
      internal_pdf_not_sdi: true,
      metadata: Object.assign({}, fixtureDoc.metadata, {
        fatturapa_blocked: true,
        blockers: blockers,
        draft_error: draft && draft.error,
        missing_precondition: draft && draft.missing_precondition,
        issuance: issuance,
        sdi_accepted: false,
        ade_portale: ADE_PORTALE_PATH,
        italian_sdi_claimed: false,
        note:
          "HAS-73: Ads→finance bridge present. Tax invoice XML waits exact legal preconditions (AdE forfettario protocollo / Natura / Bollo / footer / tax_invoicing arm). Stripe receipt remains technical — not FatturaPA."
      })
    });
    if (typeof store.insertFinanceDocument === "function") {
      await store.insertFinanceDocument(pendingDoc);
    }
    outcome.fatturapa = {
      ok: false,
      blocked: true,
      issued: false,
      archived_draft: false,
      pending_archive: true,
      sdi_accepted: false,
      blockers: blockers,
      draft_error: draft && draft.error,
      missing_precondition: draft && draft.missing_precondition,
      note:
        "FatturaPA XML not generated — exact gate blockers named. Free AdE path after unlock. PEC mailbox AUTH/NOOP was owner-confirmed on 23 December 2026; that success is not permission to send."
    };
  }

  return outcome;
}

module.exports = {
  postAdsPackageFinanceBridge,
  fatturaPaBlockersFromGates,
  ADE_PORTALE_PATH
};
