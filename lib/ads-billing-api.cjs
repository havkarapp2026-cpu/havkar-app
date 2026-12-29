"use strict";

/**
 * Ads Owner FINAL package HTTP actions.
 * Never charges when Owner gates are off. No card data on HAVKAR servers.
 */

const {
  isOwnerSession,
  publicAdsCatalog,
  publicAdsBillingStatus,
  publicAdsReport,
  publicSellabilityMatrix,
  publicSellabilityResult,
  publicPaymentCapability
} = require("./havkar-owner-only-status.cjs");
const {
  adsBillingStatus,
  ownerPrerequisites,
  adsPackageCatalog,
  buildCheckoutSessionParams,
  registerStripeCatalog,
  packageById,
  TARIFF_VERSION_CODE
} = require("./havkar-ads-billing.cjs");
const {
  evaluateTariffCheckoutGate,
  buildPaymentCapabilityMatrix
} = require("./havkar-ads-platform.cjs");

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function isAdsBillingAction(action) {
  return (
    action === "ads_billing_status" ||
    action === "ads_package_catalog" ||
    action === "ads_package_owner_prerequisites" ||
    action === "ads_package_checkout" ||
    action === "ads_package_register_catalog" ||
    action === "ads_tariff_checkout_status" ||
    action === "ads_payment_capability" ||
    action === "ads_global_completion" ||
    action === "ads_sellability_matrix" ||
    action === "ads_payment_blockers_resolution" ||
    action === "ads_checkout_test_proof" ||
    action === "ads_evaluate_sellability" ||
    action === "ads_commercial_launch_readiness" ||
    action === "ads_invoicing_tax_compliance" ||
    action === "ads_live_payment_verify_status" ||
    action === "ads_live_payment_verify_prepare" ||
    action === "ads_live_payment_verify_refund" ||
    action === "ads_has59_refund_once" ||
    action === "ads_has73_international_sales"
  );
}

