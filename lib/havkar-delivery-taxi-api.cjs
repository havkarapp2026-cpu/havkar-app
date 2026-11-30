"use strict";

/**
 * Owner-only Delivery taxi/airport docs + company review API (HAS-51).
 * Booking/money never armed here. Uses service-role for status updates.
 */

const { deliveryTaxiCompletion } = require("./havkar-delivery-taxi.cjs");
const { vicantAdapterStatus } = require("./vicant-adapter.cjs");
const {
  recordDeliveryNotification,
  notificationHonesty
} = require("./havkar-delivery-notify.cjs");

const DOC_STATUSES = new Set(["pending", "approved", "rejected", "superseded"]);
const APP_STATUSES = new Set(["pending", "approved", "rejected", "suspended"]);

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

async function handleDeliveryTaxiAction(ctx) {
  const {
    req,
    res,
    action,
    authenticateUser,
    isPrimaryHavkarOwner,
    getSupabaseAdmin
  } = ctx;

  if (action === "delivery_taxi_completion") {
    return send(res, 200, deliveryTaxiCompletion(process.env));
  }

  if (action === "delivery_vicant_status") {
    return send(res, 200, vicantAdapterStatus(process.env));
  }

  if (action === "delivery_notification_honesty") {
    return send(res, 200, {
      ok: true,
      action: "delivery_notification_honesty",
      ...notificationHonesty()
    });
  }

  if (action === "delivery_taxi_notify") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, { ok: false, error: auth.error || "Authentication required" });
    }
    const body = (req && req.body) || {};
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }
    const result = await recordDeliveryNotification(admin, {
      user_id: auth.user.id,
      delivery_id: body.delivery_id,
      event_type: body.event_type,
      channel: body.channel || "in_app",
      status: body.status,
      extra: body.extra,
      dedupe_key: body.dedupe_key,
      payload_json: body.payload_json,
      messenger_thread_id: body.messenger_thread_id
    });
    const code = result.ok ? 200 : 400;
    return send(res, code, result);
  }

  if (action === "delivery_taxi_owner_list") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, { ok: false, error: auth.error || "Authentication required" });
    }
    if (!(await isPrimaryHavkarOwner(auth.user.id))) {
      return send(res, 403, {
        ok: false,
        code: "OWNER_ONLY",
        error: "Only the primary HAVKAR Owner can review taxi/airport documents."
      });
    }
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }

    const [docs, drivers, companies, fleet] = await Promise.all([
      admin
        .from("delivery_driver_documents")
        .select(
          "id,created_at,user_id,application_kind,doc_kind,storage_path,mime_type,label,status,reviewed_at,reviewer_note"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("driver_applications")
        .select(
          "id,created_at,user_id,full_name,phone,city,vehicle_type,service_category,taxi_license_ref,passenger_permit_ref,status,reviewed_at"
        )
        .in("service_category", ["taxi", "airport_transfer", "mixed"])
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("delivery_company_applications")
        .select(
          "id,created_at,user_id,company_name,status,transport_license_ref,taxi_operator_license_ref,airport_permit_ref,fleet_size,service_categories,countries"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("delivery_fleet_vehicles")
        .select(
          "id,created_at,company_user_id,plate,make,model,model_year,vehicle_class,seats,luggage_capacity,status"
        )
        .order("created_at", { ascending: false })
        .limit(100)
    ]);

    const err =
      (docs.error && docs.error.message) ||
      (drivers.error && drivers.error.message) ||
      (companies.error && companies.error.message) ||
      (fleet.error && fleet.error.message);
    if (err) {
      return send(res, 500, { ok: false, error: err });
    }

    return send(res, 200, {
      ok: true,
      action: "delivery_taxi_owner_list",
      booking_armed: false,
      money_armed: false,
      documents: docs.data || [],
      driver_applications: drivers.data || [],
      company_applications: companies.data || [],
      fleet_vehicles: fleet.data || [],
      counts: {
        docs_pending: (docs.data || []).filter((d) => d.status === "pending").length,
        drivers_pending: (drivers.data || []).filter((d) => d.status === "pending").length,
        companies_pending: (companies.data || []).filter((c) => c.status === "pending")
          .length,
        fleet_pending: (fleet.data || []).filter((f) => f.status === "pending").length
      }
    });
  }

  if (action === "delivery_taxi_owner_review_doc") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, { ok: false, error: auth.error || "Authentication required" });
    }
    if (!(await isPrimaryHavkarOwner(auth.user.id))) {
      return send(res, 403, {
        ok: false,
        code: "OWNER_ONLY",
        error: "Only the primary HAVKAR Owner can approve taxi/airport documents."
      });
    }
    const body = (req && req.body) || {};
    const docId = Number(body.doc_id || body.id);
    const nextStatus = String(body.status || "").trim();
    const note = String(body.reviewer_note || "").trim() || null;
    if (!Number.isFinite(docId) || docId <= 0) {
      return send(res, 400, { ok: false, error: "doc_id_required" });
    }
    if (!DOC_STATUSES.has(nextStatus) || nextStatus === "pending") {
      return send(res, 400, {
        ok: false,
        error: "status must be approved, rejected, or superseded"
      });
    }
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }
    const updated = await admin
      .from("delivery_driver_documents")
      .update({
        status: nextStatus,
        reviewed_at: new Date().toISOString(),
        reviewer_note: note,
        updated_at: new Date().toISOString()
      })
      .eq("id", docId)
      .select(
        "id,user_id,doc_kind,status,reviewed_at,reviewer_note,application_kind,storage_path"
      )
      .maybeSingle();
    if (updated.error || !updated.data) {
      return send(res, 404, {
        ok: false,
        error: (updated.error && updated.error.message) || "document_not_found"
      });
    }

    await recordDeliveryNotification(admin, {
      user_id: updated.data.user_id,
      event_type: "docs_review",
      channel: "in_app",
      status: nextStatus,
      extra: String(docId),
      payload_json: {
        doc_id: updated.data.id,
        doc_kind: updated.data.doc_kind,
        status: nextStatus
      }
    });

    return send(res, 200, {
      ok: true,
      charged: false,
      booking_armed: false,
      document: updated.data
    });
  }

  if (action === "delivery_taxi_owner_review_application") {
    const auth = await authenticateUser(req);
    if (!auth.user) {
      return send(res, 401, { ok: false, error: auth.error || "Authentication required" });
    }
    if (!(await isPrimaryHavkarOwner(auth.user.id))) {
      return send(res, 403, {
        ok: false,
        code: "OWNER_ONLY",
        error: "Only the primary HAVKAR Owner can approve taxi/airport applications."
      });
    }
    const body = (req && req.body) || {};
    const kind = String(body.kind || "driver").trim(); // driver | company
    const appId = Number(body.application_id || body.id);
    const nextStatus = String(body.status || "").trim();
    if (!Number.isFinite(appId) || appId <= 0) {
      return send(res, 400, { ok: false, error: "application_id_required" });
    }
    if (!APP_STATUSES.has(nextStatus)) {
      return send(res, 400, {
        ok: false,
        error: "status must be pending, approved, rejected, or suspended"
      });
    }
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }

    const table =
      kind === "company" ? "delivery_company_applications" : "driver_applications";
    const patch = {
      status: nextStatus,
      reviewed_at:
        nextStatus === "pending" ? null : new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const updated = await admin
      .from(table)
      .update(patch)
      .eq("id", appId)
      .select("*")
      .maybeSingle();
    if (updated.error || !updated.data) {
      return send(res, 404, {
        ok: false,
        error: (updated.error && updated.error.message) || "application_not_found"
      });
    }

    if (updated.data.user_id) {
      await recordDeliveryNotification(admin, {
        user_id: updated.data.user_id,
        event_type: "docs_review",
        channel: "in_app",
        status: nextStatus,
        extra: kind + ":" + appId,
        payload_json: {
          kind,
          application_id: appId,
          status: nextStatus
        }
      });
    }

    return send(res, 200, {
      ok: true,
      charged: false,
      booking_armed: false,
      money_armed: false,
      kind,
      application: {
        id: updated.data.id,
        user_id: updated.data.user_id,
        status: updated.data.status,
        reviewed_at: updated.data.reviewed_at
      },
      note:
        nextStatus === "approved"
          ? "Application approved for registration. Taxi/airport booking + money stay OFF until licenses fully proven and Owner arms them separately."
          : "Application status updated. Unapproved applicants remain blocked from passenger missions."
    });
  }

  return false;
}

module.exports = {
  handleDeliveryTaxiAction
};
