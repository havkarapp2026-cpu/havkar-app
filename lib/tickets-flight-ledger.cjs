"use strict";

/**
 * Flight order ledger helpers. Writes go through service_role only.
 * Never stores raw IP or User-Agent.
 */

function safeDocs(order) {
  const docs = Array.isArray(order && order.documents) ? order.documents : [];
  return docs.map((doc) => ({
    type: doc && doc.type ? String(doc.type) : null,
    unique_identifier: doc && doc.unique_identifier ? String(doc.unique_identifier) : null
  }));
}

async function upsertFlightOrder(admin, row) {
  if (!admin || !row || !row.user_id) {
    return { ok: false, skipped: true };
  }
  try {
    const payload = {
      user_id: row.user_id,
      duffel_order_id: row.duffel_order_id || null,
      offer_id: row.offer_id || null,
      booking_reference: row.booking_reference || null,
      live_mode: row.live_mode === true,
      status: row.status || "pending",
      payment_status: row.payment_status || "unpaid",
      total_amount: row.total_amount || null,
      total_currency: row.total_currency || null,
      display_currency: row.display_currency || null,
      payable_currency: row.payable_currency || null,
      settlement_currency: row.settlement_currency || "EUR",
      duffel_request_id: row.duffel_request_id || null,
      idempotency_key: row.idempotency_key || null,
      awaiting_payment: row.awaiting_payment === true,
      invoice_tax_review_status: "unreviewed",
      updated_at: new Date().toISOString()
    };
    const { data, error } = await admin
      .from("ticket_flight_orders")
      .upsert(payload, { onConflict: "user_id,idempotency_key" })
      .select("id,status,booking_reference,duffel_order_id")
      .maybeSingle();
    if (error) {
      const msg = String(error.message || error);
      if (/relation|does not exist|42P01/i.test(msg)) {
        return { ok: true, skipped: true };
      }
      return { ok: false, error: msg };
    }
    return { ok: true, order: data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

async function storeFlightDocuments(admin, orderRowId, userId, order) {
  if (!admin || !orderRowId || !userId) {
    return { ok: false, skipped: true };
  }
  const docs = safeDocs(order);
  if (!docs.length) {
    return { ok: true, stored: 0 };
  }
  try {
    const rows = docs.map((doc) => ({
      order_id: orderRowId,
      user_id: userId,
      document_type: doc.type,
      unique_identifier: doc.unique_identifier
    }));
    const { error } = await admin.from("ticket_flight_documents").insert(rows);
    if (error) {
      const msg = String(error.message || error);
      if (/relation|does not exist|42P01/i.test(msg)) {
        return { ok: true, skipped: true };
      }
      return { ok: false, error: msg };
    }
    return { ok: true, stored: rows.length };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

async function listOwnFlightOrders(admin, userId) {
  if (!admin || !userId) {
    return { ok: false, error: "missing_user" };
  }
  const { data, error } = await admin
    .from("ticket_flight_orders")
    .select(
      "id,created_at,duffel_order_id,offer_id,booking_reference,live_mode,status,payment_status,total_amount,total_currency,display_currency,awaiting_payment,invoice_tax_review_status"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    const msg = String(error.message || error);
    if (/relation|does not exist|42P01/i.test(msg)) {
      return { ok: true, orders: [], ledger_ready: false };
    }
    return { ok: false, error: msg };
  }
  return { ok: true, orders: data || [], ledger_ready: true };
}

async function listOwnFlightDocuments(admin, userId) {
  if (!admin || !userId) {
    return { ok: false, error: "missing_user" };
  }
  const { data, error } = await admin
    .from("ticket_flight_documents")
    .select("id,order_id,document_type,unique_identifier,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    const msg = String(error.message || error);
    if (/relation|does not exist|42P01/i.test(msg)) {
      return { ok: true, documents: [], ledger_ready: false };
    }
    return { ok: false, error: msg };
  }
  return { ok: true, documents: data || [], ledger_ready: true };
}

async function recordReconciliationHook(admin, row) {
  if (!admin || !row) {
    return { ok: false, skipped: true };
  }
  try {
    const { error } = await admin.from("ticket_flight_reconciliation").insert({
      order_id: row.order_id || null,
      user_id: row.user_id || null,
      source: row.source || "system",
      event_type: row.event_type || "unknown",
      amount: row.amount || null,
      currency: row.currency || null,
      status: row.status || "recorded",
      external_id: row.external_id || null,
      note: row.note || null
    });
    if (error) {
      const msg = String(error.message || error);
      if (/relation|does not exist|42P01/i.test(msg)) {
        return { ok: true, skipped: true };
      }
      return { ok: false, error: msg };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

module.exports = {
  safeDocs,
  upsertFlightOrder,
  storeFlightDocuments,
  listOwnFlightOrders,
  listOwnFlightDocuments,
  recordReconciliationHook
};
