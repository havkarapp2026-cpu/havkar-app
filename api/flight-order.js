"use strict";

/*
  HAVKAR - Duffel flight order API
  File: /api/flight-order.js

  - DUFFEL_ACCESS_TOKEN stays server-side.
  - Live issuance stays blocked unless every sales gate is true.
  - Test-mode orders still require test_mode: true.
  - Customer payment must be collected before a live airline order.
  - Fraud rejections are never retried and never leak the security reason.
*/

const { createClient } = require("@supabase/supabase-js");
const { buildDuffelDeviceHeaders } = require("../lib/duffel-device-headers.cjs");
const {
  buildTicketsSalesReadiness
} = require("../lib/tickets-sales-readiness.cjs");
const {
  SAFE_USER_MESSAGE,
  extractDuffelRequestId,
  isDuffelFraudRejection,
  buildDuffelOrderFailureResponse,
  buildFraudReviewEvent,
  recordFraudReviewEvent,
  logDuffelFailureSafely,
  normalizeIdempotencyKey,
  claimOrderAttempt,
  reopenFailedOrderAttempt,
  finalizeOrderAttempt
} = require("../lib/duffel-fraud.cjs");
const {
  upsertFlightOrder,
  storeFlightDocuments,
  recordReconciliationHook
} = require("../lib/tickets-flight-ledger.cjs");
const { readIdempotencyKey } = require("../lib/tickets-flight-auth.cjs");

const DUFFEL_API = "https://api.duffel.com";
const DUFFEL_VERSION = "v2";

function bearerToken(req) {
  const header = req.headers?.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  const authorization = typeof value === "string" ? value : "";
  if (!authorization.startsWith("Bearer ")) {
    return "";
  }
  return authorization.slice(7).trim();
}

async function requireHavkarUser(req) {
  const accessToken = bearerToken(req);
  if (!accessToken) {
    return { user: null, status: 401, error: "Authentication required" };
  }
  const preview = require("../lib/havkar-preview-supabase.cjs");
  let supabaseAdmin;
  if (preview.isPreviewRuntime()) {
    const authClient = preview.previewAuthClient();
    if (!authClient.ok) {
      return { user: null, status: 500, error: "Server configuration error" };
    }
    supabaseAdmin = authClient.client;
  } else {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error("Missing required server environment variables");
      return { user: null, status: 500, error: "Server configuration error" };
    }
    supabaseAdmin = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
  }
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data?.user) {
    return { user: null, status: 401, error: "Invalid or expired session" };
  }
  return { user: data.user, status: null, error: null, supabaseAdmin };
}

function send(res, status, body) {
  return res.status(status).json(body);
}

function cleanString(value) {
  return String(value ?? "").trim();
}

function normalizeEmail(value) {
  return cleanString(value).toLowerCase();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(cleanString(value));
}

function validOfferId(value) {
  return /^off_[A-Za-z0-9]+$/.test(cleanString(value));
}

function validPassengerId(value) {
  return /^pas_[A-Za-z0-9]+$/.test(cleanString(value));
}

function normalizeTitle(value) {
  const title = cleanString(value).toLowerCase();
  if (title === "mr" || title === "mrs" || title === "ms" || title === "miss" || title === "dr") {
    return title;
  }
  return null;
}

function normalizeGender(value) {
  const gender = cleanString(value).toLowerCase();
  if (gender === "m" || gender === "f") {
    return gender;
  }
  return null;
}

function normalizePhone(value) {
  const phone = cleanString(value).replace(/\s+/g, "");
  if (!phone) {
    return "";
  }
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) {
    return null;
  }
  return phone;
}

async function parseDuffelResponse(response) {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function getDuffelError(payload, fallback) {
  const errors = payload?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const first = errors[0];
    return {
      message: first?.message || first?.title || fallback,
      type: first?.type || null,
      code: first?.code || null,
      field: first?.source?.field || first?.source?.pointer || null
    };
  }
  return {
    message: payload?.message || payload?.error || fallback,
    type: null,
    code: null,
    field: null
  };
}

