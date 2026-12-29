"use strict";

/**
 * HAS-58 Ads tax + sellability matrix (Italy seller, forfettario preserved).
 * Official sources only — never invent VAT lines or equate forfettario with Stripe Tax ON.
 * Per-country OFF when tax treatment is unclear. No live charge arming here.
 *
 * Sources (recorded):
 * - Agenzia delle Entrate Circolare 22/E/2016 (TTE territoriality + MOSS/OSS for advantageous regimes)
 * - Agenzia delle Entrate OSS FAQ (professionisti) — €10k TTE threshold + destination VAT
 * - Agenzia delle Entrate Risoluzione 75/E/2015 — OSS compatible with advantageous regimes
 * - Legge 190/2014 (forfettario) art. rules referencing DPR 633/72 arts 7-ter et seq. for non-residents
 * - DPR 633/72 arts 7-ter / 7-sexies / 7-octies (territoriality)
 * - EU VAT Directive 2006/112/CE arts 58 / 59c (digital B2C place of supply + threshold)
 */

const EU_MEMBER_ISO2 = Object.freeze([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE"
]);

/** Approximate EU VAT number digit lengths after country prefix (format gate only — not VIES). */
const EU_VAT_DIGIT_LEN = Object.freeze({
  BE: [10],
  BG: [9, 10],
  HR: [11],
  CY: [9],
  CZ: [8, 9, 10],
  DK: [8],
  EE: [9],
  FI: [8],
  FR: [11],
  DE: [9],
  GR: [9],
  HU: [8],
  IE: [8, 9],
  IT: [11],
  LV: [11],
  LT: [9, 12],
  LU: [8],
  MT: [8],
  NL: [12],
  PL: [10],
  PT: [9],
  RO: [2, 3, 4, 5, 6, 7, 8, 9, 10],
  SK: [10],
  SI: [8],
  ES: [9],
  SE: [12]
});

const OFFICIAL_SOURCES = Object.freeze([
  {
    id: "ade_circolare_22e_2016",
    title: "Agenzia delle Entrate Circolare 22/E del 26 maggio 2016",
    url: "https://www.agenziaentrate.gov.it/portale/documents/20143/298218/Circolare+22E+del+26+maggio+2016_Circolare+n_22_E+del+26+maggio+2016.pdf/5bc6b29a-bcec-902a-62fc-86c84179cc0d",
    note: "TTE B2C territoriality + MOSS/OSS available to advantageous-regime taxpayers including forfettario."
  },
  {
    id: "ade_oss_faq_professionisti",
    title: "Agenzia delle Entrate — FAQ OSS (professionisti)",
    url: "https://www.agenziaentrate.gov.it/portale/risposte-alle-domande-piu-frequenti-oss-professionisti",
    note: "OSS UE for B2C services to non-established MS; €10,000 TTE+distance threshold (art. 59c / DL 331/1993 art. 41)."
  },
  {
    id: "ade_risoluzione_75e_2015",
    title: "Agenzia delle Entrate Risoluzione 75/E/2015",
    url: "https://www.agenziaentrate.gov.it/portale/",
    note: "OSS/MOSS compatible with advantageous fiscal regimes."
  },
  {
    id: "legge_190_2014_forfettario",
    title: "Legge 190/2014 — Regime forfettario",
    url: "https://www.gazzettaufficiale.it/",
    note: "Forfettario applies ordinary territoriality (DPR 633/72 arts 7-ter+) to non-resident counterparties; domestic ops typically without charging IVA."
  },
  {
    id: "eu_vat_directive_58_59c",
    title: "EU VAT Directive 2006/112/CE arts 58 / 59c",
    url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006L0112",
    note: "Electronically supplied services B2C → customer establishment; optional €10k EU threshold."
  }
]);

function flagTrue(env, name) {
  return String((env && env[name]) || "")
    .trim()
    .toLowerCase() === "true";
}

