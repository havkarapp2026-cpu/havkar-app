"use strict";

/**
 * HAS-164 / HAS-196 — FX recording for tax/ledger.
 * Accountant method: official ECB or Bank of Italy rate on payment date;
 * holidays → last official rate of previous working day; XML in EUR;
 * preserve original amount, currency, rate, rate date for audit.
 * Never invents rates. Display currencies ≠ payment capability.
 * Method confirmed; live tax issuance still gated OFF.
 */

const ALLOWED_RATE_SOURCES = Object.freeze([
  "processor_settlement",
  "ecb_reference",
  "bank_of_italy",
  "owner_manual_documented",
  "same_currency_eur"
]);

function utcDateOnly(isoOrDate) {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Build immutable FX fields for a journal/tax row.
 * EUR payments: rate=1, source=same_currency_eur.
 * Non-EUR: requires explicit rate + approved source; otherwise blocked (no fake rate).
 */
function buildFxRecording(input) {
  const i = input || {};
  const currency = String(i.currency || i.transaction_currency || "")
    .trim()
    .toUpperCase();
  const originalCents = Math.round(Number(i.original_amount_cents));
  const conversionDate = utcDateOnly(i.conversion_date || i.settlement_at || i.occurred_at);

  if (!currency || !Number.isFinite(originalCents)) {
    return {
      ok: false,
      blocked_reason: "currency_or_original_amount_missing",
      note: "Refuse fake FX recording"
    };
  }

  if (currency === "EUR") {
    return {
      ok: true,
      original_amount_cents: originalCents,
      transaction_currency: "EUR",
      exchange_rate: 1,
      rate_source: "same_currency_eur",
      rate_date: conversionDate,
      conversion_date: conversionDate,
      eur_equivalent_cents: originalCents,
      fx_rate: 1,
      fx_rate_source: "same_currency_eur",
      fx_rate_at: conversionDate ? conversionDate + "T00:00:00.000Z" : null,
      proposed_method_id: "ecb_or_bank_of_italy_rate_on_payment_date",
      xml_currency: "EUR",
      accountant_approved: true,
      holiday_rule: "use_last_official_rate_of_previous_working_day"
    };
  }

  const rate = Number(i.exchange_rate != null ? i.exchange_rate : i.fx_rate);
  const source = String(i.rate_source || i.fx_rate_source || "").trim();
  if (!Number.isFinite(rate) || rate <= 0) {
    return {
      ok: false,
      blocked_reason: "exchange_rate_required_for_non_eur",
      transaction_currency: currency,
      original_amount_cents: originalCents,
      note: "Do not invent FX rates — supply processor settlement or ECB reference"
    };
  }
  if (ALLOWED_RATE_SOURCES.indexOf(source) < 0) {
    return {
      ok: false,
      blocked_reason: "rate_source_not_allowed",
      allowed: ALLOWED_RATE_SOURCES.slice(),
      got: source || null
    };
  }
  if (!conversionDate) {
    return {
      ok: false,
      blocked_reason: "conversion_date_required"
    };
  }

  const eurCents =
    i.eur_equivalent_cents != null
      ? Math.round(Number(i.eur_equivalent_cents))
      : Math.round(originalCents * rate);

  if (!Number.isFinite(eurCents)) {
    return { ok: false, blocked_reason: "eur_equivalent_invalid" };
  }

  return {
    ok: true,
    original_amount_cents: originalCents,
    transaction_currency: currency,
    exchange_rate: rate,
    rate_source: source,
    rate_date: conversionDate,
    conversion_date: conversionDate,
    eur_equivalent_cents: eurCents,
    fx_rate: rate,
    fx_rate_source: source,
    fx_rate_at: conversionDate + "T00:00:00.000Z",
    proposed_method_id: "ecb_or_bank_of_italy_rate_on_payment_date",
    xml_currency: "EUR",
    accountant_approved: true,
    holiday_rule: "use_last_official_rate_of_previous_working_day",
    audit_fields: [
      "original_amount_cents",
      "transaction_currency",
      "exchange_rate",
      "rate_date",
      "rate_source",
      "eur_equivalent_cents"
    ],
    note:
      "FX method confirmed by Giovanni (ECB / Bank of Italy on payment date). Live tax issuance still gated OFF."
  };
}

function assertDisplayCurrencyNotPayment(input) {
  const displayOnly = input && input.display_only === true;
  const paymentEnabled = input && input.payment_enabled === true;
  if (displayOnly && paymentEnabled) {
    return {
      ok: false,
      blocked_reason: "display_currency_cannot_be_payment_enabled"
    };
  }
  return {
    ok: true,
    display_only: Boolean(displayOnly),
    payment_enabled: Boolean(paymentEnabled),
    note: "133 display currencies + XLM must not be confused with real payment capability"
  };
}

module.exports = {
  ALLOWED_RATE_SOURCES,
  buildFxRecording,
  assertDisplayCurrencyNotPayment,
  utcDateOnly
};
