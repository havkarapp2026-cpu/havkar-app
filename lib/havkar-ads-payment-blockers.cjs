"use strict";

/**
 * HAS-58/HAS-60 Ads payment blockers resolution matrix.
 * Arms NOTHING on Production. Documents cleared vs remaining blockers.
 * HAS-59 Live paid/refund evidence is preserved — no re-run paid test.
 */

const {
  OWNER_FINAL_PACKAGES,
  TARIFF_VERSION_CODE,
  readGates,
  ownerPrerequisites
} = require("./havkar-ads-billing.cjs");
const {
  buildSellabilityMatrix,
  forfettarioPolicy,
  OFFICIAL_SOURCES
} = require("./havkar-ads-tax-sellability.cjs");
const {
  buildPaymentCapabilityMatrix
} = require("./havkar-ads-platform.cjs");
const {
  KNOWN_LIVE_PRICE_IDS
} = require("./havkar-ads-global-completion.cjs");

/** HAS-59 Live evidence — preserve; do not re-run paid tests from this module. */
const HAS59_LIVE_EVIDENCE = Object.freeze({
  payment_intent: "pi_3UhmkFECWiUpELSP0WgC9OGf",
  refund: "re_3UhmkFECWiUpELSP01doMl7g",
  refund_status: "succeeded",
  amount_eur: 4.99,
  webhook_event: "evt_1UhmkMECWiUpELSPtNwAjDSS",
  ad_id: 101,
  ad_final_status: "ended",
  ad_financial_phase: "archived",
  report:
    "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/docs/ads-live-payment-verification-report.md",
  public_checkout_remains_off: true,
  no_second_charge: true
});

