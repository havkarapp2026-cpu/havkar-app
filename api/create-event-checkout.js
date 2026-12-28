import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import {
  cardPaymentsAllowed,
  stripeSecretMode,
  stripeTestCheckoutAllowed
} from "../lib/real-payments.cjs";
import {
  describeExternalBankPayoutReadiness,
  isBlockingExternalBankStatus
} from "../lib/stripe-bank-status.cjs";
import {
  marketplaceCardSplit,
  buildMarketplaceDestinationCheckoutParams,
  createRecipientAccountV2,
  createMarketplaceConnectAccount,
  retrieveMarketplaceConnectAccount,
  createRecipientAccountOnboardingLink,
  connectAccountFlagsFromV2,
  connectOnboardingStatusFromAccount,
  sanitizeConnectRequirements
} from "../lib/marketplace-connect.cjs";
import { REQUIRED_WEBHOOK_EVENTS } from "../lib/stripe-webhook-processor.cjs";
import {
  allowedStripeFiatCurrencies,
  normalizeStripeFiatCurrency
} from "../lib/stripe-fiat-currency.cjs";
import {
  evaluateStellarCheckout,
  buildXlmQuote,
  verifyStellarSettlement,
  xlmFromEur,
  quoteFeesForFlow,
  normalizeNetwork,
  refuseTestnetInProduction
} from "../lib/stellar-checkout.cjs";
import {
  canonicalSubjectId,
  findEarlierPayment,
  reuseOpenQuote,
  insertNewQuote,
  startPayment
} from "../lib/stellar-earlier-quote.cjs";
let stripeClient = null;
let supabaseAdminClient = null;

async function loadJobsServicesPayments() {
  return import("../lib/jobs-services-payments.cjs");
}

async function loadJobBilling() {
  return import("../havkar-job-billing.js");
}

async function fetchDisplayXlmFromEur(buyerPaysEur) {
  const rateRes = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=eur&include_last_updated_at=true",
    { headers: { Accept: "application/json" } }
  );
  if (!rateRes.ok) {
    return { ok: false, error: "Exchange rate provider unavailable." };
  }
  const rateBody = await rateRes.json();
  const eurPer = Number(rateBody && rateBody.stellar && rateBody.stellar.eur);
  const updated = Number(
    rateBody && rateBody.stellar && rateBody.stellar.last_updated_at
  );
  if (!Number.isFinite(eurPer) || eurPer <= 0 || !buyerPaysEur) {
    return { ok: false, error: "Exchange rate missing." };
  }
  return {
    ok: true,
    display_only: true,
    payable: false,
    amount_xlm: xlmFromEur(buyerPaysEur, eurPer),
    eur_per_xlm: eurPer,
    network_fee_xlm: "0.00001",
    rate_as_of: Number.isFinite(updated)
      ? new Date(updated * 1000).toISOString()
      : null,
    rate_source: "coingecko:stellar:eur"
  };
}

function getStripe() {
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }

  return stripeClient;
}

function getSupabaseAdmin() {
  if (!supabaseAdminClient) {
    const { isPreviewRuntime } = require("../lib/stripe-runtime.cjs");
    let supabaseUrl = process.env.SUPABASE_URL;
    let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    // Preview must authenticate and write against Staging only.
    if (isPreviewRuntime(process.env)) {
      supabaseUrl =
        process.env.HAVKAR_STAGING_SUPABASE_URL ||
        "https://keglioewbkgdabsizvys.supabase.co";
      serviceRoleKey = process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY || "";
      let host = "";
      try {
        host = new URL(String(supabaseUrl || "")).host;
      } catch (_err) {
        host = "";
      }
      if (
        !serviceRoleKey ||
        host !== "keglioewbkgdabsizvys.supabase.co" ||
        host === "gispovnciifgikvgpzck.supabase.co"
      ) {
        throw new Error("preview_must_not_use_production_supabase");
      }
    }

    supabaseAdminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }

  return supabaseAdminClient;
}

function isOwnershipRequest(req) {
  const action = String(req && req.body && req.body.action || "");
  const url = String(req && req.url || "");

  return Boolean(
    req && req.query && req.query.havkarAction === "ownership"
    || url.indexOf("stellar-ownership") !== -1
    || action === "ownership_challenge"
    || action === "ownership_verify"
    || action === "ownership_status"
  );
}

function isMainnetOwnershipRequest(req) {
  const action = String(req && req.body && req.body.action || "");
  const url = String(req && req.url || "");

  return Boolean(
    (req && req.query && req.query.havkarAction === "mainnetOwnership") ||
      url.indexOf("stellar-mainnet-ownership") !== -1 ||
      action === "mainnet_ownership_challenge" ||
      action === "mainnet_ownership_verify" ||
      action === "mainnet_ownership_status"
  );
}

function isAdBoostCheckoutRequest(req) {
  const action = String(req && req.body && req.body.action || "");
  const url = String(req && req.url || "");

  return Boolean(
    req && req.query && req.query.havkarAction === "adBoost"
    || url.indexOf("create-ad-boost-checkout") !== -1
    || action === "ad_boost_checkout"
  );
}

function isPaymentStatusRequest(req) {
  const action = String(req && req.body && req.body.action || "");
  const url = String(req && req.url || "");

  return Boolean(
    req && req.query && req.query.havkarAction === "paymentStatus"
    || url.indexOf("payment-activation-status") !== -1
    || action === "payment_activation_status"
  );
}

function isJobsXlmAutoSettleRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "jobsXlmAutoSettle") ||
      url.indexOf("jobs-xlm-auto-settle") !== -1 ||
      action === "jobs_xlm_auto_settle"
  );
}

function isStripeSandboxPayoutE2eRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "stripeSandboxPayoutE2e") ||
      url.indexOf("stripe-sandbox-payout-e2e") !== -1 ||
      action === "stripe_sandbox_payout_e2e"
  );
}

function isXlmInvoiceRequest(req) {
  const action = String(req && req.body && req.body.action || "");
  const url = String(req && req.url || "");

  return Boolean(
    (req && req.query && req.query.havkarAction === "xlmInvoice") ||
      url.indexOf("xlm-invoice") !== -1 ||
      action === "xlm_invoice"
  );
}

function marketplaceConnectAction(req) {
  return String(
    (req && req.body && req.body.action) ||
      (req && req.query && req.query.action) ||
      ""
  );
}

function isMarketplaceConnectRequest(req) {
  const action = marketplaceConnectAction(req);
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "marketplaceConnect") ||
      url.indexOf("marketplace-connect") !== -1 ||
      action === "marketplace_connect_onboard" ||
      action === "marketplace_connect_status" ||
      action === "marketplace_owner_seller_prep" ||
      action === "marketplace_connect_quote" ||
      action === "marketplace_buy_checkout" ||
      action === "marketplace_seller_public" ||
      action === "marketplace_public_readiness" ||
      action === "list_marketplace_card_orders"
  );
}

const PRIMARY_OWNER_USER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";

async function isPrimaryHavkarOwner(userId) {
  const id = String(userId || "").trim();
  if (!id) return false;
  if (id === PRIMARY_OWNER_USER_ID) return true;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("owner_identity")
      .select("user_id")
      .eq("user_id", id)
      .maybeSingle();
    // Table may live in havkar_private; REST may not expose it. Fall back to constant.
    if (!error && data && data.user_id) return true;
  } catch (_err) {
    /* ignore */
  }
  return false;
}

function ownerSellerPrepSteps(origin) {
  const base = String(origin || "https://havkar.online").replace(/\/$/, "");
  return {
    note:
      "KYC and bank details are entered only on Stripe-hosted pages. HAVKAR never asks for IBAN, card numbers, or Stripe secret keys in chat.",
    steps: [
      {
        id: 1,
        title: "Sign in as the primary Owner account",
        detail: "Sign in with the primary Owner account."
      },
      {
        id: 2,
        title: "Confirm Stripe secrets on the target Vercel environment",
        detail:
          "STRIPE_SECRET_KEY must be bound on Production (and Preview if testing there). If stripe_secret_configured=false in Connect status, bind the key in Vercel then redeploy."
      },
      {
        id: 3,
        title: "Open Buy & Sell Seller payout setup",
        url: base + "/buy-sell.html",
        detail:
          "Under the green Buy & Sell header (above Search), tap Start / continue Stripe Connect. Signed-in shortcut: header Connect chip left of the bell."
      },
      {
        id: 4,
        title: "Complete Stripe-hosted onboarding",
        detail:
          "Enter legal identity and bank account only on the Stripe secure page. Return URL: buy-sell.html?connect=return"
      },
      {
        id: 5,
        title: "Refresh until charges_enabled=true",
        detail:
          "Webhook account.updated updates marketplace_seller_connect_accounts. Confirm in Stripe Dashboard → Connect → Accounts."
      },
      {
        id: 6,
        title: "Optional XLM receive key",
        url: base + "/wallet.html",
        detail:
          "Register a Stellar receive public key only (never a seed). Fund the Mainnet account before live XLM."
      },
      {
        id: 7,
        title: "Marketplace public live payments",
        detail:
          "HAVKAR_MARKETPLACE_PUBLIC_LIVE_PAYMENTS=true arms public Buy & Sell card checkout after seller Connect is charges_enabled. Seller KYC still required per seller."
      }
    ],
    stripe_dashboard_connect:
      "https://dashboard.stripe.com/connect/accounts",
    stripe_dashboard_webhooks: "https://dashboard.stripe.com/webhooks",
    required_webhook_events: REQUIRED_WEBHOOK_EVENTS.slice()
  };
}

/** Customer-facing marketplace live checkout stays OFF until Owner sets this exact flag. */
function marketplacePublicLivePaymentsAllowed(env) {
  const source = env || process.env;
  return source.HAVKAR_MARKETPLACE_PUBLIC_LIVE_PAYMENTS === "true";
}

function eventCardCheckoutAllowed(body) {
  if (cardPaymentsAllowed()) {
    return { allowed: true, mode: "live_or_armed" };
  }
  if (
    stripeTestCheckoutAllowed() &&
    body &&
    body.test_mode === true
  ) {
    return { allowed: true, mode: "stripe_test" };
  }
  return { allowed: false, mode: "paused" };
}

function isOwnerEur1CheckoutRequest(req) {
  try {
    const {
      isOwnerEur1Request
    } = require("../lib/owner-eur1-checkout.cjs");
    return isOwnerEur1Request(req);
  } catch {
    return false;
  }
}

function isFinanceApiRequest(req) {
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "finance") ||
      url.indexOf("havkarAction=finance") !== -1 ||
      url.indexOf("/api/finance") !== -1
  );
}

function isPecWorkerRequest(req) {
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "pecWorker") ||
      url.indexOf("havkarAction=pecWorker") !== -1 ||
      url.indexOf("/api/havkar-pec-worker") !== -1
  );
}

function isChatNotifyRequest(req) {
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "chatNotify") ||
      url.indexOf("havkarAction=chatNotify") !== -1 ||
      url.indexOf("/api/chat-notify") !== -1
  );
}

function isMessengerCallsRequest(req) {
  const url = String((req && req.url) || "");
  const action = String((req && req.body && req.body.action) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "messengerCalls") ||
      url.indexOf("havkarAction=messengerCalls") !== -1 ||
      url.indexOf("/api/messenger-calls") !== -1 ||
      action.indexOf("messenger_calls_") === 0
  );
}

function isMessengerSocialRequest(req) {
  const url = String((req && req.url) || "");
  const action = String((req && req.body && req.body.action) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "messengerSocial") ||
      url.indexOf("havkarAction=messengerSocial") !== -1 ||
      url.indexOf("/api/messenger-social") !== -1 ||
      action.indexOf("messenger_social_") === 0
  );
}

function isHealthRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  // Payment-method catalogs for Doctors/Pharmacies belong to global-payments.
  if (action === "health_payment_methods") {
    return false;
  }
  return Boolean(
    (req && req.query && req.query.havkarAction === "health") ||
      url.indexOf("/api/health") !== -1 ||
      url.indexOf("havkarAction=health") !== -1 ||
      action.indexOf("health_") === 0
  );
}

function isTravelLifeRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const qAction = String((req && req.query && req.query.action) || "");
  const url = String((req && req.url) || "");
  const viaRewrite = Boolean(
    (req && req.query && req.query.havkarAction === "travelLife") ||
      url.indexOf("/api/travel-life") !== -1 ||
      url.indexOf("havkarAction=travelLife") !== -1
  );
  const travelAction = Boolean(
    action === "resolve_share" ||
      action === "dispatch_reminders" ||
      action === "travel_life_status" ||
      qAction === "resolve_share" ||
      qAction === "dispatch_reminders" ||
      qAction === "travel_life_status"
  );
  return viaRewrite || travelAction;
}

function isTravelPlusRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "travelPlus") ||
      url.indexOf("havkarAction=travelPlus") !== -1 ||
      action === "travel_plus_checkout" ||
      action === "travel_plus_portal" ||
      action === "travel_plus_entitlement" ||
      action === "travel_plus_owner_prerequisites" ||
      (action === "travel_plus_status" &&
        url.indexOf("/api/map-travel-plus-status") === -1)
  );
}

function isDeliveryBillingRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "deliveryBilling") ||
      url.indexOf("havkarAction=deliveryBilling") !== -1 ||
      action === "delivery_subscription_checkout" ||
      action === "delivery_subscription_portal" ||
      action === "delivery_subscription_entitlement" ||
      action === "delivery_subscription_owner_prerequisites" ||
      action === "delivery_subscription_status" ||
      action === "delivery_billing_status" ||
      action === "delivery_subscription_register_catalog"
  );
}

function isAdsBillingRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "adsBilling") ||
      url.indexOf("havkarAction=adsBilling") !== -1 ||
      action === "ads_billing_status" ||
      action === "ads_package_catalog" ||
      action === "ads_package_owner_prerequisites" ||
      action === "ads_package_checkout" ||
      action === "ads_package_register_catalog" ||
      action === "ads_global_completion" ||
      action === "ads_sellability_matrix" ||
      action === "ads_payment_blockers_resolution" ||
      action === "ads_checkout_test_proof" ||
      action === "ads_evaluate_sellability" ||
      action === "ads_commercial_launch_readiness" ||
      action === "ads_invoicing_tax_compliance" ||
      action === "ads_has73_international_sales" ||
      action === "ads_live_payment_verify_status" ||
      action === "ads_live_payment_verify_prepare" ||
      action === "ads_live_payment_verify_refund" ||
      action === "ads_has59_refund_once"
  );
}

function isDeliveryTaxiRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "deliveryTaxi") ||
      url.indexOf("havkarAction=deliveryTaxi") !== -1 ||
      action === "delivery_taxi_completion" ||
      action === "delivery_vicant_status" ||
      action === "delivery_notification_honesty" ||
      action === "delivery_taxi_notify" ||
      action === "delivery_taxi_owner_list" ||
      action === "delivery_taxi_owner_review_doc" ||
      action === "delivery_taxi_owner_review_application" ||
      action === "delivery_taxi_owner_review_fleet" ||
      action === "delivery_taxi_owner_doc_url"
  );
}

function isCurrencyMatrixRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "currencyMatrix") ||
      url.indexOf("/api/currency-matrix") !== -1 ||
      action === "currency_matrix" ||
      action === "currency_quote" ||
      action === "currency_rails_status" ||
      action === "tickets_sales_readiness" ||
      action === "currency_payment_completion" ||
      action === "tile_final_close" ||
      action === "events_payment_methods" ||
      action === "events_final_completion" ||
      action === "events_payment_activation" ||
      action === "events_commission_quote" ||
      action === "events_has75_readiness" ||
      action === "events_has76_live_activation" ||
      action === "events_has77_finalization" ||
      action === "events_tax_invoice_honesty" ||
      action === "events_ticket_qr_verify" ||
      action === "delivery_global_completion" ||
      action === "delivery_payment_methods" ||
      action === "external_integrations_status"
  );
}

function isGlobalPaymentsRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "globalPayments") ||
      url.indexOf("/api/global-payments") !== -1 ||
      url.indexOf("havkarAction=globalPayments") !== -1 ||
      action === "global_payments_catalog" ||
      action === "global_payment_quote" ||
      action === "global_live_checkout" ||
      action === "ads_payment_methods" ||
      action === "ads_payment_capability" ||
      action === "ads_tariff_checkout_status" ||
      action === "ads_global_completion" ||
      action === "ads_sellability_matrix" ||
      action === "ads_payment_blockers_resolution" ||
      action === "ads_checkout_test_proof" ||
      action === "ads_evaluate_sellability" ||
      action === "ads_commercial_launch_readiness" ||
      action === "ads_invoicing_tax_compliance" ||
      action === "ads_has73_international_sales" ||
      action === "ads_live_payment_verify_status" ||
      action === "ads_live_payment_verify_prepare" ||
      action === "ads_live_payment_verify_refund" ||
      action === "ads_has59_refund_once" ||
      action === "business_payment_methods" ||
      action === "hotels_payment_methods" ||
      action === "ai_payment_methods" ||
      action === "health_payment_methods" ||
      action === "transport_payment_methods" ||
      action === "events_payment_methods" ||
      action === "events_final_completion" ||
      action === "events_payment_activation" ||
      action === "events_commission_quote" ||
      action === "events_has75_readiness" ||
      action === "events_has76_live_activation" ||
      action === "events_has77_finalization" ||
      action === "events_tax_invoice_honesty" ||
      action === "events_ticket_qr_verify" ||
      action === "events_connect_onboard" ||
      action === "events_connect_status" ||
      action === "events_stripe_price_probe" ||
      action === "delivery_global_completion" ||
      action === "delivery_payment_methods" ||
      action === "currency_payment_completion" ||
      action === "tile_final_close" ||
      action === "currency_capability_audit" ||
      action === "ai_entitlement_check"
  );
}
function isHotelsRequest(req) {
  const action = String((req && req.body && req.body.action) || "");
  const url = String((req && req.url) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "hotels") ||
      url.indexOf("/api/hotels") !== -1 ||
      url.indexOf("havkarAction=hotels") !== -1 ||
      action === "hotels_search" ||
      action === "hotels_status" ||
      action === "hotels_duffel_probe" ||
      action === "hotels_quote" ||
      action === "hotels_book" ||
      action === "hotels_cancel" ||
      action === "hotels_history" ||
      action === "hotels_owner_status" ||
      action === "hotels_payment_methods" ||
      action === "hotels_geocode" ||
      action === "hotels_stripe_currency_audit" ||
      action === "hotels_owner_rooms" ||
      action === "hotels_listing_detail" ||
      action === "hotels_payment_probe" ||
      action === "hotels_activation_status" ||
      action === "hotels_publish_readiness" ||
      action === "hotels_finance_proposal" ||
      action === "hotels_commission_quote" ||
      action === "hotels_connect_onboard" ||
      action === "hotels_admin_files" ||
      action === "hotels_settlement_scaffold"
  );
}

function mapLayersAction(req) {
  const url = String((req && req.url) || "");
  const action = String((req && req.query && req.query.havkarAction) || "");
  if (action === "mapRainRadar" || url.indexOf("/api/map-rain-radar") !== -1) {
    return "rain";
  }
  if (
    action === "mapPublicCameras" ||
    url.indexOf("/api/map-public-cameras") !== -1
  ) {
    return "cameras";
  }
  if (
    action === "mapLiveVideos" ||
    url.indexOf("/api/map-live-videos") !== -1
  ) {
    return "live_videos";
  }
  if (action === "mapTraffic" || url.indexOf("/api/map-traffic") !== -1) {
    return "traffic";
  }
  if (action === "mapTomTomSearch" || url.indexOf("/api/map-tomtom-search") !== -1) {
    return "tomtom_search";
  }
  if (action === "mapTomTomRouting" || url.indexOf("/api/map-tomtom-routing") !== -1) {
    return "tomtom_routing";
  }
  if (action === "mapMapsPlusStatus" || url.indexOf("/api/map-maps-plus-status") !== -1) {
    return "maps_plus_status";
  }
  if (action === "mapStreetView" || url.indexOf("/api/map-street-view") !== -1) {
    return "street_view";
  }
  if (
    action === "mapNearbySurroundings" ||
    url.indexOf("/api/map-nearby-surroundings") !== -1
  ) {
    return "nearby_surroundings";
  }
  if (action === "mapNearbyPois" || url.indexOf("/api/map-nearby-pois") !== -1) {
    return "nearby_pois";
  }
  if (action === "mapTripPlan" || url.indexOf("/api/map-trip-plan") !== -1) {
    return "trip_plan";
  }
  if (
    action === "mapTravelPlusStatus" ||
    url.indexOf("/api/map-travel-plus-status") !== -1
  ) {
    return "travel_plus_status";
  }
  if (action === "mapSmartGuide" || url.indexOf("/api/map-smart-guide") !== -1) {
    return "smart_guide";
  }
  return "";
}

function isMapLayersRequest(req) {
  return Boolean(mapLayersAction(req));
}


async function readXlmInvoice(req) {
  const intentId = String(
    (req.query && (req.query.intent || req.query.id)) ||
      (req.body && (req.body.intent || req.body.intent_id || req.body.id)) ||
      ""
  ).trim();

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      intentId
    )
  ) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INTENT_ID_INVALID",
      error: "A valid invoice id is required."
    };
  }

  const loaded = await getSupabaseAdmin()
    .from("marketplace_payment_intents")
    .select(
      "id,user_id,flow,amount,currency,network,status,expires_at,amount_xlm,eur_per_xlm,destination,memo,subject_id,created_at,tx_hash,settled_at,payer_account"
    )
    .eq("id", intentId)
    .maybeSingle();

  if (loaded && loaded.error) {
    throw loaded.error;
  }

  const intent = loaded && loaded.data;

  if (!intent) {
    return {
      ok: false,
      httpStatus: 404,
      code: "INVOICE_NOT_FOUND",
      error: "Invoice not found."
    };
  }

  let canVerify = false;
  let signedIn = false;

  try {
    const auth = await authenticateUser(req);

    if (auth && auth.user && auth.user.id) {
      signedIn = true;
      canVerify =
        intent.status === "unpaid" &&
        String(auth.user.id) === String(intent.user_id);
    }
  } catch (error) {
    canVerify = false;
  }

  return {
    ok: true,
    httpStatus: 200,
    paid: intent.status === "settled",
    order_paid: intent.status === "settled",
    payable: intent.status === "unpaid",
    can_verify: canVerify,
    signed_in: signedIn,
    id: intent.id,
    flow: intent.flow,
    amount: intent.amount,
    currency: intent.currency,
    network: intent.network,
    status: intent.status,
    expires_at: intent.expires_at,
    amount_xlm: intent.amount_xlm,
    eur_per_xlm: intent.eur_per_xlm,
    destination: intent.destination,
    memo: intent.memo,
    subject_id: intent.subject_id,
    created_at: intent.created_at,
    /* Before settlement the hash only marks a payment that was started. */
    tx_hash:
      intent.status === "settled" || intent.status === "refunded"
        ? intent.tx_hash || null
        : null,
    settled_at: intent.settled_at || null,
    payer_account: intent.status === "settled" ? intent.payer_account || null : null,
    horizon:
      intent.network === "mainnet"
        ? "https://horizon.stellar.org"
        : "https://horizon-testnet.stellar.org"
  };
}

async function buildPaymentActivationStatus() {
  const {
    stellarMainnetPaymentsEnabled,
    stellarMainnetLiveCollectionEnabled,
    mainnetReady,
    mainnetCustomerLiveReady,
    MAINNET_FLAG,
    MAINNET_LIVE_COLLECTION_FLAG,
    MAINNET_DESTINATION_ENV
  } = require("../lib/stellar-mainnet.cjs");
  const {
    handleMainnetWalletOwnership
  } = require("../lib/stellar-mainnet-ownership.cjs");
  const {
    describeCryptoGeoStatus
  } = require("../lib/crypto-geo-policy.cjs");
  const {
    describeSettlementModels
  } = require("../lib/stellar-settlement-models.cjs");

  const stripeMode = stripeSecretMode();

  const realEnabled = process.env.HAVKAR_REAL_PAYMENTS_ENABLED === "true";
  const cardsAllowed = cardPaymentsAllowed();
  const stellarMainnetFlag = stellarMainnetPaymentsEnabled();
  const stellarMainnetLive = stellarMainnetLiveCollectionEnabled();
  const stellarMainnetReady = mainnetReady();
  const stellarMainnetCustomerLive = mainnetCustomerLiveReady();
  const testnetDestinationConfigured = Boolean(
    String(
      process.env.HAVKAR_STELLAR_TESTNET_DESTINATION ||
        process.env.HAVKAR_STELLAR_TICKET_MERCHANT_PUBLIC_KEY ||
        ""
    ).trim()
  );

  const blockers = [];

  if (!cardsAllowed) {
    blockers.push(
      "Set HAVKAR_REAL_PAYMENTS_ENABLED=true only after legal/security checklist for card/Pi collection."
    );
    if (stripeMode === "live") {
      blockers.push(
        "Also set HAVKAR_STRIPE_LIVE_ENABLED=true for Stripe live-mode secrets."
      );
    } else {
      blockers.push(
        "Confirm Stripe key mode (test vs live) before charging customers."
      );
    }
  }

  const mainnetDestinationConfigured = Boolean(
    String(process.env.HAVKAR_STELLAR_MAINNET_DESTINATION || "").trim()
  );

  let mainnetOwnership = {
    verified: false,
    verified_at: null,
    method: null
  };

  try {
    const ownership = await handleMainnetWalletOwnership(
      { action: "mainnet_ownership_status" },
      {
        supabaseUrl: process.env.SUPABASE_URL,
        serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY
      }
    );

    if (ownership && ownership.ok) {
      mainnetOwnership = {
        verified: ownership.verified === true,
        verified_at: ownership.verified_at || null,
        method: ownership.method || null,
        pubkey: ownership.pubkey || null
      };
    }
  } catch (error) {
    mainnetOwnership = {
      verified: false,
      verified_at: null,
      method: null,
      error: "ownership_status_unavailable"
    };
  }

  if (!stellarMainnetReady) {
    if (!mainnetDestinationConfigured) {
      blockers.push(
        "Owner must provide the approved Stellar Mainnet receiving public key and set " +
          MAINNET_DESTINATION_ENV +
          " on Vercel Production (G... only; never a secret seed)."
      );
    } else if (!mainnetOwnership.verified) {
      blockers.push(
        "Prove LOBSTR control of the configured Mainnet destination at /mainnet-wallet-ownership.html (signMessage; no XLM required)."
      );
    }
    if (!stellarMainnetFlag) {
      blockers.push(
        "After ownership proof, set " +
          MAINNET_FLAG +
          "=true on Vercel Production, then redeploy."
      );
    }
  } else if (!stellarMainnetLive) {
    blockers.push(
      "Mainnet infrastructure is armed, but customer live collection stays off until Owner sets " +
        MAINNET_LIVE_COLLECTION_FLAG +
        "=true after final approval, then redeploys. Testnet XLM remains available."
    );
  }

  blockers.push(
    "XLM recurring/AI subscriptions remain unsupported — do not sell recurring access via one-time XLM."
  );
  blockers.push(
    "Refunds require an Owner-signed return payment from the merchant Mainnet account; server only verifies Horizon."
  );

  // Safe payout-bank summary only (bank name + last4). Never include IBAN/BIC.
  // Prefer GET /v1/account (own secret key). Restricted keys may omit banks.
  let payoutBank = {
    probed: false,
    default_eur: null
  };
  if (stripeMode === "live" || stripeMode === "test") {
    try {
      const stripe = getStripe();
      const accountId = String(
        process.env.STRIPE_ACCOUNT_ID || "acct_1UJwZZECWiUpELSP"
      ).trim();
      let account = null;
      try {
        account = await stripe.request({
          method: "GET",
          path: "/v1/account",
          params: { expand: ["external_accounts"] }
        });
      } catch (_ownAccountError) {
        account = await stripe.accounts.retrieve(accountId, {
          expand: ["external_accounts"]
        });
      }
      let banks = Array.isArray(account?.external_accounts?.data)
        ? account.external_accounts.data
        : [];
      if (!banks.length) {
        try {
          const listed = await stripe.accounts.listExternalAccounts(accountId, {
            object: "bank_account",
            limit: 10
          });
          banks = Array.isArray(listed?.data) ? listed.data : [];
        } catch (_listError) {
          banks = [];
        }
      }
      const eurDefault =
        banks.find(
          (b) =>
            b &&
            b.object === "bank_account" &&
            String(b.currency || "").toLowerCase() === "eur" &&
            b.default_for_currency === true
        ) ||
        banks.find(
          (b) =>
            b &&
            b.object === "bank_account" &&
            String(b.currency || "").toLowerCase() === "eur"
        ) ||
        null;
      // Restricted keys may omit company.tax_id_provided / vat_id_provided.
      // Treat omitted as null (unknown), never as false — false is only when
      // Stripe explicitly returns false.
      const taxRaw = account?.company?.tax_id_provided;
      const vatRaw = account?.company?.vat_id_provided;
      payoutBank = {
        probed: true,
        charges_enabled: account?.charges_enabled === true,
        payouts_enabled: account?.payouts_enabled === true,
        tax_id_provided:
          taxRaw === true ? true : taxRaw === false ? false : null,
        vat_id_provided:
          vatRaw === true ? true : vatRaw === false ? false : null,
        tax_vat_fields_readable: taxRaw === true || taxRaw === false,
        bank_accounts_visible: banks.length > 0,
        default_eur: eurDefault
          ? {
              bank_name: String(eurDefault.bank_name || ""),
              last4: String(eurDefault.last4 || ""),
              country: String(eurDefault.country || ""),
              currency: String(eurDefault.currency || "").toLowerCase(),
              default_for_currency: eurDefault.default_for_currency === true,
              status: String(eurDefault.status || "")
            }
          : null
      };
      if (payoutBank.default_eur) {
        const readiness = describeExternalBankPayoutReadiness(
          {
            status: payoutBank.default_eur.status,
            available_payout_methods: ["standard"]
          },
          {
            payouts_enabled: payoutBank.payouts_enabled === true,
            charges_enabled: payoutBank.charges_enabled === true
          }
        );
        payoutBank.default_eur.payout_readiness = readiness;
        if (
          payoutBank.default_eur.last4 !== "8455" ||
          !/revolut/i.test(payoutBank.default_eur.bank_name || "")
        ) {
          blockers.push(
            "Confirm Revolut Business EUR (last4 8455) remains the default Stripe payout bank."
          );
        } else if (isBlockingExternalBankStatus(payoutBank.default_eur.status)) {
          blockers.push(
            "Stripe payout bank Revolut …8455 is in a blocking status (" +
              payoutBank.default_eur.status +
              "). Replace bank details in Dashboard before relying on payouts."
          );
        } else if (!payoutBank.payouts_enabled) {
          blockers.push(
            "Stripe account payouts_enabled is false; scheduled Revolut payouts cannot run."
          );
        }
        // status=new is normal and not a blocker when payouts_enabled=true.
      } else if (!payoutBank.bank_accounts_visible) {
        // Restricted Production keys often cannot list external accounts.
        // Authoritative verification remains Stripe Dashboard / Owner MCP audit.
        payoutBank.note =
          "Bank list not readable with current Production Stripe key permissions; use Dashboard/MCP for last4 confirmation.";
      }
    } catch (error) {
      payoutBank = {
        probed: false,
        error: "payout_bank_probe_unavailable"
      };
    }
  }

  const {
    buildCurrencyRailsStatus
  } = require("../lib/payment-currency-rails.cjs");
  const {
    buildExternalIntegrationsStatus
  } = require("../lib/external-integrations-status.cjs");
  const currencyRails = buildCurrencyRailsStatus(process.env);
  const externalIntegrations = buildExternalIntegrationsStatus(process.env);

  return {
    ok: true,
    generated_at: new Date().toISOString(),
    customer_facing_collection: cardsAllowed ? "armed" : "paused",
    stellar_mainnet_collection: stellarMainnetReady ? "armed" : "paused",
    stellar_mainnet_customer_live: stellarMainnetCustomerLive
      ? "armed"
      : "paused",
    currency_rails: currencyRails,
    external_integrations: externalIntegrations,
    flags: {
      HAVKAR_REAL_PAYMENTS_ENABLED: realEnabled,
      HAVKAR_STRIPE_LIVE_ENABLED:
        process.env.HAVKAR_STRIPE_LIVE_ENABLED === "true",
      HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED: stellarMainnetFlag,
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: stellarMainnetLive,
      HAVKAR_HEALTH_LIVE_BILLING_ENABLED:
        process.env.HAVKAR_HEALTH_LIVE_BILLING_ENABLED === "true",
      HAVKAR_HOTELS_LIVE_BOOKING_ENABLED:
        process.env.HAVKAR_HOTELS_LIVE_BOOKING_ENABLED === "true",
      HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED:
        process.env.HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED === "true",
      HAVKAR_OMIO_API_ENABLED: process.env.HAVKAR_OMIO_API_ENABLED === "true",
      HAVKAR_TELEHEALTH_LIVE_ENABLED:
        process.env.HAVKAR_TELEHEALTH_LIVE_ENABLED === "true",
      STELLAR_MAINNET_PAYMENTS_ENABLED_SOURCE: true
    },
    stripe: {
      secret_key_mode: stripeMode,
      webhook_secret_configured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      allowed_fiat: allowedStripeFiatCurrencies().map((c) => c.toUpperCase()),
      live_collection_allowed: cardsAllowed,
      test_checkout_allowed: stripeTestCheckoutAllowed(),
      required_webhook_events: REQUIRED_WEBHOOK_EVENTS,
      payout_bank: payoutBank,
      marketplace_connect: {
        implemented: true,
        charge_pattern: "destination",
        buyer_fee_bps: 200,
        seller_fee_bps: 300,
        live_armed: cardsAllowed
      }
    },
    stellar: {
      testnet_destination_configured: testnetDestinationConfigured,
      testnet_customer_allowed: refuseTestnetInProduction("testnet") === null,
      mainnet_payments_enabled_in_source: true,
      mainnet_flag: stellarMainnetFlag,
      mainnet_live_collection: stellarMainnetLive,
      mainnet_destination_configured: mainnetDestinationConfigured,
      mainnet_ownership_verified: mainnetOwnership.verified === true,
      mainnet_ownership_verified_at: mainnetOwnership.verified_at,
      mainnet_ownership_method: mainnetOwnership.method,
      mainnet_ready: stellarMainnetReady,
      mainnet_customer_live: stellarMainnetCustomerLive,
      migration_20261109033000: "applied_or_reconciled",
      commissions: {
        marketplace_buyer_bps: 200,
        marketplace_seller_bps: 300,
        services_provider_bps: 1000
      },
      unsupported_flows: ["subscription", "recurring", "trade", "ai", "jobs"],
      supported_flows: ["marketplace", "services", "events"],
      crypto_geo: describeCryptoGeoStatus(),
      settlement_models: describeSettlementModels()
    },
    owner_activation_required:
      !cardsAllowed || !stellarMainnetCustomerLive,
    owner_actions: stellarMainnetCustomerLive
      ? []
      : [
          ...(mainnetDestinationConfigured
            ? []
            : [
                {
                  id: "provide_mainnet_destination",
                  required: true,
                  detail:
                    "Provide the approved HAVKAR Stellar Mainnet merchant receiving public key (G...). Do not send a secret seed."
                }
              ]),
          ...(mainnetOwnership.verified
            ? []
            : [
                {
                  id: "prove_mainnet_wallet_control",
                  required: true,
                  detail:
                    "Open /mainnet-wallet-ownership.html, connect LOBSTR with the configured destination account, and sign the server challenge (no XLM). Fallback: tiny outbound native payment with the exact memo shown on that page, then paste the Horizon tx hash."
                }
              ]),
          {
            id: "arm_mainnet_flag",
            required: !stellarMainnetFlag,
            detail:
              "After ownership proof, set HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED=true (exact) on Vercel Production and redeploy."
          },
          {
            id: "enable_mainnet_live_collection",
            required: stellarMainnetReady && !stellarMainnetLive,
            detail:
              "After final Owner approval of the XLM release branch, set HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION=true (exact) and redeploy. Until then customer Mainnet quotes stay refused; Testnet remains available."
          },
          {
            id: "smoke_settle",
            required: stellarMainnetCustomerLive,
            detail:
              "After stellar.mainnet_customer_live=true, run one tiny real Mainnet payment and confirm the intent settles with the Horizon tx hash."
          }
        ],
    blockers: blockers
  };
}

function sendError(res, status, message) {
  return res.status(status).json({
    ok: false,
    error: message,
  });
}

