"use strict";

/**
 * HAS-73 — International sales activation helpers.
 * EU B2C electronic Ads: apply €10k Union threshold only to qualifying TTE.
 * Non-EU: per-country tax+payment+regs — never treat all countries as identical.
 */

const {
  EU_MEMBER_ISO2,
  isEuMember,
  normalizeCountry,
  normalizeCustomerType,
  forfettarioPolicy,
  OFFICIAL_SOURCES
} = require("./havkar-ads-tax-sellability.cjs");
const {
  buildSdiOpsInventory,
  buildExactRf19Preconditions,
  ADE_PORTALE,
  PEC_OPS,
  PEC_SDI_SEND,
  OFFICIAL_SDI_PEC
} = require("./havkar-sdi-submission-ops.cjs");

/** €10,000 in cents — Directive art. 59c / AdE OSS FAQ. */
const OSS_THRESHOLD_EUR_CENTS = 1000000;

/**
 * Production-verified turnover snapshot (HAS-73 inspect via Supabase journal).
 * Conservative: counts ALL ads EUR amounts toward TTE ceiling even if domestic.
 * Prior calendar year 2025 = 0 (activity started 2026-10).
 */
const PROD_TTE_TURNOVER_SNAPSHOT = Object.freeze({
  as_of: "2026-12-02",
  source: "havkar_finance_journal_entries production gispovnciifgikvgpzck",
  prior_year: 2025,
  prior_year_tte_cents: 0,
  current_year: 2026,
  current_year_ads_cents: 998,
  current_year_all_havkar_revenue_cents_approx: 1400,
  /** Even more conservative ceiling used for threshold math. */
  conservative_tte_cents_counted: 998,
  eu_b2c_cross_border_ads_proven_cents: 0,
  note:
    "Ads journal sum €9.98. No proven EU B2C cross-border Ads yet. Business start 2026-10 → prior year TTE=0."
});

const DIGITAL_ADS_STREAMS = Object.freeze({
  ads: true,
  ai_subscriptions: true
});

/**
 * Non-EU country matrix — tax place-of-supply + payment + registration.
 * Only US armed: IT IVA out of scope for non-EU electronic; no US federal VAT
 * registration proven required for foreign seller without US PE; Stripe Live supports US.
 */
const NON_EU_COUNTRY_RULES = Object.freeze({
  US: {
    iso2: "US",
    payment_stripe_supported: true,
    b2c: {
      supportable: true,
      it_iva: "out_of_scope_art_7_octies_candidate",
      destination_reg:
        "No US federal digital VAT. State sales-tax nexus for foreign remote Ads seller without US PE not proven as mandatory at HAVKAR volume — armed with honesty note.",
      checkout: "ARMED_WHEN_COMMERCIAL_FLAGS"
    },
    b2b: {
      supportable: true,
      it_iva: "out_of_scope_art_7_ter_candidate",
      destination_reg: "US B2B digital Ads — no federal VAT registration required for foreign seller.",
      checkout: "ARMED_WHEN_COMMERCIAL_FLAGS"
    },
    evidence: [
      "DPR 633/72 art. 7-octies / 7-ter territoriality for non-EU counterparties",
      "Stripe Live presentment/settlement supports US cards"
    ]
  },
  GB: {
    iso2: "GB",
    payment_stripe_supported: true,
    b2c: {
      supportable: false,
      block_reason: "UK VAT digital services registration required for B2C electronic supplies — missing UK VAT number / OSS-UK equivalent enrollment.",
      legal_rule: "UK VAT on digital services for non-UK suppliers to UK consumers"
    },
    b2b: {
      supportable: false,
      block_reason: "UK B2B digital treatment + potential reverse charge documentation not Owner-proven for HAVKAR Ads path.",
      legal_rule: "UK VAT B2B place of supply / reverse charge — unproven ops path"
    }
  },
  CH: {
    iso2: "CH",
    payment_stripe_supported: true,
    b2c: {
      supportable: false,
      block_reason: "Swiss VAT digital services registration may be required — not enrolled.",
      legal_rule: "Swiss VAT on mail-order/electronic services"
    },
    b2b: {
      supportable: false,
      block_reason: "Swiss B2B VAT treatment unproven for Ads path.",
      legal_rule: "Swiss VAT"
    }
  },
  AU: {
    iso2: "AU",
    payment_stripe_supported: true,
    b2c: {
      supportable: false,
      block_reason: "Australian GST for imported digital products — registration missing.",
      legal_rule: "A New Tax System (Goods and Services Tax) Act — digital products"
    },
    b2b: {
      supportable: false,
      block_reason: "AU GST digital B2B registration/status unproven.",
      legal_rule: "AU GST"
    }
  },
  CA: {
    iso2: "CA",
    payment_stripe_supported: true,
    b2c: {
      supportable: false,
      block_reason: "Canada GST/HST digital-economy registration for non-residents may apply — not enrolled.",
      legal_rule: "ETA GST/HST digital economy measures"
    },
    b2b: {
      supportable: false,
      block_reason: "CA GST/HST B2B digital treatment unproven.",
      legal_rule: "ETA"
    }
  },
  AE: {
    iso2: "AE",
    payment_stripe_supported: true,
    b2c: {
      supportable: false,
      block_reason: "UAE VAT on electronically supplied services — registration missing.",
      legal_rule: "UAE Federal Decree-Law on VAT — ESS"
    },
    b2b: {
      supportable: false,
      block_reason: "UAE VAT ESS B2B unproven.",
      legal_rule: "UAE VAT"
    }
  },
  IR: {
    iso2: "IR",
    payment_stripe_supported: false,
    b2c: {
      supportable: false,
      block_reason: "Stripe payment support + destination tax/regs unproven; sanctions/payment rails risk.",
      legal_rule: "payment_and_tax_unproven"
    },
    b2b: {
      supportable: false,
      block_reason: "Stripe payment support + destination tax/regs unproven.",
      legal_rule: "payment_and_tax_unproven"
    }
  }
});