async function getOffer(token, offerId, req) {
  const headers = {
    Accept: "application/json",
    "Accept-Encoding": "gzip",
    "Duffel-Version": DUFFEL_VERSION,
    Authorization: `Bearer ${token}`,
    ...buildDuffelDeviceHeaders(req)
  };
  const response = await fetch(
    `${DUFFEL_API}/air/offers/${encodeURIComponent(offerId)}`,
    { method: "GET", headers }
  );
  const payload = await parseDuffelResponse(response);
  if (!response.ok) {
    const error = getDuffelError(payload, "Unable to verify the selected Duffel offer.");
    const err = new Error(error.message);
    err.status = response.status;
    err.duffel = error;
    throw err;
  }
  return payload?.data || null;
}

function mapPassengers(inputPassengers, offerPassengers) {
  if (!Array.isArray(inputPassengers) || inputPassengers.length === 0) {
    throw new Error("Passenger details are required.");
  }
  if (!Array.isArray(offerPassengers) || offerPassengers.length === 0) {
    throw new Error("The selected Duffel offer does not contain passenger references.");
  }
  if (inputPassengers.length !== offerPassengers.length) {
    throw new Error(`This offer requires exactly ${offerPassengers.length} passenger(s).`);
  }

  return inputPassengers.map((input, index) => {
    const offerPassenger =
      offerPassengers.find(
        (item) => validPassengerId(input?.id) && item?.id === input.id
      ) || offerPassengers[index];

    if (!offerPassenger?.id) {
      throw new Error(`Duffel passenger reference is missing for passenger ${index + 1}.`);
    }

    const givenName = cleanString(input?.given_name);
    const familyName = cleanString(input?.family_name);
    const bornOn = cleanString(input?.born_on);
    const email = normalizeEmail(input?.email);
    const phoneNumber = normalizePhone(input?.phone_number);
    const title = normalizeTitle(input?.title);
    const gender = normalizeGender(input?.gender);

    if (!givenName) throw new Error(`Given name is required for passenger ${index + 1}.`);
    if (!familyName) throw new Error(`Family name is required for passenger ${index + 1}.`);
    if (!validDate(bornOn)) {
      throw new Error(`A valid date of birth is required for passenger ${index + 1}.`);
    }
    if (!title) throw new Error(`A valid title is required for passenger ${index + 1}.`);
    if (!gender) throw new Error(`Gender must be "m" or "f" for passenger ${index + 1}.`);
    if (!email || !validEmail(email)) {
      throw new Error(`A valid email is required for passenger ${index + 1}.`);
    }
    if (phoneNumber === null) {
      throw new Error(
        `Phone number must use international format, for example +393331234567.`
      );
    }

    const passenger = {
      id: offerPassenger.id,
      title,
      given_name: givenName,
      family_name: familyName,
      born_on: bornOn,
      gender,
      email
    };
    if (phoneNumber) passenger.phone_number = phoneNumber;
    return passenger;
  });
}

function safeOfferSummary(offer) {
  return {
    id: offer?.id || null,
    live_mode: offer?.live_mode === true,
    total_amount: offer?.total_amount || null,
    total_currency: offer?.total_currency || null,
    expires_at: offer?.expires_at || null,
    requires_instant_payment: offer?.payment_requirements?.requires_instant_payment === true,
    payment_required_by: offer?.payment_requirements?.payment_required_by || null
  };
}