function normalizePrice(value) {
  if (value === null || value === undefined) {
    return null;
  }

  let text = String(value)
    .trim()
    .replace(/\s/g, "")
    .replace(/[€$£]/g, "");

  if (!text) {
    return null;
  }

  // UI historically stored free events as the word "Free".
  // Treat Free/gratis/0 as zero so free tickets still issue while card collection stays paused.
  if (/^(free|gratis|0+|0+[.,]0+)$/i.test(text)) {
    return 0;
  }

  if (/^\d+,\d{1,2}$/.test(text)) {
    text = text.replace(",", ".");
  }

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return null;
  }

  const amount = Number(text);

  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }

  return amount;
}

function safeQuantity(value) {
  const quantity = Number(value ?? 1);

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 20
  ) {
    return null;
  }

  return quantity;
}

function getOrigin(req) {
  const configuredOrigin =
    process.env.HAVKAR_APP_URL?.trim();

  if (configuredOrigin) {
    return configuredOrigin.replace(/\/+$/, "");
  }

  const forwardedHost =
    req.headers["x-forwarded-host"];

  const host =
    typeof forwardedHost === "string" && forwardedHost
      ? forwardedHost
      : req.headers.host;

  if (!host) {
    return "https://havkar.online";
  }

  const forwardedProto =
    req.headers["x-forwarded-proto"];

  const protocol =
    typeof forwardedProto === "string" && forwardedProto
      ? forwardedProto.split(",")[0].trim()
      : "https";

  return `${protocol}://${host}`;
}

function allowedCheckoutOrigin(req) {
  const origin = getOrigin(req);

  try {
    const url = new URL(origin);
    const host = url.hostname;
    const stagingHost =
      host === "staging.havkar.online" || host === "testnet.havkar.online";
    const havkarHost = host === "havkar.online"
      || host === "www.havkar.online"
      || host.endsWith(".havkar.online")
      || host === "havkar-app.vercel.app"
      || (host.endsWith(".vercel.app") && host.includes("havkar"));

    if (url.protocol === "https:" && havkarHost) {
      // Keep dedicated preview hosts; canonicalize Production aliases to apex.
      if (stagingHost) {
        return origin;
      }
      return "https://havkar.online";
    }
  } catch {
    /* Use the public site when the request host is not a HAVKAR host. */
  }

  return "https://havkar.online";
}

async function authenticateUser(req) {
  const authorization =
    req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    return {
      user: null,
      error: "Authentication required",
    };
  }

  const accessToken =
    authorization.slice(7).trim();

  if (!accessToken) {
    return {
      user: null,
      error: "Authentication required",
    };
  }

  const {
    data,
    error,
  } = await getSupabaseAdmin().auth.getUser(accessToken);

  if (error || !data?.user) {
    return {
      user: null,
      error: "Invalid or expired session",
    };
  }

  return {
    user: data.user,
    error: null,
  };
}

function generateTicketCode() {
  const raw = String(
    globalThis.crypto?.randomUUID?.() ||
      `${Date.now()}${Math.random()}`
  ).replace(/-/g, "");

  return raw.slice(0, 12).toUpperCase();
}

function normalizeTicketType(value, unitPrice) {
  const raw = String(value || "")
    .trim()
    .toLowerCase();

  if (
    raw === "vip" ||
    raw === "early" ||
    raw === "general" ||
    raw === "free"
  ) {
    return raw;
  }

  return Number(unitPrice) === 0 ? "free" : "general";
}

function holdExpiresAtIso(minutes = 30) {
  return new Date(
    Date.now() + Math.max(5, Number(minutes) || 30) * 60 * 1000
  ).toISOString();
}

async function countReservedTickets(eventId) {
  const admin = getSupabaseAdmin();
  const rpc = await admin.rpc("havkar_event_occupied_seats", {
    p_event_id: eventId
  });

  if (!rpc.error && rpc.data != null) {
    return Number(rpc.data) || 0;
  }

  // Fallback if RPC is unavailable: paid seats + active pending holds.
  const {
    data,
    error,
  } = await admin
    .from("event_tickets")
    .select("quantity,ticket_status,payment_status,hold_expires_at,cancelled_at")
    .eq("event_id", eventId);

  if (error) {
    throw error;
  }

  const now = Date.now();

  return (data || []).reduce((sum, row) => {
    if (row.cancelled_at) {
      return sum;
    }

    const qty = Number(row.quantity || 0);

    if (
      row.ticket_status === "valid" &&
      row.payment_status === "paid"
    ) {
      return sum + qty;
    }

    if (
      row.ticket_status === "pending" &&
      row.payment_status === "pending"
    ) {
      if (
        !row.hold_expires_at ||
        new Date(row.hold_expires_at).getTime() > now
      ) {
        return sum + qty;
      }
    }

    return sum;
  }, 0);
}

/**
 * Validate marketplace / services / events subjects before storing an unpaid quote.
 * Never invents prices. Never allows self-purchase marketplace quotes.
 */
async function loadMerchantStellarReceive(admin, ownerUserId) {
  const owner = String(ownerUserId || "").trim();

  if (!owner) {
    return null;
  }

  try {
    const loaded = await admin
      .from("stellar_receive_accounts")
      .select("public_key")
      .eq("user_id", owner)
      .maybeSingle();

    const key = String((loaded && loaded.data && loaded.data.public_key) || "").trim();

    if (/^G[A-Z2-7]{55}$/.test(key)) {
      return key;
    }
  } catch (_error) {
    // Table may not exist until Owner applies migration.
  }

  return null;
}

