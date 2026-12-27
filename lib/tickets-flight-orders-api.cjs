"use strict";

const { requireHavkarUser } = require("./tickets-flight-auth.cjs");
const { buildTicketsSalesReadiness } = require("./tickets-sales-readiness.cjs");
const {
  listOwnFlightOrders,
  listOwnFlightDocuments
} = require("./tickets-flight-ledger.cjs");
const { buildTicketInvoiceScaffold } = require("./tickets-invoice-scaffold.cjs");
const { buildDuffelDeviceHeaders } = require("./duffel-device-headers.cjs");

function send(res, status, body) {
  return res.status(status).json(body);
}

async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { ok: false, error: "Method not allowed." });
  }

  const auth = await requireHavkarUser(req);
  if (!auth.user) {
    return send(res, auth.status, { ok: false, error: auth.error });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = String(body.action || req.query?.action || "list").trim();
  const readiness = buildTicketsSalesReadiness(process.env);

  if (action === "list" || action === "history" || action === "status") {
    const listed = await listOwnFlightOrders(auth.supabaseAdmin, auth.user.id);
    if (!listed.ok) {
      return send(res, 500, { ok: false, error: listed.error || "Could not load orders." });
    }
    return send(res, 200, {
      ok: true,
      action,
      orders: listed.orders,
      ledger_ready: listed.ledger_ready !== false,
      customer_sales_possible: readiness.customer_sales_possible === true
    });
  }

  if (action === "etickets") {
    const docs = await listOwnFlightDocuments(auth.supabaseAdmin, auth.user.id);
    if (!docs.ok) {
      return send(res, 500, { ok: false, error: docs.error || "Could not load e-tickets." });
    }
    return send(res, 200, {
      ok: true,
      action,
      documents: docs.documents,
      honesty: "E-tickets appear only when the supplier issued them."
    });
  }

  if (action === "invoice_scaffold") {
    const orderId = Number(body.order_id);
    if (!Number.isInteger(orderId) || orderId < 1) {
      return send(res, 400, { ok: false, error: "order_id required" });
    }
    const { data, error } = await auth.supabaseAdmin
      .from("ticket_flight_orders")
      .select("id,user_id,booking_reference,total_amount,total_currency,invoice_tax_review_status")
      .eq("id", orderId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (error || !data) {
      return send(res, 404, { ok: false, error: "Order not found." });
    }
    const scaffold = buildTicketInvoiceScaffold({
      order_id: data.id,
      booking_reference: data.booking_reference,
      total_amount: data.total_amount,
      total_currency: data.total_currency
    });
    return send(res, 200, { ok: true, scaffold });
  }

  if (action === "cancel" || action === "refund" || action === "change") {
    const orderId = Number(body.order_id);
    if (!Number.isInteger(orderId) || orderId < 1) {
      return send(res, 400, { ok: false, error: "order_id required" });
    }
    const { data: order, error } = await auth.supabaseAdmin
      .from("ticket_flight_orders")
      .select("id,user_id,duffel_order_id,live_mode,status")
      .eq("id", orderId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (error || !order) {
      return send(res, 404, { ok: false, error: "Order not found." });
    }

    await auth.supabaseAdmin.from("ticket_flight_change_requests").insert({
      order_id: order.id,
      user_id: auth.user.id,
      request_kind: action,
      status: "recorded",
      note: "Customer request recorded. Supplier execution stays gated."
    });

    if (readiness.customer_sales_possible !== true || order.live_mode !== true) {
      return send(res, 403, {
        ok: false,
        recorded: true,
        error:
          "Change, cancel and refund execution stays unavailable until live ticket sales are enabled. The request was stored for review."
      });
    }

    const token = process.env.DUFFEL_ACCESS_TOKEN;
    if (!token || !order.duffel_order_id) {
      return send(res, 503, { ok: false, error: "Supplier order is not available." });
    }

    if (action === "cancel" || action === "refund") {
      const created = await fetch("https://api.duffel.com/air/order_cancellations", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Duffel-Version": "v2",
          Authorization: `Bearer ${token}`,
          ...buildDuffelDeviceHeaders(req)
        },
        body: JSON.stringify({ data: { order_id: order.duffel_order_id } })
      });
      const payload = await created.json().catch(() => null);
      if (!created.ok) {
        return send(res, 409, {
          ok: false,
          error: "The supplier could not quote this cancellation."
        });
      }
      return send(res, 200, {
        ok: true,
        action,
        cancellation: {
          id: payload && payload.data && payload.data.id,
          refund_amount: payload && payload.data && payload.data.refund_amount,
          refund_currency: payload && payload.data && payload.data.refund_currency,
          confirmed: false
        },
        honesty:
          "A supplier cancellation quote was created. Confirmation and customer refund stay separate steps."
      });
    }

    return send(res, 409, {
      ok: false,
      error: "Order changes follow the supplier change flow and are not auto-executed."
    });
  }

  return send(res, 400, { ok: false, error: "Unknown action." });
}

module.exports = function previewIsolatedTicketOrders(req, res) {
  return require("./havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
};