function flagTrue(env, name) {
  return String((env && env[name]) || "")
    .trim()
    .toLowerCase() === "true";
}

function evaluateOssThreshold(snapshot) {
  const snap = snapshot || PROD_TTE_TURNOVER_SNAPSHOT;
  const prior = Number(snap.prior_year_tte_cents || 0);
  const current = Number(
    snap.conservative_tte_cents_counted != null
      ? snap.conservative_tte_cents_counted
      : snap.current_year_ads_cents || 0
  );
  const sum = prior + current;
  return {
    applicable_to: "eu_b2c_electronic_tte_only",
    threshold_eur_cents: OSS_THRESHOLD_EUR_CENTS,
    prior_year_cents: prior,
    current_year_cents: current,
    sum_cents: sum,
    under_threshold: sum <= OSS_THRESHOLD_EUR_CENTS,
    snapshot: snap,
    official_refs: [
      "eu_vat_directive_58_59c",
      "ade_oss_faq_professionisti",
      "ade_circolare_22e_2016"
    ],
    note:
      "Threshold applies ONLY to TTE/electronic B2C to other Member States — not to IT domestic, EU B2B, events, or non-digital streams."
  };
}

function isDigitalAdsStream(stream) {
  return DIGITAL_ADS_STREAMS[String(stream || "ads")] === true;
}

function euMemberCountriesExceptIT() {
  return EU_MEMBER_ISO2.filter(function (c) {
    return c !== "IT";
  });
}

function evaluateNonEuCountry(country, customerType) {
  const cc = normalizeCountry(country);
  const ctype = normalizeCustomerType(customerType);
  const rule = NON_EU_COUNTRY_RULES[cc];
  if (!cc) {
    return { supportable: false, block_reason: "customer_country_required" };
  }
  if (isEuMember(cc) || cc === "IT") {
    return { supportable: false, block_reason: "not_non_eu", country: cc };
  }
  if (!rule) {
    return {
      supportable: false,
      country: cc,
      customer_type: ctype || null,
      block_reason:
        "non_eu_country_not_in_support_matrix — destination digital tax/payment unproven; limited not global.",
      payment_stripe_supported: null
    };
  }
  const side = ctype === "b2b" ? rule.b2b : ctype === "b2c" ? rule.b2c : null;
  if (!side) {
    return {
      supportable: false,
      country: cc,
      block_reason: "customer_type_required",
      payment_stripe_supported: rule.payment_stripe_supported
    };
  }
  return {
    supportable: side.supportable === true && rule.payment_stripe_supported === true,
    country: cc,
    customer_type: ctype,
    payment_stripe_supported: rule.payment_stripe_supported,
    it_iva: side.it_iva || null,
    destination_reg: side.destination_reg || null,
    block_reason: side.block_reason || null,
    legal_rule: side.legal_rule || null,
    checkout: side.checkout || "OFF",
    evidence: rule.evidence || []
  };
}