async function validateXlmQuoteSubject(admin, userId, decision, options) {
  const flow = String(decision.flow || "");
  const subjectId = String(decision.subject_id || "").trim();
  const ownerMicro = Boolean(options && options.ownerMicro);
  const ownerMicroAmountEur = Number(
    (options && options.ownerMicroAmountEur) || 1
  );

  if (!subjectId) {
    return {
      ok: false,
      status: 400,
      code: "SUBJECT_REQUIRED",
      error: "A subject_id is required for XLM checkout.",
      paid: false,
      order_paid: false,
      payable: false
    };
  }

  if (flow === "marketplace") {
    const listingId = Number(subjectId);

    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
      return {
        ok: false,
        status: 400,
        code: "SUBJECT_INVALID",
        error: "Marketplace subject_id must be a listing id.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const loaded = await admin
      .from("ads")
      .select("id,user_id,price,currency,status,listing_surface")
      .eq("id", listingId)
      .maybeSingle();

    const ad = loaded && loaded.data;

    if (!ad) {
      return {
        ok: false,
        status: 404,
        code: "LISTING_NOT_FOUND",
        error: "Marketplace listing was not found.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (String(ad.listing_surface || "") !== "marketplace") {
      return {
        ok: false,
        status: 409,
        code: "NOT_MARKETPLACE_LISTING",
        error: "XLM marketplace checkout is only for marketplace listings.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (String(ad.status || "").toLowerCase() !== "active") {
      return {
        ok: false,
        status: 409,
        code: "LISTING_NOT_ACTIVE",
        error: "Only active marketplace listings can be paid with XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (String(ad.user_id) === String(userId)) {
      return {
        ok: false,
        status: 403,
        code: "SELF_PURCHASE_FORBIDDEN",
        error: "You cannot pay yourself for your own listing.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const listed = Number(ad.price);

    if (!Number.isFinite(listed) || listed <= 0) {
      return {
        ok: false,
        status: 409,
        code: "LISTING_PRICE_INVALID",
        error: "The listing has no positive price for XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    /* XLM settlement is EUR-denominated. Convert listing presentment → EUR. */
    const listingCurrency = String(ad.currency || "EUR")
      .trim()
      .toUpperCase();
    let listedEur = listed;
    let fxMeta = {
      source: "identity",
      rate: 1,
      date: null
    };

    if (listingCurrency && listingCurrency !== "EUR") {
      if (listingCurrency === "XLM") {
        return {
          ok: false,
          status: 409,
          code: "LISTING_CURRENCY_INVALID",
          error: "Listing quotation currency cannot be XLM.",
          paid: false,
          order_paid: false,
          payable: false
        };
      }
      try {
        const { fetchEurRates } = require("../lib/havkar-fx-rates.cjs");
        const fx = await fetchEurRates();
        const rate = fx && fx.rates ? Number(fx.rates[listingCurrency]) : NaN;
        if (!Number.isFinite(rate) || rate <= 0) {
          return {
            ok: false,
            status: 409,
            code: "FX_UNAVAILABLE",
            error:
              "No verified FX rate to convert " +
              listingCurrency +
              " listing price to EUR for XLM quote.",
            paid: false,
            order_paid: false,
            payable: false
          };
        }
        listedEur = Math.round((listed / rate) * 100) / 100;
        fxMeta = {
          source: fx.source || null,
          source_url: fx.source_url || null,
          rate: rate,
          date: fx.date || null,
          fetched_at: fx.fetched_at || null
        };
      } catch (_fxErr) {
        return {
          ok: false,
          status: 503,
          code: "FX_PROVIDER_ERROR",
          error: "FX provider failed while converting listing price for XLM.",
          paid: false,
          order_paid: false,
          payable: false
        };
      }
    }

    const eurFees = quoteFeesForFlow("marketplace", listedEur);
    if (!eurFees) {
      return {
        ok: false,
        status: 409,
        code: "LISTING_PRICE_INVALID",
        error: "Could not quote marketplace fees for the EUR listing amount.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    /* Server-authoritative EUR fees — ignore client-sent listing-currency price. */
    decision.fees = eurFees;
    decision.listing_currency = listingCurrency;
    decision.listing_price = listed;
    decision.listing_price_eur = listedEur;
    decision.listing_fx = fxMeta;

    const merchantKey = await loadMerchantStellarReceive(admin, ad.user_id);

    return {
      ok: true,
      listing: ad,
      merchant_stellar_receive: merchantKey,
      listing_price_eur: listedEur,
      listing_fx: fxMeta
    };
  }

  if (flow === "services") {
    const serviceId = Number(subjectId);

    if (!Number.isSafeInteger(serviceId) || serviceId <= 0) {
      return {
        ok: false,
        status: 400,
        code: "SUBJECT_INVALID",
        error: "Services subject_id must be a service id.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const loaded = await admin
      .from("services")
      .select("id,provider_id,price,price_type,status")
      .eq("id", serviceId)
      .maybeSingle();

    const service = loaded && loaded.data;

    if (!service) {
      return {
        ok: false,
        status: 404,
        code: "SERVICE_NOT_FOUND",
        error: "Service was not found for XLM checkout.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (String(service.provider_id) === String(userId)) {
      return {
        ok: false,
        status: 403,
        code: "SELF_PURCHASE_FORBIDDEN",
        error: "You cannot pay yourself for your own service.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (
      service.status != null &&
      String(service.status).toLowerCase() !== "active"
    ) {
      return {
        ok: false,
        status: 409,
        code: "SERVICE_NOT_ACTIVE",
        error: "Only active services can be paid with XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const priceType = String(service.price_type || "").toLowerCase();

    if (["hour", "day", "week", "month"].indexOf(priceType) !== -1) {
      return {
        ok: false,
        status: 403,
        code: "XLM_RECURRING_UNSUPPORTED",
        error: "Recurring service pricing cannot be settled with one-time XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const listed = Number(service.price);

    if (!Number.isFinite(listed) || listed <= 0) {
      return {
        ok: false,
        status: 409,
        code: "SERVICE_PRICE_INVALID",
        error: "The service has no positive one-time price for XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (Number(decision.fees.price) !== listed) {
      return {
        ok: false,
        status: 409,
        code: "PRICE_MISMATCH",
        error: "Quoted price does not match the current service price.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const merchantKey = await loadMerchantStellarReceive(
      admin,
      service.provider_id
    );

    return {
      ok: true,
      service: service,
      merchant_stellar_receive: merchantKey
    };
  }

  if (flow === "events") {
    const eventId = Number(subjectId);

    if (!Number.isSafeInteger(eventId) || eventId <= 0) {
      return {
        ok: false,
        status: 400,
        code: "SUBJECT_INVALID",
        error: "Events subject_id must be an event id.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const loaded = await admin
      .from("events")
      .select("id,price,status,max_attendees")
      .eq("id", eventId)
      .maybeSingle();

    const event = loaded && loaded.data;

    if (!event) {
      return {
        ok: false,
        status: 404,
        code: "EVENT_NOT_FOUND",
        error: "Event was not found for XLM checkout.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    const listed = Number(event.price);

    if (!Number.isFinite(listed) || listed <= 0) {
      return {
        ok: false,
        status: 409,
        code: "EVENT_PRICE_INVALID",
        error: "The event has no positive one-time price for XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    if (Number(decision.fees.price) !== listed) {
      return {
        ok: false,
        status: 409,
        code: "PRICE_MISMATCH",
        error: "Quoted price does not match the current event price.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }

    return { ok: true, event: event };
  }

  if (flow === "jobs_listing") {
    const jobId = String(subjectId || "").trim();
    if (!jobId) {
      return {
        ok: false,
        status: 400,
        code: "SUBJECT_INVALID",
        error: "jobs_listing subject_id must be a job id.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    const loaded = await admin
      .from("jobs")
      .select(
        "id,user_id,status,plan,monthly_fee,employer_kind,title"
      )
      .eq("id", jobId)
      .maybeSingle();
    const job = loaded && loaded.data;
    if (!job) {
      return {
        ok: false,
        status: 404,
        code: "JOB_NOT_FOUND",
        error: "Job listing was not found for XLM checkout.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    if (String(job.user_id) !== String(userId)) {
      return {
        ok: false,
        status: 403,
        code: "JOB_OWNER_REQUIRED",
        error: "Only the listing owner can pay for Jobs publication with XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    if (String(job.employer_kind || "ordinary") === "company") {
      return {
        ok: false,
        status: 400,
        code: "CORPORATE_XLM_UNSUPPORTED",
        error:
          "Corporate monthly Jobs subscriptions renew on Stripe only. XLM cannot start automatic renewals.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    if (String(job.status) !== "pending_payment") {
      return {
        ok: false,
        status: 409,
        code: "JOB_NOT_PENDING_PAYMENT",
        error: "Only pending_payment ordinary listings can be paid with XLM.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    const listed = Number(job.monthly_fee);
    const billingModXlm = await loadJobBilling();
    const jobBillingXlm = billingModXlm.default || billingModXlm;
    const ordinaryPlan =
      jobBillingXlm.ORDINARY_PLANS &&
      jobBillingXlm.ORDINARY_PLANS[String(job.plan || "")];
    const expectedCents = ordinaryPlan
      ? ordinaryPlan.cents
      : jobBillingXlm.ordinaryAmountCents
        ? jobBillingXlm.ordinaryAmountCents(job.plan)
        : null;
    if (
      expectedCents == null ||
      !Number.isFinite(listed) ||
      Math.round(listed * 100) !== Number(expectedCents)
    ) {
      return {
        ok: false,
        status: 409,
        code: "JOB_PRICE_INVALID",
        error:
          "Jobs XLM amount must match an approved ordinary prepaid plan (Basic/Professional/Business).",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    if (ownerMicro) {
      // Catalog monthly_fee stays at the public plan price; only the Owner
      // micro quote may use the €1.00 test amount.
      if (Number(decision.fees.price) !== ownerMicroAmountEur) {
        return {
          ok: false,
          status: 409,
          code: "OWNER_MICRO_PRICE_MISMATCH",
          error:
            "Owner Jobs micro XLM quote must use the approved €1.00 test amount.",
          paid: false,
          order_paid: false,
          payable: false
        };
      }
    } else if (Number(decision.fees.price) !== listed) {
      return {
        ok: false,
        status: 409,
        code: "PRICE_MISMATCH",
        error: "Quoted price does not match the current Jobs listing fee.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    if (String(process.env.HAVKAR_JOB_PAYMENTS_ENABLED || "") !== "true") {
      return {
        ok: false,
        status: 403,
        code: "JOBS_PAYMENTS_OFF",
        error:
          "Jobs live payments are not armed. Advertisement NOT activated.",
        paid: false,
        order_paid: false,
        payable: false
      };
    }
    return { ok: true, job: job, owner_micro: ownerMicro };
  }

  return {
    ok: false,
    status: 400,
    code: "XLM_FLOW_UNSUPPORTED",
    error: "Unsupported XLM flow.",
    paid: false,
    order_paid: false,
    payable: false
  };
}

async function respondEarlierPayment(res, userId, earlier) {
  if (earlier.state !== "paid") {
    return res.status(earlier.response.status).json(earlier.response);
  }

  const fulfilled = await fulfillSettledXlmIntent(
    getSupabaseAdmin(),
    userId,
    earlier.intent.id
  );

  return res.status(200).json({
    ...earlier.response,
    ticket_id: fulfilled.ticket_id || null,
    ticket_code: fulfilled.ticket_code || null,
    fulfillment: fulfilled.fulfillment || null,
    fulfillment_error: fulfilled.error || null
  });
}

/**
 * After Horizon verifies an XLM settlement, create the domain object
 * for supported one-time flows. Never invents a ticket for unpaid quotes.
 */
async function fulfillSettledXlmIntent(admin, userId, intentId) {
  const loaded = await admin
    .from("marketplace_payment_intents")
    .select("id,user_id,flow,status,subject_id,amount,currency,tx_hash,network")
    .eq("id", intentId)
    .eq("user_id", userId)
    .maybeSingle();

  const intent = loaded && loaded.data;

  if (!intent || intent.status !== "settled") {
    return { ticket_id: null, fulfillment: null, error: null };
  }

  const testnetRefusal = refuseTestnetInProduction(intent.network);

  if (testnetRefusal) {
    return { ticket_id: null, fulfillment: null, error: testnetRefusal.error };
  }

  const flow = String(intent.flow || "");

  if (flow === "marketplace") {
    const listingId = Number(intent.subject_id);

    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
      return {
        ticket_id: null,
        fulfillment: null,
        error: "Marketplace subject is missing on the settled quote."
      };
    }

    const updated = await admin
      .from("ads")
      .update({ status: "ended" })
      .eq("id", listingId)
      .eq("listing_surface", "marketplace")
      .eq("status", "active")
      .select("id,status")
      .maybeSingle();

    if (!updated.data || String(updated.data.status) !== "ended") {
      return {
        ticket_id: null,
        fulfillment: "marketplace_intent",
        listing_id: listingId,
        error:
          "Settlement was verified. Listing could not be marked ended (already ended or unavailable)."
      };
    }

    return {
      ticket_id: null,
      fulfillment: "marketplace_listing_ended",
      listing_id: listingId,
      error: null
    };
  }

  if (flow === "services") {
    return {
      ticket_id: null,
      fulfillment: "services_intent",
      service_id: intent.subject_id || null,
      payment_reference: intent.tx_hash || null,
      network: intent.network || null,
      error: null
    };
  }

  if (flow === "jobs_listing") {
    const jobId = String(intent.subject_id || "").trim();
    if (!jobId) {
      return {
        ticket_id: null,
        fulfillment: null,
        error: "Jobs subject is missing on the settled quote."
      };
    }
    const billingMod = await loadJobBilling();
    const jobBilling = billingMod.default || billingMod;
    const expiry = jobBilling.nextOrdinaryExpiry
      ? jobBilling.nextOrdinaryExpiry(Date.now(), null)
      : { ok: true, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString() };
    if (!expiry.ok) {
      return {
        ticket_id: null,
        fulfillment: "jobs_listing_intent",
        job_id: jobId,
        error: "Could not compute Jobs listing expiry after XLM settlement."
      };
    }
    const updated = await admin
      .from("jobs")
      .update({
        status: "active",
        expires_at: expiry.expiresAt
      })
      .eq("id", jobId)
      .eq("user_id", userId)
      .eq("status", "pending_payment")
      .select("id,status,expires_at")
      .maybeSingle();
    if (!updated.data || String(updated.data.status) !== "active") {
      return {
        ticket_id: null,
        fulfillment: "jobs_listing_intent",
        job_id: jobId,
        error:
          "XLM settlement verified. Listing could not be activated (already active or unavailable)."
      };
    }
    return {
      ticket_id: null,
      fulfillment: "jobs_listing_activated",
      job_id: jobId,
      expires_at: updated.data.expires_at,
      error: null
    };
  }

  if (flow !== "events") {
    return {
      ticket_id: null,
      fulfillment: "intent_only",
      error: null
    };
  }

  const eventId = Number(intent.subject_id);
  const paymentProvider =
    String(intent.network || "") === "mainnet"
      ? "stellar_mainnet"
      : "stellar_testnet";

  if (!Number.isSafeInteger(eventId) || eventId <= 0) {
    return {
      ticket_id: null,
      fulfillment: null,
      error: "Event subject is missing on the settled quote."
    };
  }

  const findTicket = () =>
    admin
      .from("event_tickets")
      .select("id,ticket_code")
      .eq("user_id", userId)
      .eq("event_id", eventId)
      .eq("payment_provider", paymentProvider)
      .eq("payment_reference", intent.tx_hash)
      .limit(1)
      .maybeSingle();
  const existing = await findTicket();

  if (existing.error) {
    return {
      ticket_id: null,
      fulfillment: null,
      error: "Settlement was verified but the event ticket could not be read."
    };
  }

  if (existing && existing.data && existing.data.id) {
    return {
      ticket_id: existing.data.id,
      ticket_code: existing.data.ticket_code || null,
      fulfillment: "event_ticket",
      error: null
    };
  }

  const eventLoaded = await admin
    .from("events")
    .select("id,price,max_attendees,status")
    .eq("id", eventId)
    .maybeSingle();

  const event = eventLoaded && eventLoaded.data;

  if (!event) {
    return {
      ticket_id: null,
      fulfillment: null,
      error: "Settled quote refers to a missing event."
    };
  }

  const maxAttendees =
    event.max_attendees == null
      ? null
      : Number(event.max_attendees);

  if (maxAttendees !== null) {
    const reserved = await countReservedTickets(eventId);

    if (reserved + 1 > maxAttendees) {
      return {
        ticket_id: null,
        fulfillment: null,
        error:
          "Event capacity was reached after settlement. Contact support with the Stellar tx hash."
      };
    }
  }

  const unitPrice = Number(event.price || intent.amount || 0);
  /* The same payment always gets the same code and ticket codes are unique, so
     two checks that run at once cannot issue two tickets for one payment. */
  const ticketCode = require("crypto")
    .createHash("sha256")
    .update("havkar-xlm-ticket|" + intent.id)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
  const inserted = await admin
    .from("event_tickets")
    .insert({
      user_id: userId,
      event_id: eventId,
      quantity: 1,
      unit_price: unitPrice,
      currency: String(intent.currency || "EUR").toUpperCase(),
      total_amount: Number(intent.amount || unitPrice),
      payment_status: "paid",
      ticket_status: "valid",
      payment_provider: paymentProvider,
      payment_reference: intent.tx_hash,
      paid_at: new Date().toISOString(),
      ticket_code: ticketCode,
      ticket_type: normalizeTicketType(null, unitPrice),
      hold_expires_at: null
    })
    .select("id,ticket_code")
    .single();

  if (inserted.error && String(inserted.error.code) === "23505") {
    const issued = await findTicket();

    if (issued.data && issued.data.id) {
      return {
        ticket_id: issued.data.id,
        ticket_code: issued.data.ticket_code || null,
        fulfillment: "event_ticket",
        error: null
      };
    }
  }

  if (inserted.error || !inserted.data) {
    return {
      ticket_id: null,
      fulfillment: null,
      error: "Settlement was verified but the event ticket could not be stored."
    };
  }

  await admin.from("event_ticket_events").insert({
    ticket_id: inserted.data.id,
    event_id: eventId,
    actor_user_id: userId,
    action: "issue_xlm",
    detail: {
      ticket_code: inserted.data.ticket_code,
      payment_provider: paymentProvider,
      tx_hash: intent.tx_hash
    }
  });

  return {
    ticket_id: inserted.data.id,
    ticket_code: inserted.data.ticket_code || ticketCode,
    fulfillment: "event_ticket",
    error: null
  };
}

// Allow Preview Metered TURN selfcheck to wait for official ~2 min credential propagation.
export const config = {
  maxDuration: 300
};

export default async function handler(req, res) {
  const gateAction = String((req && req.query && req.query.havkarAction) || "");
  if (gateAction === "notFound") {
    const fs = require("fs");
    const path = require("path");
    const file = path.join(process.cwd(), "404.html");
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (!fs.existsSync(file)) {
      return res.end("Not found");
    }
    return res.end(fs.readFileSync(file, "utf8"));
  }
  if (gateAction === "gatedPage" || gateAction === "pageAccess") {
    const {
      authorizePage,
      readPageHtml,
      loaderHtml,
      isGatedPage,
      cookieHeader,
      bearerFromReq
    } = require("../lib/havkar-page-gate.cjs");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (gateAction === "pageAccess") {
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ ok: false, error: "method_not_allowed" });
      }
      const page = String((req.body && req.body.page) || "").trim();
      if (!isGatedPage(page)) {
        return res.status(404).json({ ok: false, error: "not_gated" });
      }
      const auth = await authorizePage(req, page);
      if (!auth.ok) {
        return res.status(auth.status || 403).json({ ok: false, error: auth.error });
      }
      res.setHeader("Set-Cookie", cookieHeader(bearerFromReq(req)));
      return res.status(200).json({ ok: true, role: auth.role });
    }
    const page = String((req.query && req.query.page) || "").trim();
    if (!isGatedPage(page)) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.end("Not found");
    }
    const auth = await authorizePage(req, page);
    if (!auth.ok) {
      res.statusCode = auth.status === 403 ? 403 : 401;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(loaderHtml(page));
    }
    const html = readPageHtml(page);
    if (!html) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.end("Not found");
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(html);
  }

  if (isMapLayersRequest(req)) {
    const kind = mapLayersAction(req);
    const allowsPost =
      kind === "tomtom_search" ||
      kind === "tomtom_routing" ||
      kind === "trip_plan" ||
      kind === "smart_guide";
    if (req.method !== "GET" && !(allowsPost && req.method === "POST")) {
      res.setHeader("Allow", allowsPost ? "GET, POST" : "GET");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      if (kind === "rain") {
        const mod = await import("../lib/map-rain-radar.mjs");
        return await mod.default(req, res);
      }
      if (kind === "cameras") {
        const mod = await import("../lib/map-public-cameras.mjs");
        return await mod.default(req, res);
      }
      if (kind === "live_videos") {
        const mod = await import("../lib/map-live-videos.mjs");
        return await mod.default(req, res);
      }
      if (kind === "tomtom_search") {
        const mod = await import("../lib/map-tomtom-search.mjs");
        return await mod.default(req, res);
      }
      if (kind === "tomtom_routing") {
        const mod = await import("../lib/map-tomtom-routing.mjs");
        return await mod.default(req, res);
      }
      if (kind === "maps_plus_status") {
        const mod = await import("../lib/map-maps-plus-status.mjs");
        return await mod.default(req, res);
      }
      if (kind === "street_view") {
        const mod = await import("../lib/map-street-view.mjs");
        return await mod.default(req, res);
      }
      if (kind === "nearby_surroundings") {
        const mod = await import("../lib/map-nearby-surroundings.mjs");
        return await mod.default(req, res);
      }
      if (kind === "nearby_pois") {
        const mod = await import("../lib/map-nearby-pois.mjs");
        return await mod.default(req, res);
      }
      if (kind === "trip_plan") {
        const mod = await import("../lib/map-trip-plan.mjs");
        return await mod.default(req, res);
      }
      if (kind === "travel_plus_status") {
        const mod = await import("../lib/map-travel-plus-status.mjs");
        return await mod.default(req, res);
      }
      if (kind === "smart_guide") {
        const mod = await import("../lib/map-smart-guide.mjs");
        return await mod.default(req, res);
      }
      const mod = await import("../lib/map-traffic.mjs");
      return await mod.default(req, res);
    } catch (error) {
      console.error("HAVKAR map layers API error:", error && error.message);
      return sendError(res, 500, "Map layers API failed");
    }
  }

  if (isPecWorkerRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const { handler: pecWorkerHandler } = require("../lib/havkar-pec-worker-api.cjs");
      return await pecWorkerHandler(req, res);
    } catch (error) {
      console.error("HAVKAR PEC worker API error:", error && error.message);
      return sendError(res, 500, "PEC worker API failed");
    }
  }

  if (isFinanceApiRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const { handler: financeHandler } = require("../lib/havkar-finance-api.cjs");
      return await financeHandler(req, res);
    } catch (error) {
      console.error("HAVKAR finance API error:", error && error.message);
      return sendError(res, 500, "Finance API failed");
    }
  }

  if (isChatNotifyRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const { handler: chatNotifyHandler } = require("../lib/havkar-chat-notify-api.cjs");
      return await chatNotifyHandler(req, res);
    } catch (error) {
      console.error("HAVKAR chat notify API error:", error && error.message);
      return sendError(res, 500, "Chat notify API failed");
    }
  }

  if (isMessengerCallsRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        handler: messengerCallsHandler
      } = require("../lib/havkar-messenger-calls-api.cjs");
      return await messengerCallsHandler(req, res);
    } catch (error) {
      console.error("HAVKAR messenger calls API error:", error && error.message);
      return sendError(res, 500, "Messenger calls API failed");
    }
  }

  if (isMessengerSocialRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        handler: messengerSocialHandler
      } = require("../lib/havkar-messenger-social-api.cjs");
      return await messengerSocialHandler(req, res);
    } catch (error) {
      console.error("HAVKAR messenger social API error:", error && error.message);
      return sendError(res, 500, "Messenger social API failed");
    }
  }

  if (isHealthRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const { handler: healthHandler } = require("../lib/havkar-health-api.cjs");
      return await healthHandler(req, res);
    } catch (error) {
      console.error("HAVKAR health API error:", error && error.message);
      return sendError(res, 500, "Health API failed");
    }
  }

  if (isPaymentStatusRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }

    const { stripIceSecrets } = require("../lib/telehealth-adapter.cjs");
    return res.status(200).json(stripIceSecrets(await buildPaymentActivationStatus()));
  }

  if (isJobsXlmAutoSettleRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        autoSettleJobsXlmIntents,
        authorizeAutoSettleRequest
      } = require("../lib/jobs-xlm-auto-settle.cjs");
      const cronAuth = authorizeAutoSettleRequest(req, process.env);
      const intentId = String(
        (req.body && req.body.intent_id) ||
          (req.query && req.query.intent_id) ||
          ""
      ).trim();
      let userId = null;
      let mode = cronAuth.mode;
      if (!cronAuth.ok) {
        const {
          user,
          error: authError
        } = await authenticateUser(req);
        if (authError || !user) {
          return res.status(401).json({
            ok: false,
            code: "AUTH_REQUIRED",
            error:
              "Cron secret or signed-in user is required for Jobs XLM auto-settle."
          });
        }
        userId = user.id;
        mode = "user";
      }
      const sweep = await autoSettleJobsXlmIntents(getSupabaseAdmin(), {
        userId: userId,
        intentId: intentId || null,
        fetchImpl: fetch,
        env: process.env
      });
      return res.status(200).json({
        ok: sweep.ok === true,
        mode: mode,
        scanned: sweep.scanned,
        settled: sweep.settled,
        activated: sweep.activated,
        results: sweep.results,
        error: sweep.error || null
      });
    } catch (autoSettleErr) {
      console.error(
        "jobs xlm auto-settle failed",
        autoSettleErr && autoSettleErr.message
      );
      return res.status(500).json({
        ok: false,
        code: "AUTO_SETTLE_ERROR",
        error: "Jobs XLM auto-settle could not complete."
      });
    }
  }

  // Global catalog covers marketplace, jobs, services, AI, ads, events, etc.
  // Live charging stays Owner-gated via refuseLiveCheckout — quotes only by default.
  const globalBodyAction = String((req.body && req.body.action) || "");
  const isJobsServicesPaymentAction =
    req.method === "POST" &&
    (globalBodyAction === "jobs_payment_methods" ||
      globalBodyAction === "services_payment_methods" ||
      globalBodyAction === "jobs_quote" ||
      globalBodyAction === "jobs_checkout" ||
      globalBodyAction === "jobs_owner_micro_checkout" ||
      globalBodyAction === "jobs_subscription_checkout" ||
      globalBodyAction === "jobs_company_verify" ||
      globalBodyAction === "jobs_company_list_review" ||
      globalBodyAction === "jobs_company_submit_review" ||
      globalBodyAction === "services_quote" ||
      globalBodyAction === "services_buy_checkout" ||
      globalBodyAction === "services_provider_status" ||
      globalBodyAction === "services_request_completion" ||
      globalBodyAction === "services_confirm_completion" ||
      globalBodyAction === "services_review_create" ||
      globalBodyAction === "services_complaint_create" ||
      globalBodyAction === "services_categories" ||
      globalBodyAction === "services_connect_onboard" ||
      globalBodyAction === "services_owner_panel" ||
      globalBodyAction === "services_category_upsert" ||
      globalBodyAction === "services_provider_set_verification" ||
      globalBodyAction === "services_complaint_resolve" ||
      globalBodyAction === "services_refund_prepare" ||
      globalBodyAction === "services_geo_search" ||
      String(globalBodyAction || "").indexOf("services_") === 0);
  if (isGlobalPaymentsRequest(req) && !isJobsServicesPaymentAction) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const payments = await import("../lib/havkar-global-payments.cjs");
      const moduleCatalog =
        payments.moduleCatalog || payments.default?.moduleCatalog;
      const buildGlobalPaymentQuote =
        payments.buildGlobalPaymentQuote ||
        payments.default?.buildGlobalPaymentQuote;
      const refuseLiveCheckout =
        payments.refuseLiveCheckout || payments.default?.refuseLiveCheckout;
      const modulePayments = await import("../lib/havkar-module-payments.cjs");
      const action = String(
        (req.query && req.query.action) ||
          (req.body && req.body.action) ||
          "global_payments_catalog"
      );
      if (action === "global_live_checkout") {
        const refused = refuseLiveCheckout((req.body && req.body.method) || null);
        return res.status(refused.status || 403).json(refused);
      }
      if (action === "global_payment_quote") {
        const quoted = await buildGlobalPaymentQuote(req.body || {});
        return res.status(quoted.status || (quoted.ok ? 200 : 400)).json(quoted);
      }
      if (action === "ads_payment_methods") {
        return res.status(200).json(modulePayments.adsPaymentMethods(process.env));
      }
      if (
        action === "ads_payment_capability" ||
        action === "ads_tariff_checkout_status" ||
        action === "ads_billing_status" ||
        action === "ads_package_catalog" ||
        action === "ads_global_completion" ||
        action === "ads_sellability_matrix" ||
        action === "ads_payment_blockers_resolution" ||
        action === "ads_checkout_test_proof" ||
        action === "ads_evaluate_sellability" ||
        action === "ads_commercial_launch_readiness" ||
        action === "ads_invoicing_tax_compliance" ||
        action === "ads_has73_international_sales" ||
        action === "ads_live_payment_verify_status" ||
        action === "ads_live_payment_verify_prepare" ||
        action === "ads_live_payment_verify_refund" ||
        action === "ads_has59_refund_once"
      ) {
        const { handleAdsBillingAction } = require("../lib/ads-billing-api.cjs");
        const body = req.body && typeof req.body === "object" ? req.body : {};
        const handled = await handleAdsBillingAction({
          action,
          req,
          res,
          body,
          env: process.env,
          authenticateUser,
          getStripe,
          getSupabaseAdmin,
          publicOrigin: allowedCheckoutOrigin(req),
          isPrimaryHavkarOwner
        });
        if (handled === null) {
          return sendError(res, 400, "Unknown Ads billing action");
        }
        return;
      }
      if (action === "business_payment_methods") {
        return res
          .status(200)
          .json(modulePayments.businessPaymentMethods(process.env));
      }
      if (action === "hotels_payment_methods") {
        return res
          .status(200)
          .json(modulePayments.hotelsPaymentMethods(process.env));
      }
      if (action === "ai_payment_methods") {
        return res.status(200).json(modulePayments.aiPaymentMethods(process.env));
      }
      if (action === "health_payment_methods") {
        return res
          .status(200)
          .json(modulePayments.healthPaymentMethods(process.env));
      }
      if (action === "transport_payment_methods") {
        return res
          .status(200)
          .json(modulePayments.transportPaymentMethods(process.env));
      }
      if (action === "events_payment_methods") {
        const {
          eventsPaymentMethods
        } = require("../lib/havkar-events-final-completion.cjs");
        return res.status(200).json(eventsPaymentMethods(process.env));
      }
      if (action === "events_final_completion") {
        const {
          eventsFinalCompletion
        } = require("../lib/havkar-events-final-completion.cjs");
        return res.status(200).json(eventsFinalCompletion(process.env));
      }
      if (action === "delivery_global_completion") {
        const {
          deliveryGlobalCompletion
        } = require("../lib/havkar-delivery-global-completion.cjs");
        return res.status(200).json(deliveryGlobalCompletion(process.env));
      }
      if (action === "delivery_payment_methods") {
        const {
          deliveryPaymentMethods
        } = require("../lib/havkar-delivery-global-completion.cjs");
        return res.status(200).json(deliveryPaymentMethods(process.env));
      }
      if (action === "events_payment_activation") {
        const {
          eventsPaymentActivation
        } = require("../lib/havkar-events-final-completion.cjs");
        return res.status(200).json(eventsPaymentActivation(process.env));
      }

      if (action === "events_has75_readiness") {
        const {
          eventsHas75Readiness
        } = require("../lib/havkar-events-has75-readiness.cjs");
        let organizerReady = false;
        try {
          const admin = getSupabaseAdmin();
          const ready = await admin
            .from("marketplace_seller_connect_accounts")
            .select("stripe_account_id")
            .eq("charges_enabled", true)
            .eq("payouts_enabled", true)
            .limit(1);
          organizerReady =
            !ready.error &&
            Array.isArray(ready.data) &&
            ready.data.length > 0;
        } catch (_e) {
          organizerReady = false;
        }
        return res.status(200).json(
          eventsHas75Readiness(process.env, {
            organizer_destination_ready: organizerReady
          })
        );
      }
      if (action === "events_has76_live_activation") {
        const {
          eventsHas76LiveActivation
        } = require("../lib/havkar-events-live-activation.cjs");
        let eligible = [];
        try {
          const admin = getSupabaseAdmin();
          const ready = await admin
            .from("marketplace_seller_connect_accounts")
            .select(
              "user_id,stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
            )
            .eq("charges_enabled", true)
            .eq("payouts_enabled", true);
          if (!ready.error && Array.isArray(ready.data)) {
            eligible = ready.data.map(function (row) {
              return {
                user_id: row.user_id,
                stripe_account_id: row.stripe_account_id,
                charges_enabled: row.charges_enabled === true,
                payouts_enabled: row.payouts_enabled === true,
                details_submitted: row.details_submitted === true,
                onboarding_status: row.onboarding_status || null,
                connect_country: "IT"
              };
            });
          }
        } catch (_e) {
          eligible = [];
        }
        return res.status(200).json(
          eventsHas76LiveActivation(process.env, {
            eligible_organizers: eligible
          })
        );
      }
      if (action === "events_tax_invoice_honesty") {
        const {
          eventsTaxInvoiceHonesty
        } = require("../lib/events-tax-invoice-honesty.cjs");
        return res.status(200).json(eventsTaxInvoiceHonesty(process.env));
      }
      if (action === "events_has77_finalization") {
        const {
          eventsHas77Finalization
        } = require("../lib/havkar-events-has77-finalization.cjs");
        let eligible = [];
        try {
          const admin = getSupabaseAdmin();
          const ready = await admin
            .from("marketplace_seller_connect_accounts")
            .select(
              "user_id,stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
            )
            .eq("charges_enabled", true)
            .eq("payouts_enabled", true);
          if (!ready.error && Array.isArray(ready.data)) {
            eligible = ready.data.map(function (row) {
              return {
                user_id: row.user_id,
                stripe_account_id: row.stripe_account_id,
                charges_enabled: row.charges_enabled === true,
                payouts_enabled: row.payouts_enabled === true,
                details_submitted: row.details_submitted === true,
                onboarding_status: row.onboarding_status || null,
                connect_country: "IT"
              };
            });
          }
        } catch (_e) {
          eligible = [];
        }
        return res.status(200).json(
          eventsHas77Finalization(process.env, {
            eligible_organizers: eligible
          })
        );
      }
      if (action === "events_ticket_qr_verify") {
        const {
          verifyTicketQrPayload,
          parseTicketQrPayload
        } = require("../lib/events-ticket-qr.cjs");
        const raw =
          (req.body && (req.body.payload || req.body.qr || req.body.ticket_code)) ||
          "";
        const verified = verifyTicketQrPayload(
          raw,
          process.env.EVENTS_TICKET_QR_HMAC_SECRET
        );
        const parsed = parseTicketQrPayload(raw);
        return res.status(verified.ok ? 200 : 400).json({
          action: "events_ticket_qr_verify",
          ...verified,
          parsed
        });
      }
      if (action === "events_commission_quote") {
        const {
          calculateEventsCommission
        } = require("../lib/events-commission-calc.cjs");
        const ticketPrice = Number(
          (req.body &&
            (req.body.ticket_price_eur ||
              req.body.ticketPriceEur ||
              req.body.list_price_eur)) ||
            0
        );
        const quantity = Number((req.body && req.body.quantity) || 1);
        const alreadyCommissioned =
          (req.body && req.body.already_commissioned) === true;
        const result = calculateEventsCommission({
          ticketPriceEur: ticketPrice,
          quantity,
          alreadyCommissioned,
          ticketId: (req.body && req.body.ticket_id) || null
        });
        return res
          .status(result.ok ? 200 : 400)
          .json(Object.assign({ action: "events_commission_quote" }, result));
      }
      if (action === "events_connect_status") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        const {
          refreshEventsConnectAccount,
          eventsConnectSnapshot
        } = require("../lib/events-connect-sync.cjs");
        const admin = getSupabaseAdmin();
        const existing = await admin
          .from("marketplace_seller_connect_accounts")
          .select(
            "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status,details_submitted"
          )
          .eq("user_id", auth.user.id)
          .maybeSingle();
        const syncRequested =
          (req.body &&
            (req.body.sync === true ||
              req.body.force_sync === true ||
              String(req.body.connect_return || "").toLowerCase() ===
                "return" ||
              String(req.body.connect_return || "").toLowerCase() ===
                "refresh")) === true;
        let connect = eventsConnectSnapshot(existing.data);
        let synced = false;
        if (
          existing.data &&
          existing.data.stripe_account_id &&
          String(process.env.STRIPE_SECRET_KEY || "").trim()
        ) {
          try {
            const refreshed = await refreshEventsConnectAccount({
              admin,
              stripe: getStripe(),
              userId: auth.user.id,
              connectRow: existing.data,
              syncRequested,
              retrieveMarketplaceConnectAccount,
              connectAccountFlagsFromV2,
              connectOnboardingStatusFromAccount,
              sanitizeConnectRequirements
            });
            connect = refreshed.connect;
            synced = refreshed.synced === true;
          } catch (_syncErr) {
            connect = eventsConnectSnapshot(existing.data, {
              stripe_synced: false,
              stripe_sync_error: true
            });
          }
        }
        return res.status(200).json({
          ok: true,
          action: "events_connect_status",
          charged: false,
          live_charges: false,
          connect,
          stripe_synced: synced,
          kyc_bypass_forbidden: true,
          note:
            "Same Stripe Connect Express account as Buy&Sell/Hotels. Badges alone ≠ KYC. Status can live-refresh from Stripe after connect return. Paid Events settlement requires charges_enabled. Live charges stay OFF until Owner conditions."
        });
      }
      if (action === "events_stripe_price_probe") {
        const {
          parseConfirm,
          runEventsStripePriceProbe,
          CONFIRM_PHRASE,
          assertTestSecret
        } = require("../lib/events-stripe-price-probe.cjs");
        const { isPreviewRuntime } = require("../lib/stripe-runtime.cjs");
        if (!parseConfirm(req.body)) {
          return res.status(403).json({
            ok: false,
            code: "CONFIRM_REQUIRED",
            error:
              "Pass confirm='" +
              CONFIRM_PHRASE +
              "' to run sk_test Price-probe. No live money.",
            charged: false,
            livemode: false
          });
        }
        const testGate = assertTestSecret(process.env);
        if (!testGate.ok) {
          return res.status(403).json({
            ok: false,
            charged: false,
            livemode: false,
            ...testGate
          });
        }
        // Preview sk_test may run with confirm phrase alone (no live money).
        // Production requires Primary Owner auth even if a test key were mis-bound.
        const preview = isPreviewRuntime(process.env);
        if (!preview) {
          const auth = await authenticateUser(req);
          if (!auth.user) {
            return sendError(res, 401, auth.error || "Authentication required");
          }
          if (!(await isPrimaryHavkarOwner(auth.user.id))) {
            return sendError(
              res,
              403,
              "Primary Owner required for Price-probe outside Preview"
            );
          }
        }
        const onlyCodes = Array.isArray(req.body && req.body.only_codes)
          ? req.body.only_codes
          : undefined;
        const result = await runEventsStripePriceProbe({
          env: process.env,
          onlyCodes,
          concurrency: Number((req.body && req.body.concurrency) || 4)
        });
        return res
          .status(result.httpStatus || (result.ok ? 200 : 400))
          .json(result);
      }
      if (action === "events_connect_onboard") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
          return res.status(503).json({
            ok: false,
            code: "STRIPE_NOT_CONFIGURED",
            error: "Stripe is not configured."
          });
        }
        try {
          const admin = getSupabaseAdmin();
          const stripe = getStripe();
          const primaryOwner = await isPrimaryHavkarOwner(auth.user.id);
          const existing = await admin
            .from("marketplace_seller_connect_accounts")
            .select(
              "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status,details_submitted"
            )
            .eq("user_id", auth.user.id)
            .maybeSingle();
          const origin = allowedCheckoutOrigin(req);
          let accountId = existing.data && existing.data.stripe_account_id;
          let accountApi = accountId ? "existing" : null;

          async function createFreshEventsConnectAccount() {
            const created = await createMarketplaceConnectAccount(stripe, {
              email: auth.user.email,
              displayName: primaryOwner
                ? "HAVKAR Owner organizer"
                : (auth.user.user_metadata &&
                    auth.user.user_metadata.full_name) ||
                  "HAVKAR event organizer",
              extraMetadata: {
                havkar_user_id: String(auth.user.id),
                havkar_product: "events",
                havkar_primary_owner: primaryOwner ? "true" : "false"
              }
            });
            accountId = created.id;
            accountApi = created.api || null;
            await admin.from("marketplace_seller_connect_accounts").upsert({
              user_id: auth.user.id,
              stripe_account_id: accountId,
              onboarding_status: "pending",
              charges_enabled: false,
              payouts_enabled: false,
              details_submitted: false,
              updated_at: new Date().toISOString()
            });
            return created;
          }

          if (!accountId) {
            await createFreshEventsConnectAccount();
          }

          let accountLink = null;
          try {
            accountLink = await createRecipientAccountOnboardingLink(stripe, {
              accountId,
              refreshUrl: `${origin}/events.html?connect=refresh&open=organizer`,
              returnUrl: `${origin}/events.html?connect=return&open=organizer`,
              preferV1: accountApi === "v1_express"
            });
          } catch (linkError) {
            const linkMsg = String(
              (linkError && linkError.message) || ""
            ).toLowerCase();
            const staleAccount =
              linkMsg.indexOf("not connected to your platform") !== -1 ||
              linkMsg.indexOf("does not exist") !== -1;
            if (!staleAccount) {
              throw linkError;
            }
            await admin
              .from("marketplace_seller_connect_accounts")
              .delete()
              .eq("user_id", auth.user.id);
            await createFreshEventsConnectAccount();
            accountLink = await createRecipientAccountOnboardingLink(stripe, {
              accountId,
              refreshUrl: `${origin}/events.html?connect=refresh&open=organizer`,
              returnUrl: `${origin}/events.html?connect=return&open=organizer`,
              preferV1: accountApi === "v1_express"
            });
          }

          const onboardingUrl = accountLink.url || accountLink.link || null;
          if (!onboardingUrl) {
            return sendError(res, 500, "Connect onboarding link unavailable");
          }
          return res.status(200).json({
            ok: true,
            charged: false,
            action: "events_connect_onboard",
            onboarding_url: onboardingUrl,
            stripe_account_id: accountId,
            connect_setup_url: "events.html?open=organizer",
            badges_alone_not_legal_kyc: true,
            events_live_charges: false,
            note:
              "KYC stays on Stripe-hosted pages. Same marketplace_seller_connect_accounts row as Buy&Sell/Hotels. Badges alone are insufficient. Events live charges stay OFF until Owner conditions."
          });
        } catch (error) {
          return sendError(
            res,
            500,
            (error && error.message) || "Events Connect onboarding failed"
          );
        }
      }
      if (action === "currency_payment_completion") {
        const {
          buildCurrencyPaymentCompletion
        } = require("../lib/havkar-currency-payment-completion.cjs");
        return res
          .status(200)
          .json(buildCurrencyPaymentCompletion(process.env));
      }
      if (action === "tile_final_close") {
        const {
          buildHomeTileFinalClose
        } = require("../lib/havkar-tile-final-close.cjs");
        const {
          provenPayableFromCommitted
        } = require("../lib/events-stripe-price-probe.cjs");
        const proven = provenPayableFromCommitted();
        return res.status(200).json(
          buildHomeTileFinalClose(process.env, {
            stripe_account_ok: true,
            webhook_required_events_match: true,
            capability_probed_accepted:
              Number(proven.proven_payable_fiat_count) || 0
          })
        );
      }
      if (action === "currency_capability_audit") {
        const {
          describePresentmentCapabilityMatrix
        } = require("../lib/stripe-currency-capability-audit.cjs");
        let account = null;
        if (
          req.body &&
          req.body.include_account_snapshot === true &&
          process.env.STRIPE_SECRET_KEY
        ) {
          try {
            account = await getStripe().accounts.retrieve();
          } catch (_e) {
            account = null;
          }
        }
        return res.status(200).json(describePresentmentCapabilityMatrix(account));
      }
      if (action === "ai_entitlement_check") {
        const entitlements = require("../lib/havkar-ai-entitlements.cjs");
        const body = req.body || {};
        /* Never trust client-supplied verification / review bypass. */
        const decision = entitlements.logoEntitlementDecision(
          { ok: false },
          body.request || body,
          Date.now()
        );
        return res.status(decision.status || 200).json({
          ok: decision.allowed === true,
          ...decision,
          live_collection: false,
          note: "Public entitlement probe never grants paid logo/image output; edge assistant enforces DB entitlements."
        });
      }
      return res.status(200).json(moduleCatalog());
    } catch (error) {
      console.error("HAVKAR global payments error:", error && error.message);
      return sendError(res, 500, "Global payments catalog failed");
    }
  }

  if (isTravelPlusRequest(req)) {
    if (req.method !== "POST" && req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const { handleTravelPlusAction } = require("../lib/travel-plus-api.cjs");
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const action = String(
        body.action || (req.query && req.query.action) || "travel_plus_status"
      );
      const handled = await handleTravelPlusAction({
        action,
        req,
        res,
        body,
        env: process.env,
        authenticateUser,
        getStripe,
        getSupabaseAdmin,
        publicOrigin: allowedCheckoutOrigin(req)
      });
      if (handled === null) {
        return sendError(res, 400, "Unknown Travel Plus action");
      }
      return;
    } catch (error) {
      console.error("HAVKAR Travel Plus error:", error && error.message);
      return sendError(res, 500, "Travel Plus request failed");
    }
  }

  if (isDeliveryBillingRequest(req)) {
    if (req.method !== "POST" && req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        handleDeliveryBillingAction
      } = require("../lib/delivery-billing-api.cjs");
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const action = String(
        body.action ||
          (req.query && req.query.action) ||
          "delivery_subscription_status"
      );
      const handled = await handleDeliveryBillingAction({
        action,
        req,
        res,
        body,
        env: process.env,
        authenticateUser,
        getStripe,
        getSupabaseAdmin,
        publicOrigin: allowedCheckoutOrigin(req)
      });
      if (handled === null) {
        return sendError(res, 400, "Unknown Delivery billing action");
      }
      return;
    } catch (error) {
      console.error("HAVKAR Delivery billing error:", error && error.message);
      return sendError(res, 500, "Delivery billing request failed");
    }
  }

  if (isAdsBillingRequest(req)) {
    if (req.method !== "POST" && req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const { handleAdsBillingAction } = require("../lib/ads-billing-api.cjs");
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const action = String(
        body.action || (req.query && req.query.action) || "ads_billing_status"
      );
      const handled = await handleAdsBillingAction({
        action,
        req,
        res,
        body,
        env: process.env,
        authenticateUser,
        getStripe,
        getSupabaseAdmin,
        publicOrigin: allowedCheckoutOrigin(req),
        isPrimaryHavkarOwner
      });
      if (handled === null) {
        return sendError(res, 400, "Unknown Ads billing action");
      }
      return;
    } catch (error) {
      console.error("HAVKAR Ads billing error:", error && error.message);
      return sendError(res, 500, "Ads billing request failed");
    }
  }

  if (isDeliveryTaxiRequest(req)) {
    if (req.method !== "POST" && req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        handleDeliveryTaxiAction
      } = require("../lib/havkar-delivery-taxi-api.cjs");
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const action = String(
        body.action ||
          (req.query && req.query.action) ||
          "delivery_taxi_completion"
      );
      const handled = await handleDeliveryTaxiAction({
        action,
        req,
        res,
        body,
        authenticateUser,
        isPrimaryHavkarOwner,
        getSupabaseAdmin
      });
      if (handled === false) {
        return sendError(res, 400, "Unknown Delivery taxi action");
      }
      return;
    } catch (error) {
      console.error("HAVKAR Delivery taxi error:", error && error.message);
      return sendError(res, 500, "Delivery taxi request failed");
    }
  }

  if (isTravelLifeRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        resolveShare,
        dispatchReminders,
        cronAuthorized
      } = require("../lib/travel-life-api.cjs");
      const body = Object.assign({}, req.query || {}, req.body || {});
      let action = String(body.action || "").trim();
      const vercelCron = String(
        (req.headers &&
          (req.headers["x-vercel-cron"] || req.headers["X-Vercel-Cron"])) ||
          ""
      );
      if (!action && vercelCron === "1") {
        action = "dispatch_reminders";
      }
      if (action === "resolve_share" || action === "share") {
        const out = await resolveShare(body.token || body.share_token, process.env);
        return res.status(out.status || (out.ok ? 200 : 404)).json(out);
      }
      if (action === "dispatch_reminders") {
        const auth = cronAuthorized(req, process.env);
        if (!auth.ok) {
          return res.status(401).json({ ok: false, error: auth.error });
        }
        const out = await dispatchReminders(
          { dry_run: body.dry_run === true || body.dry_run === "true" },
          process.env
        );
        out.auth_mode = auth.mode || null;
        return res.status(out.status || (out.ok ? 200 : 500)).json(out);
      }
      return res.status(200).json({
        ok: true,
        action: "travel_life_status",
        actions: ["resolve_share", "dispatch_reminders", "status"],
        cron_secret_configured: Boolean(
          process.env.HAVKAR_TRAVEL_REMINDER_CRON_SECRET || process.env.CRON_SECRET
        ),
        vercel_cron_header_accepted: true,
        resend_configured: Boolean(process.env.RESEND_API_KEY),
        honesty:
          "Share resolve is public only for opt-in unexpired tokens. Reminder email is opt-in. Daily Vercel cron hits /api/travel-life (rewrite). Routed via create-event-checkout (Hobby function limit)."
      });
    } catch (error) {
      console.error("HAVKAR travel-life error:", error && error.message);
      return sendError(res, 500, "Travel life request failed");
    }
  }

  if (isCurrencyMatrixRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        describeCurrencyMatrix,
        normalizeStripeFiatCurrency
      } = require("../lib/stripe-fiat-currency.cjs");
      const { quoteWithFees, fetchEurRates } = require("../lib/havkar-fx-rates.cjs");
      const {
        cardPaymentsAllowed,
        realPaymentsEnabled
      } = require("../lib/real-payments.cjs");
      const action = String(
        (req.query && req.query.action) ||
          (req.body && req.body.action) ||
          "currency_matrix"
      );
      if (action === "currency_quote") {
        const listEur = Number(
          (req.body && req.body.list_price_eur) ||
            (req.query && req.query.list_price_eur) ||
            0
        );
        const currency = String(
          (req.body && req.body.currency) ||
            (req.query && req.query.currency) ||
            "eur"
        );
        const normalized = normalizeStripeFiatCurrency(currency);
        if (!normalized.ok) {
          return sendError(res, 400, normalized.error);
        }
        if (!(listEur > 0)) {
          return sendError(res, 400, "list_price_eur must be a positive number");
        }
        const fx = await fetchEurRates();
        const quote = quoteWithFees(
          listEur,
          normalized.currencyUpper,
          fx.rates,
          fx
        );
        if (!quote.ok) {
          return sendError(res, 400, quote.error || "quote_failed");
        }
        return res.status(200).json({
          ok: true,
          fx_date: fx.date,
          fx_source: fx.source || null,
          fx_fetched_at: fx.fetched_at || null,
          fx_expires_at: fx.expires_at || null,
          live_collection: cardPaymentsAllowed() ? "armed" : "paused",
          real_payments_enabled: realPaymentsEnabled(),
          quote
        });
      }
      if (action === "currency_rails_status") {
        const {
          buildCurrencyRailsStatus
        } = require("../lib/payment-currency-rails.cjs");
        return res.status(200).json(buildCurrencyRailsStatus(process.env));
      }
      if (action === "tickets_sales_readiness") {
        const {
          buildTicketsSalesReadiness
        } = require("../lib/tickets-sales-readiness.cjs");
        return res.status(200).json(buildTicketsSalesReadiness(process.env));
      }
      if (action === "events_payment_methods") {
        const {
          eventsPaymentMethods
        } = require("../lib/havkar-events-final-completion.cjs");
        return res.status(200).json(eventsPaymentMethods(process.env));
      }
      if (action === "events_final_completion") {
        const {
          eventsFinalCompletion
        } = require("../lib/havkar-events-final-completion.cjs");
        return res.status(200).json(eventsFinalCompletion(process.env));
      }
      if (action === "delivery_global_completion") {
        const {
          deliveryGlobalCompletion
        } = require("../lib/havkar-delivery-global-completion.cjs");
        return res.status(200).json(deliveryGlobalCompletion(process.env));
      }
      if (action === "delivery_payment_methods") {
        const {
          deliveryPaymentMethods
        } = require("../lib/havkar-delivery-global-completion.cjs");
        return res.status(200).json(deliveryPaymentMethods(process.env));
      }
      if (action === "events_payment_activation") {
        const {
          eventsPaymentActivation
        } = require("../lib/havkar-events-final-completion.cjs");
        return res.status(200).json(eventsPaymentActivation(process.env));
      }

      if (action === "events_has75_readiness") {
        const {
          eventsHas75Readiness
        } = require("../lib/havkar-events-has75-readiness.cjs");
        let organizerReady = false;
        try {
          const admin = getSupabaseAdmin();
          const ready = await admin
            .from("marketplace_seller_connect_accounts")
            .select("stripe_account_id")
            .eq("charges_enabled", true)
            .eq("payouts_enabled", true)
            .limit(1);
          organizerReady =
            !ready.error &&
            Array.isArray(ready.data) &&
            ready.data.length > 0;
        } catch (_e) {
          organizerReady = false;
        }
        return res.status(200).json(
          eventsHas75Readiness(process.env, {
            organizer_destination_ready: organizerReady
          })
        );
      }
      if (action === "events_has76_live_activation") {
        const {
          eventsHas76LiveActivation
        } = require("../lib/havkar-events-live-activation.cjs");
        let eligible = [];
        try {
          const admin = getSupabaseAdmin();
          const ready = await admin
            .from("marketplace_seller_connect_accounts")
            .select(
              "user_id,stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
            )
            .eq("charges_enabled", true)
            .eq("payouts_enabled", true);
          if (!ready.error && Array.isArray(ready.data)) {
            eligible = ready.data.map(function (row) {
              return {
                user_id: row.user_id,
                stripe_account_id: row.stripe_account_id,
                charges_enabled: row.charges_enabled === true,
                payouts_enabled: row.payouts_enabled === true,
                details_submitted: row.details_submitted === true,
                onboarding_status: row.onboarding_status || null,
                connect_country: "IT"
              };
            });
          }
        } catch (_e) {
          eligible = [];
        }
        return res.status(200).json(
          eventsHas76LiveActivation(process.env, {
            eligible_organizers: eligible
          })
        );
      }
      if (action === "events_tax_invoice_honesty") {
        const {
          eventsTaxInvoiceHonesty
        } = require("../lib/events-tax-invoice-honesty.cjs");
        return res.status(200).json(eventsTaxInvoiceHonesty(process.env));
      }
      if (action === "events_has77_finalization") {
        const {
          eventsHas77Finalization
        } = require("../lib/havkar-events-has77-finalization.cjs");
        let eligible = [];
        try {
          const admin = getSupabaseAdmin();
          const ready = await admin
            .from("marketplace_seller_connect_accounts")
            .select(
              "user_id,stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
            )
            .eq("charges_enabled", true)
            .eq("payouts_enabled", true);
          if (!ready.error && Array.isArray(ready.data)) {
            eligible = ready.data.map(function (row) {
              return {
                user_id: row.user_id,
                stripe_account_id: row.stripe_account_id,
                charges_enabled: row.charges_enabled === true,
                payouts_enabled: row.payouts_enabled === true,
                details_submitted: row.details_submitted === true,
                onboarding_status: row.onboarding_status || null,
                connect_country: "IT"
              };
            });
          }
        } catch (_e) {
          eligible = [];
        }
        return res.status(200).json(
          eventsHas77Finalization(process.env, {
            eligible_organizers: eligible
          })
        );
      }
      if (action === "events_ticket_qr_verify") {
        const {
          verifyTicketQrPayload,
          parseTicketQrPayload
        } = require("../lib/events-ticket-qr.cjs");
        const raw =
          (req.body && (req.body.payload || req.body.qr || req.body.ticket_code)) ||
          "";
        const verified = verifyTicketQrPayload(
          raw,
          process.env.EVENTS_TICKET_QR_HMAC_SECRET
        );
        const parsed = parseTicketQrPayload(raw);
        return res.status(verified.ok ? 200 : 400).json({
          action: "events_ticket_qr_verify",
          ...verified,
          parsed
        });
      }
      if (action === "events_commission_quote") {
        const {
          calculateEventsCommission
        } = require("../lib/events-commission-calc.cjs");
        const ticketPrice = Number(
          (req.body &&
            (req.body.ticket_price_eur ||
              req.body.ticketPriceEur ||
              req.body.list_price_eur)) ||
            0
        );
        const quantity = Number((req.body && req.body.quantity) || 1);
        const alreadyCommissioned =
          (req.body && req.body.already_commissioned) === true;
        const result = calculateEventsCommission({
          ticketPriceEur: ticketPrice,
          quantity,
          alreadyCommissioned,
          ticketId: (req.body && req.body.ticket_id) || null
        });
        return res
          .status(result.ok ? 200 : 400)
          .json(Object.assign({ action: "events_commission_quote" }, result));
      }
      if (action === "currency_payment_completion") {
        const {
          buildCurrencyPaymentCompletion
        } = require("../lib/havkar-currency-payment-completion.cjs");
        return res
          .status(200)
          .json(buildCurrencyPaymentCompletion(process.env));
      }
      if (action === "tile_final_close") {
        const {
          buildHomeTileFinalClose
        } = require("../lib/havkar-tile-final-close.cjs");
        const {
          provenPayableFromCommitted
        } = require("../lib/events-stripe-price-probe.cjs");
        const proven = provenPayableFromCommitted();
        return res.status(200).json(
          buildHomeTileFinalClose(process.env, {
            stripe_account_ok: true,
            webhook_required_events_match: true,
            capability_probed_accepted:
              Number(proven.proven_payable_fiat_count) || 0
          })
        );
      }
      if (action === "external_integrations_status") {
        const {
          buildExternalIntegrationsStatus
        } = require("../lib/external-integrations-status.cjs");
        const { stripIceSecrets } = require("../lib/telehealth-adapter.cjs");
        return res
          .status(200)
          .json(stripIceSecrets(buildExternalIntegrationsStatus(process.env)));
      }
      if (action === "omio_search") {
        const { searchOmioJourneys } = require("../lib/omio-adapter.cjs");
        const out = await searchOmioJourneys(req.body || {}, process.env);
        return res.status(out.ok ? 200 : 409).json(out);
      }
      if (action === "omio_affiliate_link") {
        const {
          buildOmioAffiliateSearchUrl,
          buildGlobalTravelPartnerLinks,
          omioConfigured
        } = require("../lib/omio-adapter.cjs");
        const link = buildOmioAffiliateSearchUrl(req.body || {}, process.env);
        const bundle = buildGlobalTravelPartnerLinks(req.body || {}, process.env);
        return res.status(link.ok ? 200 : 409).json({
          ...link,
          partner_links: bundle.links || [],
          coverage: bundle.coverage,
          status: omioConfigured(process.env)
        });
      }
      if (action === "travel_partner_links") {
        const {
          buildGlobalTravelPartnerLinks
        } = require("../lib/omio-adapter.cjs");
        const out = buildGlobalTravelPartnerLinks(req.body || {}, process.env);
        return res.status(out.ok ? 200 : 409).json(out);
      }
      if (action === "travel_coverage_report") {
        const { travelCoverageReport } = require("../lib/omio-adapter.cjs");
        return res.status(200).json({
          ok: true,
          action: "travel_coverage_report",
          coverage: travelCoverageReport(process.env)
        });
      }
      if (action === "omio_booking_create") {
        const { createOmioBooking } = require("../lib/omio-adapter.cjs");
        const out = await createOmioBooking(req.body || {}, process.env);
        return res.status(out.ok ? 200 : 409).json(out);
      }
      if (action === "omio_booking_cancel") {
        const { cancelOmioBooking } = require("../lib/omio-adapter.cjs");
        const out = await cancelOmioBooking(req.body || {}, process.env);
        return res.status(out.ok ? 200 : 409).json(out);
      }
      const fx = await fetchEurRates();
      const matrix = describeCurrencyMatrix();
      const coverage = require("../lib/havkar-fx-rates.cjs").coverageAgainstPresentment(
        (matrix.currencies || []).map(function (row) {
          return row.code;
        }),
        fx
      );
      return res.status(200).json({
        ok: true,
        live_collection: cardPaymentsAllowed() ? "armed" : "paused",
        real_payments_enabled: realPaymentsEnabled(),
        matrix: matrix,
        fx: {
          base: fx.base || "EUR",
          date: fx.date || null,
          source: fx.source || null,
          source_url: fx.source_url || null,
          fetched_at: fx.fetched_at || null,
          expires_at: fx.expires_at || null,
          rates: fx.rates || {},
          coverage: coverage
        },
        fx_date: fx.date || null,
        fx_source: fx.source || null,
        fx_fetched_at: fx.fetched_at || null,
        fx_expires_at: fx.expires_at || null,
        rails: require("../lib/payment-currency-rails.cjs").buildCurrencyRailsStatus(
          process.env
        )
      });
    } catch (error) {
      console.error("HAVKAR currency matrix error:", error && error.message);
      return sendError(res, 500, "Currency matrix failed");
    }
  }

  if (isHotelsRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }

    try {
      const {
        listStripePresentmentCurrencies,
        PRESENTMENT_COUNT,
        isSupportedCheckoutCurrency,
        getCurrencyMeta
      } = require("../lib/stripe-supported-currencies-60.cjs");
      const {
        probeDuffelStaysAccess,
        searchDuffelStays
      } = require("../lib/duffel-stays.cjs");
      const {
        cardPaymentsAllowed,
        realPaymentsEnabled
      } = require("../lib/real-payments.cjs");
      const { mainnetCustomerLiveReady } = require("../lib/stellar-mainnet.cjs");
      const { buildGlobalPaymentQuote } = require("../lib/havkar-global-payments.cjs");
      const action = String(
        (req.query && req.query.action) ||
          (req.body && req.body.action) ||
          "hotels_status"
      );

      const publicLiveHotelBooking =
        String(process.env.HAVKAR_HOTELS_LIVE_BOOKING_ENABLED || "")
          .trim()
          .toLowerCase() === "true";

      if (action === "hotels_activation_status") {
        const { hotelsActivationMatrix } = require("../lib/hotels-activation-matrix.cjs");
        let counts = {
          published_listings: 0,
          approved_properties: 0,
          active_reviewers: 0
        };
        try {
          const admin = getSupabaseAdmin();
          const [listings, properties, reviewers] = await Promise.all([
            admin
              .from("accommodation_listings")
              .select("id", { count: "exact", head: true })
              .eq("publication_status", "published"),
            admin
              .from("accommodation_properties")
              .select("id", { count: "exact", head: true })
              .eq("property_status", "approved"),
            admin
              .from("accommodation_reviewers")
              .select("user_id", { count: "exact", head: true })
              .eq("active", true)
          ]);
          counts = {
            published_listings: Number(listings.count || 0),
            approved_properties: Number(properties.count || 0),
            active_reviewers: Number(reviewers.count || 0)
          };
        } catch (_e) {
          /* keep zeros — honesty panel still reports gates OFF */
        }
        return res.status(200).json(hotelsActivationMatrix(process.env, counts));
      }

      if (action === "hotels_finance_proposal") {
        const {
          hotelsCommissionProposal,
          hotelsCommissionAppliedNow
        } = require("../lib/hotels-commission-proposal.cjs");
        const { calculateHotelsCommission } = require("../lib/hotels-commission-calc.cjs");
        const example = calculateHotelsCommission({ listPriceEur: 100, taxEur: 0 });
        return res.status(200).json({
          ok: true,
          action: "hotels_finance_proposal",
          hotels_commission: hotelsCommissionProposal(),
          hotels_commission_applied: hotelsCommissionAppliedNow(),
          commission_example_eur100: example,
          live_charges: false,
          payable_currency_count: 0,
          note:
            "Rates applied server-side for eligible future bookings. Live guest charges stay OFF."
        });
      }

      if (action === "hotels_commission_quote") {
        const { calculateHotelsCommission } = require("../lib/hotels-commission-calc.cjs");
        const listPrice = Number(
          (req.body && (req.body.list_price_eur || req.body.listPriceEur)) || 0
        );
        const taxEur = Number(
          (req.body && (req.body.tax_eur || req.body.taxEur)) || 0
        );
        const alreadyCommissioned =
          (req.body && req.body.already_commissioned) === true;
        const result = calculateHotelsCommission({
          listPriceEur: listPrice,
          taxEur: taxEur,
          alreadyCommissioned: alreadyCommissioned,
          bookingId: (req.body && req.body.booking_id) || null
        });
        return res
          .status(result.ok ? 200 : 400)
          .json(Object.assign({ action: "hotels_commission_quote" }, result));
      }

      if (action === "hotels_settlement_scaffold") {
        const {
          hotelsSettlementScaffold
        } = require("../lib/hotels-settlement-scaffold.cjs");
        return res.status(200).json(hotelsSettlementScaffold());
      }

      if (action === "hotels_connect_onboard") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
          return res.status(503).json({
            ok: false,
            code: "STRIPE_NOT_CONFIGURED",
            error: "Stripe is not configured."
          });
        }
        try {
          const admin = getSupabaseAdmin();
          const operator = await admin
            .from("accommodation_operators")
            .select("id")
            .eq("user_id", auth.user.id)
            .maybeSingle();
          if (!operator.data) {
            return sendError(
              res,
              403,
              "Register as accommodation host before Connect onboarding"
            );
          }
          const stripe = getStripe();
          const primaryOwner = await isPrimaryHavkarOwner(auth.user.id);
          const existing = await admin
            .from("marketplace_seller_connect_accounts")
            .select(
              "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status,details_submitted"
            )
            .eq("user_id", auth.user.id)
            .maybeSingle();
          const origin = allowedCheckoutOrigin(req);
          let accountId = existing.data && existing.data.stripe_account_id;
          let accountApi = accountId ? "existing" : null;

          async function createFreshHotelsConnectAccount() {
            const created = await createMarketplaceConnectAccount(stripe, {
              email: auth.user.email,
              displayName: primaryOwner
                ? "HAVKAR Owner host"
                : (auth.user.user_metadata &&
                    auth.user.user_metadata.full_name) ||
                  "HAVKAR hotels host",
              extraMetadata: {
                havkar_user_id: String(auth.user.id),
                havkar_product: "hotels",
                havkar_primary_owner: primaryOwner ? "true" : "false"
              }
            });
            accountId = created.id;
            accountApi = created.api || null;
            await admin.from("marketplace_seller_connect_accounts").upsert({
              user_id: auth.user.id,
              stripe_account_id: accountId,
              onboarding_status: "pending",
              charges_enabled: false,
              payouts_enabled: false,
              details_submitted: false,
              updated_at: new Date().toISOString()
            });
            return created;
          }

          if (!accountId) {
            await createFreshHotelsConnectAccount();
          }

          let accountLink = null;
          try {
            accountLink = await createRecipientAccountOnboardingLink(stripe, {
              accountId,
              refreshUrl: `${origin}/accommodation-manage.html?connect=refresh`,
              returnUrl: `${origin}/accommodation-manage.html?connect=return`,
              preferV1: accountApi === "v1_express"
            });
          } catch (linkError) {
            const linkMsg = String(
              (linkError && linkError.message) || ""
            ).toLowerCase();
            const staleAccount =
              linkMsg.indexOf("not connected to your platform") !== -1 ||
              linkMsg.indexOf("does not exist") !== -1;
            if (!staleAccount) {
              throw linkError;
            }
            await admin
              .from("marketplace_seller_connect_accounts")
              .delete()
              .eq("user_id", auth.user.id);
            await createFreshHotelsConnectAccount();
            accountLink = await createRecipientAccountOnboardingLink(stripe, {
              accountId,
              refreshUrl: `${origin}/accommodation-manage.html?connect=refresh`,
              returnUrl: `${origin}/accommodation-manage.html?connect=return`,
              preferV1: accountApi === "v1_express"
            });
          }

          const onboardingUrl = accountLink.url || accountLink.link || null;
          if (!onboardingUrl) {
            return sendError(res, 500, "Connect onboarding link unavailable");
          }
          return res.status(200).json({
            ok: true,
            charged: false,
            action: "hotels_connect_onboard",
            onboarding_url: onboardingUrl,
            stripe_account_id: accountId,
            connect_setup_url: "accommodation-manage.html",
            badges_alone_not_legal_kyc: true,
            hotel_guest_charges: false,
            note:
              "KYC stays on Stripe-hosted pages. Same marketplace_seller_connect_accounts row as Buy&Sell. Badges alone are insufficient. Guest hotel charges stay OFF."
          });
        } catch (error) {
          return sendError(
            res,
            500,
            (error && error.message) || "Hotels Connect onboarding failed"
          );
        }
      }

      if (action === "hotels_admin_files") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        const { isOwnerIdentity } = require("../lib/owner-eur1-checkout.cjs");
        const platformOwner =
          (await isPrimaryHavkarOwner(auth.user.id)) === true ||
          isOwnerIdentity(auth.user) === true;
        if (!platformOwner) {
          return sendError(res, 403, "Primary Owner admin access required");
        }
        try {
          const admin = getSupabaseAdmin();
          const {
            hotelsAdminOversightPayload
          } = require("../lib/hotels-admin-oversight.cjs");
          const propertyLoad = await admin
            .from("accommodation_properties")
            .select(
              "id,display_name,property_status,marketing_type,operator_id,created_at"
            )
            .order("created_at", { ascending: false })
            .limit(200);
          if (propertyLoad.error) {
            return sendError(
              res,
              500,
              propertyLoad.error.message || "Property oversight lookup failed"
            );
          }
          const properties = propertyLoad.data || [];
          const operatorIds = Array.from(
            new Set(
              properties
                .map(function (row) {
                  return row.operator_id;
                })
                .filter(Boolean)
            )
          );
          const propertyIds = properties
            .map(function (row) {
              return row.id;
            })
            .filter(Boolean);
          const [operatorsLoad, listingsLoad, addressesLoad] = await Promise.all([
            operatorIds.length
              ? admin
                  .from("accommodation_operators")
                  .select("id,user_id,identity_status")
                  .in("id", operatorIds)
              : Promise.resolve({ data: [], error: null }),
            propertyIds.length
              ? admin
                  .from("accommodation_listings")
                  .select("property_id,publication_status")
                  .in("property_id", propertyIds)
              : Promise.resolve({ data: [], error: null }),
            propertyIds.length
              ? admin
                  .from("accommodation_addresses")
                  .select("property_id,city,country_code")
                  .in("property_id", propertyIds)
              : Promise.resolve({ data: [], error: null })
          ]);
          const operatorsById = {};
          (operatorsLoad.data || []).forEach(function (row) {
            operatorsById[row.id] = row;
          });
          const listingByProperty = {};
          (listingsLoad.data || []).forEach(function (row) {
            listingByProperty[row.property_id] = row;
          });
          const addressByProperty = {};
          (addressesLoad.data || []).forEach(function (row) {
            addressByProperty[row.property_id] = row;
          });
          const emailByUserId = {};
          const userIds = Array.from(
            new Set(
              (operatorsLoad.data || [])
                .map(function (row) {
                  return row.user_id;
                })
                .filter(Boolean)
            )
          );
          await Promise.all(
            userIds.map(async function (userId) {
              try {
                const userLoad = await admin.auth.admin.getUserById(userId);
                if (userLoad && userLoad.data && userLoad.data.user) {
                  emailByUserId[userId] = userLoad.data.user.email || "";
                }
              } catch (_userErr) {
                emailByUserId[userId] = "";
              }
            })
          );
          const files = properties.map(function (property) {
            const operator = operatorsById[property.operator_id] || {};
            const listing = listingByProperty[property.id] || {};
            const address = addressByProperty[property.id] || {};
            return {
              property_id: property.id,
              display_name: property.display_name,
              property_status: property.property_status,
              marketing_type: property.marketing_type,
              operator_id: property.operator_id,
              operator_email: emailByUserId[operator.user_id] || "",
              operator_identity_status: operator.identity_status || "",
              listing_publication_status: listing.publication_status || "none",
              city: address.city || null,
              country_code: address.country_code || null
            };
          });
          return res.status(200).json(hotelsAdminOversightPayload(files));
        } catch (adminFilesErr) {
          return sendError(
            res,
            500,
            (adminFilesErr && adminFilesErr.message) ||
              "Hotels admin oversight failed"
          );
        }
      }

      if (action === "hotels_publish_readiness") {
        const propertyId = String(
          (req.body && (req.body.property_id || req.body.id)) ||
            (req.query && (req.query.property_id || req.query.id)) ||
            ""
        ).trim();
        if (!/^[0-9a-f-]{36}$/i.test(propertyId)) {
          return sendError(res, 400, "property_id required");
        }
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        try {
          const admin = getSupabaseAdmin();
          const { evaluateHostKycReadiness } = require("../lib/hotels-host-kyc-readiness.cjs");
          const { hotelsPublishReadiness } = require("../lib/hotels-publish-readiness.cjs");
          const { isHotelsTestFixture } = require("../lib/hotels-test-fixture.cjs");
          const propertyLoad = await admin
            .from("accommodation_properties")
            .select(
              "id,display_name,marketing_type,legal_category,property_status,operator_id"
            )
            .eq("id", propertyId)
            .maybeSingle();
          if (!propertyLoad.data) {
            return sendError(res, 404, "Property not found");
          }
          const opLoad = await admin
            .from("accommodation_operators")
            .select("id,user_id,identity_status,legal_name")
            .eq("id", propertyLoad.data.operator_id)
            .maybeSingle();
          const operator = opLoad.data;
          const reviewerLoad = await admin
            .from("accommodation_reviewers")
            .select("user_id")
            .eq("user_id", auth.user.id)
            .eq("active", true)
            .maybeSingle();
          const platformOwner =
            (await isPrimaryHavkarOwner(auth.user.id)) === true;
          const isOwner =
            operator &&
            operator.user_id &&
            String(operator.user_id) === String(auth.user.id);
          const isReviewer = Boolean(reviewerLoad.data);
          if (!isOwner && !isReviewer && !platformOwner) {
            return sendError(res, 403, "Owner or active reviewer access required");
          }
          let operatorEmail = "";
          if (operator && operator.user_id) {
            try {
              const hostUser = await admin.auth.admin.getUserById(
                operator.user_id
              );
              operatorEmail =
                (hostUser &&
                  hostUser.data &&
                  hostUser.data.user &&
                  hostUser.data.user.email) ||
                "";
            } catch (_hostEmailErr) {
              operatorEmail = "";
            }
          }
          if (
            isHotelsTestFixture({
              display_name: propertyLoad.data.display_name,
              operator_email: operatorEmail
            })
          ) {
            return res.status(200).json({
              ok: true,
              action: "hotels_publish_readiness",
              property_id: propertyId,
              can_publish_now: false,
              is_test_fixture: true,
              checks: { test_fixture_block: true },
              missing_for_italy_publish: [
                "TEST FIXTURE — never publicly publish; not a real host file"
              ],
              public_live_booking: false,
              hotel_guest_charges: false,
              note:
                "Test fixture property. Ownership/docs/identity must never be presented as real. Public publish stays OFF."
            });
          }
          const [addressLoad, cinLoad, evidenceLoad, listingLoad] =
            await Promise.all([
              admin
                .from("accommodation_addresses")
                .select("country_code,city,street,street_number")
                .eq("property_id", propertyId)
                .maybeSingle(),
              admin
                .from("accommodation_credentials")
                .select("credential_type,credential_value")
                .eq("property_id", propertyId)
                .eq("credential_type", "cin")
                .maybeSingle(),
              admin
                .from("accommodation_evidence")
                .select("evidence_type")
                .eq("property_id", propertyId),
              admin
                .from("accommodation_listings")
                .select("id,publication_status,title")
                .eq("property_id", propertyId)
                .maybeSingle()
            ]);
          let connect = null;
          let emailConfirmed = false;
          if (operator && operator.user_id) {
            try {
              const userLoad = await admin.auth.admin.getUserById(
                operator.user_id
              );
              emailConfirmed = Boolean(
                userLoad &&
                  userLoad.data &&
                  userLoad.data.user &&
                  userLoad.data.user.email_confirmed_at
              );
            } catch (_u) {
              emailConfirmed = false;
            }
            const connectLoad = await admin
              .from("marketplace_seller_connect_accounts")
              .select(
                "stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
              )
              .eq("user_id", operator.user_id)
              .maybeSingle();
            if (connectLoad.data) {
              connect = {
                has_account: Boolean(connectLoad.data.stripe_account_id),
                charges_enabled: connectLoad.data.charges_enabled === true,
                payouts_enabled: connectLoad.data.payouts_enabled === true,
                details_submitted: connectLoad.data.details_submitted === true,
                onboarding_status: connectLoad.data.onboarding_status || null
              };
            }
          }
          const kyc = evaluateHostKycReadiness({
            emailConfirmed: emailConfirmed,
            identityStatus: operator && operator.identity_status,
            connect: connect
          });
          const cin = cinLoad.data
            ? {
                credential_type: cinLoad.data.credential_type,
                cin_len: String(cinLoad.data.credential_value || "").length
              }
            : {};
          const evidenceTypes = (evidenceLoad.data || []).map(function (row) {
            return row.evidence_type;
          });
          return res.status(200).json(
            Object.assign(
              hotelsPublishReadiness({
                property: propertyLoad.data,
                address: addressLoad.data || {},
                cin: cin,
                evidence_types: evidenceTypes,
                kyc: kyc,
                listing: listingLoad.data || {},
                italy_publish_enabled: true
              }),
              { viewer: isOwner ? "owner" : "reviewer" }
            )
          );
        } catch (_e) {
          return sendError(res, 500, "Publish readiness check failed");
        }
      }

      if (action === "hotels_duffel_probe" || action === "hotels_status") {
        const stays = await probeDuffelStaysAccess(process.env);
        return res.status(200).json({
          ok: true,
          action: "hotels_status",
          public_live_booking: false,
          payable_currency_count: 0,
          owner_live_booking_flag: publicLiveHotelBooking,
          providers: {
            havkar_direct: {
              inventory: "accommodation_listings",
              bookings_table: "accommodation_guest_bookings",
              booking_enabled_rpc: "havkar_accommodation_booking_enabled",
              note:
                "Direct owner inventory is separate from Duffel. Unverified owners cannot receive payouts."
            },
            duffel_stays: stays
          },
          payments: {
            stripe_presentment_count: PRESENTMENT_COUNT,
            payable_currency_count: 0,
            settlement_currency: "eur",
            stripe_live: cardPaymentsAllowed(),
            xlm_live: mainnetCustomerLiveReady(),
            hotel_guest_charges: false,
            real_payments_enabled: realPaymentsEnabled(),
            xlm_for_duffel:
              "XLM checkout for Duffel Stays stays OFF until supplier funding/settlement is verified."
          },
          currencies: listStripePresentmentCurrencies().slice(0, 20),
          currency_total: PRESENTMENT_COUNT
        });
      }

      if (action === "hotels_payment_methods") {
        const currency = String(
          (req.body && req.body.currency) ||
            (req.query && req.query.currency) ||
            "eur"
        )
          .trim()
          .toLowerCase();
        if (!isSupportedCheckoutCurrency(currency)) {
          return sendError(
            res,
            400,
            "Currency is not in Stripe's verified presentment list."
          );
        }
        const role = String(
          (req.body && req.body.role) ||
            (req.query && req.query.role) ||
            "guest"
        )
          .trim()
          .toLowerCase();
        const hotelLiveOff = publicLiveHotelBooking !== true;
        const stripeArmed = cardPaymentsAllowed();
        const xlmArmed = mainnetCustomerLiveReady();
        const guestChargeStatus = hotelLiveOff
          ? "not_yet_available"
          : stripeArmed
            ? "ready_when_inventory_confirmed"
            : "not_yet_available";
        const guestXlmStatus = hotelLiveOff
          ? "not_yet_available"
          : xlmArmed
            ? "ready_when_inventory_confirmed"
            : "not_yet_available";

        return res.status(200).json({
          ok: true,
          action: "hotels_payment_methods",
          role: role === "owner" ? "owner" : "guest",
          currency: getCurrencyMeta(currency),
          settlement_currency: "eur",
          stripe_presentment_count: PRESENTMENT_COUNT,
          payable_currency_count: 0,
          xlm_is_not_a_stripe_currency: true,
          public_live_booking: false,
          methods: [
            {
              id: "stripe",
              kind: "fiat_card",
              label: "Stripe — Pay by card / supported currencies",
              label_it: "Stripe — Paga con carta / valute supportate",
              symbol: null,
              currencies: "stripe_presentment_it_account",
              currency_count: PRESENTMENT_COUNT,
              status: guestChargeStatus,
              status_label: hotelLiveOff
                ? "Not yet available"
                : "Armed (Owner-gated inventory)",
              status_label_it: hotelLiveOff
                ? "Non ancora disponibile"
                : "Armato (inventario con gate Owner)",
              live_collection_armed: stripeArmed,
              charge_allowed_now: false,
              note:
                "Eligible Stripe methods (cards, Apple Pay, Google Pay, local PMs) are chosen dynamically at Checkout from account capabilities + customer location + currency.",
              guest_flow: "havkar_direct_booking_checkout",
              owner_payout_flow: "stripe_connect_after_kyb",
              distinct_from_xlm: true
            },
            {
              id: "xlm_mainnet",
              kind: "stellar_xlm",
              label: "Stellar XLM — Pay with XLM wallet",
              label_it: "Stellar XLM — Paga con wallet XLM",
              symbol: "✦",
              symbol_note: "Official Stellar mark used as ✦ in HAVKAR green UI",
              currencies: "native_xlm_only",
              currency_count: 1,
              status: guestXlmStatus,
              status_label: hotelLiveOff
                ? "Not yet available"
                : "Armed (Owner-gated inventory)",
              status_label_it: hotelLiveOff
                ? "Non ancora disponibile"
                : "Armato (inventario con gate Owner)",
              live_collection_armed: xlmArmed,
              charge_allowed_now: false,
              offered_for_havkar_direct: true,
              offered_for_duffel_stays: false,
              reason_duffel:
                "Supplier funding/settlement for Duffel Stays via XLM is not verified.",
              guest_flow: "stellar_checkout_services_flow",
              owner_payout_flow: "separate_from_guest_xlm_never_auto",
              uses_existing_rails: [
                "lib/stellar-checkout.cjs",
                "lib/stellar-mainnet.cjs",
                "Horizon verification",
                "idempotency + memo uniqueness"
              ],
              note:
                "XLM is not a Stripe presentment currency. Quotes use CoinGecko EUR/XLM with timestamp; live hotel charges stay OFF until Duffel/supplier readiness and Owner approval."
            }
          ],
          gate: {
            code: "HOTELS_LIVE_BOOKING_OFF",
            message:
              "Visible payment options may quote fees, but public live hotel charges remain disabled."
          }
        });
      }

      if (action === "hotels_search") {
        const city = String(
          (req.body && req.body.city) ||
            (req.query && req.query.city) ||
            ""
        ).trim();
        const checkIn = String(
          (req.body && req.body.check_in) ||
            (req.query && req.query.check_in) ||
            ""
        ).trim();
        const checkOut = String(
          (req.body && req.body.check_out) ||
            (req.query && req.query.check_out) ||
            ""
        ).trim();
        const adults = Number(
          (req.body && req.body.adults) ||
            (req.query && req.query.adults) ||
            2
        );
        const children = Number(
          (req.body && req.body.children) ||
            (req.query && req.query.children) ||
            0
        );
        const rooms = Number(
          (req.body && req.body.rooms) || (req.query && req.query.rooms) || 1
        );
        const currency = String(
          (req.body && req.body.currency) ||
            (req.query && req.query.currency) ||
            "eur"
        )
          .trim()
          .toLowerCase();
        const latitude = Number(
          (req.body && req.body.latitude) ||
            (req.query && req.query.latitude)
        );
        const longitude = Number(
          (req.body && req.body.longitude) ||
            (req.query && req.query.longitude)
        );
        const categoryWanted = String(
          (req.body && req.body.category) ||
            (req.query && req.query.category) ||
            ""
        )
          .trim()
          .toLowerCase();
        const starsMin = Number(
          (req.body && req.body.stars_min) ||
            (req.query && req.query.stars_min)
        );
        const priceMin = Number(
          (req.body && req.body.price_min) ||
            (req.query && req.query.price_min)
        );
        const priceMax = Number(
          (req.body && req.body.price_max) ||
            (req.query && req.query.price_max)
        );
        const distanceKm = Number(
          (req.body && req.body.distance_km) ||
            (req.query && req.query.distance_km)
        );
        const sortBy = String(
          (req.body && req.body.sort) ||
            (req.query && req.query.sort) ||
            "relevance"
        )
          .trim()
          .toLowerCase();
        const freeCancellation =
          (req.body && req.body.free_cancellation) === true ||
          String((req.query && req.query.free_cancellation) || "") === "true";
        const amenitiesWanted = Array.isArray(req.body && req.body.amenities)
          ? req.body.amenities.map((a) => String(a || "").toLowerCase()).filter(Boolean)
          : [];

        function haversineKm(lat1, lon1, lat2, lon2) {
          const toRad = (d) => (Number(d) * Math.PI) / 180;
          const R = 6371;
          const dLat = toRad(lat2 - lat1);
          const dLon = toRad(lon2 - lon1);
          const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) *
              Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) *
              Math.sin(dLon / 2);
          return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
        }

        let direct = [];
        try {
          const admin = getSupabaseAdmin();
          let query = admin
            .from("accommodation_listings")
            .select(
              "id,title,summary,publication_status,property_id,category,star_rating,amenities,price_nightly_cents,currency,free_cancellation,accessibility_features,popularity_score"
            )
            .eq("publication_status", "published")
            .limit(80);
          if (city) {
            const safe = city.replace(/[%(),]/g, "").slice(0, 80);
            if (safe) {
              query = query.ilike("title", "%" + safe + "%");
            }
          }
          let loaded = await query;
          if (loaded && loaded.error) {
            // Pre-migration fallback: core columns only.
            loaded = await admin
              .from("accommodation_listings")
              .select("id,title,summary,publication_status,property_id")
              .eq("publication_status", "published")
              .limit(80);
          }
          direct = (loaded && loaded.data) || [];
          const propertyIds = direct
            .map(function (row) {
              return row.property_id;
            })
            .filter(Boolean);
          if (propertyIds.length) {
            const addrRes = await admin
              .from("accommodation_addresses")
              .select(
                "property_id,latitude,longitude,city,country_code,street,street_number"
              )
              .in("property_id", propertyIds);
            const propRes = await admin
              .from("accommodation_properties")
              .select("id,marketing_type,display_name,property_status,operator_id")
              .in("id", propertyIds);
            const byProp = Object.create(null);
            ((addrRes && addrRes.data) || []).forEach(function (a) {
              byProp[String(a.property_id)] = a;
            });
            const typeByProp = Object.create(null);
            ((propRes && propRes.data) || []).forEach(function (p) {
              typeByProp[String(p.id)] = p;
            });
            const operatorIds = (propRes.data || [])
              .map(function (p) {
                return p.operator_id;
              })
              .filter(Boolean);
            const opById = Object.create(null);
            if (operatorIds.length) {
              const opRes = await admin
                .from("accommodation_operators")
                .select("id,identity_status")
                .in("id", operatorIds);
              ((opRes && opRes.data) || []).forEach(function (op) {
                opById[String(op.id)] = op;
              });
            }
            const countryCodes = ((addrRes && addrRes.data) || [])
              .map(function (a) {
                return a.country_code;
              })
              .filter(Boolean);
            const ruleByCountry = Object.create(null);
            if (countryCodes.length) {
              const ruleRes = await admin
                .from("accommodation_country_rules")
                .select("country_code,publish_enabled")
                .in("country_code", countryCodes);
              ((ruleRes && ruleRes.data) || []).forEach(function (r) {
                ruleByCountry[String(r.country_code)] = r;
              });
            }
            direct = direct
              .map(function (row) {
              const a = byProp[String(row.property_id)] || null;
              const p = typeByProp[String(row.property_id)] || null;
              const op =
                p && p.operator_id ? opById[String(p.operator_id)] : null;
              const rule =
                a && a.country_code
                  ? ruleByCountry[String(a.country_code)]
                  : null;
              // Align with listing_is_public (admin bypasses RLS).
              if (
                !p ||
                p.property_status !== "approved" ||
                !op ||
                op.identity_status !== "verified" ||
                !rule ||
                rule.publish_enabled !== true
              ) {
                return null;
              }
              const lat =
                a && a.latitude != null ? Number(a.latitude) : null;
              const lng =
                a && a.longitude != null ? Number(a.longitude) : null;
              let distance = null;
              if (
                Number.isFinite(latitude) &&
                Number.isFinite(longitude) &&
                Number.isFinite(lat) &&
                Number.isFinite(lng)
              ) {
                distance = haversineKm(latitude, longitude, lat, lng);
              }
              return Object.assign({}, row, {
                latitude: Number.isFinite(lat) ? lat : null,
                longitude: Number.isFinite(lng) ? lng : null,
                address_city: (a && a.city) || null,
                address_country: (a && a.country_code) || null,
                address_line: a
                  ? [a.street_number, a.street, a.city].filter(Boolean).join(" ")
                  : null,
                category:
                  row.category ||
                  (p && p.marketing_type) ||
                  null,
                property_type: (p && p.marketing_type) || null,
                distance_km:
                  distance != null ? Math.round(distance * 10) / 10 : null
              });
            })
              .filter(Boolean);
          }

          direct = direct.filter(function (row) {
            if (categoryWanted) {
              const cat = String(
                row.category || row.property_type || ""
              ).toLowerCase();
              if (cat && cat.indexOf(categoryWanted) === -1) return false;
            }
            if (Number.isFinite(starsMin) && starsMin > 0) {
              if (!(Number(row.star_rating) >= starsMin)) return false;
            }
            if (Number.isFinite(priceMin) && priceMin >= 0) {
              if (
                row.price_nightly_cents == null ||
                Number(row.price_nightly_cents) < priceMin * 100
              ) {
                return false;
              }
            }
            if (Number.isFinite(priceMax) && priceMax >= 0) {
              if (
                row.price_nightly_cents == null ||
                Number(row.price_nightly_cents) > priceMax * 100
              ) {
                return false;
              }
            }
            if (Number.isFinite(distanceKm) && distanceKm > 0) {
              if (
                row.distance_km == null ||
                Number(row.distance_km) > distanceKm
              ) {
                return false;
              }
            }
            if (freeCancellation && row.free_cancellation !== true) {
              return false;
            }
            if (amenitiesWanted.length) {
              const am = Array.isArray(row.amenities)
                ? row.amenities.map((x) => String(x).toLowerCase())
                : [];
              const access = Array.isArray(row.accessibility_features)
                ? row.accessibility_features.map((x) => String(x).toLowerCase())
                : [];
              const bag = am.concat(access);
              for (let i = 0; i < amenitiesWanted.length; i += 1) {
                const want = amenitiesWanted[i];
                if (want === "accessibility") {
                  if (!access.length && bag.indexOf("accessibility") === -1) {
                    return false;
                  }
                } else if (bag.indexOf(want) === -1) {
                  return false;
                }
              }
            }
            return true;
          });

          direct.sort(function (a, b) {
            if (sortBy === "price_asc") {
              return (
                (Number(a.price_nightly_cents) || Number.MAX_SAFE_INTEGER) -
                (Number(b.price_nightly_cents) || Number.MAX_SAFE_INTEGER)
              );
            }
            if (sortBy === "price_desc") {
              return (
                (Number(b.price_nightly_cents) || 0) -
                (Number(a.price_nightly_cents) || 0)
              );
            }
            if (sortBy === "distance") {
              return (
                (Number(a.distance_km) || Number.MAX_SAFE_INTEGER) -
                (Number(b.distance_km) || Number.MAX_SAFE_INTEGER)
              );
            }
            if (sortBy === "rating") {
              return (Number(b.star_rating) || 0) - (Number(a.star_rating) || 0);
            }
            if (sortBy === "popularity") {
              return (
                (Number(b.popularity_score) || 0) -
                (Number(a.popularity_score) || 0)
              );
            }
            return 0;
          });
          direct = direct.slice(0, 40);
        } catch (_error) {
          direct = [];
        }

        let duffelSearch = {
          access: "skipped",
          results: [],
          requirement: "Coordinates required for Duffel geographic search."
        };
        if (Number.isFinite(latitude) && Number.isFinite(longitude) && checkIn && checkOut) {
          duffelSearch = await searchDuffelStays(
            {
              check_in: checkIn,
              check_out: checkOut,
              adults,
              children,
              rooms,
              latitude,
              longitude
            },
            process.env
          );
        } else {
          const stays = await probeDuffelStaysAccess(process.env);
          duffelSearch = {
            access: stays.access,
            stays_ready: stays.stays_ready === true,
            results: [],
            note:
              stays.requirement ||
              "Provide check-in/out + map coordinates for Duffel Stays search. Probe-only status returned."
          };
        }

        // Live hotel charges remain OFF regardless of platform Stripe/XLM arming.
        const payableCurrencyCount = 0;

        return res.status(200).json({
          ok: true,
          action: "hotels_search",
          public_live_booking: false,
          payable_currency_count: payableCurrencyCount,
          query: {
            city: city || null,
            check_in: checkIn || null,
            check_out: checkOut || null,
            adults: Number.isFinite(adults) ? adults : 2,
            children: Number.isFinite(children) ? children : 0,
            rooms: Number.isFinite(rooms) ? rooms : 1,
            currency: isSupportedCheckoutCurrency(currency) ? currency : "eur",
            latitude: Number.isFinite(latitude) ? latitude : null,
            longitude: Number.isFinite(longitude) ? longitude : null,
            category: categoryWanted || null,
            stars_min: Number.isFinite(starsMin) ? starsMin : null,
            price_min: Number.isFinite(priceMin) ? priceMin : null,
            price_max: Number.isFinite(priceMax) ? priceMax : null,
            distance_km: Number.isFinite(distanceKm) ? distanceKm : null,
            amenities: amenitiesWanted,
            free_cancellation: freeCancellation,
            sort: sortBy
          },
          results: {
            havkar_direct: direct.map((row) => ({
              provider: "havkar_direct",
              id: row.id,
              property_id: row.property_id,
              title: row.title,
              summary: row.summary,
              category: row.category || row.property_type || null,
              property_type: row.property_type || null,
              star_rating: row.star_rating != null ? Number(row.star_rating) : null,
              amenities: Array.isArray(row.amenities) ? row.amenities : [],
              accessibility_features: Array.isArray(row.accessibility_features)
                ? row.accessibility_features
                : [],
              price_nightly_cents:
                row.price_nightly_cents != null
                  ? Number(row.price_nightly_cents)
                  : null,
              currency: row.currency || "EUR",
              free_cancellation: row.free_cancellation === true,
              popularity_score: Number(row.popularity_score) || 0,
              distance_km:
                row.distance_km != null ? Number(row.distance_km) : null,
              latitude:
                row.latitude != null && Number.isFinite(Number(row.latitude))
                  ? Number(row.latitude)
                  : null,
              longitude:
                row.longitude != null && Number.isFinite(Number(row.longitude))
                  ? Number(row.longitude)
                  : null,
              address_line: row.address_line || null,
              address_city: row.address_city || null,
              address_country: row.address_country || null,
              bookable: false,
              reason:
                "Guest booking checkout stays gated until Owner enables accommodation booking + verified payments."
            })),
            duffel_stays: duffelSearch
          },
          payments_ready: {
            stripe: false,
            xlm: false,
            note:
              "Platform rails may be armed elsewhere; hotel guest charges stay OFF until Owner live-booking authorization."
          },
          stripe_presentment_count: PRESENTMENT_COUNT
        });
      }

      if (action === "hotels_listing_detail") {
        const listingId = String(
          (req.body && (req.body.listing_id || req.body.id)) ||
            (req.query && (req.query.listing_id || req.query.id)) ||
            ""
        ).trim();
        if (!listingId || listingId.length > 80) {
          return sendError(res, 400, "listing_id required");
        }
        try {
          const admin = getSupabaseAdmin();
          let listingRes = await admin
            .from("accommodation_listings")
            .select(
              "id,title,summary,publication_status,property_id,category,star_rating,amenities,price_nightly_cents,currency,free_cancellation,accessibility_features,popularity_score,published_at"
            )
            .eq("id", listingId)
            .eq("publication_status", "published")
            .maybeSingle();
          if (listingRes.error) {
            listingRes = await admin
              .from("accommodation_listings")
              .select(
                "id,title,summary,publication_status,property_id,published_at"
              )
              .eq("id", listingId)
              .eq("publication_status", "published")
              .maybeSingle();
          }
          if (listingRes.error || !listingRes.data) {
            return res.status(404).json({
              ok: false,
              action: "hotels_listing_detail",
              code: "LISTING_NOT_FOUND",
              error: "No published listing found for this id.",
              public_live_booking: false,
              bookable: false
            });
          }
          const listing = listingRes.data;
          const propertyId = listing.property_id;
          const [propRes, addrRes, roomRes, photoRes] = await Promise.all([
            admin
              .from("accommodation_properties")
              .select("id,display_name,marketing_type,legal_category,property_status,operator_id")
              .eq("id", propertyId)
              .maybeSingle(),
            admin
              .from("accommodation_addresses")
              .select(
                "property_id,latitude,longitude,city,country_code,street,street_number"
              )
              .eq("property_id", propertyId)
              .maybeSingle(),
            admin
              .from("accommodation_rooms")
              .select("id,name,category,max_adults,max_children,quantity,amenities,description")
              .eq("property_id", propertyId),
            admin
              .from("accommodation_listing_photos")
              .select("id,storage_path,created_at")
              .eq("listing_id", listingId)
              .order("created_at", { ascending: true })
              .limit(24)
          ]);

          // Match havkar_private.listing_is_public — admin bypasses RLS so we re-check.
          const property = propRes && propRes.data ? propRes.data : null;
          if (!property || property.property_status !== "approved") {
            return res.status(404).json({
              ok: false,
              action: "hotels_listing_detail",
              code: "LISTING_NOT_PUBLIC",
              error: "No public listing found for this id.",
              public_live_booking: false,
              bookable: false
            });
          }

          let host = null;
          const operatorId = property.operator_id || null;
          if (operatorId) {
            const hostLoad = await admin
              .from("accommodation_operators")
              .select("id,legal_name,identity_status,acting_as")
              .eq("id", operatorId)
              .maybeSingle();
            if (hostLoad && hostLoad.data) {
              host = {
                display_name: String(hostLoad.data.legal_name || "Host")
                  .trim()
                  .slice(0, 80),
                identity_status: hostLoad.data.identity_status || "not_started",
                acting_as: hostLoad.data.acting_as || null,
                verified: hostLoad.data.identity_status === "verified"
              };
            }
          }
          if (!host || host.identity_status !== "verified") {
            return res.status(404).json({
              ok: false,
              action: "hotels_listing_detail",
              code: "LISTING_NOT_PUBLIC",
              error: "No public listing found for this id.",
              public_live_booking: false,
              bookable: false
            });
          }

          const addr = (addrRes && addrRes.data) || null;
          if (!addr || !addr.country_code) {
            return res.status(404).json({
              ok: false,
              action: "hotels_listing_detail",
              code: "LISTING_NOT_PUBLIC",
              error: "No public listing found for this id.",
              public_live_booking: false,
              bookable: false
            });
          }
          const ruleRes = await admin
            .from("accommodation_country_rules")
            .select("publish_enabled")
            .eq("country_code", addr.country_code)
            .maybeSingle();
          if (!ruleRes.data || ruleRes.data.publish_enabled !== true) {
            return res.status(404).json({
              ok: false,
              action: "hotels_listing_detail",
              code: "LISTING_NOT_PUBLIC",
              error: "No public listing found for this id.",
              public_live_booking: false,
              bookable: false
            });
          }

          // Do not expose private storage_path to guests. Public URLs only when pipeline exists.
          const photoCount = ((photoRes && photoRes.data) || []).length;
          const gallery = [];

          return res.status(200).json({
            ok: true,
            action: "hotels_listing_detail",
            public_live_booking: false,
            bookable: false,
            payable_currency_count: 0,
            hotel_guest_charges: false,
            stripe_presentment_count: PRESENTMENT_COUNT,
            xlm_display_supported: true,
            listing: {
              id: listing.id,
              property_id: propertyId,
              title: listing.title,
              summary: listing.summary || "",
              category:
                listing.category || property.marketing_type || null,
              star_rating:
                listing.star_rating != null ? Number(listing.star_rating) : null,
              amenities: Array.isArray(listing.amenities)
                ? listing.amenities
                : [],
              accessibility_features: Array.isArray(
                listing.accessibility_features
              )
                ? listing.accessibility_features
                : [],
              price_nightly_cents:
                listing.price_nightly_cents != null
                  ? Number(listing.price_nightly_cents)
                  : null,
              currency: listing.currency || "EUR",
              free_cancellation: listing.free_cancellation === true,
              published_at: listing.published_at || null
            },
            property: {
              id: property.id,
              display_name: property.display_name,
              marketing_type: property.marketing_type,
              legal_category: property.legal_category,
              property_status: property.property_status
            },
            address: {
              city: addr.city || null,
              country_code: addr.country_code || null,
              line: [addr.street_number, addr.street, addr.city]
                .filter(Boolean)
                .join(" "),
              latitude:
                addr.latitude != null && Number.isFinite(Number(addr.latitude))
                  ? Number(addr.latitude)
                  : null,
              longitude:
                addr.longitude != null &&
                Number.isFinite(Number(addr.longitude))
                  ? Number(addr.longitude)
                  : null
            },
            rooms: (roomRes && roomRes.data) || [],
            gallery: gallery,
            gallery_photo_count: photoCount,
            video: null,
            video_note:
              "No licensed host video is published for this listing yet.",
            reviews: [],
            reviews_note:
              "Guest reviews appear only after real completed stays. None invent inventory or ratings.",
            host: {
              display_name: host.display_name,
              identity_status: host.identity_status,
              acting_as: host.acting_as,
              verified: true
            },
            book_gate: {
              code: "HOTELS_LIVE_BOOKING_OFF",
              message:
                "Book stays OFF until legal/finance/security + Owner authorization."
            }
          });
        } catch (error) {
          return sendError(res, 500, "Listing detail failed");
        }
      }

      if (action === "hotels_quote") {
        const listPrice = Number(
          (req.body && req.body.list_price_eur) || 0
        );
        const currency = String(
          (req.body && req.body.currency) || "eur"
        )
          .trim()
          .toLowerCase();
        const method = String((req.body && req.body.method) || "stripe")
          .trim()
          .toLowerCase();
        const provider = String((req.body && req.body.provider) || "havkar_direct")
          .trim()
          .toLowerCase();

        if (provider === "duffel_stays" && (method === "xlm" || method === "xlm_mainnet")) {
          return res.status(403).json({
            ok: false,
            code: "XLM_DUFFEL_STAYS_BLOCKED",
            error:
              "XLM is not offered for Duffel Stays until supplier funding/settlement is verified."
          });
        }

        const quote = await buildGlobalPaymentQuote({
          module: "hotels",
          method,
          currency,
          list_price_eur: listPrice,
          subject_id: String((req.body && req.body.listing_id) || "hotel_quote"),
          idempotency_key:
            String((req.body && req.body.idempotency_key) || "") ||
            "hotels-quote-" + Date.now()
        });

        const isXlm = method === "xlm" || method === "xlm_mainnet";
        let xlmQuote = null;
        let xlmDisplay = null;
        if (isXlm && quote && quote.ok && quote.decision && quote.decision.ok) {
          try {
            const { buildXlmQuote, xlmFromEur } = require("../lib/stellar-checkout.cjs");
            xlmQuote = await buildXlmQuote(quote.decision, {
              env: process.env,
              nowMs: Date.now()
            });
            // Display-only EUR→XLM conversion when settlement destination
            // is not yet configured for hotels (live charges remain OFF).
            if (!xlmQuote || xlmQuote.ok !== true || !xlmQuote.amount_xlm) {
              const rateRes = await fetch(
                "https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=eur&include_last_updated_at=true",
                { headers: { Accept: "application/json" } }
              );
              if (rateRes.ok) {
                const rateBody = await rateRes.json();
                const eurPer = Number(
                  rateBody && rateBody.stellar && rateBody.stellar.eur
                );
                const updated = Number(
                  rateBody && rateBody.stellar && rateBody.stellar.last_updated_at
                );
                const buyerPays =
                  (quote.fees && quote.fees.buyerPays) ||
                  (quote.decision.fees && quote.decision.fees.buyerPays);
                if (Number.isFinite(eurPer) && eurPer > 0 && buyerPays) {
                  xlmDisplay = {
                    ok: true,
                    display_only: true,
                    payable: false,
                    amount_xlm: xlmFromEur(buyerPays, eurPer),
                    eur_per_xlm: eurPer,
                    network_fee_xlm: "0.00001",
                    rate_as_of: Number.isFinite(updated)
                      ? new Date(updated * 1000).toISOString()
                      : null,
                    rate_source: "coingecko:stellar:eur",
                    note:
                      "Display-only XLM equivalent. Settlement destination not armed for hotel live charges."
                  };
                }
              }
            }
          } catch (_e) {
            xlmQuote = null;
          }
        }

        const xlmEffective =
          xlmQuote && xlmQuote.ok === true && xlmQuote.amount_xlm
            ? xlmQuote
            : xlmDisplay;

        const {
          hotelsCommissionProposal,
          hotelsCommissionAppliedNow
        } = require("../lib/hotels-commission-proposal.cjs");
        const { calculateHotelsCommission } = require("../lib/hotels-commission-calc.cjs");
        const hotelsCommissionBreakdown =
          listPrice > 0
            ? calculateHotelsCommission({
                listPriceEur: listPrice,
                taxEur: Number((req.body && req.body.tax_eur) || 0),
                alreadyCommissioned:
                  (req.body && req.body.already_commissioned) === true
              })
            : null;
        return res.status(quote.status || (quote.ok ? 200 : 400)).json({
          ...quote,
          action: "hotels_quote",
          public_live_booking: false,
          charge_allowed_now: false,
          charge_created: false,
          payment_method: isXlm ? "xlm_mainnet" : "stripe",
          xlm_is_not_a_stripe_currency: isXlm ? true : undefined,
          xlm_quote: xlmQuote,
          xlm_display: xlmDisplay,
          amount_xlm: xlmEffective && xlmEffective.amount_xlm,
          eur_per_xlm: xlmEffective && xlmEffective.eur_per_xlm,
          network_fee_xlm: xlmEffective && xlmEffective.network_fee_xlm,
          rate_as_of: xlmEffective && xlmEffective.rate_as_of,
          availability_status: "not_yet_available",
          availability_label: "Not yet available",
          availability_label_it: "Non ancora disponibile",
          availability_reason:
            "Live hotel charges stay OFF until Duffel Stays access, end-to-end verification, and explicit Owner approval.",
          taxes_note:
            "Taxes and service fees must be disclosed from supplier/property before charge.",
          cancellation_note:
            "Cancellation/refund terms come from the property policy or Duffel rate conditions. Hotels draft cancel/refund text is in terms.html#accommodation — counsel blanks remain.",
          duplicate_protection:
            "DB EXCLUDE overlap guard scaffolds anti-double-book; live booking RPC stays false. Stripe/XLM charge idempotency only when armed.",
          hotels_commission: hotelsCommissionProposal(),
          hotels_commission_applied: hotelsCommissionAppliedNow(),
          hotels_commission_breakdown: hotelsCommissionBreakdown
        });
      }

      if (action === "hotels_book") {
        if (!publicLiveHotelBooking) {
          return res.status(403).json({
            ok: false,
            code: "HOTELS_LIVE_BOOKING_OFF",
            error:
              "Public live hotel booking is OFF. Owner must set HAVKAR_HOTELS_LIVE_BOOKING_ENABLED=true after verification.",
            public_live_booking: false,
            payable_currency_count: 0,
            hotel_guest_charges: false,
            anti_double_book_schema: "SCAFFOLDED_ON_PROD",
            idempotency_supported_when_armed: true
          });
        }

        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }

        /* Dual gate honesty: env alone is not enough — RPC must also be true. */
        try {
          const admin = getSupabaseAdmin();
          const rpc = await admin.rpc("havkar_accommodation_booking_enabled");
          const bookingRpcOn = rpc && rpc.error == null && rpc.data === true;
          if (!bookingRpcOn) {
            return res.status(403).json({
              ok: false,
              code: "HOTELS_BOOKING_RPC_OFF",
              error:
                "Booking RPC havkar_accommodation_booking_enabled() is false. Live booking stays OFF until Owner+legal+PSP arming.",
              public_live_booking: false,
              payable_currency_count: 0,
              hotel_guest_charges: false,
              anti_double_book_schema: "SCAFFOLDED_ON_PROD"
            });
          }
        } catch (_rpcErr) {
          return res.status(403).json({
            ok: false,
            code: "HOTELS_BOOKING_RPC_OFF",
            error:
              "Booking RPC could not be verified. Live booking stays OFF.",
            public_live_booking: false,
            payable_currency_count: 0,
            hotel_guest_charges: false
          });
        }

        return res.status(403).json({
          ok: false,
          code: "HOTELS_BOOKING_NOT_ARMED",
          error:
            "Booking pipeline requires verified inventory acceptance + payment settlement before confirmation. Not armed for public traffic.",
          public_live_booking: false,
          payable_currency_count: 0,
          hotel_guest_charges: false,
          anti_double_book_schema: "SCAFFOLDED_ON_PROD",
          idempotency_supported_when_armed: true
        });
      }

      if (action === "hotels_cancel") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        const reference = String(
          (req.body && req.body.booking_reference) || ""
        ).trim();
        if (!reference) {
          return sendError(res, 400, "booking_reference required");
        }
        try {
          const admin = getSupabaseAdmin();
          const loaded = await admin
            .from("accommodation_guest_bookings")
            .select("id,status,guest_user_id,booking_reference")
            .eq("booking_reference", reference)
            .eq("guest_user_id", auth.user.id)
            .maybeSingle();
          if (!loaded.data) {
            return sendError(res, 404, "Booking not found");
          }
          if (loaded.data.status === "confirmed" || loaded.data.status === "paid_pending_supplier") {
            try {
              await admin.from("accommodation_booking_audit").insert({
                booking_id: loaded.data.id,
                actor_id: auth.user.id,
                action: "cancel_blocked_refund_workflow",
                detail: {
                  status: loaded.data.status,
                  refund_status: "blocked_until_owner_terms"
                }
              });
            } catch (_audit) {
              /* audit best-effort */
            }
            return res.status(403).json({
              ok: false,
              code: "CANCEL_REQUIRES_REFUND_WORKFLOW",
              error:
                "Confirmed bookings cancel only through verified refund workflow. Public auto-cancel is OFF. Hotels commission rates are Owner-confirmed (10% host / 0% guest) but refund/settlement runbook stays blocked until counsel + Owner + PSP clearance.",
              refund_status: "blocked_until_owner_terms",
              settlement_status: "blocked_until_owner_terms",
              hotels_commission_applied: true,
              live_charges: false
            });
          }
          const updated = await admin
            .from("accommodation_guest_bookings")
            .update({
              status: "cancelled",
              refund_status: "not_required",
              settlement_status: "not_started",
              updated_at: new Date().toISOString()
            })
            .eq("id", loaded.data.id)
            .select("id,booking_reference,status,refund_status,settlement_status")
            .single();
          try {
            await admin.from("accommodation_booking_audit").insert({
              booking_id: loaded.data.id,
              actor_id: auth.user.id,
              action: "cancel_soft_pre_payment",
              detail: { status: "cancelled" }
            });
          } catch (_audit2) {
            /* audit best-effort */
          }
          return res.status(200).json({
            ok: true,
            action: "hotels_cancel",
            booking: updated.data,
            live_charges: false
          });
        } catch (error) {
          return sendError(res, 500, "Cancel failed");
        }
      }

      if (action === "hotels_history") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        try {
          const admin = getSupabaseAdmin();
          const loaded = await admin
            .from("accommodation_guest_bookings")
            .select(
              "id,booking_reference,provider,check_in,check_out,status,currency,total_cents,created_at"
            )
            .eq("guest_user_id", auth.user.id)
            .order("created_at", { ascending: false })
            .limit(50);
          return res.status(200).json({
            ok: true,
            action: "hotels_history",
            bookings: (loaded && loaded.data) || []
          });
        } catch (_error) {
          return res.status(200).json({
            ok: true,
            action: "hotels_history",
            bookings: [],
            note: "Bookings table unavailable until migration is applied."
          });
        }
      }

      if (action === "hotels_owner_status") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        try {
          const admin = getSupabaseAdmin();
          const operator = await admin
            .from("accommodation_operators")
            .select("id,identity_status,phone_confirmed_at")
            .eq("user_id", auth.user.id)
            .maybeSingle();

          // Reuse existing HAVKAR verification badges + Stripe Connect KYC.
          // Do not create a separate Stripe Identity Verification Sessions flow.
          let verificationBadges = [];
          try {
            const badgeLoad = await admin.rpc(
              "havkar_public_verification_badges",
              { p_user_id: auth.user.id }
            );
            if (!badgeLoad.error && Array.isArray(badgeLoad.data)) {
              verificationBadges = badgeLoad.data;
            } else if (!badgeLoad.error && badgeLoad.data) {
              verificationBadges = badgeLoad.data;
            }
          } catch (_badgeErr) {
            verificationBadges = [];
          }

          let connectAccount = null;
          try {
            const {
              refreshHotelsConnectAccount,
              connectSnapshotFromRow
            } = require("../lib/hotels-connect-sync.cjs");
            const connectLoad = await admin
              .from("marketplace_seller_connect_accounts")
              .select(
                "stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status"
              )
              .eq("user_id", auth.user.id)
              .maybeSingle();
            const syncRequested =
              String((req.body && req.body.sync) || "").toLowerCase() ===
                "true" ||
              String((req.body && req.body.sync) || "") === "1" ||
              String((req.query && req.query.sync) || "").toLowerCase() ===
                "true" ||
              String((req.body && req.body.connect_return) || "")
                .toLowerCase()
                .indexOf("return") !== -1 ||
              String((req.body && req.body.connect_return) || "")
                .toLowerCase()
                .indexOf("refresh") !== -1;
            if (!connectLoad.error && connectLoad.data) {
              const stripeReady = Boolean(
                String(process.env.STRIPE_SECRET_KEY || "").trim()
              );
              const refreshed = await refreshHotelsConnectAccount({
                admin,
                stripe: stripeReady ? getStripe() : null,
                userId: auth.user.id,
                connectRow: connectLoad.data,
                syncRequested,
                retrieveMarketplaceConnectAccount,
                connectAccountFlagsFromV2,
                connectOnboardingStatusFromAccount,
                sanitizeConnectRequirements
              });
              connectAccount = refreshed.connectAccount;
            } else {
              connectAccount = connectSnapshotFromRow(null);
            }
          } catch (_connectErr) {
            const {
              connectSnapshotFromRow: emptyConnect
            } = require("../lib/hotels-connect-sync.cjs");
            connectAccount = emptyConnect(null);
          }

          const identityReuse = {
            supabase_auth: true,
            havkar_verification_badges: true,
            stripe_connect_kyc: true,
            stripe_identity_verification_sessions: false,
            badges_alone_not_legal_kyc: true,
            provider_verified_identity_required: true,
            connect_onboard_action: "hotels_connect_onboard",
            note:
              "Hotels hosts reuse Supabase Auth + display badges + Stripe Connect Express KYC (onboard from accommodation-manage; same account as Buy&Sell). Only provider-verified Connect status counts — badges alone are insufficient. Separate Stripe Identity Verification Sessions product stays OFF (paid)."
          };

          const { evaluateHostKycReadiness } = require("../lib/hotels-host-kyc-readiness.cjs");
          const {
            hotelsCommissionProposal,
            hotelsCommissionAppliedNow
          } = require("../lib/hotels-commission-proposal.cjs");
          if (!operator.data) {
            const kycEmpty = evaluateHostKycReadiness({
              emailConfirmed: Boolean(auth.user.email_confirmed_at),
              identityStatus: "not_started",
              badges: verificationBadges,
              connect: connectAccount
            });
            return res.status(200).json({
              ok: true,
              action: "hotels_owner_status",
              operator: null,
              properties: [],
              payouts_eligible: false,
              verification_badges: verificationBadges,
              stripe_connect: connectAccount,
              identity_reuse: identityReuse,
              host_kyc_readiness: kycEmpty,
              hotels_commission: hotelsCommissionProposal(),
              hotels_commission_applied: hotelsCommissionAppliedNow(),
              connect_setup_url: "accommodation-manage.html",
              connect_onboard_action: "hotels_connect_onboard",
              public_live_booking: false,
              hotel_guest_charges: false,
              note: "Register via accommodation-apply before owner tools unlock. Complete Connect Express KYC from accommodation-manage (existing infra)."
            });
          }
          const properties = await admin
            .from("accommodation_properties")
            .select("id,display_name,property_status")
            .eq("operator_id", operator.data.id);
          const propertyIds = (properties.data || []).map((row) => row.id);
          let rooms = [];
          if (propertyIds.length) {
            const roomLoad = await admin
              .from("accommodation_rooms")
              .select("id,property_id,name,category,max_adults,max_children,quantity")
              .in("property_id", propertyIds);
            rooms = (roomLoad && roomLoad.data) || [];
          }
          const payoutsEligible =
            operator.data.identity_status === "verified" &&
            (properties.data || []).some(
              (row) => row.property_status === "approved"
            );
          const hostKyc = evaluateHostKycReadiness({
            emailConfirmed: Boolean(auth.user.email_confirmed_at),
            identityStatus: operator.data.identity_status,
            badges: verificationBadges,
            connect: connectAccount
          });
          return res.status(200).json({
            ok: true,
            action: "hotels_owner_status",
            operator: {
              id: operator.data.id,
              identity_status: operator.data.identity_status
            },
            properties: properties.data || [],
            rooms,
            payouts_eligible: payoutsEligible === true,
            verification_badges: verificationBadges,
            stripe_connect: connectAccount,
            identity_reuse: identityReuse,
            host_kyc_readiness: hostKyc,
            hotels_commission: hotelsCommissionProposal(),
            hotels_commission_applied: hotelsCommissionAppliedNow(),
            connect_setup_url: "accommodation-manage.html",
            connect_onboard_action: "hotels_connect_onboard",
            public_live_booking: false,
            hotel_guest_charges: false,
            payable_currency_count: 0,
            payouts_note:
              "Property registration does not authorize unverified owners to receive payouts. Complete Stripe Connect Express from accommodation Property tools (same Connect account as Buy&Sell). Badges alone ≠ legal KYC — provider-verified Connect required. Guest hotel charges stay OFF regardless of Connect status.",
            staff_permissions: "Owner tools only; staff roles require admin assignment."
          });
        } catch (error) {
          return sendError(res, 500, "Owner status failed");
        }
      }

      if (action === "hotels_geocode") {
        const { geocodeDestination } = require("../lib/geocode-destination.cjs");
        const query = String(
          (req.body && (req.body.query || req.body.city || req.body.destination)) ||
            (req.query && (req.query.query || req.query.city)) ||
            ""
        );
        const geo = await geocodeDestination(query);
        return res.status(geo.ok ? 200 : 404).json({
          action: "hotels_geocode",
          ...geo
        });
      }

      if (action === "hotels_stripe_currency_audit") {
        const {
          buildCurrencyAudit
        } = require("../lib/stripe-currency-capability-audit.cjs");
        let account = null;
        try {
          account = await getStripe().accounts.retrieve();
        } catch (error) {
          return sendError(
            res,
            500,
            "Unable to retrieve Stripe account for currency audit"
          );
        }
        const audit = buildCurrencyAudit(account, []);
        return res.status(200).json({
          ok: true,
          action: "hotels_stripe_currency_audit",
          public_live_booking: false,
          ...audit,
          stripe_api_accepted_extra_vs_prior_60_removed: true
        });
      }

      if (action === "hotels_owner_rooms") {
        const auth = await authenticateUser(req);
        if (!auth.user) {
          return sendError(res, 401, auth.error || "Authentication required");
        }
        const propertyId = String(
          (req.body && req.body.property_id) || ""
        ).trim();
        const name = String((req.body && req.body.name) || "").trim();
        const category = String((req.body && req.body.category) || "standard")
          .trim()
          .toLowerCase();
        if (!propertyId || name.length < 2) {
          return sendError(res, 400, "property_id and room name required");
        }
        try {
          const admin = getSupabaseAdmin();
          const property = await admin
            .from("accommodation_properties")
            .select("id,operator_id,accommodation_operators!inner(user_id)")
            .eq("id", propertyId)
            .maybeSingle();
          const ownerId =
            property.data &&
            property.data.accommodation_operators &&
            property.data.accommodation_operators.user_id;
          if (!property.data || ownerId !== auth.user.id) {
            // Fallback without join shape
            const op = await admin
              .from("accommodation_operators")
              .select("id")
              .eq("user_id", auth.user.id)
              .maybeSingle();
            const owned = await admin
              .from("accommodation_properties")
              .select("id")
              .eq("id", propertyId)
              .eq("operator_id", op.data && op.data.id)
              .maybeSingle();
            if (!owned.data) {
              return sendError(res, 403, "Not your property");
            }
          }
          const inserted = await admin
            .from("accommodation_rooms")
            .insert({
              property_id: propertyId,
              name,
              category,
              max_adults: Math.max(
                1,
                Math.min(20, Number((req.body && req.body.max_adults) || 2))
              ),
              max_children: Math.max(
                0,
                Math.min(20, Number((req.body && req.body.max_children) || 0))
              ),
              quantity: Math.max(
                1,
                Math.min(500, Number((req.body && req.body.quantity) || 1))
              ),
              description: String((req.body && req.body.description) || "").slice(
                0,
                4000
              ) || null
            })
            .select("id,property_id,name,category,quantity,max_adults,max_children")
            .single();
          if (inserted.error) {
            return sendError(res, 400, inserted.error.message || "Room save failed");
          }
          return res.status(200).json({
            ok: true,
            action: "hotels_owner_rooms",
            room: inserted.data,
            note: "Room inventory saved. Public booking stays gated."
          });
        } catch (error) {
          return sendError(res, 500, "Room inventory failed");
        }
      }

      if (action === "hotels_payment_probe") {
        // Verifies quote rails without creating public live charges.
        const method = String((req.body && req.body.method) || "stripe")
          .trim()
          .toLowerCase();
        const currency = String((req.body && req.body.currency) || "eur")
          .trim()
          .toLowerCase();
        const quote = await buildGlobalPaymentQuote({
          module: "hotels",
          method,
          currency,
          list_price_eur: Number((req.body && req.body.list_price_eur) || 80),
          subject_id: "hotels_payment_probe",
          idempotency_key: "hotels-probe-" + Date.now()
        });
        const isXlm = method === "xlm" || method === "xlm_mainnet";
        return res.status(quote.status || (quote.ok ? 200 : 400)).json({
          ...quote,
          action: "hotels_payment_probe",
          public_live_booking: false,
          charge_created: false,
          charge_allowed_now: false,
          payment_method: isXlm ? "xlm_mainnet" : "stripe",
          xlm_is_not_a_stripe_currency: isXlm ? true : undefined,
          availability_status: "not_yet_available",
          availability_label: "Not yet available",
          note:
            "Probe only — no PaymentIntent/Checkout/XLM settlement created. Public live hotel payments stay OFF."
        });
      }

      return sendError(res, 400, "Unknown hotels action");
    } catch (error) {
      console.error("HAVKAR hotels error:", error && error.message);
      return sendError(res, 500, "Hotels request failed");
    }
  }


  if (isStripeSandboxPayoutE2eRequest(req)) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendError(res, 405, "Method not allowed");
    }
    try {
      const {
        runSandboxPaymentScenario
      } = require("../lib/stripe-sandbox-payment-e2e.cjs");
      const result = await runSandboxPaymentScenario(process.env, req.body);
      return res.status(result.httpStatus || (result.ok ? 200 : 500)).json(result);
    } catch (error) {
      console.error("HAVKAR staging sandbox payment e2e error:", error && error.message);
      return res.status(500).json({
        ok: false,
        code: "SANDBOX_PAYMENT_E2E_FAILED",
        error: "Sandbox payment e2e failed"
      });
    }
  }

  {
    const bodyActionEarly = String((req.body && req.body.action) || "");
    if (
      req.method === "POST" &&
      (bodyActionEarly === "jobs_payment_methods" ||
        bodyActionEarly === "services_payment_methods" ||
        bodyActionEarly === "jobs_quote" ||
        bodyActionEarly === "jobs_checkout" ||
        bodyActionEarly === "jobs_owner_micro_checkout" ||
        bodyActionEarly === "jobs_subscription_checkout" ||
        bodyActionEarly === "jobs_company_verify" ||
        bodyActionEarly === "jobs_company_list_review" ||
        bodyActionEarly === "jobs_company_submit_review" ||
        bodyActionEarly === "services_quote" ||
        bodyActionEarly === "services_buy_checkout" ||
        bodyActionEarly === "services_provider_status" ||
        bodyActionEarly === "services_request_completion" ||
        bodyActionEarly === "services_confirm_completion" ||
        bodyActionEarly === "services_review_create" ||
        bodyActionEarly === "services_complaint_create" ||
        bodyActionEarly === "services_categories" ||
        bodyActionEarly === "services_connect_onboard" ||
        bodyActionEarly === "services_owner_panel" ||
        bodyActionEarly === "services_category_upsert" ||
        bodyActionEarly === "services_provider_set_verification" ||
        bodyActionEarly === "services_complaint_resolve" ||
        bodyActionEarly === "services_refund_prepare" ||
        bodyActionEarly === "services_geo_search" ||
        String(bodyActionEarly || "").indexOf("services_") === 0)
    ) {
      try {
        const paymentsApi = await loadJobsServicesPayments();
        const jobsPaymentMethods =
          paymentsApi.jobsPaymentMethods ||
          paymentsApi.default?.jobsPaymentMethods;
        const servicesPaymentMethods =
          paymentsApi.servicesPaymentMethods ||
          paymentsApi.default?.servicesPaymentMethods;
        const billingMod = await loadJobBilling();
        const jobBilling = billingMod.default || billingMod;
        const serviceCommerce = require("../havkar-service-commerce.js");
        const {
          buildServicesDestinationCheckoutParams,
          resolveServiceProviderConnectAccount,
          decideServicesCheckout,
          servicesPaymentsArmed
        } = require("../lib/services-checkout.cjs");
        const {
          filterServicesByDistance,
          osmEmbedUrl,
          haversineKm
        } = require("../lib/services-geo.cjs");
        const servicesOps = require("../lib/services-ops-handlers.cjs");
        const servicesGlobalOps = require("../lib/services-global-ops.cjs");

        if (bodyActionEarly === "jobs_payment_methods") {
          return res.status(200).json(jobsPaymentMethods(process.env));
        }
        if (bodyActionEarly === "services_payment_methods") {
          return res.status(200).json(servicesPaymentMethods(process.env));
        }

        if (servicesOps.isServicesOpsAction(bodyActionEarly)) {
          const authOps =
            bodyActionEarly === "services_connect_countries"
              ? { user: null }
              : await authenticateUser(req);
          if (
            bodyActionEarly !== "services_connect_countries" &&
            (!authOps || !authOps.user)
          ) {
            return sendError(
              res,
              401,
              (authOps && authOps.error) || "Authentication required"
            );
          }
          return await servicesOps.handleServicesOpsAction({
            action: bodyActionEarly,
            req,
            res,
            auth: authOps,
            supabase: getSupabaseAdmin(),
            sendError,
            isPrimaryHavkarOwner,
            serviceCommerce,
            createMarketplaceConnectAccount,
            createRecipientAccountOnboardingLink,
            allowedCheckoutOrigin,
            getStripe
          });
        }

        const method = String(
          (req.body && (req.body.method || req.body.payment_method)) || "stripe"
        );
        const isXlm = method === "xlm" || method === "xlm_mainnet";

        if (bodyActionEarly === "jobs_quote") {
          const planName = String((req.body && req.body.plan) || "Professional");
          const ordinary = jobBilling.ORDINARY_PLANS[planName];
          const corporate = jobBilling.COMPANY_PLANS[planName];
          const listEur = ordinary
            ? ordinary.eur
            : corporate
              ? corporate.eur
              : null;
          if (listEur == null) {
            return res.status(400).json({
              ok: false,
              error: "Unknown jobs plan.",
              ordinary_plans: Object.keys(jobBilling.ORDINARY_PLANS),
              corporate_plans: Object.keys(jobBilling.COMPANY_PLANS)
            });
          }
          const catalog = jobsPaymentMethods(process.env);
          const chargeAllowed = Boolean(
            catalog.live_flag_armed &&
              ((isXlm &&
                catalog.methods.find((m) => m.id === "xlm_mainnet")
                  ?.charge_allowed_now) ||
                (!isXlm &&
                  catalog.methods.find((m) => m.id === "stripe")
                    ?.charge_allowed_now))
          );
          let xlmDisplay = null;
          if (isXlm) {
            if (corporate) {
              return res.status(200).json({
                ok: true,
                action: "jobs_quote",
                payment_method: "xlm_mainnet",
                plan: planName,
                billing: "stripe_subscription_monthly",
                xlm_supported: false,
                charge_allowed_now: false,
                charge_created: false,
                availability_status: "not_yet_available",
                availability_label: "Not yet available",
                error:
                  "Corporate monthly subscriptions renew on Stripe only. XLM cannot start automatic renewals."
              });
            }
            xlmDisplay = await fetchDisplayXlmFromEur(listEur);
          }
          let corporateGate = null;
          let corporateChargeAllowed = chargeAllowed;
          if (corporate) {
            const companyId = String(
              (req.body && req.body.company_id) || ""
            ).trim();
            if (!companyId) {
              corporateGate = {
                ok: false,
                code: "company_required",
                error:
                  "Corporate quote requires company_id for a verified company."
              };
              corporateChargeAllowed = false;
            } else {
              const companyLoaded = await getSupabaseAdmin()
                .from("job_companies")
                .select("id,verification_status,owner_user_id,legal_name")
                .eq("id", companyId)
                .maybeSingle();
              const company = companyLoaded.data;
              const may = jobBilling.companyMaySubscribe(company);
              if (!may.ok) {
                corporateGate = may;
                corporateChargeAllowed = false;
              } else {
                corporateGate = {
                  ok: true,
                  verification_status: company.verification_status,
                  active_listing_limit: corporate.activeAdvertisementLimit
                };
              }
            }
          }
          return res.status(200).json({
            ok: true,
            action: "jobs_quote",
            payment_method: isXlm ? "xlm_mainnet" : "stripe",
            plan: planName,
            list_price_eur: listEur,
            billing: ordinary
              ? "one_time_prepaid"
              : "stripe_subscription_monthly",
            period_days: ordinary ? ordinary.durationDays : null,
            auto_renew: Boolean(corporate),
            active_listing_limit: corporate
              ? corporate.activeAdvertisementLimit
              : null,
            payout_model: "platform_listing_fee_only",
            payout_note:
              "Jobs fees are HAVKAR listing fees. This is not a wage payout to a worker bank account. Marketplace Connect payout limits are separate.",
            stripe_presentment_count: catalog.stripe_presentment_count,
            xlm_is_not_a_stripe_currency: true,
            xlm_display: xlmDisplay,
            amount_xlm: xlmDisplay && xlmDisplay.amount_xlm,
            eur_per_xlm: xlmDisplay && xlmDisplay.eur_per_xlm,
            rate_as_of: xlmDisplay && xlmDisplay.rate_as_of,
            rate_source: xlmDisplay && xlmDisplay.rate_source,
            network_fee_xlm: xlmDisplay && xlmDisplay.network_fee_xlm,
            charge_allowed_now: corporate
              ? corporateChargeAllowed
              : chargeAllowed,
            charge_created: false,
            corporate_gate: corporateGate,
            availability_status:
              (corporate ? corporateChargeAllowed : chargeAllowed)
                ? "available"
                : "not_yet_available",
            availability_label:
              (corporate ? corporateChargeAllowed : chargeAllowed)
                ? "Available"
                : "Not yet available",
            availability_reason:
              (corporateGate && corporateGate.error) ||
              (catalog.gate && catalog.gate.message),
            error: corporateGate && corporateGate.error ? corporateGate.error : undefined
          });
        }

        if (bodyActionEarly === "jobs_owner_micro_checkout") {
          const {
            CONFIRM_PHRASE: JOBS_MICRO_CONFIRM,
            AMOUNT_CENTS: JOBS_MICRO_CENTS,
            AMOUNT_EUR: JOBS_MICRO_EUR,
            isOwnerIdentity: isJobsMicroOwner,
            createOwnerJobsMicroCheckoutSession
          } = require("../lib/owner-jobs-micro-checkout.cjs");

          const authMicro = await authenticateUser(req);
          if (!authMicro.user) {
            return sendError(
              res,
              401,
              authMicro.error || "Authentication required"
            );
          }
          if (!isJobsMicroOwner(authMicro.user)) {
            return res.status(403).json({
              ok: false,
              charged: false,
              activated: false,
              code: "OWNER_REQUIRED",
              error:
                "Only the primary HAVKAR Owner may prepare the €1.00 Jobs micro Checkout."
            });
          }
          if (
            String((req.body && req.body.confirm) || "") !== JOBS_MICRO_CONFIRM
          ) {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              code: "CONFIRM_REQUIRED",
              error: "Exact Owner confirm phrase required.",
              required_confirm: JOBS_MICRO_CONFIRM
            });
          }
          if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
            return res.status(503).json({
              ok: false,
              charged: false,
              activated: false,
              code: "STRIPE_NOT_CONFIGURED",
              error: "Stripe is not configured."
            });
          }
          if (String(process.env.HAVKAR_JOB_PAYMENTS_ENABLED || "") !== "true") {
            return res.status(403).json({
              ok: false,
              charged: false,
              activated: false,
              code: "JOBS_PAYMENTS_OFF",
              error: "Jobs live payments are not armed."
            });
          }

          const microJobId = String((req.body && req.body.job_id) || "").trim();
          if (!microJobId) {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              error: "job_id is required."
            });
          }

          const loadedMicroJob = await getSupabaseAdmin()
            .from("jobs")
            .select(
              "id,user_id,title,status,plan,monthly_fee,employer_kind,last_stripe_session_id"
            )
            .eq("id", microJobId)
            .maybeSingle();
          const microJob = loadedMicroJob && loadedMicroJob.data;
          if (loadedMicroJob.error || !microJob) {
            return res.status(404).json({
              ok: false,
              charged: false,
              activated: false,
              error: "Job listing was not found."
            });
          }
          if (String(microJob.status) !== "pending_payment") {
            return res.status(409).json({
              ok: false,
              charged: false,
              activated: false,
              code: "JOB_NOT_PENDING_PAYMENT",
              error: "Only pending_payment listings can use Owner micro Checkout."
            });
          }
          if (String(microJob.employer_kind || "ordinary") === "company") {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              error: "Owner micro Checkout is for ordinary prepaid listings only."
            });
          }

          const billingModMicro = await loadJobBilling();
          const jobBillingMicro = billingModMicro.default || billingModMicro;
          const ordinaryMicro =
            jobBillingMicro.ORDINARY_PLANS &&
            jobBillingMicro.ORDINARY_PLANS[String(microJob.plan || "")];
          if (
            !ordinaryMicro ||
            Math.round(Number(microJob.monthly_fee) * 100) !==
              Number(ordinaryMicro.cents)
          ) {
            return res.status(409).json({
              ok: false,
              charged: false,
              activated: false,
              code: "CATALOG_PRICE_INVALID",
              error:
                "Listing catalog fee must still match the public plan (€9.99/€19.99/€39.99). Micro Checkout does not change public tariffs."
            });
          }

          try {
            const session = await createOwnerJobsMicroCheckoutSession(
              getStripe(),
              {
                origin: allowedCheckoutOrigin(req),
                job: microJob,
                ownerUser: authMicro.user,
                refreshToken:
                  (req.body &&
                    (req.body.checkout_refresh || req.body.refresh_token)) ||
                  Date.now()
              }
            );
            // Do not set last_stripe_session_id before payment — webhook uses
            // that field for fulfillment idempotency after status=active.
            return res.status(200).json({
              ok: true,
              charged: false,
              activated: false,
              owner_micro: true,
              public_list_price_eur: ordinaryMicro.eur,
              micro_charge_eur: JOBS_MICRO_EUR,
              micro_charge_cents: JOBS_MICRO_CENTS,
              checkout_url: session.url,
              session_id: session.id,
              job_id: String(microJob.id),
              plan: String(microJob.plan || ""),
              billing: "owner_micro_test",
              payout_model: "platform_listing_fee_only",
              note:
                "Owner-only €1.00 live micro charge. Public Jobs tariffs stay unchanged. Completing Checkout activates the listing via webhook."
            });
          } catch (microErr) {
            console.error(
              "jobs_owner_micro_checkout failed",
              microErr && microErr.message
            );
            return res.status(500).json({
              ok: false,
              charged: false,
              activated: false,
              error: "Owner Jobs micro Checkout could not be started."
            });
          }
        }

        if (bodyActionEarly === "jobs_checkout") {
          const authJobs = await authenticateUser(req);
          if (!authJobs.user) {
            return sendError(
              res,
              401,
              authJobs.error || "Authentication required"
            );
          }
          if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
            return res.status(503).json({
              ok: false,
              charged: false,
              activated: false,
              code: "STRIPE_NOT_CONFIGURED",
              error:
                "Stripe is not configured. Job advertisement was NOT activated."
            });
          }
          const catalog = jobsPaymentMethods(process.env);
          const stripeMethod = catalog.methods.find((m) => m.id === "stripe");
          if (
            !catalog.live_flag_armed ||
            !(stripeMethod && stripeMethod.charge_allowed_now)
          ) {
            return res.status(403).json({
              ok: false,
              charged: false,
              activated: false,
              code: "JOBS_PAYMENTS_OFF",
              error:
                (catalog.gate && catalog.gate.message) ||
                "Jobs live payments are not armed. Advertisement NOT activated."
            });
          }
          const jobId = String((req.body && req.body.job_id) || "").trim();
          if (!jobId) {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              error: "job_id is required."
            });
          }
          const loadedJob = await getSupabaseAdmin()
            .from("jobs")
            .select(
              "id,user_id,title,status,plan,monthly_fee,employer_kind,last_stripe_session_id"
            )
            .eq("id", jobId)
            .eq("user_id", authJobs.user.id)
            .maybeSingle();
          if (loadedJob.error || !loadedJob.data) {
            return res.status(404).json({
              ok: false,
              charged: false,
              activated: false,
              error: "Job listing was not found for this account."
            });
          }
          const jobRow = loadedJob.data;
          if (String(jobRow.employer_kind || "ordinary") === "company") {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              code: "CORPORATE_USE_SUBSCRIPTION",
              error:
                "Corporate Jobs use Stripe subscriptions after company verification. This Checkout is for ordinary prepaid listings only."
            });
          }
          if (String(jobRow.status) !== "pending_payment") {
            return res.status(409).json({
              ok: false,
              charged: false,
              activated: false,
              code: "JOB_NOT_PENDING_PAYMENT",
              error:
                "Only pending_payment ordinary listings can start Checkout. Status: " +
                String(jobRow.status || "")
            });
          }
          const planName = String(jobRow.plan || "Basic");
          const ordinary = jobBilling.ORDINARY_PLANS[planName];
          if (!ordinary) {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              error: "Unknown ordinary Jobs plan on this listing."
            });
          }
          const expectedFee = Number(jobRow.monthly_fee);
          if (
            !Number.isFinite(expectedFee) ||
            Math.round(expectedFee * 100) !== ordinary.cents
          ) {
            return res.status(409).json({
              ok: false,
              charged: false,
              activated: false,
              code: "PLAN_AMOUNT_MISMATCH",
              error:
                "Stored listing fee does not match the approved ordinary plan amount."
            });
          }
          const origin = allowedCheckoutOrigin(req);
          const successUrl =
            origin +
            "/jobs.html?job_paid=1&session_id={CHECKOUT_SESSION_ID}";
          const cancelUrl = origin + "/jobs.html?job_paid=0&mine=1";
          try {
            const session = await getStripe().checkout.sessions.create(
              {
                mode: "payment",
                customer_email: authJobs.user.email || undefined,
                line_items: [
                  {
                    quantity: 1,
                    price_data: {
                      currency: "eur",
                      unit_amount: ordinary.cents,
                      product_data: {
                        name:
                          "HAVKAR Jobs listing — " +
                          planName +
                          " (30 days prepaid)",
                        description: String(jobRow.title || "Job advertisement")
                          .slice(0, 200)
                      }
                    }
                  }
                ],
                success_url: successUrl,
                cancel_url: cancelUrl,
                metadata: {
                  havkar_purpose: "job_advertisement",
                  havkar_flow: "jobs",
                  job_id: String(jobRow.id),
                  user_id: String(authJobs.user.id),
                  plan: planName
                },
                payment_intent_data: {
                  metadata: {
                    havkar_purpose: "job_advertisement",
                    havkar_flow: "jobs",
                    job_id: String(jobRow.id),
                    user_id: String(authJobs.user.id),
                    plan: planName
                  }
                }
              },
              {
                // Include a refresh token so expired/incomplete Checkout links
                // can be replaced with a new unpaid session. Do not reuse a
                // forever-stable key that pins an old Stripe Session URL.
                idempotencyKey: (
                  "job_ad_" +
                  String(jobRow.id) +
                  "_" +
                  String(authJobs.user.id) +
                  "_" +
                  planName +
                  "_" +
                  ordinary.cents +
                  "_" +
                  String(
                    (req.body &&
                      (req.body.checkout_refresh ||
                        req.body.refresh_token ||
                        req.body.idempotency_key)) ||
                      Date.now()
                  )
                    .replace(/[^A-Za-z0-9_-]/g, "")
                    .slice(0, 40)
                ).slice(0, 255)
              }
            );
            // Do not set last_stripe_session_id before payment — webhook uses
            // that field for fulfillment idempotency after status=active.
            return res.status(200).json({
              ok: true,
              charged: false,
              activated: false,
              checkout_url: session.url,
              session_id: session.id,
              job_id: String(jobRow.id),
              plan: planName,
              list_price_eur: ordinary.eur,
              period_days: ordinary.durationDays,
              billing: "one_time_prepaid",
              payout_model: "platform_listing_fee_only",
              payout_note:
                "Listing fee to HAVKAR only. Not a wage transfer to a worker bank account."
            });
          } catch (checkoutErr) {
            console.error(
              "jobs_checkout failed",
              checkoutErr && checkoutErr.message
            );
            return res.status(500).json({
              ok: false,
              charged: false,
              activated: false,
              error:
                "Jobs Checkout could not be started. Advertisement NOT activated."
            });
          }
        }

        if (bodyActionEarly === "jobs_company_list_review") {
          const authList = await authenticateUser(req);
          if (!authList.user) {
            return sendError(
              res,
              401,
              authList.error || "Authentication required"
            );
          }
          const primaryList = await isPrimaryHavkarOwner(authList.user.id);
          if (!primaryList) {
            return res.status(403).json({
              ok: false,
              code: "OWNER_ONLY",
              error: "Only the primary HAVKAR Owner can review job companies."
            });
          }
          const listed = await getSupabaseAdmin()
            .from("job_companies")
            .select("id,legal_name,verification_status,owner_user_id,created_at")
            .in("verification_status", ["unverified", "pending", "rejected", "verified"])
            .order("created_at", { ascending: false })
            .limit(100);
          if (listed.error) {
            return res.status(500).json({
              ok: false,
              error: "Could not load job companies for review."
            });
          }
          return res.status(200).json({
            ok: true,
            charged: false,
            companies: listed.data || []
          });
        }

        if (bodyActionEarly === "jobs_company_submit_review") {
          const authSubmit = await authenticateUser(req);
          if (!authSubmit.user) {
            return sendError(
              res,
              401,
              authSubmit.error || "Authentication required"
            );
          }
          const companyIdSubmit = String(
            (req.body && req.body.company_id) || ""
          ).trim();
          if (!companyIdSubmit) {
            return res.status(400).json({
              ok: false,
              error: "company_id is required."
            });
          }
          const owned = await getSupabaseAdmin()
            .from("job_companies")
            .select("id,legal_name,verification_status,owner_user_id")
            .eq("id", companyIdSubmit)
            .eq("owner_user_id", authSubmit.user.id)
            .maybeSingle();
          if (owned.error || !owned.data) {
            return res.status(404).json({
              ok: false,
              error: "Company was not found for this account."
            });
          }
          if (owned.data.verification_status === "verified") {
            return res.status(200).json({
              ok: true,
              charged: false,
              company: owned.data,
              message: "Company is already verified."
            });
          }
          // Clients never set verified. Only queue for Owner review.
          const queued = await getSupabaseAdmin()
            .from("job_companies")
            .update({ verification_status: "pending" })
            .eq("id", companyIdSubmit)
            .eq("owner_user_id", authSubmit.user.id)
            .select("id,legal_name,verification_status,owner_user_id")
            .maybeSingle();
          if (queued.error || !queued.data) {
            return res.status(500).json({
              ok: false,
              error: "Could not submit company for Owner review."
            });
          }
          if (queued.data.verification_status === "verified") {
            return res.status(500).json({
              ok: false,
              code: "SELF_VERIFY_BLOCKED",
              error: "Server refused unexpected verified status after submit."
            });
          }
          return res.status(200).json({
            ok: true,
            charged: false,
            company: queued.data
          });
        }

        if (bodyActionEarly === "jobs_company_verify") {
          const authOwner = await authenticateUser(req);
          if (!authOwner.user) {
            return sendError(
              res,
              401,
              authOwner.error || "Authentication required"
            );
          }
          const primaryOwner = await isPrimaryHavkarOwner(authOwner.user.id);
          if (!primaryOwner) {
            return res.status(403).json({
              ok: false,
              code: "OWNER_ONLY",
              error: "Only the primary HAVKAR Owner can verify job companies."
            });
          }
          const companyId = String(
            (req.body && req.body.company_id) || ""
          ).trim();
          const nextStatus = String(
            (req.body && req.body.verification_status) || ""
          ).trim();
          if (!companyId) {
            return res.status(400).json({
              ok: false,
              error: "company_id is required."
            });
          }
          // Align with DB CHECK: unverified|pending|verified|rejected.
          // Never invent columns (job_companies has no updated_at).
          if (
            nextStatus !== "verified" &&
            nextStatus !== "unverified" &&
            nextStatus !== "rejected" &&
            nextStatus !== "pending"
          ) {
            return res.status(400).json({
              ok: false,
              error:
                "verification_status must be verified, rejected, pending, or unverified."
            });
          }
          const updated = await getSupabaseAdmin()
            .from("job_companies")
            .update({
              verification_status: nextStatus
            })
            .eq("id", companyId)
            .select("id,legal_name,verification_status,owner_user_id")
            .maybeSingle();
          if (updated.error || !updated.data) {
            return res.status(404).json({
              ok: false,
              error: "Company was not found or could not be updated."
            });
          }
          return res.status(200).json({
            ok: true,
            charged: false,
            company: updated.data
          });
        }

        if (bodyActionEarly === "jobs_subscription_checkout") {
          const authSub = await authenticateUser(req);
          if (!authSub.user) {
            return sendError(
              res,
              401,
              authSub.error || "Authentication required"
            );
          }
          if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
            return res.status(503).json({
              ok: false,
              charged: false,
              activated: false,
              code: "STRIPE_NOT_CONFIGURED",
              error:
                "Stripe is not configured. Corporate subscription was NOT started."
            });
          }
          const catalog = jobsPaymentMethods(process.env);
          const stripeMethod = catalog.methods.find((m) => m.id === "stripe");
          if (
            !catalog.live_flag_armed ||
            !(stripeMethod && stripeMethod.charge_allowed_now)
          ) {
            return res.status(403).json({
              ok: false,
              charged: false,
              activated: false,
              code: "JOBS_PAYMENTS_OFF",
              error:
                (catalog.gate && catalog.gate.message) ||
                "Jobs live payments are not armed. No subscription started."
            });
          }
          const planCode = String(
            (req.body && (req.body.plan_code || req.body.plan)) || ""
          )
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, "_");
          const companyPlan = jobBilling.companyPlan(planCode);
          if (!companyPlan) {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              error:
                "Unknown corporate plan. Use business, business_plus, or enterprise."
            });
          }
          const companyId = String(
            (req.body && req.body.company_id) || ""
          ).trim();
          if (!companyId) {
            return res.status(400).json({
              ok: false,
              charged: false,
              activated: false,
              error: "company_id is required."
            });
          }
          const companyLoaded = await getSupabaseAdmin()
            .from("job_companies")
            .select("id,legal_name,verification_status,owner_user_id")
            .eq("id", companyId)
            .maybeSingle();
          const company = companyLoaded.data;
          if (!company) {
            return res.status(404).json({
              ok: false,
              charged: false,
              activated: false,
              error: "Company was not found."
            });
          }
          if (String(company.owner_user_id) !== String(authSub.user.id)) {
            return res.status(403).json({
              ok: false,
              charged: false,
              activated: false,
              code: "COMPANY_OWNER_REQUIRED",
              error: "Only the company owner can start this subscription."
            });
          }
          const may = jobBilling.companyMaySubscribe(company);
          if (!may.ok) {
            return res.status(may.status || 403).json({
              ok: false,
              charged: false,
              activated: false,
              code: may.code || "company_not_verified",
              error: may.error
            });
          }
          const origin = allowedCheckoutOrigin(req);
          try {
            const session = await getStripe().checkout.sessions.create(
              {
                mode: "subscription",
                customer_email: authSub.user.email || undefined,
                line_items: [
                  {
                    quantity: 1,
                    price_data: {
                      currency: "eur",
                      unit_amount: companyPlan.cents,
                      recurring: { interval: "month" },
                      product_data: {
                        name:
                          "HAVKAR Jobs " +
                          planCode +
                          " (monthly, auto-renew)",
                        description:
                          "Up to " +
                          companyPlan.activeAdvertisementLimit +
                          " active job ads. Verified company subscription."
                      }
                    }
                  }
                ],
                success_url:
                  origin +
                  "/jobs.html?job_sub=1&session_id={CHECKOUT_SESSION_ID}",
                cancel_url: origin + "/jobs.html?job_sub=0",
                metadata: {
                  havkar_purpose: "job_subscription",
                  havkar_flow: "jobs",
                  company_id: String(company.id),
                  plan_code: planCode,
                  user_id: String(authSub.user.id)
                },
                subscription_data: {
                  metadata: {
                    havkar_purpose: "job_subscription",
                    havkar_flow: "jobs",
                    company_id: String(company.id),
                    plan_code: planCode,
                    user_id: String(authSub.user.id)
                  }
                }
              },
              {
                idempotencyKey: (
                  "job_sub_" +
                  String(company.id) +
                  "_" +
                  planCode +
                  "_" +
                  companyPlan.cents
                ).slice(0, 255)
              }
            );
            return res.status(200).json({
              ok: true,
              charged: false,
              activated: false,
              checkout_url: session.url,
              session_id: session.id,
              plan_code: planCode,
              list_price_eur: companyPlan.eur,
              interval: companyPlan.interval,
              auto_renew: true,
              active_listing_limit: companyPlan.activeAdvertisementLimit,
              billing: "stripe_subscription_monthly",
              payout_model: "platform_listing_fee_only",
              xlm_supported: false
            });
          } catch (subErr) {
            console.error(
              "jobs_subscription_checkout failed",
              subErr && subErr.message
            );
            return res.status(500).json({
              ok: false,
              charged: false,
              activated: false,
              error:
                "Corporate subscription Checkout could not be started. No charge was created."
            });
          }
        }

        if (bodyActionEarly === "services_quote") {
          const listEur = Number((req.body && req.body.list_price_eur) || 100);
          if (!Number.isFinite(listEur) || listEur <= 0) {
            return res
              .status(400)
              .json({ ok: false, error: "list_price_eur required." });
          }
          const catalog = servicesPaymentMethods(process.env);
          const commissionCents = Math.round((listEur * 100 * 1000) / 10000);
          const chargeAllowed = Boolean(
            catalog.live_flag_armed &&
              ((isXlm &&
                catalog.methods.find((m) => m.id === "xlm_mainnet")
                  ?.charge_allowed_now) ||
                (!isXlm &&
                  catalog.methods.find((m) => m.id === "stripe")
                    ?.charge_allowed_now))
          );
          let xlmDisplay = null;
          if (isXlm) {
            xlmDisplay = await fetchDisplayXlmFromEur(listEur);
          }
          return res.status(200).json({
            ok: true,
            action: "services_quote",
            payment_method: isXlm ? "xlm_mainnet" : "stripe",
            list_price_eur: listEur,
            customer_pays_eur: listEur,
            provider_commission_bps: 1000,
            provider_commission_eur: commissionCents / 100,
            provider_settlement_eur: listEur - commissionCents / 100,
            commission_payer: "provider",
            customer_extra_havkar_commission: false,
            stripe_presentment_count: catalog.stripe_presentment_count,
            xlm_is_not_a_stripe_currency: true,
            xlm_display: xlmDisplay,
            amount_xlm: xlmDisplay && xlmDisplay.amount_xlm,
            eur_per_xlm: xlmDisplay && xlmDisplay.eur_per_xlm,
            rate_as_of: xlmDisplay && xlmDisplay.rate_as_of,
            rate_source: xlmDisplay && xlmDisplay.rate_source,
            network_fee_xlm: xlmDisplay && xlmDisplay.network_fee_xlm,
            charge_allowed_now: chargeAllowed,
            charge_created: false,
            availability_status: chargeAllowed
              ? "available"
              : "not_yet_available",
            availability_label: chargeAllowed
              ? "Available"
              : "Not yet available"
          });
        }

        if (bodyActionEarly === "services_categories") {
          const { data, error } = await getSupabaseAdmin()
            .from("service_categories")
            .select("id,slug,label,parent_slug,sort_order,active")
            .eq("active", true)
            .order("sort_order", { ascending: true });
          if (error && !/relation|does not exist|PGRST/i.test(String(error.message || ""))) {
            return sendError(res, 500, "Could not load service categories");
          }
          const fallback = [
            "Plumbing",
            "Electrical",
            "Cleaning",
            "Carpentry",
            "Painting",
            "Moving",
            "Home Repairs",
            "Auto Services",
            "IT & Programming",
            "Translation",
            "Education",
            "Photography",
            "Beauty",
            "Gardening",
            "Pet Care",
            "Admin & Consulting",
            "Online Freelance"
          ].map((label, idx) => ({
            id: idx + 1,
            slug: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            label,
            parent_slug: null,
            sort_order: idx + 1,
            active: true
          }));
          return res.status(200).json({
            ok: true,
            categories: Array.isArray(data) && data.length ? data : fallback,
            source:
              Array.isArray(data) && data.length
                ? "service_categories"
                : "builtin_fallback"
          });
        }

        if (bodyActionEarly === "services_provider_status") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const resolved = await resolveServiceProviderConnectAccount(
            getSupabaseAdmin(),
            auth.user.id
          );
          return res.status(200).json({
            ok: true,
            payments_armed: servicesPaymentsArmed(process.env),
            provider: resolved,
            connect_return_hint:
              "Use marketplace_connect_onboard from Buy & Sell, then return here. The same Stripe Connect Express account is reused for Services destination charges."
          });
        }

        if (bodyActionEarly === "services_buy_checkout") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const serviceId = Number(
            (req.body && (req.body.service_id || req.body.listing_id)) || 0
          );
          const bookingIdInput = Number((req.body && req.body.booking_id) || 0);
          if (!Number.isSafeInteger(serviceId) || serviceId <= 0) {
            return sendError(res, 400, "service_id is required");
          }
          const { data: service, error: serviceError } = await getSupabaseAdmin()
            .from("services")
            .select(
              "id,provider_id,title,price,currency,price_type,status,location"
            )
            .eq("id", serviceId)
            .maybeSingle();
          if (serviceError || !service) {
            return sendError(res, 404, "Service not found");
          }
          if (String(service.status) !== "active") {
            return sendError(res, 409, "Service is not available for booking");
          }
          if (String(service.provider_id) === String(auth.user.id)) {
            return sendError(res, 403, "You cannot book your own service");
          }
          const priceType = String(service.price_type || "").toLowerCase();
          if (["hour", "hourly", "day", "daily", "week", "month"].includes(priceType)) {
            return res.status(409).json({
              ok: false,
              charged: false,
              code: "RECURRING_NOT_SUPPORTED",
              error:
                "Recurring/hourly Stripe auto-billing for Services is not enabled. Create a fixed agreed booking first. No charge was created."
            });
          }
          const agreedCents = serviceCommerce.priceToCents(service.price);
          if (agreedCents == null || agreedCents <= 0) {
            return sendError(res, 400, "Service price is invalid");
          }
          const providerConnect = await resolveServiceProviderConnectAccount(
            getSupabaseAdmin(),
            service.provider_id
          );
          const decision = decideServicesCheckout(process.env, {
            agreedCents,
            clientCustomerChargeCents: agreedCents,
            clientCommissionCents: Math.round((agreedCents * 1000) / 10000),
            clientCommissionBps: 1000,
            connectedAccountId: providerConnect.stripe_account_id,
            providerVerified: providerConnect.provider_verified === true
          });
          if (!decision.callStripe) {
            return res.status(decision.status || 503).json({
              ok: false,
              charged: false,
              code: decision.code,
              error: decision.error,
              provider: providerConnect,
              checkout_url: null
            });
          }

          let bookingId = bookingIdInput > 0 ? bookingIdInput : null;
          if (bookingId) {
            const { data: existingBooking, error: bookingLoadError } =
              await getSupabaseAdmin()
                .from("service_bookings")
                .select(
                  "id,customer_id,provider_id,service_id,status,payment_method,agreed_price,currency"
                )
                .eq("id", bookingId)
                .maybeSingle();
            if (bookingLoadError || !existingBooking) {
              return sendError(res, 404, "Booking not found");
            }
            if (String(existingBooking.customer_id) !== String(auth.user.id)) {
              return sendError(res, 403, "Not your booking");
            }
            if (Number(existingBooking.service_id) !== serviceId) {
              return sendError(res, 409, "Booking does not match service");
            }
            if (String(existingBooking.payment_method) !== "online") {
              return sendError(res, 409, "Booking is not online-payable");
            }
            if (
              !["pending", "price_proposed", "accepted"].includes(
                String(existingBooking.status)
              )
            ) {
              return sendError(res, 409, "Booking is not payable in this status");
            }
          } else {
            const bookingDate = String((req.body && req.body.booking_date) || "").trim();
            const bookingTime = String((req.body && req.body.booking_time) || "").trim();
            if (!bookingDate || !bookingTime) {
              return sendError(res, 400, "booking_date and booking_time are required");
            }
            const { data: holidayHit } = await getSupabaseAdmin()
              .from("service_provider_holidays")
              .select("id")
              .eq("provider_id", service.provider_id)
              .eq("holiday_date", bookingDate)
              .maybeSingle();
            if (holidayHit && holidayHit.id) {
              return sendError(res, 409, "Provider is unavailable on this holiday");
            }
            const { data: openSlots } = await getSupabaseAdmin()
              .from("service_availability")
              .select("start_time,end_time,is_available")
              .eq("provider_id", service.provider_id)
              .eq("slot_date", bookingDate)
              .eq("is_available", true);
            if (Array.isArray(openSlots) && openSlots.length > 0) {
              const inWindow = openSlots.some(function (slot) {
                return servicesGlobalOps.slotOverlaps(
                  slot.start_time,
                  slot.end_time,
                  bookingTime
                );
              });
              if (!inWindow) {
                return sendError(res, 409, "Outside provider availability window");
              }
            }
            const { data: slotConflict } = await getSupabaseAdmin()
              .from("service_bookings")
              .select("id,status")
              .eq("provider_id", service.provider_id)
              .eq("booking_date", bookingDate)
              .eq("booking_time", bookingTime)
              .in("status", [
                "pending",
                "price_proposed",
                "accepted",
                "completion_requested",
                "completed",
                "in_review",
                "disputed"
              ])
              .limit(1)
              .maybeSingle();
            if (slotConflict && slotConflict.id) {
              return sendError(
                res,
                409,
                "This time slot is already booked for the provider"
              );
            }
            const { data: createdBooking, error: createError } =
              await getSupabaseAdmin()
                .from("service_bookings")
                .insert({
                  service_id: serviceId,
                  customer_id: auth.user.id,
                  provider_id: service.provider_id,
                  booking_date: bookingDate,
                  booking_time: bookingTime,
                  message: String((req.body && req.body.message) || "").trim() || null,
                  status: "pending",
                  payment_method: "online",
                  agreed_price: service.price,
                  currency: service.currency
                })
                .select("id")
                .maybeSingle();
            if (createError || !createdBooking) {
              console.error("services_buy_checkout booking insert", createError);
              if (
                createError &&
                (createError.code === "23505" ||
                  /duplicate|unique/i.test(String(createError.message || "")))
              ) {
                return sendError(
                  res,
                  409,
                  "This time slot is already booked for the provider"
                );
              }
              return sendError(res, 500, "Could not create booking");
            }
            bookingId = createdBooking.id;
          }

          const origin = allowedCheckoutOrigin(req);
          const successUrl =
            origin +
            "/services.html?paid=1&booking_id=" +
            encodeURIComponent(String(bookingId));
          const cancelUrl =
            origin +
            "/services.html?paid=0&booking_id=" +
            encodeURIComponent(String(bookingId));
          if (!process.env.STRIPE_SECRET_KEY) {
            return sendError(res, 503, "Stripe is not configured");
          }
          const sessionParams = buildServicesDestinationCheckoutParams({
            amountCents: decision.customerChargeCents,
            applicationFeeCents: decision.applicationFeeCents,
            connectedAccountId: providerConnect.stripe_account_id,
            currency: String(service.currency || "eur").toLowerCase(),
            serviceTitle: service.title,
            successUrl,
            cancelUrl,
            customerEmail: auth.user.email,
            metadata: {
              booking_id: String(bookingId),
              service_id: String(serviceId),
              customer_id: String(auth.user.id),
              seller_id: String(service.provider_id),
              havkar_user_id: String(auth.user.id),
              application_fee_cents: String(decision.applicationFeeCents),
              list_price_eur: String(service.price),
              platform_commission_bps: "1000"
            }
          });
          const session = await getStripe().checkout.sessions.create(
            sessionParams,
            {
              idempotencyKey:
                "svc_" +
                String(bookingId) +
                "_" +
                String(decision.customerChargeCents)
            }
          );
          try {
            await getSupabaseAdmin()
              .from("service_bookings")
              .update({
                stripe_checkout_session_id: session.id,
                updated_at: new Date().toISOString()
              })
              .eq("id", bookingId);
          } catch (_sessionSaveErr) {
            /* Column may not exist until migration; Checkout still created. */
          }
          return res.status(200).json({
            ok: true,
            charged: false,
            checkout_created: true,
            checkout_url: session.url,
            session_id: session.id,
            booking_id: bookingId,
            customer_pays_cents: decision.customerChargeCents,
            application_fee_cents: decision.applicationFeeCents,
            provider_settlement_cents: decision.providerSettlementCents,
            commission_bps: 1000,
            commission_payer: "provider"
          });
        }

        if (bodyActionEarly === "services_request_completion") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const bookingId = Number((req.body && req.body.booking_id) || 0);
          if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
            return sendError(res, 400, "booking_id is required");
          }
          const { data: booking, error: bookingError } = await getSupabaseAdmin()
            .from("service_bookings")
            .select("id,provider_id,customer_id,status,payment_method")
            .eq("id", bookingId)
            .maybeSingle();
          if (bookingError || !booking) {
            return sendError(res, 404, "Booking not found");
          }
          if (String(booking.provider_id) !== String(auth.user.id)) {
            return sendError(res, 403, "Only the provider can request completion");
          }
          if (String(booking.status) !== "accepted") {
            return sendError(res, 409, "Booking must be accepted before completion");
          }
          if (String(booking.payment_method) !== "online") {
            return sendError(res, 409, "Only online bookings can complete this way");
          }
          const { data: updated, error: updateError } = await getSupabaseAdmin()
            .from("service_bookings")
            .update({
              status: "completion_requested",
              updated_at: new Date().toISOString()
            })
            .eq("id", bookingId)
            .eq("status", "accepted")
            .select("id,status")
            .maybeSingle();
          if (updateError || !updated) {
            return sendError(res, 500, "Could not request completion");
          }
          let completionCode = null;
          let deliveredToCustomer = false;
          const decision = serviceCommerce.completionRequestDecision(process.env, {
            role: "provider",
            userId: auth.user.id,
            bookingId,
            bookingProviderId: booking.provider_id,
            bookingCustomerId: booking.customer_id,
            bookingStatus: "accepted"
          });
          if (decision.ok && decision.delivery) {
            await getSupabaseAdmin().from("service_completion_codes").upsert(
              {
                booking_id: bookingId,
                customer_id: booking.customer_id,
                code_hash: decision.delivery.codeHash,
                expires_at: decision.delivery.expiresAt,
                attempts: 0,
                used_at: null
              },
              { onConflict: "booking_id" }
            );
            /* Deliver plaintext only to the customer notification inbox. */
            try {
              const { error: notifyError } = await getSupabaseAdmin()
                .from("notifications")
                .insert({
                  user_id: booking.customer_id,
                  type: "services_completion_code",
                  title: "Service completion code",
                  message:
                    "Your provider requested completion for booking #" +
                    bookingId +
                    ". Enter this code to confirm: " +
                    decision.delivery.code,
                  is_read: false,
                  action_url: "/services.html#bookings",
                  reference_id: String(bookingId),
                  metadata: {
                    booking_id: bookingId,
                    expires_at: decision.delivery.expiresAt,
                    havkar_flow: "services"
                  }
                });
              deliveredToCustomer = !notifyError;
            } catch (_notifyErr) {
              deliveredToCustomer = false;
            }
            completionCode = deliveredToCustomer
              ? "notified_customer_inbox"
              : "stored_awaiting_customer";
          }
          const providerView = serviceCommerce.providerCompletionResponse(
            Object.assign({}, decision, { deliveredToCustomer: deliveredToCustomer })
          );
          return res.status(200).json({
            ok: true,
            booking_id: bookingId,
            status: updated.status,
            completion_code_delivery: completionCode,
            delivered_to_customer: deliveredToCustomer,
            note:
              decision.ok
                ? providerView.error
                : "Completion requested. Completion-code pepper is not configured; customer mutual confirm still works."
          });
        }

        if (bodyActionEarly === "services_confirm_completion") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const bookingId = Number((req.body && req.body.booking_id) || 0);
          const code = String((req.body && req.body.code) || "").trim();
          if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
            return sendError(res, 400, "booking_id is required");
          }
          const { data: booking, error: bookingError } = await getSupabaseAdmin()
            .from("service_bookings")
            .select("id,provider_id,customer_id,status")
            .eq("id", bookingId)
            .maybeSingle();
          if (bookingError || !booking) {
            return sendError(res, 404, "Booking not found");
          }
          if (String(booking.customer_id) !== String(auth.user.id)) {
            return sendError(res, 403, "Only the customer can confirm completion");
          }
          if (String(booking.status) !== "completion_requested") {
            return sendError(res, 409, "Provider has not requested completion yet");
          }
          if (code) {
            const { data: row } = await getSupabaseAdmin()
              .from("service_completion_codes")
              .select("booking_id,code_hash,expires_at,used_at,attempts")
              .eq("booking_id", bookingId)
              .maybeSingle();
            if (row && row.code_hash) {
              const hashed = serviceCommerce.hashCompletionCode(
                code,
                bookingId,
                process.env.HAVKAR_COMPLETION_CODE_PEPPER
              );
              const judged = serviceCommerce.judgeCompletionAttempt({
                expectedHash: row.code_hash,
                submittedHash: hashed.ok ? hashed.hash : "",
                expiresAt: row.expires_at,
                usedAt: row.used_at,
                attempts: Number(row.attempts) || 0
              });
              if (!judged.ok) {
                await getSupabaseAdmin()
                  .from("service_completion_codes")
                  .update({ attempts: (Number(row.attempts) || 0) + 1 })
                  .eq("booking_id", bookingId);
                return sendError(res, 403, "Invalid or expired completion code");
              }
              await getSupabaseAdmin()
                .from("service_completion_codes")
                .update({
                  used_at: new Date().toISOString(),
                  attempts: (Number(row.attempts) || 0) + 1
                })
                .eq("booking_id", bookingId);
            }
          }
          const { data: updated, error: updateError } = await getSupabaseAdmin()
            .from("service_bookings")
            .update({
              status: "completed",
              completion_confirmed_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            })
            .eq("id", bookingId)
            .eq("status", "completion_requested")
            .select("id,status,completion_confirmed_at")
            .maybeSingle();
          if (updateError || !updated) {
            return sendError(res, 500, "Could not confirm completion");
          }
          return res.status(200).json({
            ok: true,
            booking_id: bookingId,
            status: updated.status,
            completion_confirmed_at: updated.completion_confirmed_at
          });
        }

        if (bodyActionEarly === "services_review_create") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const bookingId = Number((req.body && req.body.booking_id) || 0);
          const { data: booking } = await getSupabaseAdmin()
            .from("service_bookings")
            .select("id,customer_id,provider_id,status")
            .eq("id", bookingId)
            .maybeSingle();
          if (!booking) return sendError(res, 404, "Booking not found");
          const draft = serviceCommerce.reviewDraft({
            bookingId,
            customerId: auth.user.id,
            providerId: booking.provider_id,
            bookingCustomerId: booking.customer_id,
            bookingStatus: booking.status,
            rating: req.body && req.body.rating,
            reviewText: req.body && (req.body.review_text || req.body.reviewText)
          });
          if (!draft.ok) {
            return res.status(400).json({ ok: false, code: draft.reason });
          }
          const { data: inserted, error } = await getSupabaseAdmin()
            .from("service_reviews")
            .insert(draft.row)
            .select("id,booking_id,rating,status")
            .maybeSingle();
          if (error) {
            return sendError(res, 500, error.message || "Could not save review");
          }
          return res.status(200).json({ ok: true, review: inserted });
        }

        if (bodyActionEarly === "services_complaint_create") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const bookingId = Number((req.body && req.body.booking_id) || 0);
          const { data: booking } = await getSupabaseAdmin()
            .from("service_bookings")
            .select("id,customer_id,provider_id,status")
            .eq("id", bookingId)
            .maybeSingle();
          if (!booking) return sendError(res, 404, "Booking not found");
          const uid = String(auth.user.id);
          if (
            uid !== String(booking.customer_id) &&
            uid !== String(booking.provider_id)
          ) {
            return sendError(res, 403, "Not a party to this booking");
          }
          const draft = serviceCommerce.complaintDraft({
            bookingId,
            authorId: uid,
            category: req.body && req.body.category,
            explanation: req.body && req.body.explanation
          });
          if (!draft.ok) {
            return res.status(400).json({ ok: false, code: draft.reason });
          }
          const { data: inserted, error } = await getSupabaseAdmin()
            .from("service_complaints")
            .insert(draft.row)
            .select("id,booking_id,category,status")
            .maybeSingle();
          if (error) {
            return sendError(res, 500, error.message || "Could not save complaint");
          }
          return res.status(200).json({ ok: true, complaint: inserted });
        }

        if (bodyActionEarly === "services_geo_search") {
          const lat = Number((req.body && req.body.latitude) || "");
          const lon = Number((req.body && req.body.longitude) || "");
          const maxKm = Number((req.body && req.body.max_km) || 25);
          const q = String((req.body && req.body.q) || "").trim().toLowerCase();
          const category = String((req.body && req.body.category) || "All").trim();
          const { data, error } = await getSupabaseAdmin()
            .from("services")
            .select(
              "id,provider_id,title,category,description,price,currency,price_type,location,image_url,status,latitude,longitude"
            )
            .eq("status", "active")
            .limit(200);
          if (error) {
            return sendError(res, 500, "Could not search services");
          }
          let rows = Array.isArray(data) ? data : [];
          if (category && category !== "All") {
            rows = rows.filter((r) => String(r.category) === category);
          }
          if (q) {
            rows = rows.filter((r) =>
              [r.title, r.description, r.location, r.category]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(q)
            );
          }
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            rows = filterServicesByDistance(
              rows,
              { latitude: lat, longitude: lon },
              maxKm
            );
          }
          return res.status(200).json({
            ok: true,
            count: rows.length,
            origin:
              Number.isFinite(lat) && Number.isFinite(lon)
                ? { latitude: lat, longitude: lon, max_km: maxKm }
                : null,
            services: rows.slice(0, 100),
            map_embed_example:
              rows[0] && rows[0].latitude != null
                ? osmEmbedUrl(rows[0].latitude, rows[0].longitude, 13)
                : null
          });
        }

        if (bodyActionEarly === "services_connect_onboard") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
            return res.status(503).json({
              ok: false,
              code: "STRIPE_NOT_CONFIGURED",
              error: "Stripe is not configured."
            });
          }
          const stripe = getStripe();
          const primaryOwner = await isPrimaryHavkarOwner(auth.user.id);
          const existing = await getSupabaseAdmin()
            .from("marketplace_seller_connect_accounts")
            .select("stripe_account_id,charges_enabled,payouts_enabled,onboarding_status")
            .eq("user_id", auth.user.id)
            .maybeSingle();
          const origin = allowedCheckoutOrigin(req);
          let accountId = existing.data && existing.data.stripe_account_id;
          const countryDecision = servicesGlobalOps.assertConnectCountryAllowed(
            (req.body && req.body.country) ||
              (req.body && req.body.connect_country) ||
              null
          );
          if (!accountId && !countryDecision.ok) {
            return res.status(400).json({
              ok: false,
              code: countryDecision.code,
              error: countryDecision.error,
              countries: servicesGlobalOps.STRIPE_CONNECT_EXPRESS_COUNTRIES
            });
          }
          const connectCountry = countryDecision.ok
            ? countryDecision.country.code
            : null;
          if (!accountId) {
            const created = await createMarketplaceConnectAccount(stripe, {
              email: auth.user.email,
              country: connectCountry,
              displayName: primaryOwner
                ? "HAVKAR Owner provider"
                : (auth.user.user_metadata && auth.user.user_metadata.full_name) ||
                  "HAVKAR service provider",
              extraMetadata: {
                havkar_user_id: String(auth.user.id),
                havkar_product: "services",
                havkar_primary_owner: primaryOwner ? "true" : "false",
                havkar_connect_country: connectCountry
              }
            });
            accountId = created.id;
            await getSupabaseAdmin()
              .from("marketplace_seller_connect_accounts")
              .upsert({
                user_id: auth.user.id,
                stripe_account_id: accountId,
                onboarding_status: "pending",
                charges_enabled: false,
                payouts_enabled: false,
                details_submitted: false,
                updated_at: new Date().toISOString()
              });
          }
          const accountLink = await createRecipientAccountOnboardingLink(stripe, {
            accountId,
            refreshUrl: `${origin}/services.html?connect=refresh`,
            returnUrl: `${origin}/services.html?connect=return`
          });
          await getSupabaseAdmin().from("service_provider_profiles").upsert(
            {
              user_id: auth.user.id,
              stripe_account_id: accountId,
              verification_status: "unverified",
              connect_country: connectCountry,
              display_name:
                (auth.user.user_metadata && auth.user.user_metadata.full_name) ||
                "HAVKAR provider",
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id" }
          );
          return res.status(200).json({
            ok: true,
            charged: false,
            onboarding_url: accountLink.url || accountLink.link || null,
            stripe_account_id: accountId,
            connect_country: connectCountry,
            note:
              "KYC stays on Stripe-hosted pages. Providers are not marked verified until credential review approval and/or Stripe charges_enabled sync. Country is fixed at account creation."
          });
        }

        if (bodyActionEarly === "services_owner_panel") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          if (!(await isPrimaryHavkarOwner(auth.user.id))) {
            return sendError(res, 403, "Owner role required");
          }
          const admin = getSupabaseAdmin();
          const [categories, providers, complaints, bookings, commissions] =
            await Promise.all([
              admin
                .from("service_categories")
                .select("id,slug,label,parent_slug,sort_order,active")
                .order("sort_order"),
              admin
                .from("service_provider_profiles")
                .select(
                  "user_id,display_name,verification_status,stripe_account_id,service_area,updated_at"
                )
                .order("updated_at", { ascending: false })
                .limit(100),
              admin
                .from("service_complaints")
                .select("id,booking_id,author_id,category,explanation,status,created_at")
                .order("created_at", { ascending: false })
                .limit(50),
              admin
                .from("service_bookings")
                .select(
                  "id,service_id,customer_id,provider_id,status,payment_method,agreed_price,currency,commission_amount,created_at"
                )
                .order("created_at", { ascending: false })
                .limit(50),
              admin
                .from("service_commission_entries")
                .select(
                  "booking_id,commission_cents,provider_settlement_cents,settlement_channel,liability_state,collection_state,created_at"
                )
                .order("created_at", { ascending: false })
                .limit(50)
            ]);
          return res.status(200).json({
            ok: true,
            completion_pepper_configured: Boolean(
              process.env.HAVKAR_COMPLETION_CODE_PEPPER
            ),
            payments_armed: servicesPaymentsArmed(process.env),
            categories: categories.data || [],
            providers: providers.data || [],
            complaints: complaints.data || [],
            bookings: bookings.data || [],
            commissions: commissions.data || []
          });
        }

        if (bodyActionEarly === "services_category_upsert") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          if (!(await isPrimaryHavkarOwner(auth.user.id))) {
            return sendError(res, 403, "Owner role required");
          }
          const label = String((req.body && req.body.label) || "").trim();
          const slug = String((req.body && req.body.slug) || label)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
          if (!label || !slug) {
            return sendError(res, 400, "label/slug required");
          }
          const row = {
            slug,
            label,
            parent_slug: (req.body && req.body.parent_slug) || null,
            sort_order: Number((req.body && req.body.sort_order) || 500),
            active: (req.body && req.body.active) !== false
          };
          const { data, error } = await getSupabaseAdmin()
            .from("service_categories")
            .upsert(row, { onConflict: "slug" })
            .select("id,slug,label,active,sort_order")
            .maybeSingle();
          if (error) return sendError(res, 500, error.message || "category upsert failed");
          return res.status(200).json({ ok: true, category: data });
        }

        if (bodyActionEarly === "services_provider_set_verification") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          if (!(await isPrimaryHavkarOwner(auth.user.id))) {
            return sendError(res, 403, "Owner role required");
          }
          const providerId = String((req.body && req.body.provider_user_id) || "").trim();
          const next = String((req.body && req.body.verification_status) || "")
            .trim()
            .toLowerCase();
          if (!providerId || !["verified", "unverified"].includes(next)) {
            return sendError(res, 400, "provider_user_id and verification_status required");
          }
          if (next === "verified") {
            const connect = await resolveServiceProviderConnectAccount(
              getSupabaseAdmin(),
              providerId
            );
            if (!connect.ok || connect.charges_enabled !== true) {
              return res.status(409).json({
                ok: false,
                code: "CONNECT_NOT_READY",
                error:
                  "Cannot mark verified: Stripe Connect charges_enabled is not true for this provider."
              });
            }
          }
          const { data, error } = await getSupabaseAdmin()
            .from("service_provider_profiles")
            .upsert(
              {
                user_id: providerId,
                verification_status: next,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id" }
            )
            .select("user_id,verification_status,stripe_account_id")
            .maybeSingle();
          if (error) return sendError(res, 500, error.message || "verification update failed");
          return res.status(200).json({ ok: true, provider: data });
        }

        if (bodyActionEarly === "services_complaint_resolve") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          if (!(await isPrimaryHavkarOwner(auth.user.id))) {
            return sendError(res, 403, "Owner role required");
          }
          const complaintId = Number((req.body && req.body.complaint_id) || 0);
          const status = String((req.body && req.body.status) || "resolved")
            .trim()
            .toLowerCase();
          if (!complaintId || !["resolved", "closed", "awaiting_review"].includes(status)) {
            return sendError(res, 400, "complaint_id and valid status required");
          }
          const { data, error } = await getSupabaseAdmin()
            .from("service_complaints")
            .update({ status })
            .eq("id", complaintId)
            .select("id,booking_id,status")
            .maybeSingle();
          if (error || !data) {
            return sendError(res, 500, (error && error.message) || "resolve failed");
          }
          return res.status(200).json({ ok: true, complaint: data });
        }

        if (bodyActionEarly === "services_refund_prepare") {
          const auth = await authenticateUser(req);
          if (!auth || !auth.user) {
            return sendError(res, 401, (auth && auth.error) || "Authentication required");
          }
          const bookingId = Number((req.body && req.body.booking_id) || 0);
          const { data: booking } = await getSupabaseAdmin()
            .from("service_bookings")
            .select(
              "id,customer_id,provider_id,status,payment_method,agreed_price,currency,stripe_payment_intent,stripe_charge_id,commission_amount"
            )
            .eq("id", bookingId)
            .maybeSingle();
          if (!booking) return sendError(res, 404, "Booking not found");
          const uid = String(auth.user.id);
          const isOwner = await isPrimaryHavkarOwner(uid);
          if (
            !isOwner &&
            uid !== String(booking.customer_id) &&
            uid !== String(booking.provider_id)
          ) {
            return sendError(res, 403, "Not authorized for this booking");
          }
          const agreedCents = serviceCommerce.priceToCents(booking.agreed_price);
          const split = serviceCommerce.settleProviderCommission(agreedCents);
          return res.status(200).json({
            ok: true,
            charged: false,
            refund_executed: false,
            booking_id: booking.id,
            status: booking.status,
            payment_method: booking.payment_method,
            stripe_payment_intent: booking.stripe_payment_intent || null,
            stripe_charge_id: booking.stripe_charge_id || null,
            customer_paid_cents: split.ok ? split.settlement.customerChargeCents : null,
            platform_fee_cents: split.ok ? split.settlement.commissionCents : null,
            provider_settlement_cents: split.ok
              ? split.settlement.providerSettlementCents
              : null,
            note:
              "Refund is prepared only. Execute via Stripe Dashboard/API after Owner approval. This endpoint does not move money.",
            requires_owner_approval_to_execute: true
          });
        }

      } catch (error) {
        console.error("HAVKAR jobs/services payments error:", error && error.message);
        return sendError(res, 500, "Jobs/services payment catalog failed");
      }
    }
  }

  if (isMarketplaceConnectRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }

    const action = marketplaceConnectAction(req);

    if (action === "list_marketplace_card_orders") {
      try {
        const auth = await authenticateUser(req);
        if (!auth || !auth.user || !auth.user.id) {
          return sendError(res, 401, auth && auth.error
            ? auth.error
            : "Authentication required");
        }
        const roleRaw = String(
          (req.body && req.body.role) ||
            (req.query && req.query.role) ||
            "auto"
        )
          .trim()
          .toLowerCase();
        const role = ["buyer", "seller", "owner", "auto"].includes(roleRaw)
          ? roleRaw
          : "auto";
        const limit = Math.max(
          1,
          Math.min(
            Number(
              (req.body && req.body.limit) ||
                (req.query && req.query.limit) ||
                50
            ) || 50,
            200
          )
        );
        const uid = String(auth.user.id);
        const isOwner = await isPrimaryHavkarOwner(uid);
        if (role === "owner" && !isOwner) {
          return sendError(res, 403, "Owner role required");
        }

        let query = getSupabaseAdmin()
          .from("marketplace_card_orders")
          .select(
            "id,ad_id,buyer_id,seller_id,listing_title,list_price_eur,buyer_pays,seller_receives,platform_fee,currency,status,stripe_session_id,stripe_payment_intent,stripe_charge_id,stripe_transfer_id,stripe_connected_account_id,paid_at,created_at,updated_at"
          )
          .order("created_at", { ascending: false })
          .limit(limit);

        if (role === "owner" || (role === "auto" && isOwner)) {
          /* Owner sees full marketplace card order registry. */
        } else if (role === "buyer") {
          query = query.eq("buyer_id", uid);
        } else if (role === "seller") {
          query = query.eq("seller_id", uid);
        } else {
          query = query.or(`buyer_id.eq.${uid},seller_id.eq.${uid}`);
        }

        const { data, error } = await query;
        if (error) {
          console.error(
            "list_marketplace_card_orders failed",
            error.message
          );
          return sendError(res, 500, "Could not load marketplace orders");
        }
        const orders = Array.isArray(data) ? data : [];
        return res.status(200).json({
          ok: true,
          role: role === "auto" && isOwner ? "owner" : role,
          viewer_id: uid,
          is_owner: isOwner,
          count: orders.length,
          orders: orders.map((row) => {
            const viewerRole =
              String(row.buyer_id) === uid
                ? "buyer"
                : String(row.seller_id) === uid
                  ? "seller"
                  : isOwner
                    ? "owner"
                    : "viewer";
            return Object.assign({}, row, { viewer_role: viewerRole });
          })
        });
      } catch (error) {
        console.error(
          "list_marketplace_card_orders error",
          error && error.message
        );
        return sendError(res, 500, "Marketplace order history failed");
      }
    }

    if (action === "marketplace_public_readiness") {
      try {
        const {
          buildMarketplacePublicReadiness
        } = require("../lib/marketplace-public-readiness.cjs");
        let extras = {};
        try {
          const admin = getSupabaseAdmin();
          const [connect, ads, intents] = await Promise.all([
            admin
              .from("marketplace_seller_connect_accounts")
              .select("charges_enabled", { count: "exact", head: false }),
            admin
              .from("ads")
              .select("id,status,title,listing_surface", {
                count: "exact",
                head: false
              })
              .limit(500),
            admin
              .from("marketplace_payment_intents")
              .select("id", { count: "exact", head: true })
          ]);
          const connectRows = connect.data || [];
          const adRows = ads.data || [];
          extras = {
            connect_sellers: connectRows.length,
            connect_sellers_ready: connectRows.filter(
              (row) => row && row.charges_enabled === true
            ).length,
            marketplace_ads: adRows.filter((row) => {
              const surface = String(
                (row && row.listing_surface) || "marketplace"
              ).toLowerCase();
              return (
                surface === "marketplace" ||
                surface === "buy_sell" ||
                surface === "buysell"
              );
            }).length,
            active_ads: adRows.filter(
              (row) => String((row && row.status) || "") === "active"
            ).length,
            xlm_intents: intents.count || 0,
            likely_test_listings: adRows.filter((row) =>
              /e2e|test|debug|formaggio|stabilize/i.test(
                String((row && row.title) || "")
              )
            ).length
          };
        } catch (_obsErr) {
          extras = {};
        }
        return res.status(200).json(
          buildMarketplacePublicReadiness(process.env, extras)
        );
      } catch (error) {
        console.error(
          "marketplace_public_readiness failed",
          error && error.message
        );
        return sendError(res, 500, "Marketplace readiness could not be built");
      }
    }

    if (action === "marketplace_seller_public") {
      try {
        const {
          buildMarketplaceSellerPublicPayload
        } = require("../lib/marketplace-seller-public.cjs");
        const listingId = String(
          (req.body && req.body.listing_id) ||
            (req.query && req.query.listing_id) ||
            ""
        ).trim();
        if (!listingId) {
          return sendError(res, 400, "listing_id is required");
        }
        const { data: ad, error: adError } = await getSupabaseAdmin()
          .from("ads")
          .select("id,user_id,status,listing_surface")
          .eq("id", listingId)
          .maybeSingle();
        if (adError) {
          return sendError(res, 500, "Could not load listing for seller profile");
        }
        if (!ad || !ad.user_id) {
          return sendError(res, 404, "Listing not found");
        }
        if (
          ad.listing_surface &&
          String(ad.listing_surface).toLowerCase() !== "marketplace"
        ) {
          return sendError(res, 404, "Listing not found");
        }
        const status = String(ad.status || "active")
          .trim()
          .toLowerCase() || "active";
        const publicStatuses = new Set(["active", "published", "reserved"]);
        if (!publicStatuses.has(status)) {
          /* Draft/paused: only the owner may resolve public seller identity. */
          const auth = await authenticateUser(req);
          const requesterId =
            auth && auth.user && auth.user.id ? String(auth.user.id) : "";
          if (!requesterId || requesterId !== String(ad.user_id)) {
            return sendError(res, 404, "Listing not found");
          }
        }

        const { data: profile } = await getSupabaseAdmin()
          .from("profiles")
          .select("full_name,avatar_url,country,city,created_at")
          .eq("id", ad.user_id)
          .maybeSingle();

        let authUser = null;
        try {
          const loaded = await getSupabaseAdmin().auth.admin.getUserById(
            ad.user_id
          );
          authUser = loaded && loaded.data && loaded.data.user;
        } catch (_authErr) {
          authUser = null;
        }

        const payload = buildMarketplaceSellerPublicPayload({
          listingId: ad.id,
          sellerUserId: ad.user_id,
          profile: profile || null,
          authUser: authUser || null
        });
        return res.status(200).json(payload);
      } catch (error) {
        console.error(
          "marketplace_seller_public failed",
          error && error.message
        );
        return sendError(res, 500, "Seller public profile unavailable");
      }
    }

    if (action === "marketplace_connect_quote") {
      const listPrice = Number((req.body && req.body.list_price_eur) || 0);
      const split = marketplaceCardSplit(listPrice);
      if (!split) {
        return sendError(res, 400, "list_price_eur must be a positive number");
      }
      const currencyRaw = String((req.body && req.body.currency) || "eur");
      let currencyQuote = null;
      try {
        const { normalizeStripeFiatCurrency } = require("../lib/stripe-fiat-currency.cjs");
        const { quoteWithFees, fetchEurRates } = require("../lib/havkar-fx-rates.cjs");
        const normalized = normalizeStripeFiatCurrency(currencyRaw);
        if (normalized.ok) {
          const fx = await fetchEurRates();
          currencyQuote = quoteWithFees(
            listPrice,
            normalized.currencyUpper,
            fx.rates,
            fx
          );
        }
      } catch (_e) {
        currencyQuote = null;
      }
      return res.status(200).json({
        ok: true,
        live_collection: cardPaymentsAllowed() ? "armed" : "paused",
        public_live_payments: marketplacePublicLivePaymentsAllowed(),
        split,
        currency_quote: currencyQuote
      });
    }

    if (action === "marketplace_buy_checkout") {
      const authBuy = await authenticateUser(req);
      if (!authBuy.user) {
        return sendError(res, 401, authBuy.error || "Authentication required");
      }
      try {
        const listingId = String((req.body && req.body.listing_id) || "").trim();
        const currencyRaw = String((req.body && req.body.currency) || "eur");
        if (!listingId) {
          return sendError(res, 400, "listing_id is required");
        }
        const {
          normalizeStripeFiatCurrency,
          toMinorUnits
        } = require("../lib/stripe-fiat-currency.cjs");
        const { quoteWithFees, fetchEurRates } = require("../lib/havkar-fx-rates.cjs");
        const normalized = normalizeStripeFiatCurrency(currencyRaw);
        if (!normalized.ok) {
          return sendError(res, 400, normalized.error || "Unsupported currency");
        }

        // Production marketplace rows live in public.ads (not advertisements).
        const { data: ad, error: adError } = await getSupabaseAdmin()
          .from("ads")
          .select(
            "id,title,price,currency,user_id,status,listing_surface,expires_at"
          )
          .eq("id", listingId)
          .maybeSingle();
        if (adError || !ad) {
          return sendError(res, 404, "Listing not found");
        }
        if (String(ad.user_id) === String(authBuy.user.id)) {
          return sendError(res, 400, "You cannot buy your own listing");
        }
        const surface = String(ad.listing_surface || "marketplace").toLowerCase();
        if (
          surface &&
          surface !== "marketplace" &&
          surface !== "buy_sell" &&
          surface !== "buysell"
        ) {
          return sendError(
            res,
            400,
            "This listing is not available for Buy Now checkout"
          );
        }
        const listingStatus = String(ad.status || "")
          .trim()
          .toLowerCase();
        if (listingStatus !== "active") {
          return res.status(409).json({
            ok: false,
            charged: false,
            code:
              listingStatus === "reserved"
                ? "LISTING_RESERVED"
                : "LISTING_NOT_ACTIVE",
            message:
              listingStatus === "reserved"
                ? "This listing is reserved by another checkout in progress. No charge was started."
                : "Only active marketplace listings can start Buy Now checkout. No charge was started.",
            customer_message:
              listingStatus === "reserved"
                ? "Someone else is finishing checkout for this item. Try again shortly."
                : "This listing is not available for purchase right now.",
            checkout_url: null
          });
        }
        const listPrice = Number(ad.price);
        if (!Number.isFinite(listPrice) || listPrice <= 0) {
          return sendError(res, 400, "Listing has no purchasable price");
        }

        const fx = await fetchEurRates();
        const listingCurrency = String(ad.currency || "EUR").toUpperCase();
        let listPriceEur = listPrice;
        if (listingCurrency !== "EUR") {
          const rate = fx.rates[listingCurrency];
          if (!rate) {
            return sendError(
              res,
              400,
              "Cannot convert listing currency " + listingCurrency + " to EUR for checkout"
            );
          }
          listPriceEur = Math.round((listPrice / Number(rate)) * 100) / 100;
        }
        const currencyQuote = quoteWithFees(
          listPriceEur,
          normalized.currencyUpper,
          fx.rates
        );
        if (!currencyQuote.ok) {
          return sendError(res, 400, currencyQuote.error || "quote_failed");
        }
        const buyerMinor = toMinorUnits(
          currencyQuote.buyer_pays,
          normalized.currency
        );
        const feeMinor = toMinorUnits(
          currencyQuote.platform_fee,
          normalized.currency
        );
        if (!buyerMinor.ok || !feeMinor.ok) {
          return sendError(res, 400, "Could not convert amounts to Stripe minor units");
        }
        const split = marketplaceCardSplit(listPriceEur);
        const liveArmed = cardPaymentsAllowed();
        const publicLive = marketplacePublicLivePaymentsAllowed();
        const testAllowed =
          stripeTestCheckoutAllowed() &&
          req.body &&
          req.body.test_mode === true;
        const receipt = {
          listing_id: String(ad.id),
          listing_title: ad.title || "HAVKAR listing",
          list_price_eur: listPriceEur,
          presentment_currency: normalized.currencyUpper,
          buyer_pays: currencyQuote.buyer_pays,
          seller_receives: currencyQuote.seller_receives,
          platform_fee: currencyQuote.platform_fee,
          buyer_fee_pct: 0.02,
          seller_fee_pct: 0.03,
          platform_fee_pct_total: 0.05,
          fee_note:
            "Buyer 2% + seller 3% = 5% marketplace platform fee. Tax, shipping, card processor, and Stellar network fees are separate.",
          fx_rate: currencyQuote.fx_rate,
          fx_date: fx.date,
          live_collection: liveArmed ? "armed" : "paused",
          public_live_payments: publicLive
        };

        /* Fail closed for customers: env may arm Stripe, but marketplace public live stays OFF until Owner sets HAVKAR_MARKETPLACE_PUBLIC_LIVE_PAYMENTS=true. */
        if (!publicLive && !testAllowed) {
          return res.status(409).json({
            ok: false,
            charged: false,
            code: "MARKETPLACE_PUBLIC_LIVE_OFF",
            message:
              "Card checkout for this listing is not available yet. Live marketplace collection stays closed until Owner authorization. No charge was started.",
            customer_message:
              "Card checkout is temporarily unavailable for marketplace purchases. No payment was taken.",
            receipt,
            split,
            currency_quote: currencyQuote,
            checkout_url: null
          });
        }

        if (!liveArmed && !testAllowed) {
          return res.status(409).json({
            ok: false,
            charged: false,
            code: "LIVE_COLLECTION_PAUSED",
            message:
              "Checkout quote ready. Public live card collection stays OFF without Owner authorization. No charge was started.",
            customer_message:
              "Card checkout is paused. No payment was taken.",
            receipt,
            split,
            currency_quote: currencyQuote,
            checkout_url: null
          });
        }

        const sellerConnect = await getSupabaseAdmin()
          .from("marketplace_seller_connect_accounts")
          .select(
            "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status"
          )
          .eq("user_id", ad.user_id)
          .maybeSingle();
        const connectedAccountId =
          sellerConnect.data &&
          sellerConnect.data.charges_enabled === true
            ? sellerConnect.data.stripe_account_id
            : null;

        /* Owner rule: never live-charge marketplace without seller settlement rail. */
        if (liveArmed && !connectedAccountId) {
          return res.status(409).json({
            ok: false,
            charged: false,
            code: "SELLER_CONNECT_REQUIRED",
            message:
              "Live card checkout stays blocked until this seller completes Stripe Connect with charges enabled. Quote remains available; funds would not have an operational payout path to the seller.",
            customer_message:
              "This seller is not ready to receive card payments yet. No charge was started.",
            receipt: {
              ...receipt,
              seller_connect: sellerConnect.data
                ? {
                    onboarding_status:
                      sellerConnect.data.onboarding_status || null,
                    charges_enabled: !!sellerConnect.data.charges_enabled,
                    payouts_enabled: !!sellerConnect.data.payouts_enabled
                  }
                : null
            },
            split,
            currency_quote: currencyQuote,
            checkout_url: null
          });
        }

        const origin = allowedCheckoutOrigin(req);
        const successUrl =
          origin +
          "/ad-details.html?id=" +
          encodeURIComponent(String(ad.id)) +
          "&paid=1";
        const cancelUrl =
          origin +
          "/ad-details.html?id=" +
          encodeURIComponent(String(ad.id)) +
          "&paid=0";

        let sessionParams;
        if (connectedAccountId) {
          const presentmentSplit = {
            ...split,
            buyer_pays_cents: buyerMinor.amount_minor,
            application_fee_cents: feeMinor.amount_minor
          };
          sessionParams = buildMarketplaceDestinationCheckoutParams({
            split: presentmentSplit,
            connectedAccountId,
            listingTitle: ad.title || "HAVKAR marketplace purchase",
            currency: normalized.currency,
            successUrl,
            cancelUrl,
            customerEmail: authBuy.user.email,
            metadata: {
              listing_id: String(ad.id),
              seller_id: String(ad.user_id),
              havkar_user_id: String(authBuy.user.id),
              havkar_currency: normalized.currencyUpper,
              list_price_eur: String(listPriceEur)
            }
          });
        } else if (testAllowed) {
          /* Sandbox/test only: platform-collect Checkout without Connect. */
          sessionParams = {
            mode: "payment",
            customer_email: authBuy.user.email || undefined,
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: normalized.currency,
                  unit_amount: buyerMinor.amount_minor,
                  product_data: {
                    name: ad.title || "HAVKAR marketplace purchase",
                    description:
                      "TEST MODE. Includes HAVKAR buyer fee (2%). Not a live destination charge."
                  }
                }
              }
            ],
            metadata: {
              listing_id: String(ad.id),
              seller_id: String(ad.user_id),
              havkar_user_id: String(authBuy.user.id),
              havkar_currency: normalized.currencyUpper,
              havkar_flow: "marketplace",
              list_price_eur: String(listPriceEur),
              test_mode: "true",
              havkar_test_mode: "true"
            },
            payment_intent_data: {
              metadata: {
                listing_id: String(ad.id),
                seller_id: String(ad.user_id),
                havkar_user_id: String(authBuy.user.id),
                havkar_currency: normalized.currencyUpper,
                havkar_flow: "marketplace",
                test_mode: "true"
              }
            },
            success_url: successUrl,
            cancel_url: cancelUrl
          };
        } else {
          return res.status(409).json({
            ok: false,
            charged: false,
            code: "SELLER_CONNECT_REQUIRED",
            message:
              "Live card checkout stays blocked until this seller completes Stripe Connect with charges enabled.",
            customer_message:
              "This seller is not ready to receive card payments yet. No charge was started.",
            receipt,
            split,
            currency_quote: currencyQuote,
            checkout_url: null
          });
        }
        if (testAllowed) {
          sessionParams.metadata = {
            ...(sessionParams.metadata || {}),
            test_mode: "true",
            havkar_test_mode: "true"
          };
        }

        const clientIdempotency = String(
          (req.body && (req.body.idempotency_key || req.body.idempotencyKey)) ||
            ""
        )
          .trim()
          .slice(0, 120);
        const idempotencyKey =
          (clientIdempotency
            ? "mkt_" +
              String(ad.id) +
              "_" +
              String(authBuy.user.id) +
              "_" +
              clientIdempotency
            : "mkt_" +
              String(ad.id) +
              "_" +
              String(authBuy.user.id) +
              "_" +
              String(normalized.currencyUpper) +
              "_" +
              String(buyerMinor.amount_minor) +
              (testAllowed ? "_test" : "_live")
          ).slice(0, 255);

        /* Atomic anti double-sell: only one Checkout may reserve an active listing. */
        const { data: reservedRow, error: reserveError } = await getSupabaseAdmin()
          .from("ads")
          .update({ status: "reserved" })
          .eq("id", ad.id)
          .eq("status", "active")
          .eq("listing_surface", "marketplace")
          .select("id,status")
          .maybeSingle();
        if (reserveError) {
          console.error(
            "marketplace_buy_checkout reserve failed",
            reserveError.message
          );
          return sendError(res, 500, "Could not reserve listing for checkout");
        }
        if (!reservedRow || String(reservedRow.status) !== "reserved") {
          return res.status(409).json({
            ok: false,
            charged: false,
            code: "LISTING_RESERVED",
            message:
              "This listing was reserved by another checkout before yours started. No charge was started.",
            customer_message:
              "Someone else is finishing checkout for this item. Try again shortly.",
            checkout_url: null
          });
        }

        let session;
        try {
          session = await getStripe().checkout.sessions.create(
            sessionParams,
            { idempotencyKey }
          );
        } catch (stripeCreateError) {
          /* Release reservation if Stripe session creation fails. */
          try {
            await getSupabaseAdmin()
              .from("ads")
              .update({ status: "active" })
              .eq("id", ad.id)
              .eq("status", "reserved")
              .eq("listing_surface", "marketplace");
          } catch (_releaseErr) {
            /* best-effort release */
          }
          throw stripeCreateError;
        }
        return res.status(200).json({
          ok: true,
          charged: false,
          checkout_url: session.url,
          session_id: session.id,
          idempotency_key: idempotencyKey,
          listing_status: "reserved",
          receipt,
          split,
          currency_quote: currencyQuote,
          destination_charge: Boolean(connectedAccountId),
          live_collection: liveArmed ? "armed" : "paused",
          public_live_payments: publicLive,
          test_mode: Boolean(testAllowed)
        });
      } catch (error) {
        console.error(
          "marketplace_buy_checkout failed",
          error && error.message
        );
        return sendError(res, 500, "Buy Now checkout could not be prepared");
      }
    }

    const auth = await authenticateUser(req);
    if (!auth.user) {
      return sendError(res, 401, auth.error || "Authentication required");
    }

    if (action === "marketplace_connect_status") {
      let { data, error } = await getSupabaseAdmin()
        .from("marketplace_seller_connect_accounts")
        .select(
          "stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status,updated_at"
        )
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (error) {
        return sendError(res, 500, "Could not load Connect status");
      }

      /* Live-refresh from Stripe so return from KYC updates charges_enabled without waiting for webhook. */
      const syncRequested =
        String((req.body && req.body.sync) || "").toLowerCase() === "true" ||
        String((req.body && req.body.sync) || "") === "1" ||
        String((req.query && req.query.sync) || "").toLowerCase() === "true";
      if (
        data &&
        data.stripe_account_id &&
        String(process.env.STRIPE_SECRET_KEY || "").trim() &&
        (syncRequested || data.charges_enabled !== true)
      ) {
        try {
          const stripe = getStripe();
          const retrieved = await retrieveMarketplaceConnectAccount(
            stripe,
            data.stripe_account_id
          );
          const remote = retrieved.account;
          const flags = connectAccountFlagsFromV2(remote || {});
          const onboardingStatus = connectOnboardingStatusFromAccount(
            remote || {},
            flags
          );
          const patch = {
            charges_enabled: flags.charges_enabled === true,
            payouts_enabled: flags.payouts_enabled === true,
            details_submitted: flags.details_submitted === true,
            onboarding_status: onboardingStatus,
            updated_at: new Date().toISOString()
          };
          const updated = await getSupabaseAdmin()
            .from("marketplace_seller_connect_accounts")
            .update(patch)
            .eq("user_id", auth.user.id)
            .eq("stripe_account_id", data.stripe_account_id)
            .select(
              "stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status,updated_at"
            )
            .maybeSingle();
          if (!updated.error && updated.data) {
            data = updated.data;
          } else {
            data = Object.assign({}, data, patch);
          }
          data = Object.assign({}, data, {
            stripe_sync_api: retrieved.api,
            stripe_requirements: sanitizeConnectRequirements(remote || {})
          });
        } catch (syncErr) {
          console.warn(
            "marketplace connect status sync skipped",
            syncErr && syncErr.message
          );
        }
      }

      const primaryOwner = await isPrimaryHavkarOwner(auth.user.id);
      const origin = allowedCheckoutOrigin(req);
      const nextAction =
        data && data.charges_enabled === true
          ? data.payouts_enabled === true
            ? marketplacePublicLivePaymentsAllowed()
              ? "Seller Connect is ready for charges and payouts. Marketplace live card checkout is enabled."
              : "Seller Connect is ready. Public live card checkout stays off until it is enabled."
            : "Stripe accepted seller details. Payouts wait for Stripe review. No further HAVKAR form is required."
          : data
            ? "Continue Stripe Connect identity checks until charges are enabled."
            : "Start Stripe Connect from Buy & Sell to create your seller payout account.";
      return res.status(200).json({
        ok: true,
        live_collection: cardPaymentsAllowed() ? "armed" : "paused",
        public_live_payments: marketplacePublicLivePaymentsAllowed(),
        stripe_secret_mode: stripeSecretMode(),
        stripe_secret_configured: Boolean(
          String(process.env.STRIPE_SECRET_KEY || "").trim()
        ),
        is_primary_owner: primaryOwner,
        account: data || null,
        owner_prep: primaryOwner ? ownerSellerPrepSteps(origin) : null,
        next_action: nextAction
      });
    }

    if (action === "marketplace_owner_seller_prep") {
      const primaryOwner = await isPrimaryHavkarOwner(auth.user.id);
      if (!primaryOwner) {
        return res.status(403).json({
          ok: false,
          error: "Only the primary HAVKAR Owner can load Owner seller prep.",
          code: "OWNER_ONLY"
        });
      }
      const origin = allowedCheckoutOrigin(req);
      const { data: account } = await getSupabaseAdmin()
        .from("marketplace_seller_connect_accounts")
        .select(
          "stripe_account_id,charges_enabled,payouts_enabled,details_submitted,onboarding_status,updated_at"
        )
        .eq("user_id", auth.user.id)
        .maybeSingle();
      return res.status(200).json({
        ok: true,
        charged: false,
        real_money_moved: false,
        owner_user_id: auth.user.id,
        owner_email: auth.user.email || null,
        stripe_secret_mode: stripeSecretMode(),
        stripe_secret_configured: Boolean(
          String(process.env.STRIPE_SECRET_KEY || "").trim()
        ),
        live_collection: cardPaymentsAllowed() ? "armed" : "paused",
        public_live_payments: marketplacePublicLivePaymentsAllowed(),
        connect_account: account || null,
        prep: ownerSellerPrepSteps(origin),
        next_action: account && account.charges_enabled
          ? "Owner Connect charges are enabled. Live marketplace charges still need explicit Owner approval."
          : "Sign in on Buy & Sell and start Stripe Connect. Complete KYC/bank only on the Stripe-hosted page."
      });
    }

    // marketplace_connect_onboard — Account Links do not charge buyers.
    // Allow when a Stripe secret is configured (test or live). Live *charges*
    // remain gated by cardPaymentsAllowed + marketplace public flag elsewhere.
    if (!String(process.env.STRIPE_SECRET_KEY || "").trim()) {
      return res.status(503).json({
        ok: false,
        error: "Stripe is not configured. Owner must set STRIPE_SECRET_KEY before Connect onboarding.",
        code: "STRIPE_NOT_CONFIGURED"
      });
    }

    try {
      const stripe = getStripe();
      const primaryOwner = await isPrimaryHavkarOwner(auth.user.id);
      const existing = await getSupabaseAdmin()
        .from("marketplace_seller_connect_accounts")
        .select("stripe_account_id")
        .eq("user_id", auth.user.id)
        .maybeSingle();

      const origin = allowedCheckoutOrigin(req);
      let accountId = existing.data && existing.data.stripe_account_id;
      let accountApi = existing.data && existing.data.stripe_account_id
        ? "existing"
        : null;

      async function createFreshConnectAccount() {
        // Prefer Accounts v2 recipient; fall back to v1 Express when the
        // Production secret lacks Accounts v2 permission (observed live error).
        // Prefill only email/display name. Bank + government ID stay on Stripe-hosted KYC.
        const created = await createMarketplaceConnectAccount(stripe, {
          email: auth.user.email,
          displayName: primaryOwner
            ? "HAVKAR Owner seller"
            : (auth.user.user_metadata && auth.user.user_metadata.full_name) ||
              "HAVKAR seller",
          extraMetadata: {
            havkar_user_id: String(auth.user.id),
            havkar_primary_owner: primaryOwner ? "true" : "false"
          }
        });
        accountId = created.id;
        accountApi = created.api || null;
        await getSupabaseAdmin()
          .from("marketplace_seller_connect_accounts")
          .upsert({
            user_id: auth.user.id,
            stripe_account_id: accountId,
            onboarding_status: "pending",
            charges_enabled: false,
            payouts_enabled: false,
            details_submitted: false,
            updated_at: new Date().toISOString()
          });
        return created;
      }

      if (!accountId) {
        await createFreshConnectAccount();
      }

      const preferV1Links = accountApi === "v1_express";
      let accountLink = null;
      try {
        accountLink = await createRecipientAccountOnboardingLink(stripe, {
          accountId,
          refreshUrl: `${origin}/buy-sell.html?connect=refresh`,
          returnUrl: `${origin}/buy-sell.html?connect=return`,
          preferV1: preferV1Links
        });
      } catch (linkError) {
        const linkMsg = String((linkError && linkError.message) || "").toLowerCase();
        const staleAccount =
          linkMsg.indexOf("not connected to your platform") !== -1 ||
          linkMsg.indexOf("does not exist") !== -1;
        if (!staleAccount) {
          throw linkError;
        }
        /* Stale row from another Stripe mode/platform (common: Preview sk_test acct on Live). */
        console.warn(
          "marketplace connect stale account; recreating",
          accountId,
          linkError && linkError.message
        );
        await getSupabaseAdmin()
          .from("marketplace_seller_connect_accounts")
          .delete()
          .eq("user_id", auth.user.id);
        await createFreshConnectAccount();
        accountLink = await createRecipientAccountOnboardingLink(stripe, {
          accountId,
          refreshUrl: `${origin}/buy-sell.html?connect=refresh`,
          returnUrl: `${origin}/buy-sell.html?connect=return`,
          preferV1: accountApi === "v1_express"
        });
      }

      // Example destination Checkout params (not charged unless Owner arms collection).
      const demoSplit = marketplaceCardSplit(100);
      const exampleCheckout = buildMarketplaceDestinationCheckoutParams({
        split: demoSplit,
        connectedAccountId: accountId,
        listingTitle: "Example HAVKAR listing",
        successUrl: `${origin}/buy-sell.html?payment=success`,
        cancelUrl: `${origin}/buy-sell.html?payment=cancelled`,
        metadata: { havkar_user_id: String(auth.user.id) },
        customerEmail: auth.user.email
      });

      const onboardingUrl = accountLink.url || accountLink.link || null;
      if (!onboardingUrl) {
        return res.status(500).json({
          ok: false,
          charged: false,
          code: "CONNECT_LINK_MISSING",
          error:
            "Stripe returned no onboarding URL. Retry Connect or check Stripe Dashboard Connect settings."
        });
      }

      return res.status(200).json({
        ok: true,
        charged: false,
        live_collection: cardPaymentsAllowed() ? "armed" : "paused",
        public_live_payments: marketplacePublicLivePaymentsAllowed(),
        is_primary_owner: primaryOwner,
        stripe_account_id: accountId,
        account_api: accountApi,
        onboarding_url: onboardingUrl,
        kyc_note:
          "Complete identity and bank details only on the Stripe-hosted page. HAVKAR does not collect IBAN or documents in this API.",
        fee_example_eur_100: demoSplit,
        destination_checkout_example: exampleCheckout
      });
    } catch (error) {
      console.error("marketplace connect onboard failed", error && error.message);
      const stripeMessage = String((error && error.message) || "").slice(0, 300);
      return res.status(500).json({
        ok: false,
        charged: false,
        code: "CONNECT_ONBOARD_FAILED",
        error: "Connect onboarding could not be started",
        stripe_message: stripeMessage || null,
        customer_message:
          "Seller Connect could not start. HAVKAR did not charge anything. Retry in a moment; if it continues, the platform Stripe key may need Connect account permissions in Stripe Dashboard."
      });
    }
  }

  if (isXlmInvoiceRequest(req)) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendError(res, 405, "Method not allowed");
    }

    try {
      const invoice = await readXlmInvoice(req);
      return res.status(invoice.httpStatus || 500).json(invoice);
    } catch (error) {
      console.error("XLM invoice read failed", error && error.message);
      return sendError(res, 500, "XLM invoice could not be loaded");
    }
  }

  if (isOwnerEur1CheckoutRequest(req)) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendError(res, 405, "Method not allowed");
    }

    try {
      const {
        CONFIRM_PHRASE,
        isOwnerIdentity,
        createOwnerEur1CheckoutSession,
        createOwnerMarketplaceEur1CheckoutSession,
        retrieveOwnerEur1Session,
        MARKETPLACE_BUYER_USER_ID,
        MARKETPLACE_BUYER_EMAIL,
        MARKETPLACE_LIST_EUR
      } = require("../lib/owner-eur1-checkout.cjs");

      const auth = await authenticateUser(req);
      if (!auth.user) {
        return sendError(res, 401, auth.error || "Authentication required");
      }
      if (!isOwnerIdentity(auth.user)) {
        return sendError(res, 403, "Owner identity required for EUR 1 micro-test.");
      }

      if (!process.env.STRIPE_SECRET_KEY) {
        return sendError(res, 503, "Stripe is not configured.");
      }

      const action = String((req.body && req.body.action) || "owner_eur1_prepare");

      if (action === "owner_eur1_status") {
        const status = await retrieveOwnerEur1Session(
          getStripe(),
          req.body && req.body.session_id
        );
        return res.status(status.httpStatus || 500).json(status);
      }

      if (String((req.body && req.body.confirm) || "") !== CONFIRM_PHRASE) {
        return res.status(400).json({
          ok: false,
          error: "Exact confirm phrase required.",
          required_confirm: CONFIRM_PHRASE
        });
      }

      if (action === "owner_services_eur1_prepare") {
        const {
          createOwnerServicesEur1CheckoutSession,
          SERVICES_LIST_EUR,
          SERVICES_PROBE_SERVICE_ID
        } = require("../lib/owner-eur1-checkout.cjs");
        const serviceIdRaw = String(
          (req.body && (req.body.service_id || req.body.listing_id)) ||
            SERVICES_PROBE_SERVICE_ID
        ).trim();
        const serviceId = Number(serviceIdRaw);
        if (!Number.isSafeInteger(serviceId) || serviceId <= 0) {
          return sendError(res, 400, "service_id is required");
        }
        const { data: service, error: serviceError } = await getSupabaseAdmin()
          .from("services")
          .select(
            "id,provider_id,title,price,currency,price_type,status"
          )
          .eq("id", serviceId)
          .maybeSingle();
        if (serviceError || !service) {
          return sendError(res, 404, "Service not found");
        }
        if (String(service.status) !== "active") {
          return sendError(res, 409, "Service must be active for EUR1 probe");
        }
        const listPrice = Number(service.price);
        const currency = String(service.currency || "EUR").toUpperCase();
        if (
          currency !== "EUR" ||
          !Number.isFinite(listPrice) ||
          listPrice !== SERVICES_LIST_EUR
        ) {
          return sendError(
            res,
            400,
            "Services EUR1 probe requires list price exactly 1.00 EUR"
          );
        }
        const priceType = String(service.price_type || "").toLowerCase();
        if (priceType !== "fixed") {
          return sendError(res, 400, "Services EUR1 probe requires fixed price_type");
        }
        if (String(service.provider_id) === String(MARKETPLACE_BUYER_USER_ID)) {
          return sendError(
            res,
            400,
            "Provider and designated buyer must be independent"
          );
        }
        const providerConnect = await getSupabaseAdmin()
          .from("marketplace_seller_connect_accounts")
          .select(
            "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status"
          )
          .eq("user_id", service.provider_id)
          .maybeSingle();
        if (
          !providerConnect.data ||
          providerConnect.data.charges_enabled !== true ||
          !providerConnect.data.stripe_account_id
        ) {
          return res.status(409).json({
            ok: false,
            code: "PROVIDER_CONNECT_REQUIRED",
            error:
              "Provider Connect must be charges_enabled before Services EUR1 checkout."
          });
        }

        const tomorrow = new Date();
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        const bookingDate = tomorrow.toISOString().slice(0, 10);
        const { data: createdBooking, error: bookingError } =
          await getSupabaseAdmin()
            .from("service_bookings")
            .insert({
              service_id: service.id,
              customer_id: MARKETPLACE_BUYER_USER_ID,
              provider_id: service.provider_id,
              booking_date: bookingDate,
              booking_time: "12:00",
              message: "Owner-approved Services EUR1 Connect probe",
              status: "pending",
              payment_method: "online",
              agreed_price: service.price,
              currency: service.currency,
              commission_amount: 0.1
            })
            .select("id")
            .maybeSingle();
        if (bookingError || !createdBooking) {
          console.error("owner_services_eur1 booking", bookingError);
          return sendError(res, 500, "Could not create probe booking");
        }

        let prepared;
        try {
          prepared = await createOwnerServicesEur1CheckoutSession(
            getStripe(),
            allowedCheckoutOrigin(req),
            {
              serviceId: service.id,
              serviceTitle: service.title,
              providerUserId: service.provider_id,
              connectedAccountId: providerConnect.data.stripe_account_id,
              bookingId: createdBooking.id,
              buyerUserId: MARKETPLACE_BUYER_USER_ID,
              buyerEmail: MARKETPLACE_BUYER_EMAIL
            }
          );
        } catch (createErr) {
          try {
            await getSupabaseAdmin()
              .from("service_bookings")
              .update({ status: "cancelled" })
              .eq("id", createdBooking.id)
              .eq("status", "pending");
          } catch (_cancelErr) {
            /* best-effort */
          }
          throw createErr;
        }

        const session = prepared.session;
        const settlement = prepared.settlement;
        try {
          await getSupabaseAdmin()
            .from("service_bookings")
            .update({
              stripe_checkout_session_id: session.id,
              updated_at: new Date().toISOString()
            })
            .eq("id", createdBooking.id);
        } catch (_sessionSaveErr) {
          /* best-effort */
        }

        const customerPaysEur = settlement.customerChargeCents / 100;
        const feeEur = settlement.commissionCents / 100;
        const providerEur = settlement.providerSettlementCents / 100;
        const estimatedStripeFeeEur =
          Math.round((customerPaysEur * 0.015 + 0.25) * 100) / 100;
        return res.status(200).json({
          ok: true,
          mode: "services_destination",
          charged: false,
          public_collection: "owner_micro_probe",
          service_id: String(service.id),
          booking_id: String(createdBooking.id),
          list_price_eur: SERVICES_LIST_EUR,
          customer_pays_eur: customerPaysEur,
          platform_commission_eur: feeEur,
          provider_settlement_eur: providerEur,
          commission_bps: 1000,
          commission_payer: "provider",
          connected_account_id: providerConnect.data.stripe_account_id,
          buyer_email: MARKETPLACE_BUYER_EMAIL,
          provider_user_id: String(service.provider_id),
          estimated_stripe_eu_card_fee_eur: estimatedStripeFeeEur,
          fee_payer: "application",
          session_id: session.id,
          url: session.url,
          expires_at: session.expires_at,
          livemode: session.livemode === true,
          note:
            "Owner-approved Services EUR1 Connect probe. Complete payment only on Stripe Checkout. Agent will not charge the card."
        });
      }

      if (action === "owner_marketplace_eur1_prepare") {
        const listingId = String(
          (req.body && req.body.listing_id) || ""
        ).trim();
        if (!listingId) {
          return sendError(res, 400, "listing_id is required");
        }
        const { data: ad, error: adError } = await getSupabaseAdmin()
          .from("ads")
          .select(
            "id,title,price,currency,status,listing_surface,user_id"
          )
          .eq("id", listingId)
          .maybeSingle();
        if (adError || !ad) {
          return sendError(res, 404, "Listing not found");
        }
        if (String(ad.listing_surface || "") !== "marketplace") {
          return sendError(res, 400, "Listing is not a marketplace row");
        }
        if (String(ad.status || "") !== "active" && String(ad.status || "") !== "reserved") {
          return sendError(res, 409, "Listing must be active for EUR1 probe");
        }
        const listPrice = Number(ad.price);
        const currency = String(ad.currency || "EUR").toUpperCase();
        if (currency !== "EUR" || !Number.isFinite(listPrice) || listPrice !== MARKETPLACE_LIST_EUR) {
          return sendError(
            res,
            400,
            "Marketplace EUR1 probe requires list price exactly 1.00 EUR"
          );
        }
        if (String(ad.user_id) === String(MARKETPLACE_BUYER_USER_ID)) {
          return sendError(
            res,
            400,
            "Seller and designated buyer must be independent"
          );
        }
        const sellerConnect = await getSupabaseAdmin()
          .from("marketplace_seller_connect_accounts")
          .select(
            "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status"
          )
          .eq("user_id", ad.user_id)
          .maybeSingle();
        if (
          !sellerConnect.data ||
          sellerConnect.data.charges_enabled !== true ||
          !sellerConnect.data.stripe_account_id
        ) {
          return res.status(409).json({
            ok: false,
            code: "SELLER_CONNECT_REQUIRED",
            error:
              "Seller Connect must be charges_enabled before marketplace EUR1 checkout."
          });
        }

        if (String(ad.status) === "active") {
          const { data: reservedRow, error: reserveError } =
            await getSupabaseAdmin()
              .from("ads")
              .update({ status: "reserved" })
              .eq("id", ad.id)
              .eq("status", "active")
              .eq("listing_surface", "marketplace")
              .select("id,status")
              .maybeSingle();
          if (reserveError || !reservedRow) {
            return sendError(res, 409, "Could not reserve listing for checkout");
          }
        }

        let prepared;
        try {
          prepared = await createOwnerMarketplaceEur1CheckoutSession(
            getStripe(),
            allowedCheckoutOrigin(req),
            {
              listingId: ad.id,
              listingTitle: ad.title,
              sellerUserId: ad.user_id,
              connectedAccountId: sellerConnect.data.stripe_account_id,
              buyerUserId: MARKETPLACE_BUYER_USER_ID,
              buyerEmail: MARKETPLACE_BUYER_EMAIL
            }
          );
        } catch (createErr) {
          try {
            await getSupabaseAdmin()
              .from("ads")
              .update({ status: "active" })
              .eq("id", ad.id)
              .eq("status", "reserved")
              .eq("listing_surface", "marketplace");
          } catch (_releaseErr) {
            /* best-effort */
          }
          throw createErr;
        }

        const session = prepared.session;
        const split = prepared.split;
        const estimatedStripeFeeEur =
          Math.round((split.buyer_pays_eur * 0.015 + 0.25) * 100) / 100;
        return res.status(200).json({
          ok: true,
          mode: "marketplace_destination",
          public_collection: marketplacePublicLivePaymentsAllowed()
            ? "armed"
            : "paused",
          listing_id: String(ad.id),
          list_price_eur: split.list_price_eur,
          buyer_pays_eur: split.buyer_pays_eur,
          seller_receives_eur: split.seller_receives_eur,
          platform_commission_eur: split.platform_commission_eur,
          buyer_fee_pct: 0.02,
          seller_fee_pct: 0.03,
          connected_account_id: sellerConnect.data.stripe_account_id,
          buyer_email: MARKETPLACE_BUYER_EMAIL,
          seller_user_id: String(ad.user_id),
          estimated_stripe_eu_card_fee_eur: estimatedStripeFeeEur,
          estimated_platform_net_after_stripe_eur:
            Math.round(
              (split.platform_commission_eur - estimatedStripeFeeEur) * 100
            ) / 100,
          fee_payer: "application",
          payout_note:
            "Connect payout to seller bank follows Stripe Express schedule (typically daily after available). No manual transfer by this prepare.",
          session_id: session.id,
          url: session.url,
          expires_at: session.expires_at,
          livemode: session.livemode === true,
          listing_status: "reserved",
          note:
            "Owner-approved marketplace EUR1 Connect probe. Complete payment only on Stripe Checkout. Agent will not charge the card."
        });
      }

      // Intentionally bypasses public HAVKAR_REAL_PAYMENTS_ENABLED gate.
      // Public / events checkout remains paused; this path is Owner-only.
      const session = await createOwnerEur1CheckoutSession(
        getStripe(),
        allowedCheckoutOrigin(req)
      );

      return res.status(200).json({
        ok: true,
        public_collection: "paused",
        amount_eur: "1.00",
        session_id: session.id,
        url: session.url,
        expires_at: session.expires_at,
        livemode: session.livemode === true,
        note: "Complete payment in Stripe Checkout. Public card collection stays disabled."
      });
    } catch (error) {
      console.error(
        "Owner EUR1 checkout prepare failed",
        error && error.message
      );
      return sendError(res, 500, "Owner EUR 1 Checkout could not be prepared");
    }
  }

  if (isMainnetOwnershipRequest(req)) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendError(res, 405, "Method not allowed");
    }

    try {
      const {
        handleMainnetWalletOwnership
      } = await import("../lib/stellar-mainnet-ownership.cjs");
      const result = await handleMainnetWalletOwnership(req.body, {
        supabaseUrl: process.env.SUPABASE_URL,
        serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY
      });

      return res.status(result.status || 500).json(result);
    } catch (error) {
      console.error(
        "Mainnet wallet ownership verification failed",
        error && error.message
      );

      return sendError(
        res,
        500,
        "Mainnet wallet ownership verification failed"
      );
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");

    return sendError(
      res,
      405,
      "Method not allowed"
    );
  }

  if (isOwnershipRequest(req)) {
    try {
      const { handleWalletOwnership } = await import("../lib/stellar-ownership.cjs");
      const result = await handleWalletOwnership(req.body, {
        supabaseUrl:
          process.env.HAVKAR_OWNERSHIP_SUPABASE_URL ||
          process.env.HAVKAR_STAGING_SUPABASE_URL ||
          process.env.SUPABASE_URL,
        serviceRoleKey:
          process.env.HAVKAR_OWNERSHIP_SUPABASE_SERVICE_ROLE_KEY ||
          process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY ||
          process.env.SUPABASE_SERVICE_ROLE_KEY
      });

      return res.status(result.status).json(result);
    } catch (error) {
      console.error(
        "Wallet ownership verification failed",
        error && error.message
      );

      return sendError(
        res,
        500,
        "Wallet ownership verification failed"
      );
    }
  }

  if (isAdBoostCheckoutRequest(req)) {
    try {
      const { handleAdBoostCheckout } = await import("../lib/ad-boost-checkout.cjs");
      return await handleAdBoostCheckout(req, res);
    } catch (error) {
      console.error(
        "Ads boost checkout failed",
        error && error.message
      );

      return sendError(
        res,
        500,
        "Ads boost checkout failed"
      );
    }
  }

  const isXlmPaymentRequest =
    String((req.body && req.body.payment_method) || "").toLowerCase() ===
      "xlm" ||
    String((req.query && req.query.payment_method) || "").toLowerCase() ===
      "xlm";

  /* XLM is a separate Stellar rail — do not require Stripe secrets for quotes/verify. */
  if (
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    (!isXlmPaymentRequest && !process.env.STRIPE_SECRET_KEY)
  ) {
    console.error(
      "Missing required server environment variables",
      {
        has_supabase_url: Boolean(process.env.SUPABASE_URL),
        has_service_role: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        has_stripe_secret: Boolean(process.env.STRIPE_SECRET_KEY),
        xlm_request: isXlmPaymentRequest
      }
    );

    return sendError(
      res,
      500,
      "Server configuration error"
    );
  }

  try {
    const {
      user,
      error: authError,
    } = await authenticateUser(req);

    if (authError || !user) {
      return sendError(
        res,
        401,
        authError || "Authentication required"
      );
    }

    if (req.body?.payment_method === "xlm") {
      const {
        resolveRequestCountry
      } = require("../lib/crypto-geo-policy.cjs");
      const requestGeo = resolveRequestCountry(req);

      if (req.body?.action === "verify" || req.body?.action === "refund") {
        const settled = await verifyStellarSettlement(
          getSupabaseAdmin(),
          user.id,
          req.body,
          { geo: requestGeo }
        );

        if (
          req.body?.action === "verify" &&
          settled.ok === true &&
          settled.order_paid === true
        ) {
          const fulfilled = await fulfillSettledXlmIntent(
            getSupabaseAdmin(),
            user.id,
            req.body?.intent_id
          );

          return res.status(settled.status).json({
            ...settled,
            intent_id: req.body?.intent_id || null,
            tx_hash: req.body?.tx_hash || null,
            ticket_id: fulfilled.ticket_id || null,
            ticket_code: fulfilled.ticket_code || null,
            fulfillment: fulfilled.fulfillment || null,
            fulfillment_error: fulfilled.error || null
          });
        }

        return res.status(settled.status).json({
          ...settled,
          intent_id: req.body?.intent_id || null,
          tx_hash: req.body?.tx_hash || null
        });
      }

      const checkoutNetwork = normalizeNetwork(req.body?.network);
      const testnetRefusal = refuseTestnetInProduction(checkoutNetwork);

      if (testnetRefusal) {
        return res.status(testnetRefusal.status).json(testnetRefusal);
      }

      if (req.body?.action === "start") {
        const started = await startPayment(getSupabaseAdmin(), user.id, {
          intentId: req.body?.intent_id,
          txHash: req.body?.signed_tx_hash,
          maxTime: req.body?.max_time,
          acknowledgedTx: req.body?.acknowledged_tx
        });

        if (started.state !== "started") {
          return respondEarlierPayment(res, user.id, started);
        }

        return res.status(200).json({
          ok: true,
          started: true,
          payable: false,
          paid: false,
          order_paid: false,
          error: null
        });
      }

      if (req.body?.action === "recover") {
        const recovered = await findEarlierPayment(
          getSupabaseAdmin(),
          user.id,
          {
            flow: req.body?.flow,
            subjectId: req.body?.subject_id,
            network: checkoutNetwork,
            signedTxHash: req.body?.signed_tx_hash,
            acknowledgedTx: req.body?.acknowledged_tx
          }
        );

        if (recovered.state === "paid" || recovered.state === "blocked") {
          return respondEarlierPayment(res, user.id, recovered);
        }

        return res.status(200).json({
          ok: true,
          payable: false,
          paid: false,
          order_paid: false,
          earlier_payment_found: false,
          error: null
        });
      }

      let ownerMicroJobs = false;
      const ownerMicroRequested =
        String((req.body && req.body.owner_micro_test) || "") === "true" ||
        String((req.body && req.body.action) || "") ===
          "jobs_owner_micro_xlm_quote";
      if (
        ownerMicroRequested &&
        String((req.body && req.body.flow) || "") === "jobs_listing"
      ) {
        const {
          CONFIRM_PHRASE: JOBS_MICRO_XLM_CONFIRM,
          AMOUNT_EUR: JOBS_MICRO_XLM_EUR,
          QUOTE_TTL_MS: JOBS_MICRO_XLM_QUOTE_TTL_MS,
          isOwnerIdentity: isJobsMicroXlmOwner
        } = require("../lib/owner-jobs-micro-checkout.cjs");
        if (!isJobsMicroXlmOwner(user)) {
          return res.status(403).json({
            ok: false,
            payable: false,
            paid: false,
            code: "OWNER_REQUIRED",
            error:
              "Only the primary HAVKAR Owner may prepare the €1.00 Jobs XLM micro quote."
          });
        }
        if (
          String((req.body && req.body.confirm) || "") !==
          JOBS_MICRO_XLM_CONFIRM
        ) {
          return res.status(400).json({
            ok: false,
            payable: false,
            paid: false,
            code: "CONFIRM_REQUIRED",
            error: "Exact Owner confirm phrase required.",
            required_confirm: JOBS_MICRO_XLM_CONFIRM
          });
        }
        ownerMicroJobs = true;
        req.body.price = JOBS_MICRO_XLM_EUR;
        req._jobsOwnerMicroQuoteTtlMs = JOBS_MICRO_XLM_QUOTE_TTL_MS;
      }

      const decision = evaluateStellarCheckout({
        ...req.body,
        price: ownerMicroJobs ? 1 : req.body && req.body.price,
        _geo: requestGeo
      });

      if (!decision.ok) {
        return res.status(decision.status).json(decision);
      }

      if (
        ownerMicroJobs &&
        Number(req._jobsOwnerMicroQuoteTtlMs) >= 30 * 60 * 1000
      ) {
        decision.expires_at = new Date(
          Date.now() + Number(req._jobsOwnerMicroQuoteTtlMs)
        ).toISOString();
      }

      decision.subject_id = canonicalSubjectId(decision.subject_id);
      const earlier = await findEarlierPayment(getSupabaseAdmin(), user.id, {
        flow: decision.flow,
        subjectId: decision.subject_id,
        network: decision.network,
        signedTxHash: req.body?.signed_tx_hash,
        acknowledgedTx: req.body?.acknowledged_tx
      });

      if (earlier.state === "paid" || earlier.state === "blocked") {
        return respondEarlierPayment(res, user.id, earlier);
      }

      const subjectCheck = await validateXlmQuoteSubject(
        getSupabaseAdmin(),
        user.id,
        decision,
        ownerMicroJobs
          ? { ownerMicro: true, ownerMicroAmountEur: 1 }
          : null
      );

      if (!subjectCheck.ok) {
        return res.status(subjectCheck.status).json(subjectCheck);
      }

      const merchantDestination = subjectCheck.merchant_stellar_receive || null;

      if (earlier.state === "open") {
        const reused = reuseOpenQuote(earlier.intent, decision, {
          merchantDestination: merchantDestination
        });
        return res.status(reused.status).json(reused);
      }

      const quoted = await buildXlmQuote(decision, {
        merchantDestination: merchantDestination
      });

      if (!quoted.ok) {
        return res.status(quoted.status).json(quoted);
      }

      const stored = await insertNewQuote(
        getSupabaseAdmin(),
        user.id,
        quoted,
        earlier.lastQuoteId,
        { merchantDestination: merchantDestination }
      );
      return res.status(stored.status).json(stored);
    }

    const eventId =
      Number(req.body?.event_id);

    const quantity =
      safeQuantity(req.body?.quantity);

    if (
      !Number.isSafeInteger(eventId) ||
      eventId <= 0
    ) {
      return sendError(
        res,
        400,
        "Invalid event"
      );
    }

    if (!quantity) {
      return sendError(
        res,
        400,
        "Invalid quantity"
      );
    }

    const {
      data: event,
      error: eventError,
    } = await getSupabaseAdmin()
      .from("events")
      .select(
        "id,user_id,title,price,max_attendees,is_public,status,event_date,event_time,location,sales_paused"
      )
      .eq("id", eventId)
      .maybeSingle();

    if (eventError) {
      throw eventError;
    }

    if (!event) {
      return sendError(
        res,
        404,
        "Event not found"
      );
    }

    if (event.is_public !== true) {
      return sendError(
        res,
        403,
        "This event is not publicly available"
      );
    }

    if (
      String(event.status || "")
        .toLowerCase() !== "active"
    ) {
      return sendError(
        res,
        409,
        "This event is not active"
      );
    }

    if (event.sales_paused === true) {
      return sendError(
        res,
        409,
        "Ticket sales are paused for this event"
      );
    }

    const unitPrice =
      normalizePrice(event.price);

    if (unitPrice === null) {
      console.error(
        "Invalid event price:",
        event.id,
        event.price
      );

      return sendError(
        res,
        409,
        "This event does not have a valid ticket price"
      );
    }

    const maxAttendees =
      event.max_attendees === null ||
      event.max_attendees === undefined
        ? null
        : Number(event.max_attendees);

    if (
      maxAttendees !== null &&
      (
        !Number.isSafeInteger(maxAttendees) ||
        maxAttendees < 1
      )
    ) {
      return sendError(
        res,
        409,
        "Invalid event capacity"
      );
    }

    if (maxAttendees !== null) {
      const reserved =
        await countReservedTickets(eventId);

      if (
        reserved + quantity >
        maxAttendees
      ) {
        return sendError(
          res,
          409,
          "Not enough tickets are available"
        );
      }
    }

    // Independent ticket-type capacity (HAS-75) when organizer configured types.
    const requestedTypePreview = normalizeTicketType(
      req.body?.ticket_type,
      unitPrice
    );
    try {
      const typeRows = await getSupabaseAdmin()
        .from("event_ticket_types")
        .select("ticket_type,capacity,is_active,price_eur")
        .eq("event_id", eventId)
        .eq("is_active", true);
      const types = Array.isArray(typeRows.data) ? typeRows.data : [];
      if (types.length) {
        const match = types.find(
          (row) => String(row.ticket_type) === String(requestedTypePreview)
        );
        if (!match) {
          return sendError(
            res,
            409,
            "Selected ticket type is not available for this event"
          );
        }
        const typeCap = Number(match.capacity);
        if (Number.isFinite(typeCap) && typeCap >= 0) {
          const occupiedType = await getSupabaseAdmin().rpc(
            "havkar_event_occupied_by_type",
            {
              p_event_id: eventId,
              p_ticket_type: requestedTypePreview
            }
          );
          const used = Number(
            occupiedType && occupiedType.data != null
              ? occupiedType.data
              : 0
          );
          if (Number.isFinite(used) && used + quantity > typeCap) {
            return sendError(
              res,
              409,
              "Not enough tickets remain for this ticket type"
            );
          }
        }
      }
    } catch (typeCapErr) {
      console.warn("HAS-75 ticket-type capacity check skipped:", typeCapErr);
    }

    const totalAmount =
      Number(
        (unitPrice * quantity).toFixed(2)
      );

    const origin = allowedCheckoutOrigin(req);

    // Event ticket prices are EUR-denominated today. USD/other fiat is accepted
    // only when explicitly requested and allow-listed; no silent FX conversion.
    const fiat = normalizeStripeFiatCurrency(
      req.body?.currency || "eur"
    );

    if (!fiat.ok) {
      return sendError(res, 400, fiat.error);
    }

    if (fiat.currency !== "eur") {
      return sendError(
        res,
        409,
        "Event tickets are priced in EUR. USD checkout requires an owner-approved FX policy and is not enabled."
      );
    }

    const requestedTicketType = normalizeTicketType(
      req.body?.ticket_type,
      unitPrice
    );

    if (unitPrice === 0) {
      const ticketCode = generateTicketCode();
      const {
        data: freeTicket,
        error: freeTicketError,
      } = await getSupabaseAdmin()
        .from("event_tickets")
        .insert({
          user_id: user.id,
          event_id: eventId,
          quantity,
          unit_price: 0,
          currency: fiat.currencyUpper,
          total_amount: 0,
          payment_status: "paid",
          ticket_status: "valid",
          payment_provider: "free",
          payment_reference: null,
          paid_at: new Date().toISOString(),
          ticket_code: ticketCode,
          ticket_type: requestedTicketType === "vip" ? "vip" : "free",
          hold_expires_at: null,
        })
        .select("id,ticket_code")
        .single();

      if (freeTicketError) {
        throw freeTicketError;
      }

      await getSupabaseAdmin().from("event_ticket_events").insert({
        ticket_id: freeTicket.id,
        event_id: eventId,
        actor_user_id: user.id,
        action: "issue_free",
        detail: {
          ticket_code: freeTicket.ticket_code || ticketCode,
          quantity
        }
      });

      return res.status(200).json({
        ok: true,
        free: true,
        ticket_id: freeTicket.id,
        ticket_code: freeTicket.ticket_code || ticketCode,
      });
    }

    const cardGate = eventCardCheckoutAllowed(req.body || {});
    if (!cardGate.allowed) {
      return res.status(403).json({
        ok: false,
        error: "Card payments are paused until the owner enables them.",
        code: "REAL_PAYMENTS_PAUSED",
      });
    }

    const {
      summarizeOrganizerConnectRow,
      buildEventsDestinationCheckoutParams,
      eventsPaidPathDecision,
      eventsMarketEligible
    } = require("../lib/events-organizer-connect.cjs");
    const {
      eventsLegalReviewState
    } = require("../lib/events-legal-review.cjs");
    const {
      eventsOwnerMoneyOk
    } = require("../lib/events-owner-authorization.cjs");

    const organizerConnectLoad = await getSupabaseAdmin()
      .from("marketplace_seller_connect_accounts")
      .select(
        "stripe_account_id,charges_enabled,payouts_enabled,onboarding_status,details_submitted"
      )
      .eq("user_id", event.user_id)
      .maybeSingle();
    const organizerConnect = summarizeOrganizerConnectRow(
      organizerConnectLoad.data
    );

    // HAS-76: limited Live for eligible Connect organizers + armed markets.
    // Counsel blanks remain open for FULL closure — never faked.
    const {
      provenPayableFromCommitted
    } = require("../lib/events-stripe-price-probe.cjs");
    const provenPay = provenPayableFromCommitted();
    const provenCount = Number(provenPay.proven_payable_fiat_count) || 0;
    const legal = eventsLegalReviewState(process.env);
    const market = eventsMarketEligible({
      currency: fiat.currency,
      organizerConnectCountry: "IT"
    });
    const pathDecision = eventsPaidPathDecision({
      cardGateAllowed: cardGate.allowed,
      organizerConnect,
      provenPayableCurrencyCount: provenCount,
      legalReviewOpen: legal.legal_review_open,
      ownerMoneyOk: eventsOwnerMoneyOk(process.env),
      marketEligible: market.ok
    });

    if (cardGate.mode !== "stripe_test" && !pathDecision.arm_live_charge) {
      return res.status(403).json({
        ok: false,
        code: "EVENTS_LIVE_CHARGE_NOT_ARMED",
        error:
          "Paid Events live charges require organizer Connect (charges_enabled+payouts_enabled), proven payable currency, Owner money OK, and an armed market (EUR).",
        blockers: pathDecision.blockers,
        live_mode: pathDecision.live_mode,
        charge_allowed_now: false,
        payable_currency_count: provenCount,
        proven_payable_currency_codes: provenPay.proven_payable_currency_codes,
        counsel_missing_artifact: legal.missing_artifact,
        commission: {
          organizer_percent: 5,
          buyer_separate_fee_percent: 0,
          applied: true
        },
        connect: organizerConnect
      });
    }

    // Even in stripe_test checkout, only allow currencies proven by sk_test Price-probe
    // (or eur fallback subset once a probe snapshot exists). Never invent payable codes.
    if (
      provenCount > 0 &&
      provenPay.proven_payable_currency_codes.indexOf(
        String(fiat.currency || "").toLowerCase()
      ) === -1
    ) {
      return res.status(403).json({
        ok: false,
        code: "EVENTS_CURRENCY_NOT_PROVEN",
        error:
          "Selected currency is displayable but not in the sk_test Price-probe accepted set.",
        charge_allowed_now: false,
        payable_currency_count: provenCount,
        proven_payable_currency_codes: provenPay.proven_payable_currency_codes
      });
    }

    if (!organizerConnect.destination_ready) {
      return res.status(403).json({
        ok: false,
        code: "ORGANIZER_CONNECT_REQUIRED",
        error:
          "Organizer must complete Stripe Connect Express with charges_enabled before paid ticket checkout.",
        charge_allowed_now: false,
        connect: organizerConnect
      });
    }

    const ticketCode = generateTicketCode();
    const {
      data: pendingTicket,
      error: ticketError,
    } = await getSupabaseAdmin()
      .from("event_tickets")
      .insert({
        user_id: user.id,
        event_id: eventId,
        quantity,
        unit_price: unitPrice,
        currency: fiat.currencyUpper,
        total_amount: totalAmount,
        payment_status: "pending",
        ticket_status: "pending",
        payment_provider: "stripe",
        payment_reference: null,
        paid_at: null,
        ticket_code: ticketCode,
        ticket_type: requestedTicketType,
        hold_expires_at: holdExpiresAtIso(30),
      })
      .select("id,ticket_code")
      .single();

    if (ticketError) {
      throw ticketError;
    }

    let session;

    try {
      const successUrl =
        `${origin}/events.html?payment=success&ticket_id=${encodeURIComponent(
          pendingTicket.id
        )}&open=my-event-tickets&session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl =
        `${origin}/events.html?payment=cancelled&ticket_id=${encodeURIComponent(
          pendingTicket.id
        )}`;
      const metaBase = {
        event_ticket_id: String(pendingTicket.id),
        event_id: String(eventId),
        havkar_user_id: String(user.id),
        havkar_currency: fiat.currencyUpper,
        havkar_flow: "events",
        organizer_commission_bps: "500",
        buyer_fee_bps: "0",
        events_live_mode: String(pathDecision.live_mode || "off"),
        events_limited_live: pathDecision.limited_live ? "true" : "false",
        ...(cardGate.mode === "stripe_test"
          ? { test_mode: "true", havkar_test_mode: "true" }
          : {})
      };
      const built = buildEventsDestinationCheckoutParams({
        ticketPriceEur: unitPrice,
        quantity,
        currency: fiat.currency,
        connectedAccountId: organizerConnect.stripe_account_id,
        eventTitle: event.title,
        eventLocation: event.location,
        customerEmail: user.email,
        successUrl,
        cancelUrl,
        metadata: metaBase,
        paymentIntentMetadata: metaBase
      });
      if (!built.ok) {
        throw new Error(built.error || "Events destination checkout build failed");
      }
      // Omit payment_method_types so Stripe Dashboard dynamic PMs apply.
      // Idempotency protects against double-charge on retries.
      session =
        await getStripe().checkout.sessions.create(
          built.sessionParams,
          {
            idempotencyKey:
              "havkar-event-ticket-" +
              String(pendingTicket.id)
          }
        );
    } catch (stripeError) {
      const {
        error: cleanupError,
      } = await getSupabaseAdmin()
        .from("event_tickets")
        .delete()
        .eq("id", pendingTicket.id)
        .eq("user_id", user.id)
        .eq("payment_status", "pending");

      if (cleanupError) {
        console.error(
          "Could not clean up pending HAVKAR ticket:",
          pendingTicket.id,
          cleanupError
        );
      }

      throw stripeError;
    }

    const {
      error: referenceError,
    } = await getSupabaseAdmin()
      .from("event_tickets")
      .update({
        payment_reference: session.id,
      })
      .eq("id", pendingTicket.id)
      .eq("payment_status", "pending");

    if (referenceError) {
      console.error(
        "Could not store Stripe Checkout Session reference:",
        referenceError
      );
    }

    if (!session.url) {
      throw new Error(
        "Stripe Checkout Session has no URL"
      );
    }

    await getSupabaseAdmin().from("event_ticket_events").insert({
      ticket_id: pendingTicket.id,
      event_id: eventId,
      actor_user_id: user.id,
      action: "hold_created",
      detail: {
        ticket_code: pendingTicket.ticket_code || ticketCode,
        hold_expires_at: holdExpiresAtIso(30),
        quantity
      }
    });

    return res.status(200).json({
      ok: true,
      free: false,
      ticket_id: pendingTicket.id,
      ticket_code: pendingTicket.ticket_code || ticketCode,
      checkout_url: session.url,
    });
  } catch (error) {
    console.error(
      "HAVKAR create-event-checkout error:",
      error
    );

    return sendError(
      res,
      500,
      "Unable to create checkout"
    );
  }
}
