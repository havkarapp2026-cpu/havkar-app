"use strict";

/**
 * Italian PDF/XML invoice scaffolding for flight tickets.
 * Follows Forfettario + approved accountant policy surfaces.
 * Unreviewed tax items stay unconfirmed. This module never issues a legal invoice,
 * never submits to SdI, and never marks tax as confirmed.
 */

const policy = require("./havkar-giovanni-forfettario-policy.cjs");
const REGIME = policy.REGIME || {
  name: "Regime Forfettario",
  fatturapa_code: "RF19"
};
const BOLLO = policy.BOLLO || {
  rule: "apply_when_subject_amounts_exceed_77_47_eur",
  default_payer_mode: "unset"
};

function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(2);
}

function buildTicketInvoiceScaffold(input = {}) {
  const amount = money(input.total_amount);
  const currency = String(input.total_currency || "").toUpperCase();
  const pnr = String(input.booking_reference || "").trim() || null;
  const orderId = String(input.order_id || "").trim() || null;

  const unreviewed = [
    "natura_iva_biglietto_aereo",
    "intermediazione_vs_rivendita",
    "bollo_payer_mode",
    "split_commissione_fornitore",
    "aliquota_o_esenzione_passeggero"
  ];

  const pdfDraft = {
    format: "pdf_scaffold",
    language: "it",
    title: "Bozza fattura biglietto aereo — non emessa",
    regime: REGIME.name,
    fatturapa_code: REGIME.fatturapa_code,
    order_id: orderId,
    booking_reference: pnr,
    amount,
    currency: currency || null,
    bollo_rule: BOLLO.rule,
    bollo_payer_mode: BOLLO.default_payer_mode,
    tax_review_status: "unreviewed",
    legally_issued: false,
    sdi_submitted: false,
    note:
      "Scaffold only. Unreviewed tax items are not confirmed. Official numbering and SdI stay off until accountant review."
  };

  const xmlDraft = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<!-- HAVKAR flight ticket invoice scaffold. NOT a legally issued FatturaPA. Tax items unreviewed. -->",
    "<HavkarTicketInvoiceScaffold>",
    "  <TaxReviewStatus>unreviewed</TaxReviewStatus>",
    "  <LegallyIssued>false</LegallyIssued>",
    "  <SdiSubmitted>false</SdiSubmitted>",
    `  <Regime>${REGIME.fatturapa_code}</Regime>`,
    `  <OrderId>${orderId || ""}</OrderId>`,
    `  <BookingReference>${pnr || ""}</BookingReference>`,
    `  <Amount>${amount || ""}</Amount>`,
    `  <Currency>${currency || ""}</Currency>`,
    "  <UnreviewedItems>",
    ...unreviewed.map((item) => `    <Item>${item}</Item>`),
    "  </UnreviewedItems>",
    "</HavkarTicketInvoiceScaffold>"
  ].join("\n");

  return {
    ok: true,
    tax_review_status: "unreviewed",
    tax_confirmed: false,
    legally_issued: false,
    sdi_submitted: false,
    pdf_draft: pdfDraft,
    xml_draft: xmlDraft,
    unreviewed_tax_items: unreviewed
  };
}

module.exports = {
  buildTicketInvoiceScaffold
};
