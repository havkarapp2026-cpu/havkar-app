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

const giovanniPolicy = require("./havkar-giovanni-forfettario-policy.cjs");

/** Regime code used only when accountant confirms RF19 equivalence — currently claimed as candidate.
 * HAS-91: AA9/12 option 2 is Owner-declared (request forfettario) — still NOT regime_fiscale_confirmed.
 * HAS-164: Giovanni written reply 2026-12-12 confirms RF19 / Forfettario as policy source —
 * still does NOT auto-arm tax_invoicing_enabled (Owner gate required). */
const REGIME_FORFETTARIO_CANDIDATE = Object.freeze({
  internal_codice: "2",
  aa9_12_option: "2",
  aa9_12_regime_requested: "regime_forfettario",
  aa9_12_declared_by: "owner",
  aa9_12_source: "AA9/12",
  aa9_12_status: "owner_declared_not_accountant_confirmed",
  fatturapa_regime_fiscale_candidate: "RF19",
  status: "candidate_not_accountant_confirmed",
  giovanni_reply_id: giovanniPolicy.GIOVANNI_REPLY_ID,
  giovanni_reply_date: giovanniPolicy.GIOVANNI_REPLY_DATE,
  giovanni_confirms_rf19: true,
  note:
    "HAS-164: Giovanni Fazio written reply 2026-12-12 confirms Regime Forfettario / RF19. Gates tax_invoicing_enabled / regime_fiscale_confirmed stay OFF until Owner arms after checklist. Do not invent AdE protocollo."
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

  // Domestic IT forfettario — no IVA charged; Giovanni 2026-12-12 → N2.2 for services/commissions.
  if (country === "IT") {
    const nat = giovanniPolicy.resolveNaturaCode({
      customer_country: country,
      customer_type: customerType,
      line_kind: (input && input.line_kind) || "havkar_service",
      art15_conditions_met: input && input.art15_conditions_met,
      ticket_issued_in_customer_name:
        input && input.ticket_issued_in_customer_name,
      proof_document_id: input && input.proof_document_id
    });
    return Object.assign({}, base, {
      ok: nat.ok !== false,
      classification: "exempt_forfettario_domestic",
      regime_fiscale: null,
      natura_code: null,
      natura_policy_code: nat.natura_code || null,
      natura_candidates: [nat.natura_code || "N2.2"],
      natura_status: "giovanni_2026_12_12_policy_not_gate_armed",
      note:
        "Domestic IT forfettario: no IVA. Giovanni 2026-12-12 maps services/commissions to N2.2 (N1 only with Art.15 evidence). Embed still requires Owner gates."
    });
  }

  // EU B2B: valid VIES → N2.1; without valid VIES → N2.2 like regular (Giovanni follow-up).
  if (isEuMember(country) && customerType === "b2b") {
    const vat = validateEuVatId(input && input.vat_id, country);
    const nat = giovanniPolicy.resolveNaturaCode({
      customer_country: country,
      customer_type: customerType,
      vat_id: input && input.vat_id,
      vies_valid: input && input.vies_valid,
      vies_live_valid: input && input.vies_live_valid,
      vies_status: input && input.vies_status,
      line_kind: (input && input.line_kind) || "havkar_service"
    });
    const viesOk = giovanniPolicy.hasValidVies(input || {});
    return Object.assign({}, base, {
      ok: nat.ok !== false,
      classification: viesOk
        ? "reverse_charge_candidate"
        : "eu_b2b_without_vies_treated_as_regular",
      natura_code: null,
      natura_policy_code: nat.natura_code || "N2.2",
      natura_candidates: [nat.natura_code || "N2.2"],
      natura_status: "giovanni_followup_2026_12_14_policy_not_gate_armed",
      intrastat_eligible: nat.intrastat_eligible === true,
      vat_format: {
        validation_mode: vat.ok ? "format_ok" : "format_invalid_or_missing",
        vies_live_checked: (input && input.vies_live_valid) === true,
        vies_valid: viesOk,
        normalized: (vat && (vat.normalized || vat.vat_id)) || null
      },
      note: nat.reason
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
          natura_policy_code: "N2.2",
          natura_status: "giovanni_2026_12_12_policy_not_gate_armed",
          oss_threshold: threshold,
          note:
            "HAS-73 + Giovanni 2026-12-12: EU private individuals → N2.2. Tax invoice still gated by Owner arm."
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
        natura_candidates: ["N2.2"],
        natura_policy_code: "N2.2",
        natura_status: "giovanni_2026_12_12_policy_not_gate_armed",
        note:
          "Giovanni 2026-12-12: non-EU customers → N2.2 for HAVKAR services/commissions. Tax invoice still gated."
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
  OFFICIAL_SOURCES,
  giovanniPolicy
};