function adsPaymentBlockersResolution(env) {
  const e = env || process.env || {};
  const gates = readGates(e);
  const prereq = ownerPrerequisites(e);
  const sell = buildSellabilityMatrix(e);
  const capability = buildPaymentCapabilityMatrix(e);
  const policy = forfettarioPolicy(e);

  const blockers = [
    {
      id: "b2b_vat_id_collection_not_implemented",
      status: "cleared",
      mark: "✅",
      detail:
        "Customer country + B2C/B2B collected; EU B2B VAT ID format-validated; Stripe tax_id_collection enabled on B2B Sessions; company name required for B2B."
    },
    {
      id: "cross_border_b2c_digital_ads_tax_treatment_uncertain",
      status: "resolved_as_documented_off",
      mark: "✅",
      detail:
        "EU B2C destination VAT documented from AdE Circolare 22/E + OSS FAQ + Directive art. 58/59c — path stays OFF until OSS + tax collection proven. No longer treated as undefined uncertainty."
    },
    {
      id: "eu_b2c_digital_ads_off_until_oss_and_tax_collection",
      status: "cleared_has73_origin_threshold",
      mark: "✅",
      detail:
        "HAS-73: EU B2C electronic Ads armed under art. 59c €10k origin threshold (Prod Ads turnover under ceiling; prior year 0; OSS not elected; automatic_tax stays false)."
    },
    {
      id: "non_eu_ads_off_while_tax_unclear",
      status: "partial_has73_us_only",
      mark: "🟡",
      detail:
        "HAS-73: Non-EU limited — US B2C/B2B armed; GB/CH/AU/CA/AE/IR and unlisted ISO2 remain OFF pending registration/payment proof."
    },
    {
      id: "ads_checkout_test_mode_proofs",
      status: "available",
      mark: "✅",
      detail:
        "sk_test-only ads_checkout_test_proof covers signature, Session params, paid→publish idempotency, failure, refund→unpublish (no live money)."
    },
    {
      id: "ads_package_webhook_live_paid_e2e_unproven",
      status: "cleared_with_has59_evidence",
      mark: "✅",
      detail:
        "HAS-59 Live webhook paid E2E proven: " +
        HAS59_LIVE_EVIDENCE.webhook_event +
        " · PI " +
        HAS59_LIVE_EVIDENCE.payment_intent +
        " · ad " +
        HAS59_LIVE_EVIDENCE.ad_id +
        " (no re-run)."
    },
    {
      id: "ads_package_refund_live_e2e_unproven",
      status: "cleared_with_has59_evidence",
      mark: "✅",
      detail:
        "HAS-59 Live refund succeeded: " +
        HAS59_LIVE_EVIDENCE.refund +
        " · €" +
        HAS59_LIVE_EVIDENCE.amount_eur +
        " · ad unpublished (no re-run / no other refunds)."
    },
    {
      id: "live_customer_charge_unproven",
      status: "cleared_with_has59_evidence",
      mark: "✅",
      detail:
        "HAS-59 Owner Live €4.99 charge verified then refunded. Public Checkout remains OFF — no second / public customer charge."
    },
    {
      id: "ads_stripe_invoice_creation",
      status: "cleared",
      mark: "✅",
      detail:
        "Checkout invoice_creation enabled for documented sellable paths; customer_creation=always; billing address required. Not claimed as Italian SdI."
    },
    {
      id: "italian_sdi_einvoice_unconfirmed",
      status: "hard",
      mark: "🔴",
      detail:
        "Italian SdI / fattura elettronica compliance for Ads under forfettario is not confirmed by Stripe invoice PDF alone — Owner/accountant decision."
    },
    {
      id: "invoice_legal_footer_unconfirmed",
      status: "hard",
      mark: "🟡",
      detail:
        "No forfettario / reverse-charge legal footer is invented on customer invoices until accountant wording is Owner-confirmed."
    },
    {
      id: "xlm_requires_separate_owner_ok",
      status: "hard",
      mark: "🔴",
      detail: "XLM OFF until separate Owner OK."
    },
    {
      id: "owner_go_live_flags_off",
      status: gates.armed ? "armed" : "arm_switch_off",
      mark: gates.armed ? "🟡" : "🔴",
      detail:
        "SALES/CHECKOUT/BILLING remain false until Owner explicitly arms ONLY documented sellable paths after legal invoice OK."
    }
  ];

  const hardOpen = blockers.filter(
    (b) =>
      b.status === "hard" ||
      b.status === "hard_off" ||
      b.status === "arm_switch_off"
  );

  return {
    ok: true,
    action: "ads_payment_blockers_resolution",
    version: "has60-ads-payment-blockers-1",
    generated_at: new Date().toISOString(),
    verdict: "ADS_PAYMENT_BLOCKERS_HAS59_CLEARED_CHECKOUT_OFF_NO_NEW_CHARGE",
    status_mark: "🟡",
    tariff_version_code: TARIFF_VERSION_CODE,
    has56_catalog_preserved: true,
    has59_live_evidence_preserved: true,
    has59_live_evidence: HAS59_LIVE_EVIDENCE,
    owner_price_ids: KNOWN_LIVE_PRICE_IDS,
    price_ids: {
      required: 6,
      configured: gates.price_ids_configured_count,
      all_present: gates.all_price_ids_present
    },
    packages: OWNER_FINAL_PACKAGES.map((p) => ({
      id: p.id,
      sku: p.sku,
      eur: p.eur,
      duration_days: p.duration_days,
      contractual_only: p.contractual_only,
      auto_renew: false
    })),
    gates,
    forfettario_policy: policy,
    official_tax_sources: OFFICIAL_SOURCES,
    sellability: {
      armable_when_owner_arms: sell.summary.armable_paths,
      forced_off: sell.summary.forced_off_paths,
      eu_b2c_status: sell.summary.eu_b2c_status,
      non_eu_status: sell.summary.non_eu_status,
      b2b_vat: sell.b2b_vat_id_collection
    },
    currency_honesty: {
      displayable_fiat_count: capability.displayable_fiat_count,
      displayable_xlm: capability.displayable_xlm,
      proven_payable_currency_count: capability.proven_payable_currency_count,
      displayable_equals_payable: false,
      expected_displayable_fiat: 133
    },
    blockers,
    hard_blocker_ids: hardOpen.map((b) => b.id),
    cleared_blocker_ids: blockers
      .filter(
        (b) =>
          b.status === "cleared" ||
          b.status === "resolved_as_documented_off" ||
          b.status === "available" ||
          b.status === "cleared_with_has59_evidence"
      )
      .map((b) => b.id),
    owner_prerequisites: prereq,
    checkout_arm_decision: prereq.checkout_arm_decision || "OFF",
    safe_commercial_launch: prereq.safe_commercial_launch === true,
    ready_for_owner_arm: prereq.ready_for_owner_arm === true,
    live_charges: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    new_contracts_this_release: false,
    home_tiles_untouched: true,
    other_tiles_commissions_unchanged: true,
    readiness: {
      TECHNICALLY_BUILT: true,
      PRODUCTION_DEPLOYED: null,
      PAYMENT_READY: false,
      LIVE_CUSTOMER_CHARGE_VERIFIED: true,
      LIVE_HAS59_EVIDENCE_PRESERVED: true
    },
    owner_checklist: [
      "تأیید حفظ ۶ Price ID Owner و عدم ساخت duplicate",
      "تأیید جمع‌آوری کشور مشتری + B2C/B2B + نام شرکت B2B در Checkout",
      "تأیید VAT ID برای EU B2B با اعتبارسنجی فرمت",
      "تأیید صدور رسید/فاکتور Stripe (نه ادعای SdI ایتالیایی بدون تأیید حسابدار)",
      "تأیید forfettario محفوظ و HAVKAR_ADS_AUTOMATIC_TAX=false",
      "EU B2C و Non-EU تا OSS/شفاف‌سازی مالیات OFF بمانند",
      "شواهد HAS-59 حفظ شود — بدون شارژ/refund جدید",
      "فقط مسیرهای اثبات‌شده (IT B2C/B2B و EU B2B) پس از go-live مسلح شوند — بدون flag-for-green",
      "SALES+CHECKOUT+BILLING را با هم و فقط پس از OK مالک روشن کنید؛ AUTO_RENEW=false",
      "XLM تا OK جدا OFF",
      "هیچ قرارداد/هزینهٔ جدید و هیچ شارژ واقعی در این انتشار"
    ],
    owner_next: [
      "Keep Checkout OFF on Production until Owner final OK + SdI/footer decisions.",
      "Do not set HAVKAR_ADS_AUTOMATIC_TAX=true under forfettario.",
      "Do not enroll EU B2C until OSS + tax collection approach are Owner-confirmed.",
      "Arm only IT B2C/B2B and EU B2B (valid VAT) paths when ready — never arm unclear countries.",
      "Preserve HAS-59 evidence — no new paid Live experiments unless separately authorized.",
      "XLM requires separate Owner OK."
    ]
  };
}

module.exports = {
  adsPaymentBlockersResolution,
  HAS59_LIVE_EVIDENCE
};