function safeOrderSummary(order) {
  return {
    id: order?.id || null,
    booking_reference: order?.booking_reference || null,
    live_mode: order?.live_mode === true,
    awaiting_payment: order?.awaiting_payment === true,
    total_amount: order?.total_amount || null,
    total_currency: order?.total_currency || null,
    tax_amount: order?.tax_amount || null,
    tax_currency: order?.tax_currency || null,
    base_amount: order?.base_amount || null,
    base_currency: order?.base_currency || null,
    payment_required_by: order?.payment_required_by || null,
    created_at: order?.created_at || null,
    documents: Array.isArray(order?.documents) ? order.documents : [],
    passengers: Array.isArray(order?.passengers) ? order.passengers : [],
    slices: Array.isArray(order?.slices) ? order.slices : [],
    owner: order?.owner || null,
    payment_status: order?.payment_status || null
  };
}

function ticketSalesRoute(req) {
  const query = (req && req.query) || {};
  const url = String((req && req.url) || "");
  const action = String(query.havkarAction || "");
  if (action === "flightCheckout" || url.indexOf("/api/flight-checkout") !== -1) {
    return "checkout";
  }
  if (action === "ticketsFlightOrders" || url.indexOf("/api/tickets-flight-orders") !== -1) {
    return "orders";
  }
  if (action === "ticketsOwner" || url.indexOf("/api/tickets-owner") !== -1) {
    return "owner";
  }
  return "order";
}