function normalizeCountry(code) {
  const c = String(code || "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return "";
  if (c === "EL") return "GR";
  if (c === "UK") return "GB";
  return c;
}

function normalizeCustomerType(type) {
  const t = String(type || "")
    .trim()
    .toLowerCase();
  if (t === "b2b" || t === "business") return "b2b";
  if (t === "b2c" || t === "consumer" || t === "individual") return "b2c";
  return "";
}

function isEuMember(country) {
  return EU_MEMBER_ISO2.includes(normalizeCountry(country));
}

/**
 * Format-only EU VAT validation (prefix + digit length). Not a live VIES call.
 * Accepts values with or without country prefix when country is provided.
 */
function validateEuVatId(rawVatId, countryHint) {
  const country = normalizeCountry(countryHint);
  let raw = String(rawVatId || "")
    .trim()
    .toUpperCase()
    .replace(/[\s.\-]/g, "");
  if (!raw) {
    return {
      ok: false,
      error: "vat_id_required",
      validated: false,
      validation_mode: "format_only_not_vies"
    };
  }
  let vatCountry = country;
  let body = raw;
  if (/^[A-Z]{2}/.test(raw)) {
    vatCountry = normalizeCountry(raw.slice(0, 2));
    body = raw.slice(2);
  }
  if (!vatCountry || !isEuMember(vatCountry)) {
    return {
      ok: false,
      error: "vat_country_not_eu",
      validated: false,
      country: vatCountry || null,
      validation_mode: "format_only_not_vies"
    };
  }
  if (country && vatCountry !== country) {
    return {
      ok: false,
      error: "vat_country_mismatch",
      validated: false,
      country: vatCountry,
      expected_country: country,
      validation_mode: "format_only_not_vies"
    };
  }
  // Ireland may include a letter; NL has B + digits pattern.
  const alnum = body.replace(/[^A-Z0-9]/g, "");
  if (vatCountry === "IE") {
    if (!/^\d[A-Z0-9]\d{5}[A-Z]$/.test(alnum) && !/^\d{7}[A-Z]{1,2}$/.test(alnum)) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  } else if (vatCountry === "NL") {
    if (!/^\d{9}B\d{2}$/.test(alnum)) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  } else if (vatCountry === "ES") {
    if (!/^[A-Z0-9]\d{7}[A-Z0-9]$/.test(alnum)) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  } else if (vatCountry === "FR") {
    if (!/^[A-Z0-9]{2}\d{9}$/.test(alnum)) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  } else if (vatCountry === "AT") {
    if (!/^U\d{8}$/.test(alnum)) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  } else if (vatCountry === "CY") {
    if (!/^\d{8}[A-Z]$/.test(alnum)) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  } else {
    const digits = alnum.replace(/\D/g, "");
    const allowed = EU_VAT_DIGIT_LEN[vatCountry] || [];
    if (!allowed.includes(digits.length) || digits.length !== alnum.length) {
      return {
        ok: false,
        error: "vat_id_format_invalid",
        validated: false,
        country: vatCountry,
        validation_mode: "format_only_not_vies"
      };
    }
  }
  return {
    ok: true,
    validated: true,
    country: vatCountry,
    vat_id_normalized: vatCountry + alnum,
    validation_mode: "format_only_not_vies",
    vies_live_checked: false,
    note: "Format validated only. Live VIES verification is not claimed."
  };
}

function forfettarioPolicy(env) {
  const e = env || process.env || {};
  const automaticTax = flagTrue(e, "HAVKAR_ADS_AUTOMATIC_TAX");
  const ossEnrolled = flagTrue(e, "HAVKAR_ADS_OSS_ENROLLED");
  return {
    seller_jurisdiction: "IT",
    seller_regime_internal: "IT_forfettario_codice_2",
    forfettario_preserved: true,
    forfettario_equals_stripe_tax_on: false,
    forfettario_equals_global_tax_exemption: false,
    automatic_tax_enabled: automaticTax,
    automatic_tax_must_stay_false: true,
    oss_enrolled: ossEnrolled,
    oss_enrollment_unproven: !ossEnrolled,
    fake_tax_forbidden: true,
    public_ui_exposes_regime_pii: false,
    note:
      "HAS-91: AA9/12 option 2 forfettario is Owner-declared (codice 2). It does NOT enable HAVKAR_ADS_AUTOMATIC_TAX, does NOT set regime_fiscale_confirmed/RF19, and is NOT a worldwide tax-free license."
  };
}

/**
 * Evaluate whether Ads Checkout may sell for a customer country + type.
 * Returns sellable_when_armed=true only when tax treatment is documented clear.
 * sellable_now stays false unless Owner live arm flags + path gates are all on
 * (caller composes with billing gates — this function never invents live arming).
 */
function evaluateSellability({
  country,
  customer_type,
  vat_id,
  env,
  liveGatesArmed,
  turnover_snapshot
} = {}) {
  const e = env || process.env || {};
  const policy = forfettarioPolicy(e);
  const cc = normalizeCountry(country);
  const ctype = normalizeCustomerType(customer_type);
  const armed = Boolean(liveGatesArmed);

  const base = {
    ok: true,
    country: cc || null,
    customer_type: ctype || null,
    forfettario_policy: {
      forfettario_preserved: true,
      automatic_tax_on_checkout: false,
      forfettario_equals_stripe_tax_on: false,
      forfettario_equals_global_tax_exemption: false
    },
    vat: null,
    tax_status: "UNKNOWN",
    sellable_when_armed: false,
    sellable_now: false,
    checkout_path: "OFF",
    reasons: [],
    official_source_ids: []
  };

  if (policy.automatic_tax_enabled) {
    return {
      ...base,
      ok: false,
      tax_status: "BLOCKED_AUTOMATIC_TAX",
      error: "automatic_tax_must_stay_false_under_forfettario_policy",
      reasons: [
        "HAVKAR_ADS_AUTOMATIC_TAX=true refused — forfettario ≠ Stripe Tax ON."
      ],
      official_source_ids: ["legge_190_2014_forfettario", "ade_circolare_22e_2016"]
    };
  }

  if (!cc) {
    return {
      ...base,
      ok: false,
      error: "customer_country_required",
      tax_status: "MISSING_INPUT",
      reasons: ["Collect customer billing country (ISO-3166 alpha-2) before Checkout."]
    };
  }
  if (!ctype) {
    return {
      ...base,
      ok: false,
      error: "customer_type_required",
      tax_status: "MISSING_INPUT",
      reasons: ["Collect B2C vs B2B before Checkout."]
    };
  }

  // --- Italy domestic ---
  if (cc === "IT" && ctype === "b2c") {
    return {
      ...base,
      tax_status: "DOCUMENTED_FORFETTARIO_DOMESTIC_NO_IVA",
      sellable_when_armed: true,
      sellable_now: armed,
      checkout_path: armed ? "ARMED_IT_B2C" : "READY_WHEN_OWNER_ARMS",
      reasons: [
        "IT B2C digital Ads under forfettario: domestic territoriality; forfettario does not charge IVA on domestic supplies (Legge 190/2014).",
        "Stripe automatic_tax stays OFF (forfettario ≠ Stripe Tax).",
        "Live arm still requires Owner SALES+CHECKOUT+BILLING + proven Stripe test path + separate live-charge OK."
      ],
      official_source_ids: ["legge_190_2014_forfettario", "ade_circolare_22e_2016"]
    };
  }

  if (cc === "IT" && ctype === "b2b") {
    const vat = vat_id
      ? validateEuVatId(vat_id, "IT")
      : {
          ok: true,
          validated: false,
          optional: true,
          note: "IT B2B VAT ID optional for domestic forfettario path (format-validated when provided)."
        };
    if (vat_id && !vat.ok) {
      return {
        ...base,
        ok: false,
        error: vat.error,
        vat,
        tax_status: "VAT_INVALID",
        reasons: ["Provided IT VAT ID failed format validation."]
      };
    }
    return {
      ...base,
      vat,
      tax_status: "DOCUMENTED_FORFETTARIO_DOMESTIC_NO_IVA",
      sellable_when_armed: true,
      sellable_now: armed,
      checkout_path: armed ? "ARMED_IT_B2B" : "READY_WHEN_OWNER_ARMS",
      tax_id_collection: Boolean(vat_id),
      reasons: [
        "IT B2B domestic under forfettario: no IVA charged on domestic supplies.",
        "VAT ID collected when provided; not a reverse-charge gate for domestic IT."
      ],
      official_source_ids: ["legge_190_2014_forfettario", "ade_circolare_22e_2016"]
    };
  }

  // --- EU (non-IT) B2B: reverse charge ---
  if (isEuMember(cc) && cc !== "IT" && ctype === "b2b") {
    const vat = validateEuVatId(vat_id, cc);
    if (!vat.ok) {
      return {
        ...base,
        ok: false,
        error: vat.error || "vat_id_required_for_eu_b2b",
        vat,
        tax_status: "VAT_REQUIRED",
        reasons: [
          "EU B2B Ads require a format-valid customer VAT ID (reverse charge / out-of-scope IT IVA per Circolare 22/E + arts 7-ter).",
          "Checkout stays OFF for this request until VAT ID validates."
        ],
        official_source_ids: ["ade_circolare_22e_2016", "legge_190_2014_forfettario"]
      };
    }
    return {
      ...base,
      vat,
      tax_status: "DOCUMENTED_EU_B2B_REVERSE_CHARGE",
      sellable_when_armed: true,
      sellable_now: armed,
      checkout_path: armed ? "ARMED_EU_B2B_REVERSE_CHARGE" : "READY_WHEN_OWNER_ARMS",
      tax_id_collection: true,
      reasons: [
        "EU B2B electronically supplied services: customer reverse-charge in their Member State; Italian IVA not charged by forfettario seller (Circolare 22/E/2016; DPR 633/72 art. 7-ter).",
        "VAT ID format-validated; live VIES not claimed.",
        "Stripe tax_id_collection enabled on Session; automatic_tax remains OFF."
      ],
      official_source_ids: ["ade_circolare_22e_2016", "legge_190_2014_forfettario"]
    };
  }

  // --- EU (non-IT) B2C: electronic Ads — art. 59c €10k threshold (HAS-73) ---
  if (isEuMember(cc) && cc !== "IT" && ctype === "b2c") {
    const has73 = require("./havkar-has73-international-sales.cjs");
    const threshold = has73.evaluateOssThreshold(turnover_snapshot);
    const originAllowed =
      threshold.under_threshold &&
      !policy.oss_enrolled &&
      String(e.HAVKAR_ADS_EU_B2C_THRESHOLD_ORIGIN || "true")
        .trim()
        .toLowerCase() !== "false";
    if (originAllowed) {
      return {
        ...base,
        tax_status: "DOCUMENTED_EU_B2C_ORIGIN_UNDER_10K_THRESHOLD",
        sellable_when_armed: true,
        sellable_now: armed,
        checkout_path: armed
          ? "ARMED_EU_B2C_ORIGIN_THRESHOLD"
          : "READY_WHEN_OWNER_ARMS",
        oss_threshold: threshold,
        reasons: [
          "EU B2C electronic Ads qualify as TTE (Directive art. 58). Under art. 59c / AdE OSS FAQ, when current+prior year TTE to other MS ≤ €10,000 and OSS not elected, place of supply = supplier establishment (IT).",
          "IT forfettario domestic-equivalent: no IVA charged; Stripe automatic_tax stays OFF (no invented destination rates).",
          "Production journal snapshot: conservative TTE counted €" +
            (threshold.sum_cents / 100).toFixed(2) +
            " ≤ €10,000 (prior year 0).",
          "Customer location via required Stripe billing address + customer_country metadata."
        ],
        official_source_ids: [
          "ade_circolare_22e_2016",
          "ade_oss_faq_professionisti",
          "ade_risoluzione_75e_2015",
          "eu_vat_directive_58_59c",
          "legge_190_2014_forfettario"
        ]
      };
    }
    return {
      ...base,
      tax_status: "DOCUMENTED_DESTINATION_VAT_OFF_UNTIL_OSS",
      sellable_when_armed: false,
      sellable_now: false,
      checkout_path: "OFF",
      oss_threshold: threshold,
      reasons: [
        "EU B2C digital services → destination VAT when over €10k threshold or OSS-elected (Directive art. 58; AdE Circolare 22/E).",
        "HAVKAR_ADS_OSS_ENROLLED is " +
          (policy.oss_enrolled ? "true" : "false/unproven") +
          "; threshold under=" +
          String(threshold.under_threshold) +
          "; origin arm flag false → path OFF until OSS + destination tax collection proven.",
        "Stripe Tax stays OFF under forfettario honesty."
      ],
      official_source_ids: [
        "ade_circolare_22e_2016",
        "ade_oss_faq_professionisti",
        "ade_risoluzione_75e_2015",
        "eu_vat_directive_58_59c"
      ]
    };
  }

  // --- Non-EU: per-country (HAS-73) — never identical treatment ---
  {
    const has73 = require("./havkar-has73-international-sales.cjs");
    const nonEu = has73.evaluateNonEuCountry(cc, ctype);
    if (nonEu.supportable === true) {
      const usFlagOk =
        cc !== "US" ||
        String(e.HAVKAR_ADS_NON_EU_US_ENABLED || "true")
          .trim()
          .toLowerCase() !== "false";
      if (usFlagOk) {
        return {
          ...base,
          tax_status: "DOCUMENTED_NON_EU_SUPPORTABLE_" + cc,
          sellable_when_armed: true,
          sellable_now: armed,
          checkout_path: armed
            ? "ARMED_NON_EU_" + cc
            : "READY_WHEN_OWNER_ARMS",
          non_eu: nonEu,
          reasons: [
            "Non-EU " +
              cc +
              "/" +
              ctype +
              ": IT IVA out of scope candidate (" +
              String(nonEu.it_iva || "n/a") +
              ").",
            String(nonEu.destination_reg || ""),
            "Stripe payment supported=" + String(nonEu.payment_stripe_supported),
            "Not a global sales claim — only matrix-supportable countries."
          ],
          official_source_ids: ["legge_190_2014_forfettario", "ade_circolare_22e_2016"]
        };
      }
    }
    return {
      ...base,
      tax_status: "UNCLEAR_NON_EU_OFF",
      sellable_when_armed: false,
      sellable_now: false,
      checkout_path: "OFF",
      non_eu: nonEu,
      reasons: [
        nonEu.block_reason ||
          "Non-EU customer: destination-country digital services / GST / VAT obligations not proven for this ISO2.",
        "Per-country OFF while tax or payment support unclear — no invented exemption / no global claim."
      ],
      official_source_ids: ["legge_190_2014_forfettario", "ade_circolare_22e_2016"]
    };
  }
}

function buildSellabilityMatrix(env) {
  const e = env || process.env || {};
  const policy = forfettarioPolicy(e);
  const sampleCountries = [
    "IT",
    "DE",
    "FR",
    "ES",
    "NL",
    "IE",
    "PL",
    "SE",
    "US",
    "GB",
    "CH",
    "AE",
    "IR"
  ];
  const has73 = require("./havkar-has73-international-sales.cjs");
  const threshold = has73.evaluateOssThreshold();
  const rows = [];
  for (const country of sampleCountries) {
    for (const customer_type of ["b2c", "b2b"]) {
      const evalResult = evaluateSellability({
        country,
        customer_type,
        vat_id:
          customer_type === "b2b" && isEuMember(country)
            ? country === "DE"
              ? "DE123456789"
              : country === "IT"
                ? "IT12345678901"
                : country === "FR"
                  ? "FR12345678901"
                  : country === "NL"
                    ? "NL123456789B01"
                    : country === "ES"
                      ? "ESA1234567B"
                      : country === "IE"
                        ? "IE1234567T"
                        : country === "PL"
                          ? "PL1234567890"
                          : country === "SE"
                            ? "SE123456789012"
                            : null
            : null,
        env: e,
        liveGatesArmed: false,
        turnover_snapshot: threshold.snapshot
      });
      rows.push({
        country,
        customer_type,
        region: country === "IT" ? "IT" : isEuMember(country) ? "EU" : "NON_EU",
        tax_status: evalResult.tax_status,
        sellable_when_armed: evalResult.sellable_when_armed,
        sellable_now: false,
        checkout_path: evalResult.checkout_path,
        vat_required:
          customer_type === "b2b" && isEuMember(country) && country !== "IT"
      });
    }
  }

  const armable = rows.filter((r) => r.sellable_when_armed);
  const euB2cArmed = has73.armedEuB2cCountries(e, threshold);
  const nonEuArmed = has73.armedNonEuCountries(e);
  return {
    ok: true,
    action: "ads_sellability_matrix",
    version: "has73-ads-tax-sellability-1",
    generated_at: new Date().toISOString(),
    seller: {
      jurisdiction: "IT",
      regime_internal: "IT_forfettario_codice_2",
      forfettario_preserved: true
    },
    forfettario_policy: policy,
    official_sources: OFFICIAL_SOURCES,
    oss_threshold: threshold,
    currency_honesty: {
      displayable_fiat_count: 133,
      displayable_xlm: true,
      payable_default: "EUR",
      displayable_equals_payable: false,
      note: "133 Stripe presentment fiat currencies + XLM are displayable; payable ≠ displayable until a path is Owner-armed and proven."
    },
    matrix: rows,
    summary: {
      rows: rows.length,
      armable_when_owner_arms: armable.length,
      armable_paths: armable.map((r) => r.country + "/" + r.customer_type),
      forced_off_paths: rows
        .filter((r) => !r.sellable_when_armed)
        .map((r) => r.country + "/" + r.customer_type),
      eu_b2c_status: euB2cArmed.length
        ? "ARMED_ORIGIN_UNDER_10K_THRESHOLD"
        : "OFF_UNTIL_OSS_OR_THRESHOLD_FAIL",
      eu_b2c_countries_armed: euB2cArmed,
      non_eu_status: nonEuArmed.length
        ? "PARTIAL_US_ARMED"
        : "OFF_WHILE_UNCLEAR",
      non_eu_countries_armed: nonEuArmed,
      production_checkout_default: "PARTIAL"
    },
    b2b_vat_id_collection: {
      implemented: true,
      required_for: "EU_non_IT_B2B",
      validation: "format_only_not_vies",
      stripe_tax_id_collection: true,
      reverse_charge_automation_via_stripe_tax: false
    }
  };
}

module.exports = {
  EU_MEMBER_ISO2,
  OFFICIAL_SOURCES,
  normalizeCountry,
  normalizeCustomerType,
  isEuMember,
  validateEuVatId,
  forfettarioPolicy,
  evaluateSellability,
  buildSellabilityMatrix
};
