"use strict";

/**
 * HAS-62 tax classification engine for Owner Finance Center.
 * Uses only documented official rules already recorded for forfettario Ads.
 * Never invents VAT amounts, Partita IVA, Natura, or SdI acceptance.
 * Unclear cases → BLOCKED_FOR_TAX_REVIEW.
 */

const {
  OFFICIAL_SOURCES,
  validateEuVatId,
  isEuMember,
  normalizeCountry,
  normalizeCustomerType,
  forfettarioPolicy
} = require("./havkar-ads-tax-sellability.cjs");

/** Regime code used only when accountant confirms RF19 equivalence — currently claimed as candidate.
 * HAS-91: AA9/12 option 2 is Owner-declared (request forfettario) — still NOT regime_fiscale_confirmed. */
const REGIME_FORFETTARIO_CANDIDATE = Object.freeze({
  internal_codice: "2",
  aa9_12_option: "2",
  aa9_12_regime_requested: "regime_forfettario",
  aa9_12_declared_by: "owner",
  aa9_12_source: "AA9/12",
  aa9_12_status: "owner_declared_not_accountant_confirmed",
  fatturapa_regime_fiscale_candidate: "RF19",
  status: "candidate_not_accountant_confirmed",
  note:
    "HAS-91/73: Owner declared AA9/12 option 2 (Regime Forfettario request dated 2026-10-21). Esito 2026-11-03 matches Camera registration, not AdE forfettario protocollo. RF19 embed requires AdE adesione protocol/ricevuta or written accountant confirmation — do not invent."
});

/**
 * Classify a transaction for Italian forfettario seller context.
 * €10k TTE threshold is only flagged when legally relevant (EU B2C digital).
 */
function classifyTransactionTax(input) {
  const country = normalizeCountry(input && input.customer_country);
  const customerType = normalizeCustomerType(input && input.customer_type);
  const stream = String((input && input.revenue_stream) || "other");
  const policy = forfettarioPolicy();
  const refs = OFFICIAL_SOURCES.map(function (s) {
    return { id: s.id, title: s.title || s.id, url: s.url || null };
  });

  const base = {
    revenue_stream: stream,
    customer_country: country || null,
    customer_type: customerType || null,
    regime_fiscale: null,
    natura_code: null,
    ten_k_threshold_applicable: false,
    ten_k_threshold_reason: "",
    official_rule_refs: refs,
    regime_candidate: REGIME_FORFETTARIO_CANDIDATE,
    stripe_tax_must_stay_off: policy.automatic_tax_must_stay_false === true
  };

  if (!country || !customerType) {
    return Object.assign({}, base, {
      classification: "BLOCKED_FOR_TAX_REVIEW",
      blocked_reason:
        "customer_country or customer_type missing — refuse fake tax classification",
      ok: false
    });
  }

  // Domestic IT forfettario — no IVA charged; Natura candidate only when issuing e-invoice.
  if (country === "IT") {
    return Object.assign({}, base, {
      ok: true,
      classification: "exempt_forfettario_domestic",
      regime_fiscale: null,
      natura_code: null,
      natura_candidates: ["N2.2"],
      natura_status: "candidate_for_accountant",
      note:
        "Domestic IT forfettario: no IVA charged. Natura (e.g. N2.2) only if/when tax invoice issued under gates — not invented on receipts."
    });
  }

  // EU B2B with format-valid VAT → reverse-charge candidate (not auto Natura).
  if (isEuMember(country) && customerType === "b2b") {
    const vat = validateEuVatId(input && input.vat_id, country);
    if (!vat.ok || !vat.validated) {
      return Object.assign({}, base, {
        ok: false,
        classification: "BLOCKED_FOR_TAX_REVIEW",
        blocked_reason: "EU B2B requires format-valid VAT ID before classification",
        vat_format: vat
      });
    }
    return Object.assign({}, base, {
      ok: true,
      classification: "reverse_charge_candidate",
      natura_code: null,
      natura_candidates: ["N2.1", "N2.2"],
      natura_status: "candidate_for_accountant",
      vat_format: {
        validation_mode: "format_only_not_vies",
        vies_live_checked: false,
        normalized: vat.normalized || vat.vat_id || null
      },
      note:
        "EU B2B reverse-charge candidate. Natura not auto-assigned. Live VIES is separate and must not be claimed from format-only."
    });
  }

  // EU B2C digital (Ads etc.) — €10k TTE only when legally applicable (HAS-73).
  if (isEuMember(country) && customerType === "b2c") {
    const digitalStreams = {
      ads: true,
      ai_subscriptions: true,
      events: false
    };
    if (digitalStreams[stream]) {
      const has73 = require("./havkar-has73-international-sales.cjs");
      const threshold = has73.evaluateOssThreshold(
        input && input.turnover_snapshot
      );
      if (threshold.under_threshold && !policy.oss_enrolled) {
        return Object.assign({}, base, {
          ok: true,
          classification: "eu_b2c_origin_under_10k_forfettario",
          ten_k_threshold_applicable: true,
          ten_k_threshold_reason:
            "Under art. 59c / AdE OSS FAQ: current+prior TTE ≤ €10k and OSS not elected → origin (IT) place of supply; forfettario no IVA; no destination rate invented.",
          natura_candidates: ["N2.2"],
          natura_status: "candidate_for_accountant",
          oss_threshold: threshold,
          note:
            "HAS-73: EU B2C electronic Ads classifiable under origin threshold — tax invoice still gated by RF19/Natura confirm + tax_invoicing arm."
        });
      }
      return Object.assign({}, base, {
        ok: false,
        classification: "oss_required_blocked",
        ten_k_threshold_applicable: true,
        ten_k_threshold_reason:
          "EU B2C digital TTE over threshold or OSS path required — destination VAT (AdE Circolare 22/E + OSS FAQ + Directive arts 58/59c).",
        blocked_reason:
          "EU B2C digital sales blocked until OSS enrollment + destination VAT collection are proven (threshold exceeded or origin arm off)",
        oss_threshold: threshold,
        note: "No fake tax line invented."
      });
    }
    return Object.assign({}, base, {
      ok: false,
      classification: "BLOCKED_FOR_TAX_REVIEW",
      ten_k_threshold_applicable: false,
      ten_k_threshold_reason:
        "€10k TTE threshold is for digital B2C services — not auto-applied to non-digital streams",
      blocked_reason: "EU B2C non-digital tax treatment unclear for this stream"
    });
  }

  // Non-EU — per country (HAS-73)
  {
    const has73 = require("./havkar-has73-international-sales.cjs");
    const nonEu = has73.evaluateNonEuCountry(country, customerType);
    if (nonEu.supportable === true) {
      return Object.assign({}, base, {
        ok: true,
        classification: "non_eu_supportable_out_of_scope_it_iva",
        ten_k_threshold_applicable: false,
        ten_k_threshold_reason:
          "€10k TTE threshold not applicable outside EU digital B2C rules",
        non_eu: nonEu,
        natura_candidates: ["N2.1", "N2.2"],
        natura_status: "candidate_for_accountant",
        note:
          "Non-EU supportable country — IT IVA out of scope candidate; destination regs documented per matrix; tax invoice still gated."
      });
    }
    return Object.assign({}, base, {
      ok: false,
      classification: "non_eu_blocked",
      ten_k_threshold_applicable: false,
      ten_k_threshold_reason:
        "€10k TTE threshold not applicable outside EU digital B2C rules",
      blocked_reason:
        (nonEu && nonEu.block_reason) ||
        "Non-EU destination tax treatment unclear — no fake tax",
      non_eu: nonEu
    });
  }
}