async function handler(req, res) {
  const route = ticketSalesRoute(req);
  if (route === "checkout") {
    return require("../lib/tickets-flight-checkout-api.cjs")(req, res);
  }
  if (route === "orders") {
    return require("../lib/tickets-flight-orders-api.cjs")(req, res);
  }
  if (route === "owner") {
    return require("../lib/tickets-owner-api.cjs")(req, res);
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Method not allowed. Use POST." });
  }

  const auth = await requireHavkarUser(req);
  if (!auth.user) {
    return send(res, auth.status, { ok: false, error: auth.error });
  }

  const token = process.env.DUFFEL_ACCESS_TOKEN;
  if (!token) {
    return send(res, 500, {
      ok: false,
      error: "DUFFEL_ACCESS_TOKEN is not configured on the server."
    });
  }

  const readiness = buildTicketsSalesReadiness(process.env);
  const salesArmed = readiness.customer_sales_possible === true;

  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const offerId = cleanString(body.offer_id);
    if (!validOfferId(offerId)) {
      return send(res, 400, { ok: false, error: "A valid offer_id is required." });
    }

    const idempotencyKey = normalizeIdempotencyKey(readIdempotencyKey(req, body));
    if (!idempotencyKey) {
      return send(res, 400, {
        ok: false,
        error: "A valid Idempotency-Key is required."
      });
    }

    const claimed = await claimOrderAttempt(auth.supabaseAdmin, {
      user_id: auth.user.id,
      idempotency_key: idempotencyKey,
      offer_id: offerId
    });
    if (claimed.duplicate && claimed.attempt) {
      if (claimed.attempt.status === "pending") {
        return send(res, 409, {
          ok: false,
          error: "This booking request is already being processed."
        });
      }
      if (claimed.attempt.status === "fraud_blocked") {
        return send(res, 422, {
          ok: false,
          error: SAFE_USER_MESSAGE,
          fraud_blocked: true,
          no_retry: true
        });
      }
      if (claimed.attempt.status === "succeeded") {
        return send(res, 200, claimed.attempt.response_json || { ok: true, replayed: true });
      }
      if (claimed.attempt.status === "failed") {
        const reopened = await reopenFailedOrderAttempt(
          auth.supabaseAdmin,
          auth.user.id,
          idempotencyKey
        );
        if (!reopened.reopened) {
          return send(res, 409, {
            ok: false,
            error: "This booking request is already being processed."
          });
        }
      } else {
        return send(res, 409, {
          ok: false,
          error: "This booking request is already being processed."
        });
      }
    }

    const failClaimedAttempt = async (status, bodyOut) => {
      await finalizeOrderAttempt(auth.supabaseAdmin, auth.user.id, idempotencyKey, {
        status: "failed",
        response_json: bodyOut
      });
      return send(res, status, bodyOut);
    };

    /*
      Safety guard:
      Live issuance stays blocked unless every sales gate is true.
      Test-mode ordering still requires test_mode: true.
    */
    if (!salesArmed && body.test_mode !== true) {
      return failClaimedAttempt(400, {
        ok: false,
        error: "HAVKAR flight ordering is currently restricted to test mode."
      });
    }

    if (readiness.emergency_stop === true) {
      return failClaimedAttempt(403, {
        ok: false,
        error: "Ticket sales are stopped. No booking was created."
      });
    }

    const offer = await getOffer(token, offerId, req);
    if (!offer?.id) {
      return failClaimedAttempt(404, {
        ok: false,
        error: "The selected Duffel offer could not be found."
      });
    }

    if (offer.live_mode === true && !salesArmed) {
      return failClaimedAttempt(403, {
        ok: false,
        error: "Live Duffel offers are blocked by this HAVKAR test endpoint."
      });
    }

    const expiresAt = offer?.expires_at ? new Date(offer.expires_at) : null;
    if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
      return failClaimedAttempt(409, {
        ok: false,
        error: "This Duffel offer has expired. Search for the flight again."
      });
    }

    const totalAmount = cleanString(offer.total_amount);
    const totalCurrency = cleanString(offer.total_currency).toUpperCase();
    if (!totalAmount || !/^\d+(?:\.\d+)?$/.test(totalAmount)) {
      return failClaimedAttempt(409, {
        ok: false,
        error: "Duffel did not return a valid total amount for this offer."
      });
    }
    if (!/^[A-Z]{3}$/.test(totalCurrency)) {
      return failClaimedAttempt(409, {
        ok: false,
        error: "Duffel did not return a valid currency for this offer."
      });
    }

    if (
      body.expected_total_amount &&
      cleanString(body.expected_total_amount) !== totalAmount
    ) {
      return failClaimedAttempt(409, {
        ok: false,
        error: "The supplier price changed. Search again before paying.",
        price_changed: true,
        offer: safeOfferSummary(offer)
      });
    }

    let passengers;
    try {
      passengers = mapPassengers(body.passengers, offer.passengers);
    } catch (error) {
      return failClaimedAttempt(400, { ok: false, error: error.message });
    }

    if (salesArmed && offer.live_mode === true) {
      if (body.payment_confirmed !== true) {
        return failClaimedAttempt(402, {
          ok: false,
          error: "Customer payment must be confirmed before a live airline order.",
          payment_required: true
        });
      }
    }

    const orderData = {
      type: "instant",
      selected_offers: [offer.id],
      passengers,
      payments: [
        {
          type: "balance",
          currency: totalCurrency,
          amount: totalAmount
        }
      ],
      metadata: {
        source: "HAVKAR",
        environment: offer.live_mode === true ? "live" : "test"
      }
    };

    if (Array.isArray(body.services) && body.services.length > 0) {
      const services = body.services
        .map((service) => {
          const id = cleanString(service?.id);
          let quantity = Number(service?.quantity);
          if (!id || !/^ase_[A-Za-z0-9]+$/.test(id)) {
            return null;
          }
          if (!Number.isInteger(quantity) || quantity < 1) {
            quantity = 1;
          }
          return { id, quantity };
        })
        .filter(Boolean);
      if (services.length > 0) {
        orderData.services = services;
      }
    }

    const headers = {
      Accept: "application/json",
      "Accept-Encoding": "gzip",
      "Content-Type": "application/json",
      "Duffel-Version": DUFFEL_VERSION,
      Authorization: `Bearer ${token}`,
      ...buildDuffelDeviceHeaders(req)
    };

    const response = await fetch(`${DUFFEL_API}/air/orders`, {
      method: "POST",
      headers,
      body: JSON.stringify({ data: orderData })
    });

    const payload = await parseDuffelResponse(response);
    const requestId = extractDuffelRequestId(response);

    if (!response.ok) {
      const failure = buildDuffelOrderFailureResponse(response.status, payload, response);
      logDuffelFailureSafely(failure.log);
      if (isDuffelFraudRejection(response.status, payload)) {
        await recordFraudReviewEvent(
          auth.supabaseAdmin,
          buildFraudReviewEvent({
            requestId: failure.requestId,
            offerId,
            userId: auth.user.id,
            liveMode: offer.live_mode === true,
            endpoint: "air/orders"
          })
        );
        await finalizeOrderAttempt(auth.supabaseAdmin, auth.user.id, idempotencyKey, {
          status: "fraud_blocked",
          duffel_request_id: failure.requestId,
          response_json: failure.body
        });
        return send(res, 422, failure.body);
      }
      await finalizeOrderAttempt(auth.supabaseAdmin, auth.user.id, idempotencyKey, {
        status: "failed",
        duffel_request_id: requestId,
        response_json: { ok: false }
      });
      return send(res, failure.httpStatus, {
        ok: false,
        error: failure.body.error,
        offer: safeOfferSummary(offer)
      });
    }

    const order = payload?.data || null;
    if (!order?.id) {
      return failClaimedAttempt(502, {
        ok: false,
        error: "Duffel returned an unexpected order response."
      });
    }

    if (order.live_mode === true && !salesArmed) {
      return failClaimedAttempt(500, {
        ok: false,
        error: "Safety check failed: Duffel returned a live order."
      });
    }

    const ledger = await upsertFlightOrder(auth.supabaseAdmin, {
      user_id: auth.user.id,
      duffel_order_id: order.id,
      offer_id: offer.id,
      booking_reference: order.booking_reference || null,
      live_mode: order.live_mode === true,
      status: order.live_mode === true ? "issued" : "issued",
      payment_status: order.live_mode === true ? "paid" : "test_balance",
      total_amount: order.total_amount || totalAmount,
      total_currency: order.total_currency || totalCurrency,
      display_currency: cleanString(body.display_currency).toUpperCase() || null,
      payable_currency: null,
      settlement_currency: "EUR",
      duffel_request_id: requestId,
      idempotency_key: idempotencyKey,
      awaiting_payment: order.awaiting_payment === true
    });
    if (ledger.ok && ledger.order && ledger.order.id) {
      await storeFlightDocuments(
        auth.supabaseAdmin,
        ledger.order.id,
        auth.user.id,
        order
      );
    }
    await recordReconciliationHook(auth.supabaseAdmin, {
      order_id: ledger.order && ledger.order.id,
      user_id: auth.user.id,
      source: "duffel_order",
      event_type: "order_created",
      amount: order.total_amount || totalAmount,
      currency: order.total_currency || totalCurrency,
      status: "recorded",
      external_id: order.id
    });

    const successBody = {
      ok: true,
      mode: order.live_mode === true ? "live" : "test",
      message:
        order.live_mode === true
          ? "Duffel order created successfully."
          : "Duffel test order created successfully.",
      offer: safeOfferSummary(offer),
      order: safeOrderSummary(order)
    };
    await finalizeOrderAttempt(auth.supabaseAdmin, auth.user.id, idempotencyKey, {
      status: "succeeded",
      order_id: order.id,
      duffel_request_id: requestId,
      response_json: successBody
    });
    return send(res, 200, successBody);
  } catch (error) {
    const status =
      Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
        ? error.status
        : 500;
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const idempotencyKey = normalizeIdempotencyKey(readIdempotencyKey(req, body));
      if (auth.user && idempotencyKey) {
        await finalizeOrderAttempt(auth.supabaseAdmin, auth.user.id, idempotencyKey, {
          status: "failed",
          response_json: { ok: false }
        });
      }
    } catch (_finalize) {}
    return send(res, status, {
      ok: false,
      error: error?.message || "Unexpected HAVKAR flight order error."
    });
  }
}

module.exports = function previewIsolatedFlightOrder(req, res) {
  return require("../lib/havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
};