function armedEuB2cCountries(env, threshold) {
  const e = env || process.env || {};
  const th = threshold || evaluateOssThreshold();
  const originArmed =
    th.under_threshold &&
    !forfettarioPolicy(e).oss_enrolled &&
    (flagTrue(e, "HAVKAR_ADS_EU_B2C_THRESHOLD_ORIGIN") ||
      flagTrue(e, "HAVKAR_ADS_EU_B2C_ORIGIN_ARMED") ||
      /* default ON when threshold proven and not OSS — HAS-73 activation */
      String(e.HAVKAR_ADS_EU_B2C_THRESHOLD_ORIGIN || "true").toLowerCase() !==
        "false");
  if (!originArmed || !th.under_threshold) return [];
  return euMemberCountriesExceptIT();
}

function armedNonEuCountries(env) {
  const e = env || process.env || {};
  const usArmed =
    String(e.HAVKAR_ADS_NON_EU_US_ENABLED || "true").toLowerCase() !== "false";
  const out = [];
  if (usArmed) {
    out.push({ country: "US", customer_types: ["b2c", "b2b"] });
  }
  return out;
}

function buildHas73ActivationReport(input) {
  const env = (input && input.env) || process.env || {};
  const threshold = evaluateOssThreshold(input && input.turnover_snapshot);
  const euB2c = armedEuB2cCountries(env, threshold);
  const nonEu = armedNonEuCountries(env);
  const sdi = buildSdiOpsInventory(env);
  const rf19 = buildExactRf19Preconditions();
  const electronicInvoiceLive =
    input &&
    input.gates &&
    input.gates.tax_invoicing_enabled === true &&
    input.gates.regime_fiscale_confirmed === true &&
    input.gates.natura_policy_confirmed === true;

  return {
    ok: true,
    version: "has73-1",
    generated_at: new Date().toISOString(),
    electronic_invoice: {
      live: electronicInvoiceLive === true,
      mark: electronicInvoiceLive ? "LIVE" : "NOT_LIVE",
      infra_ready: true,
      blockers: rf19.missing_preconditions
    },
    sdi_send: {
      live: false,
      mark: "NOT_LIVE",
      paths_ready: {
        pec_sdi_send: {
          ready: true,
          auto: false,
          auth_blocker:
            "Owner authorized mailbox " +
            PEC_OPS.pec_address +
            " → " +
            OFFICIAL_SDI_PEC.first_send_address,
          detail: PEC_SDI_SEND
        },
        ade_portale: {
          ready: true,
          auto: false,
          auth_blocker: "Owner SPID/CIE login",
          detail: ADE_PORTALE
        },
        pec_ops: {
          ready_for_inbound_ops: true,
          auto_send: false,
          pec: PEC_OPS.pec_address,
          detail: PEC_OPS
        },
        auto_transmitter: {
          ready: sdi.transmitter_credentials.any_present === true,
          detail: sdi.transmitter_credentials
        }
      },
      preferred: "owner_pec_sdi_send",
      preferred_note:
        "HAS-78: free official PEC path priority; AdE Portale remains secondary free path"
    },
    eu_b2c: {
      mark: euB2c.length ? "LIVE" : "NOT_LIVE",
      threshold: threshold,
      countries_armed: euB2c,
      tax_treatment:
        "origin_IT_forfettario_no_iva_under_art_59c_threshold_when_not_oss_enrolled",
      customer_location: "Stripe billing_address_collection=required + customer_country metadata",
      residence_proof: "billing address required; self-declared country on checkout",
      transaction_type: "ads_digital_electronic_service",
      blocked_if:
        "OSS enrollment missing is NOT a blocker under threshold; destination VAT collection only required if over threshold or OSS-elected"
    },
    non_eu: {
      mark: nonEu.length ? "LIVE" : "NOT_LIVE",
      countries_armed: nonEu,
      matrix_sample: ["US", "GB", "CH", "AU", "CA", "AE", "IR"].map(function (c) {
        return {
          country: c,
          b2c: evaluateNonEuCountry(c, "b2c"),
          b2b: evaluateNonEuCountry(c, "b2b")
        };
      })
    },
    packages_preserved: [
      "BASIC",
      "STANDARD",
      "PROFESSIONAL",
      "PREMIUM",
      "MULTI_COUNTRY",
      "GLOBAL"
    ],
    official_sources: OFFICIAL_SOURCES,
    sdi_ops: sdi
  };
}

module.exports = {
  OSS_THRESHOLD_EUR_CENTS,
  PROD_TTE_TURNOVER_SNAPSHOT,
  NON_EU_COUNTRY_RULES,
  DIGITAL_ADS_STREAMS,
  evaluateOssThreshold,
  isDigitalAdsStream,
  evaluateNonEuCountry,
  armedEuB2cCountries,
  armedNonEuCountries,
  euMemberCountriesExceptIT,
  buildHas73ActivationReport
};
