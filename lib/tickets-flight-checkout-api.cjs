"use strict";

/*
  Pay-first flight checkout. Creates a Stripe Checkout Session only when every
  live-sales gate is true. Production today keeps this gated: no session, no charge.
*/

const { requireHavkarUser, readIdempotencyKey } = require("./tickets-flight-auth.cjs");
const { buildTicketsSalesReadiness } = require("./tickets-sales-readiness.cjs");
const { buildDuffelDeviceHeaders } = require("./duffel-device-headers.cjs");
const { normalizeIdempotencyKey } = require("./duffel-fraud.cjs");

const DUFFEL_API = "https://api.duffel.com";

function send(res, status, body) {
  return res.status(status).json(body);
}

function cleanString(value) {
  return String(value ?? "").trim();
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Method not allowed. Use POST." });
  }

  const auth = await requireHavkarUser(req);
  if (!auth.user) {
    return send(res, auth.status, { ok: false, error: auth.error });
  }

  const readiness = buildTicketsSalesReadiness(process.env);
  if (readiness.emergency_stop === true) {
    return send(res, 403, {
      ok: false,
      error: "Ticket sales are stopped. No payment was started."
    });
  }
  if (readiness.customer_sales_possible !== true) {
    return send(res, 403, {
      ok: false,
      error: "In-app ticket payment is not available yet. No charge was made.",
      customer_sales_possible: false,
      payable_tickets: 0
    });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const offerId = cleanString(body.offer_id);
  if (!/^off_[A-Za-z0-9]+$/.test(offerId)) {
    return send(res, 400, { ok: false, error: "A valid offer_id is required." });
  }
  const idempotencyKey = normalizeIdempotencyKey(readIdempotencyKey(req, body));
  if (!idempotencyKey) {
    return send(res, 400, { ok: false, error: "A valid Idempotency-Key is required." });
  }

  const token = process.env.DUFFEL_ACCESS_TOKEN;
  if (!token) {
    return send(res, 500, { ok: false, error: "Flight supplier is not configured." });
  }

  const offerRes = await fetch(
    `${DUFFEL_API}/air/offers/${encodeURIComponent(offerId)}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Duffel-Version": "v2",
        Authorization: `Bearer ${token}`,
        ...buildDuffelDeviceHeaders(req)
      }
    }
  );
  const offerPayload = await offerRes.json().catch(() => null);
  const offer = offerPayload && offerPayload.data;
  if (!offerRes.ok || !offer || !offer.id) {
    return send(res, 409, {
      ok: false,
      error: "The selected offer could not be revalidated. Search again."
    });
  }
  if (offer.expires_at && Date.parse(offer.expires_at) <= Date.now()) {
    return send(res, 409, {
      ok: false,
      error: "This offer has expired. Search for the flight again."
    });
  }
  if (
    body.expected_total_amount &&
    cleanString(body.expected_total_amount) !== cleanString(offer.total_amount)
  ) {
    return send(res, 409, {
      ok: false,
      error: "The supplier price changed. Search again before paying.",
      price_changed: true
    });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return send(res, 503, {
      ok: false,
      error: "Card collection is not configured. No charge was made."
    });
  }

  const Stripe = require("stripe");
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const amountCents = Math.round(Number(offer.total_amount) * 100);
  if (!Number.isFinite(amountCents) || amountCents < 1) {
    return send(res, 409, { ok: false, error: "Supplier amount is not payable." });
  }

  const origin = "https://havkar.online";
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      success_url: `${origin}/tickets.html?paid=1`,
      cancel_url: `${origin}/tickets.html?paid=0`,
      client_reference_id: auth.user.id,
      metadata: {
        havkar_flow: "ticket_flight",
        havkar_user_id: auth.user.id,
        offer_id: offer.id,
        expected_total_amount: String(offer.total_amount),
        expected_total_currency: String(offer.total_currency || "").toUpperCase(),
        idempotency_key: idempotencyKey
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: String(offer.total_currency || "eur").toLowerCase(),
            unit_amount: amountCents,
            product_data: {
              name: "HAVKAR flight ticket"
            }
          }
        }
      ]
    },
    { idempotencyKey: `ticket-flight-${auth.user.id}-${idempotencyKey}` }
  );

  if (auth.supabaseAdmin) {
    await auth.supabaseAdmin.from("ticket_flight_payments").upsert(
      {
        user_id: auth.user.id,
        stripe_session_id: session.id,
        amount: String(offer.total_amount),
        currency: String(offer.total_currency || "").toUpperCase(),
        status: "checkout_created",
        idempotency_key: idempotencyKey
      },
      { onConflict: "user_id,idempotency_key" }
    );
  }

  return send(res, 200, {
    ok: true,
    checkout_url: session.url,
    session_id: session.id
  });
}

module.exports = function previewIsolatedTicketCheckout(req, res) {
  return require("./havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
};