/**
 * B2C/B2B × IT/EU/extra-EU market split without arming OSS or live VIES (HAS-71).
 */
function classifyCustomerMarket(input) {
  const country = normalizeCountry(input && input.customer_country);
  const customerType = normalizeCustomerType(input && input.customer_type);
  if (!country || !customerType) {
    return {
      market: "UNKNOWN",
      oss_armed: false,
      vies_live_armed: false,
      note: "customer_country or customer_type missing"
    };
  }
  if (country === "IT" && customerType === "b2c") {
    return {
      market: "IT_B2C",
      oss_armed: false,
      vies_live_armed: false,
      note: "Domestic B2C — OSS not applicable; forfettario domestic path candidate only."
    };
  }
  if (country === "IT" && customerType === "b2b") {
    return {
      market: "IT_B2B",
      oss_armed: false,
      vies_live_armed: false,
      note: "Domestic B2B — Codice Destinatario/PEC customer collection still required for SdI."
    };
  }
  if (isEuMember(country) && customerType === "b2b") {
    return {
      market: "EU_B2B",
      oss_armed: false,
      vies_live_armed: false,
      note: "EU B2B — format VAT only unless vies_live explicitly armed later; reverse-charge candidate."
    };
  }
  if (isEuMember(country) && customerType === "b2c") {
    const has73 = require("./havkar-has73-international-sales.cjs");
    const th = has73.evaluateOssThreshold();
    return {
      market: "EU_B2C",
      oss_armed: false,
      vies_live_armed: false,
      origin_threshold_under: th.under_threshold === true,
      note: th.under_threshold
        ? "EU B2C digital: origin IT treatment available under €10k art. 59c when OSS not elected (HAS-73)."
        : "EU B2C digital blocked until OSS + destination VAT when over threshold."
    };
  }
  {
    const has73 = require("./havkar-has73-international-sales.cjs");
    const nonEu = has73.evaluateNonEuCountry(country, customerType);
    return {
      market: "EXTRA_EU",
      oss_armed: false,
      vies_live_armed: false,
      supportable: nonEu.supportable === true,
      note: nonEu.supportable
        ? "Extra-EU supportable per HAS-73 country matrix (" + country + ")."
        : "Extra-EU destination tax/payment unclear — limited markets only; no global claim."
    };
  }
}

function featureTaxHonestyFlags() {
  return {
    invents_vat_lines: false,
    invents_partita_iva: false,
    invents_natura: false,
    invents_regime_fiscale_as_confirmed: false,
    equates_forfettario_with_stripe_tax: false,
    ten_k_only_when_legally_applicable: true,
    blocked_for_tax_review_supported: true,
    oss_auto_armed: false,
    vies_live_auto_armed: false
  };
}

module.exports = {
  REGIME_FORFETTARIO_CANDIDATE,
  classifyTransactionTax,
  classifyCustomerMarket,
  featureTaxHonestyFlags,
  OFFICIAL_SOURCES
};