async function handleAdsBillingAction({
  action,
  req,
  res,
  body,
  env,
  authenticateUser,
  getStripe,
  getSupabaseAdmin,
  publicOrigin,
  isPrimaryHavkarOwner
}) {
  const e = env || process.env;
  const callerIsOwner = () =>
    isOwnerSession({ req, authenticateUser, isPrimaryHavkarOwner });
  const sendOwnerReport = async (buildReport) =>
    send(
      res,
      200,
      (await callerIsOwner())
        ? buildReport()
        : publicAdsReport(action, adsBillingStatus(e).gates)
    );

  if (action === "ads_billing_status") {
    const status = adsBillingStatus(e);
    return send(
      res,
      200,
      (await callerIsOwner()) ? status : publicAdsBillingStatus(status)
    );
  }

  if (action === "ads_package_catalog") {
    const catalog = adsPackageCatalog(e);
    return send(
      res,
      200,
      (await callerIsOwner()) ? catalog : publicAdsCatalog(catalog)
    );
  }

  if (action === "ads_global_completion") {
    const {
      adsGlobalCompletion
    } = require("./havkar-ads-global-completion.cjs");
    return sendOwnerReport(() => adsGlobalCompletion(e));
  }

  if (action === "ads_sellability_matrix") {
    const {
      buildSellabilityMatrix
    } = require("./havkar-ads-tax-sellability.cjs");
    const matrix = buildSellabilityMatrix(e);
    return send(
      res,
      200,
      (await callerIsOwner()) ? matrix : publicSellabilityMatrix(matrix)
    );
  }

  if (action === "ads_evaluate_sellability") {
    const {
      evaluateSellability
    } = require("./havkar-ads-tax-sellability.cjs");
    const result = evaluateSellability({
      country: body && (body.customer_country || body.country),
      customer_type: body && (body.customer_type || body.type),
      vat_id: body && (body.vat_id || body.vat || body.tax_id),
      env: e,
      liveGatesArmed: false
    });
    return send(res, result.ok ? 200 : 400, {
      action,
      charge_created: false,
      ...((await callerIsOwner()) ? result : publicSellabilityResult(result))
    });
  }

  if (action === "ads_payment_blockers_resolution") {
    const {
      adsPaymentBlockersResolution
    } = require("./havkar-ads-payment-blockers.cjs");
    return sendOwnerReport(() => adsPaymentBlockersResolution(e));
  }

  if (action === "ads_commercial_launch_readiness") {
    const {
      adsCommercialLaunchReadiness
    } = require("./havkar-ads-commercial-launch.cjs");
    return sendOwnerReport(() => adsCommercialLaunchReadiness(e));
  }

  if (action === "ads_invoicing_tax_compliance") {
    const {
      adsInvoicingTaxCompliance
    } = require("./havkar-ads-invoicing-tax-compliance.cjs");
    /*
     * Owner session only. Still do NOT live-read havkar_finance_issuance_gates here.
     * That table is Owner-gated in Finance API / RLS. HAS-61 uses inspected constants
     * (and optional Owner-provided finance_gates in unit tests / future Owner-only path).
     */
    return sendOwnerReport(() => adsInvoicingTaxCompliance(e));
  }

  if (action === "ads_has73_international_sales") {
    const {
      buildHas73ActivationReport
    } = require("./havkar-has73-international-sales.cjs");
    return sendOwnerReport(() =>
      buildHas73ActivationReport({
        env: e,
        gates: {
          tax_invoicing_enabled: false,
          regime_fiscale_confirmed: false,
          natura_policy_confirmed: false
        }
      })
    );
  }

  if (action === "ads_live_payment_verify_status") {
    const {
      liveVerifyReadiness
    } = require("./havkar-ads-live-payment-verify.cjs");
    return send(res, 200, liveVerifyReadiness(e));
  }

  /*
   * HAS-59 Owner-authorized ONE-SHOT refund (no JWT): locked to exact Live PI/charge/amount.
   * Uses server STRIPE_SECRET_KEY. Idempotent after success. No new charge.
   */
  if (action === "ads_has59_refund_once") {
    const liveVerify = require("./havkar-ads-live-payment-verify.cjs");
    const ALLOWED_PI = "pi_3UhmkFECWiUpELSP0WgC9OGf";
    const ALLOWED_CHARGE = "ch_3UhmkFECWiUpELSP0qv0BCft";
    const ALLOWED_AD_ID = 101;
    const ALLOWED_AMOUNT_CENTS = 499;
    const ONESHOT_CONFIRM =
      "OWNER_AUTHORIZED_HAS59_REFUND_PI_3UhmkFECWiUpELSP0WgC9OGf";

    if (String((body && body.confirm) || "") !== ONESHOT_CONFIRM) {
      return send(res, 403, {
        ok: false,
        action,
        error: "confirm_required",
        charge_created: false
      });
    }
    if (String((body && body.payment_intent) || "") !== ALLOWED_PI) {
      return send(res, 403, {
        ok: false,
        action,
        error: "payment_intent_not_allowlisted",
        charge_created: false
      });
    }

    let admin = null;
    try {
      admin = getSupabaseAdmin();
    } catch (_err) {
      return send(res, 503, {
        ok: false,
        action,
        error: "supabase_unavailable",
        charge_created: false
      });
    }

    try {
      const stripe = getStripe();
      const pi = await stripe.paymentIntents.retrieve(ALLOWED_PI, {
        expand: ["latest_charge"]
      });
      if (!pi || pi.livemode !== true) {
        return send(res, 404, {
          ok: false,
          action,
          error: "pi_not_found_or_not_live",
          charge_created: false
        });
      }
      if (Number(pi.amount) !== ALLOWED_AMOUNT_CENTS) {
        return send(res, 403, {
          ok: false,
          action,
          error: "amount_mismatch",
          charge_created: false
        });
      }
      const charge =
        pi.latest_charge && typeof pi.latest_charge === "object"
          ? pi.latest_charge
          : null;
      const chargeId =
        (charge && charge.id) ||
        (typeof pi.latest_charge === "string" ? pi.latest_charge : null);
      if (chargeId && chargeId !== ALLOWED_CHARGE) {
        return send(res, 403, {
          ok: false,
          action,
          error: "charge_mismatch",
          charge_created: false
        });
      }
      if (charge && Number(charge.amount_refunded || 0) >= ALLOWED_AMOUNT_CENTS) {
        await admin
          .from("ad_package_payments")
          .update({ status: "refunded" })
          .eq("purpose", liveVerify.PURPOSE)
          .eq("stripe_payment_intent_id", ALLOWED_PI);
        await admin
          .from("ads")
          .update({ status: "ended", financial_phase: "archived" })
          .eq("id", ALLOWED_AD_ID)
          .eq("listing_surface", "advertising");
        return send(res, 200, {
          ok: true,
          action,
          already_refunded: true,
          payment_intent: ALLOWED_PI,
          charge_id: chargeId,
          amount_cents: ALLOWED_AMOUNT_CENTS,
          ad_id: ALLOWED_AD_ID,
          unpublished: true,
          charge_created: false,
          public_checkout_still_off: liveVerify.publicCheckoutStillOff(e)
        });
      }

      const refund = await stripe.refunds.create(
        {
          payment_intent: ALLOWED_PI,
          amount: ALLOWED_AMOUNT_CENTS,
          reason: "requested_by_customer",
          metadata: {
            havkar_flow: "ads_package",
            ads_live_verify: "true",
            purpose: liveVerify.PURPOSE,
            ad_id: String(ALLOWED_AD_ID),
            owner_authorized_full_refund: "true",
            oneshot_action: "ads_has59_refund_once"
          }
        },
        { idempotencyKey: "ads_has59_refund_once_" + ALLOWED_PI }
      );

      await admin
        .from("ad_package_payments")
        .update({ status: "refunded" })
        .eq("purpose", liveVerify.PURPOSE)
        .eq("stripe_payment_intent_id", ALLOWED_PI)
        .eq("status", "paid");

      await admin
        .from("ads")
        .update({ status: "ended", financial_phase: "archived" })
        .eq("id", ALLOWED_AD_ID)
        .eq("listing_surface", "advertising");

      return send(res, 200, {
        ok: true,
        action,
        refunded: true,
        refund_id: refund.id,
        refund_status: refund.status,
        amount_cents: refund.amount,
        currency: refund.currency,
        payment_intent: ALLOWED_PI,
        charge_id: chargeId,
        ad_id: ALLOWED_AD_ID,
        unpublished: true,
        charge_created: false,
        public_checkout_still_off: liveVerify.publicCheckoutStillOff(e)
      });
    } catch (err) {
      return send(res, 502, {
        ok: false,
        action,
        error: "stripe_refund_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false
      });
    }
  }

  if (
    action === "ads_live_payment_verify_prepare" ||
    action === "ads_live_payment_verify_refund"
  ) {
    const liveVerify = require("./havkar-ads-live-payment-verify.cjs");
    if (typeof authenticateUser !== "function") {
      return send(res, 401, {
        ok: false,
        action,
        error: "Authentication required",
        charge_created: false
      });
    }
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, {
        ok: false,
        action,
        error: auth.error || "Authentication required",
        charge_created: false
      });
    }
    let isOwner = false;
    try {
      if (typeof isPrimaryHavkarOwner === "function") {
        isOwner = Boolean(await isPrimaryHavkarOwner(auth.user.id));
      }
    } catch (_ownerErr) {
      isOwner = false;
    }
    if (!isOwner) {
      return send(res, 403, {
        ok: false,
        action,
        error: "owner_required",
        charge_created: false,
        note: "Primary Owner required for Ads Live payment verification."
      });
    }

    let admin = null;
    try {
      admin = getSupabaseAdmin();
    } catch (_err) {
      return send(res, 503, {
        ok: false,
        action,
        error: "supabase_unavailable",
        charge_created: false
      });
    }

    if (action === "ads_live_payment_verify_refund") {
      if (
        String((body && body.confirm) || "") !== liveVerify.REFUND_CONFIRM_PHRASE
      ) {
        return send(res, 403, {
          ok: false,
          action,
          error: "refund_confirm_phrase_required",
          charge_created: false
        });
      }
      const paid = await admin
        .from("ad_package_payments")
        .select(
          "id,ad_id,status,livemode,sku,amount_cents,stripe_payment_intent_id,stripe_session_id,purpose"
        )
        .eq("purpose", liveVerify.PURPOSE)
        .eq("livemode", true)
        .eq("status", "paid")
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      const row = paid && paid.data;
      if (!row || !row.stripe_payment_intent_id) {
        return send(res, 404, {
          ok: false,
          action,
          error: "no_paid_live_verify_to_refund",
          charge_created: false
        });
      }
      if (Number(row.amount_cents) > liveVerify.MAX_CENTS) {
        return send(res, 403, {
          ok: false,
          action,
          error: "refund_amount_exceeds_cap",
          charge_created: false
        });
      }
      try {
        const stripe = getStripe();
        const refund = await stripe.refunds.create(
          {
            payment_intent: row.stripe_payment_intent_id,
            reason: "requested_by_customer",
            metadata: {
              havkar_flow: "ads_package",
              ads_live_verify: "true",
              purpose: liveVerify.PURPOSE,
              ads_payment_intent_id: String(row.id),
              ad_id: String(row.ad_id || "")
            }
          },
          {
            idempotencyKey: "ads_live_verify_refund_" + String(row.id)
          }
        );
        /* Webhook charge.refunded will unpublish; also mark intent refunded if webhook lags. */
        await admin
          .from("ad_package_payments")
          .update({ status: "refunded" })
          .eq("id", row.id)
          .eq("status", "paid");
        if (row.ad_id) {
          await admin
            .from("ads")
            .update({ status: "ended", financial_phase: "archived" })
            .eq("id", row.ad_id)
            .eq("listing_surface", "advertising");
        }
        return send(res, 200, {
          ok: true,
          action,
          refunded: true,
          refund_id: refund.id,
          refund_status: refund.status,
          amount_cents: refund.amount,
          currency: refund.currency,
          payment_intent_id: row.stripe_payment_intent_id,
          ads_payment_id: row.id,
          ad_id: row.ad_id,
          unpublished: Boolean(row.ad_id),
          charge_created: false,
          public_checkout_still_off: liveVerify.publicCheckoutStillOff(e)
        });
      } catch (err) {
        return send(res, 502, {
          ok: false,
          action,
          error: "stripe_refund_failed",
          detail: String((err && err.message) || "unknown").slice(0, 200),
          charge_created: false,
          note: "Do not retry a second charge. Report cause and ask Owner."
        });
      }
    }

    /* prepare */
    if (String((body && body.confirm) || "") !== liveVerify.CONFIRM_PHRASE) {
      return send(res, 403, {
        ok: false,
        action,
        error: "confirm_phrase_required",
        charge_created: false
      });
    }
    const readiness = liveVerify.liveVerifyReadiness(e);
    if (!readiness.ok) {
      return send(res, 403, {
        ok: false,
        action,
        error: "ads_live_verify_not_ready",
        blockers: readiness.blockers,
        charge_created: false
      });
    }
    try {
      const { cardPaymentsAllowed } = require("./real-payments.cjs");
      if (!cardPaymentsAllowed(e)) {
        return send(res, 403, {
          ok: false,
          action,
          error: "REAL_PAYMENTS_PAUSED",
          charge_created: false,
          note: "Live verify prepare refused while real card payments are paused — avoids charge without webhook apply."
        });
      }
    } catch (_rpErr) {
      return send(res, 503, {
        ok: false,
        action,
        error: "real_payments_gate_unavailable",
        charge_created: false
      });
    }
    const oneShot = await liveVerify.assertOneShotNotAlreadyCharged(admin);
    if (!oneShot.ok) {
      if (oneShot.error === "live_verify_checkout_already_open") {
        let stripe;
        try {
          stripe = getStripe();
        } catch (_stripeErr) {
          return send(res, 503, {
            ok: false,
            action,
            error: "stripe_unavailable",
            charge_created: false
          });
        }
        const resolved = await liveVerify.resolveExistingLiveVerifyCheckout({
          stripe,
          admin,
          paymentId: oneShot.payment_id,
          stripeSessionId: oneShot.stripe_session_id
        });
        if (resolved.action === "reuse") {
          const pkg = liveVerify.basicPackage();
          return send(res, 200, {
            ok: true,
            action,
            reused_existing_session: true,
            checkout_url: resolved.checkout_url,
            session_id: resolved.session_id,
            livemode: Boolean(resolved.livemode),
            amount_eur: pkg.eur,
            amount_cents: pkg.cents,
            package: { id: pkg.id, sku: pkg.sku },
            payment_intent_id: resolved.payment_id,
            session_status: resolved.session_status,
            payment_status: resolved.payment_status,
            expires_at: resolved.expires_at,
            customer_country: liveVerify.ALLOWED_COUNTRY,
            customer_type: liveVerify.ALLOWED_CUSTOMER_TYPE,
            auto_renew: false,
            automatic_tax: false,
            public_checkout_still_off: true,
            charge_created: false,
            interactive_card_entry_required: true,
            note:
              "Existing open Stripe Checkout Session rehydrated via session.url (not success_url/cancel_url). Complete ONE Italy BASIC ≤€4.99 payment on Stripe-hosted page."
          });
        }
        if (resolved.action === "already_charged") {
          return send(res, resolved.status || 409, {
            ok: false,
            action,
            error: resolved.error,
            payment_id: resolved.payment_id,
            stripe_session_id: resolved.stripe_session_id || null,
            stripe_payment_intent_id: resolved.stripe_payment_intent_id || null,
            note: resolved.note || null,
            charge_created: false
          });
        }
        if (resolved.action === "replace") {
          /* Expired/unusable open row cancelled — fall through to create a
             replacement Session. Paid rows never reach here. */
        } else {
          return send(res, resolved.status || 409, {
            ok: false,
            action,
            error: resolved.error || "live_verify_checkout_already_open",
            payment_id: resolved.payment_id || oneShot.payment_id,
            stripe_session_id:
              resolved.stripe_session_id || oneShot.stripe_session_id || null,
            note: resolved.note || oneShot.note || null,
            charge_created: false
          });
        }
      } else {
        return send(res, oneShot.status || 409, oneShot);
      }
    }

    const seeded = await liveVerify.ensureLiveVerifyAd(admin, auth.user.id);
    if (!seeded.ok) {
      return send(res, 500, {
        ok: false,
        action,
        error: seeded.error || "could_not_create_verify_ad",
        charge_created: false
      });
    }
    const ad = seeded.ad;
    const pkg = liveVerify.basicPackage();
    const intentInsert = await admin
      .from("ad_package_payments")
      .insert({
        ad_id: ad.id,
        user_id: auth.user.id,
        package_id: pkg.id,
        sku: pkg.sku,
        amount_cents: pkg.cents,
        currency: "EUR",
        duration_days: pkg.duration_days,
        status: "created",
        auto_renew: false,
        tariff_version_code: TARIFF_VERSION_CODE,
        customer_country: liveVerify.ALLOWED_COUNTRY,
        customer_type: liveVerify.ALLOWED_CUSTOMER_TYPE,
        vat_id: null,
        livemode: true,
        purpose: liveVerify.PURPOSE
      })
      .select("id")
      .single();
    if (intentInsert.error || !intentInsert.data) {
      const detail = String(
        (intentInsert.error && intentInsert.error.message) ||
          "could_not_create_payment_intent"
      );
      const conflict =
        /duplicate|unique|live_verify_oneshot/i.test(detail) ||
        String((intentInsert.error && intentInsert.error.code) || "") === "23505";
      return send(res, conflict ? 409 : 500, {
        ok: false,
        action,
        error: conflict
          ? "live_verify_oneshot_conflict"
          : detail.slice(0, 200),
        charge_created: false,
        note: conflict
          ? "DB one-shot unique index refused a parallel Live verify intent."
          : null
      });
    }
    await admin
      .from("ads")
      .update({ financial_phase: "pay" })
      .eq("id", ad.id)
      .eq("listing_surface", "advertising");

    const built = liveVerify.buildLiveVerifyCheckoutSessionParams({
      env: e,
      origin: publicOrigin,
      userId: auth.user.id,
      customerEmail: auth.user.email || null,
      adId: ad.id,
      paymentIntentId: intentInsert.data.id
    });
    if (!built.ok) {
      await admin
        .from("ad_package_payments")
        .update({ status: "cancelled" })
        .eq("id", intentInsert.data.id);
      return send(res, built.status || 403, {
        ok: false,
        action,
        error: built.error,
        blockers: built.blockers || null,
        charge_created: false
      });
    }
    try {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.create(built.params, {
        idempotencyKey: built.idempotencyKey
      });
      if (!liveVerify.isStripeHostedCheckoutUrl(session && session.url)) {
        await admin
          .from("ad_package_payments")
          .update({ status: "failed" })
          .eq("id", intentInsert.data.id);
        return send(res, 502, {
          ok: false,
          action,
          error: "stripe_checkout_url_invalid",
          session_id: session && session.id ? session.id : null,
          charge_created: false,
          note:
            "Refused to return success_url/cancel_url/HAVKAR paths as checkout_url. Session.url missing or not checkout.stripe.com."
        });
      }
      await admin
        .from("ad_package_payments")
        .update({
          status: "checkout_open",
          stripe_session_id: session.id,
          livemode: Boolean(session.livemode)
        })
        .eq("id", intentInsert.data.id);
      return send(res, 200, {
        ok: true,
        action,
        reused_existing_session: false,
        checkout_url: session.url,
        session_id: session.id,
        livemode: Boolean(session.livemode),
        amount_eur: built.price_eur,
        amount_cents: pkg.cents,
        package: { id: pkg.id, sku: pkg.sku },
        ad_id: ad.id,
        payment_intent_id: intentInsert.data.id,
        customer_country: liveVerify.ALLOWED_COUNTRY,
        customer_type: liveVerify.ALLOWED_CUSTOMER_TYPE,
        auto_renew: false,
        automatic_tax: false,
        public_checkout_still_off: true,
        charge_created: false,
        interactive_card_entry_required: true,
        note:
          "Stripe Checkout Session created. Owner must complete ONE Italy BASIC ≤€4.99 payment on Stripe-hosted page, then full refund. Public Ads Checkout stays OFF."
      });
    } catch (err) {
      await admin
        .from("ad_package_payments")
        .update({ status: "failed" })
        .eq("id", intentInsert.data.id);
      return send(res, 502, {
        ok: false,
        action,
        error: "stripe_checkout_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false,
        note: "Do not retry a second charge without Owner review of the failure cause."
      });
    }
  }

  if (action === "ads_checkout_test_proof") {
    const {
      runAdsCheckoutTestProofs,
      CONFIRM_PHRASE
    } = require("./havkar-ads-checkout-test-proof.cjs");
    let preview = false;
    try {
      const { isPreviewRuntime } = require("./stripe-runtime.cjs");
      preview = Boolean(isPreviewRuntime(e));
    } catch (_previewErr) {
      preview = false;
    }
    /* Mirror Events Price-probe: Production requires Primary Owner; Preview may
       run with confirm phrase alone. Never accept body secret overrides on Production. */
    if (!preview) {
      if (typeof authenticateUser !== "function") {
        return send(res, 401, {
          ok: false,
          action,
          error: "Authentication required",
          charge_created: false,
          live_arming: false
        });
      }
      const auth = await authenticateUser(req);
      if (!auth.user) {
        return send(res, 401, {
          ok: false,
          action,
          error: auth.error || "Authentication required",
          charge_created: false,
          live_arming: false
        });
      }
      let isOwner = false;
      try {
        if (typeof isPrimaryHavkarOwner === "function") {
          isOwner = Boolean(await isPrimaryHavkarOwner(auth.user.id));
        }
      } catch (_ownerErr) {
        isOwner = false;
      }
      if (!isOwner) {
        return send(res, 403, {
          ok: false,
          action,
          error: "owner_required",
          charge_created: false,
          live_arming: false,
          note: "Primary Owner required for Ads checkout test-proof outside Preview."
        });
      }
    }
    if (String((body && body.confirm) || "") !== CONFIRM_PHRASE) {
      return send(res, 403, {
        ok: false,
        action,
        error: "confirm_phrase_required",
        charge_created: false,
        live_arming: false
      });
    }
    const proofEnv = { ...e };
    const overrideKey = String(
      (body && body.test_stripe_secret_key) || ""
    ).trim();
    if (overrideKey) {
      if (!preview) {
        return send(res, 403, {
          ok: false,
          action,
          error: "test_secret_override_forbidden_on_production",
          charge_created: false,
          live_arming: false
        });
      }
      if (!overrideKey.startsWith("sk_test_")) {
        return send(res, 403, {
          ok: false,
          action,
          error: "live_secret_refused",
          charge_created: false,
          live_arming: false
        });
      }
      proofEnv.STRIPE_SECRET_KEY = overrideKey;
    }
    const outcome = await runAdsCheckoutTestProofs({
      env: proofEnv,
      confirm: body && body.confirm
    });
    /* Do not echo confirm phrase on success responses. */
    if (outcome && outcome.confirm_phrase) delete outcome.confirm_phrase;
    return send(res, outcome.ok ? 200 : outcome.status || 403, outcome);
  }

  if (action === "ads_package_owner_prerequisites") {
    return sendOwnerReport(() => ({
      ok: true,
      action,
      ...ownerPrerequisites(e),
      status_snapshot: adsBillingStatus(e)
    }));
  }

  if (action === "ads_payment_capability") {
    const capability = buildPaymentCapabilityMatrix(e);
    return send(
      res,
      200,
      (await callerIsOwner()) ? capability : publicPaymentCapability(capability)
    );
  }

  if (action === "ads_tariff_checkout_status") {
    const gates = adsBillingStatus(e).gates;
    const tariffVersion =
      (body && body.tariff_version) || {
        status: gates.all_price_ids_present ? "approved" : "draft",
        checkout_enabled: Boolean(gates.checkout_enabled && gates.sales_enabled)
      };
    const gate = evaluateTariffCheckoutGate(tariffVersion, e);
    return send(res, 200, {
      ...gate,
      tariff_version_code: TARIFF_VERSION_CODE,
      price_ids_configured_count: gates.price_ids_configured_count,
      armed: gates.armed,
      charge_created: false
    });
  }

  if (action === "ads_package_checkout") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, {
        ok: false,
        error: auth.error || "Authentication required",
        charge_created: false
      });
    }

    const packageId = String(
      (body && (body.package_id || body.package || body.sku)) || ""
    ).trim();
    const adId = Number(body && body.ad_id);
    const pkg = packageById(packageId);
    if (!pkg) {
      return send(res, 400, {
        ok: false,
        error: "unknown_package",
        charge_created: false
      });
    }
    if (pkg.contractual_only) {
      return send(res, 403, {
        ok: false,
        error: "enterprise_contractual_only",
        charge_created: false
      });
    }
    if (!Number.isSafeInteger(adId) || adId <= 0) {
      return send(res, 400, {
        ok: false,
        error: "valid_ad_id_required",
        charge_created: false
      });
    }

    let admin = null;
    try {
      admin = getSupabaseAdmin();
    } catch (_err) {
      return send(res, 503, {
        ok: false,
        error: "supabase_unavailable",
        charge_created: false
      });
    }

    const loaded = await admin
      .from("ads")
      .select("id,user_id,listing_surface,status,financial_phase")
      .eq("id", adId)
      .eq("listing_surface", "advertising")
      .maybeSingle();
    const ad = loaded && loaded.data;
    if (!ad || String(ad.user_id) !== String(auth.user.id)) {
      return send(res, 404, {
        ok: false,
        error: "advertisement_not_found",
        charge_created: false
      });
    }

    const phase = String(ad.financial_phase || "").toLowerCase();
    if (phase === "publish") {
      return send(res, 409, {
        ok: false,
        error: "already_published",
        charge_created: false
      });
    }
    if (!["tariff", "pay"].includes(phase)) {
      return send(res, 409, {
        ok: false,
        error: "ad_not_in_payable_phase",
        financial_phase: phase || null,
        charge_created: false,
        note: "Owner content approve must move the ad to tariff before payment."
      });
    }

    // Double-charge / parallel-session guard: refuse paid OR open intents.
    const prior = await admin
      .from("ad_package_payments")
      .select("id,status,stripe_session_id")
      .eq("ad_id", adId)
      .eq("package_id", pkg.id)
      .in("status", ["paid", "created", "checkout_open"])
      .order("id", { ascending: false })
      .limit(5);
    const priorRows = (prior && prior.data) || [];
    if (priorRows.some((r) => String(r.status) === "paid")) {
      return send(res, 409, {
        ok: false,
        error: "already_paid_package",
        charge_created: false,
        note: "No double charge — package already paid for this advertisement."
      });
    }
    const openIntent = priorRows.find((r) =>
      ["created", "checkout_open"].includes(String(r.status))
    );
    if (openIntent) {
      return send(res, 409, {
        ok: false,
        error: "checkout_already_open",
        charge_created: false,
        payment_intent_id: openIntent.id,
        stripe_session_id: openIntent.stripe_session_id || null,
        note: "An open Checkout intent already exists for this ad+package — refuse parallel Sessions."
      });
    }

    const customerCountry = String(
      (body && (body.customer_country || body.country)) || ""
    ).trim();
    const customerType = String(
      (body && (body.customer_type || body.type)) || ""
    ).trim();
    const vatId = String(
      (body && (body.vat_id || body.vat || body.tax_id)) || ""
    ).trim();
    const companyName = String(
      (body &&
        (body.company_name ||
          body.legal_name ||
          body.business_name ||
          body.company)) ||
        ""
    )
      .trim()
      .slice(0, 180);
    const codiceDestinatario = String(
      (body &&
        (body.codice_destinatario ||
          body.customer_sdi_code ||
          body.sdi_code)) ||
        ""
    ).trim();
    const customerPec = String(
      (body && (body.customer_pec || body.pec || body.pec_destinatario)) || ""
    ).trim();
    const {
      normalizeAdsInvoiceRouting
    } = require("./havkar-has129-einvoice-ui.cjs");
    const routingPrecheck = normalizeAdsInvoiceRouting({
      customer_type: customerType,
      customer_country: customerCountry,
      codice_destinatario: codiceDestinatario,
      customer_pec: customerPec
    });
    if (customerType && !routingPrecheck.ok) {
      return send(res, 400, {
        ok: false,
        error: routingPrecheck.error,
        charge_created: false,
        audit: routingPrecheck.audit || null,
        note:
          "Codice Destinatario / PEC validation failed (B2C default 0000000 only; Italian B2B needs Codice or PEC)."
      });
    }

    const intentInsert = await admin
      .from("ad_package_payments")
      .insert({
        ad_id: adId,
        user_id: auth.user.id,
        package_id: pkg.id,
        sku: pkg.sku,
        amount_cents: pkg.cents,
        currency: "EUR",
        duration_days: pkg.duration_days,
        status: "created",
        auto_renew: false,
        tariff_version_code: TARIFF_VERSION_CODE,
        customer_country: customerCountry || null,
        customer_type: customerType || null,
        vat_id: vatId || null,
        company_name: companyName || null
      })
      .select("id")
      .single();

    if (intentInsert.error || !intentInsert.data) {
      return send(res, 500, {
        ok: false,
        error:
          (intentInsert.error && intentInsert.error.message) ||
          "could_not_create_payment_intent",
        charge_created: false
      });
    }

    await admin
      .from("ads")
      .update({ financial_phase: "pay" })
      .eq("id", adId)
      .eq("listing_surface", "advertising");

    const built = buildCheckoutSessionParams({
      env: e,
      origin: publicOrigin,
      userId: auth.user.id,
      customerEmail: auth.user.email || null,
      packageId: pkg.id,
      adId,
      paymentIntentId: intentInsert.data.id,
      explicitRenewConsent: Boolean(body && body.auto_renew),
      customerCountry,
      customerType,
      vatId: vatId || null,
      companyName: companyName || null,
      codiceDestinatario: codiceDestinatario || null,
      customerPec: customerPec || null
    });

    if (!built.ok) {
      await admin
        .from("ad_package_payments")
        .update({ status: "cancelled" })
        .eq("id", intentInsert.data.id);
      return send(res, built.status || 403, {
        ok: false,
        action,
        error: built.error,
        charge_created: false,
        ...((await callerIsOwner())
          ? {
              owner_prerequisites:
                built.owner_prerequisites || ownerPrerequisites(e)
            }
          : {}),
        note: built.note || null,
        audit: built.audit || null
      });
    }
    /* PII stays in Stripe metadata only until dedicated DB columns exist (no migration in HAS-129). */

    if (!String((e && e.STRIPE_SECRET_KEY) || "").trim()) {
      return send(res, 503, {
        ok: false,
        error: "stripe_not_configured",
        charge_created: false
      });
    }

    try {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.create(built.params, {
        idempotencyKey: built.idempotencyKey
      });
      await admin
        .from("ad_package_payments")
        .update({
          status: "checkout_open",
          stripe_session_id: session.id
        })
        .eq("id", intentInsert.data.id);

      return send(res, 200, {
        ok: true,
        action,
        checkout_url: session.url,
        session_id: session.id,
        mode: session.mode,
        package: built.package,
        price_eur: built.price_eur,
        payment_intent_id: intentInsert.data.id,
        charge_created: false,
        note:
          "Stripe Checkout Session created. Customer consents and pays on Stripe-hosted page. Exact duration; no auto-renew.",
        security: built.security
      });
    } catch (err) {
      await admin
        .from("ad_package_payments")
        .update({ status: "failed" })
        .eq("id", intentInsert.data.id);
      return send(res, 502, {
        ok: false,
        error: "stripe_checkout_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false
      });
    }
  }

  if (action === "ads_package_register_catalog") {
    /* Temporary Owner control-plane (same pattern as Delivery register_catalog).
       Flag must stay false except the brief Price-create window. Prefer Owner auth
       when a Bearer token is present; flag alone is allowed only while armed. */
    if (
      String((e && e.HAVKAR_ADS_REGISTER_CATALOG) || "")
        .toLowerCase() !== "true"
    ) {
      return send(res, 403, {
        ok: false,
        action,
        error: "register_catalog_flag_off",
        charge_created: false,
        note: "Set HAVKAR_ADS_REGISTER_CATALOG=true temporarily to create Stripe Products/Prices for Owner FINAL Ads packages."
      });
    }
    const authHeader =
      req &&
      req.headers &&
      (req.headers.authorization || req.headers.Authorization);
    if (authHeader && typeof authenticateUser === "function") {
      const auth = await authenticateUser(req);
      if (!auth.user) {
        return send(res, 401, {
          ok: false,
          error: auth.error || "Authentication required",
          charge_created: false
        });
      }
      let isOwner = false;
      try {
        if (typeof isPrimaryHavkarOwner === "function") {
          isOwner = Boolean(await isPrimaryHavkarOwner(auth.user.id));
        }
      } catch (_ownerErr) {
        isOwner = false;
      }
      if (!isOwner) {
        return send(res, 403, {
          ok: false,
          error: "owner_required",
          charge_created: false,
          note: "Bearer present but not primary Owner."
        });
      }
    }
    if (!String((e && e.STRIPE_SECRET_KEY) || "").trim()) {
      return send(res, 503, {
        ok: false,
        error: "stripe_not_configured",
        charge_created: false
      });
    }
    try {
      const stripe = getStripe();
      const outcome = await registerStripeCatalog({ stripe, env: e });
      return send(res, outcome.ok ? 200 : 502, outcome);
    } catch (err) {
      return send(res, 502, {
        ok: false,
        error: "register_catalog_failed",
        detail: String((err && err.message) || "unknown").slice(0, 200),
        charge_created: false
      });
    }
  }

  return null;
}

module.exports = {
  isAdsBillingAction,
  handleAdsBillingAction
};
