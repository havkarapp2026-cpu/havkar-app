"use strict";

/**
 * Owner-only Delivery taxi/airport docs + company + fleet review API (HAS-52).
 * Booking/money never armed here. Uses service-role for status updates + audit.
 */

const { deliveryTaxiCompletion } = require("./havkar-delivery-taxi.cjs");
const { vicantAdapterStatus } = require("./vicant-adapter.cjs");
const {
  recordDeliveryNotification,
  notificationHonesty
} = require("./havkar-delivery-notify.cjs");

const DOC_STATUSES = new Set(["pending", "approved", "rejected", "superseded"]);
const APP_STATUSES = new Set(["pending", "approved", "rejected", "suspended"]);
const FLEET_APPROVE = "active";
const FLEET_REJECT = "suspended";
const FLEET_REVIEW_STATUSES = new Set([FLEET_APPROVE, FLEET_REJECT, "retired", "pending"]);

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

async function requireOwner(ctx) {
  const { req, authenticateUser, isPrimaryHavkarOwner } = ctx;
  const auth = await authenticateUser(req);
  if (!auth.user) {
    return { error: { status: 401, body: { ok: false, error: auth.error || "Authentication required" } } };
  }
  if (!(await isPrimaryHavkarOwner(auth.user.id))) {
    return {
      error: {
        status: 403,
        body: {
          ok: false,
          code: "OWNER_ONLY",
          error: "Only the primary HAVKAR Owner can perform this Delivery review action."
        }
      }
    };
  }
  return { user: auth.user };
}

async function writeAudit(admin, row) {
  try {
    await admin.from("delivery_owner_review_audit").insert(row);
  } catch (_e) {
    /* audit best-effort — never block review if table missing mid-migrate */
  }
}

async function companyApprovedDocsGate(admin, companyUserId) {
  const company = await admin
    .from("delivery_company_applications")
    .select(
      "id,user_id,status,taxi_operator_license_ref,airport_permit_ref,transport_license_ref,service_categories"
    )
    .eq("user_id", companyUserId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (company.error) {
    return { ok: false, error: company.error.message };
  }
  if (!company.data || company.data.status !== "approved") {
    return {
      ok: false,
      code: "COMPANY_NOT_APPROVED",
      error: "Company application must be Owner-approved before fleet vehicles can be activated."
    };
  }

  const docs = await admin
    .from("delivery_driver_documents")
    .select("id,doc_kind,status,application_kind")
    .eq("user_id", companyUserId)
    .eq("status", "approved")
    .limit(50);

  if (docs.error) {
    return { ok: false, error: docs.error.message };
  }

  const approved = docs.data || [];
  const hasTransportDoc = approved.some((d) =>
    ["transport_license", "company_registration", "taxi_license", "airport_permit", "insurance"].includes(
      d.doc_kind
    )
  );
  const hasLicenseRef = Boolean(
    (company.data.taxi_operator_license_ref &&
      String(company.data.taxi_operator_license_ref).trim()) ||
      (company.data.airport_permit_ref && String(company.data.airport_permit_ref).trim()) ||
      (company.data.transport_license_ref && String(company.data.transport_license_ref).trim())
  );

  if (!hasTransportDoc && !hasLicenseRef) {
    return {
      ok: false,
      code: "DOCS_REQUIRED",
      error:
        "Approve requires Owner-reviewed documents (or verified license refs on the company application)."
    };
  }

  return {
    ok: true,
    company: company.data,
    approved_docs: approved.length,
    has_transport_doc: hasTransportDoc,
    has_license_ref: hasLicenseRef
  };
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
    const gate = await requireOwner(ctx);
    if (gate.error) return send(res, gate.error.status, gate.error.body);
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }

    const [docs, drivers, companies, fleet, audit] = await Promise.all([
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
          "id,created_at,company_user_id,plate,make,model,model_year,vehicle_class,seats,luggage_capacity,status,reviewed_at,reviewer_note"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("delivery_owner_review_audit")
        .select(
          "id,created_at,actor_user_id,target_kind,target_id,target_user_id,from_status,to_status,note"
        )
        .order("created_at", { ascending: false })
        .limit(40)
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
      audit: audit.error ? [] : audit.data || [],
      counts: {
        docs_pending: (docs.data || []).filter((d) => d.status === "pending").length,
        drivers_pending: (drivers.data || []).filter((d) => d.status === "pending").length,
        companies_pending: (companies.data || []).filter((c) => c.status === "pending")
          .length,
        fleet_pending: (fleet.data || []).filter((f) => f.status === "pending").length
      }
    });
  }

  if (action === "delivery_taxi_owner_doc_url") {
    const gate = await requireOwner(ctx);
    if (gate.error) return send(res, gate.error.status, gate.error.body);
    const body = (req && req.body) || {};
    const docId = Number(body.doc_id || body.id);
    if (!Number.isFinite(docId) || docId <= 0) {
      return send(res, 400, { ok: false, error: "doc_id_required" });
    }
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }
    const doc = await admin
      .from("delivery_driver_documents")
      .select("id,user_id,storage_path,mime_type,doc_kind,status")
      .eq("id", docId)
      .maybeSingle();
    if (doc.error || !doc.data) {
      return send(res, 404, {
        ok: false,
        error: (doc.error && doc.error.message) || "document_not_found"
      });
    }
    const signed = await admin.storage
      .from("delivery-docs")
      .createSignedUrl(doc.data.storage_path, 120);
    if (signed.error || !signed.data || !signed.data.signedUrl) {
      return send(res, 500, {
        ok: false,
        error: (signed.error && signed.error.message) || "signed_url_failed"
      });
    }
    await writeAudit(admin, {
      actor_user_id: gate.user.id,
      target_kind: "document",
      target_id: doc.data.id,
      target_user_id: doc.data.user_id,
      from_status: doc.data.status,
      to_status: doc.data.status,
      note: "owner_secure_view",
      meta_json: { action: "signed_url", ttl_seconds: 120, doc_kind: doc.data.doc_kind }
    });
    return send(res, 200, {
      ok: true,
      action: "delivery_taxi_owner_doc_url",
      doc_id: doc.data.id,
      mime_type: doc.data.mime_type,
      expires_in_seconds: 120,
      signed_url: signed.data.signedUrl,
      public: false
    });
  }

  if (action === "delivery_taxi_owner_review_doc") {
    const gate = await requireOwner(ctx);
    if (gate.error) return send(res, gate.error.status, gate.error.body);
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
    const existing = await admin
      .from("delivery_driver_documents")
      .select("id,user_id,status,doc_kind")
      .eq("id", docId)
      .maybeSingle();
    if (existing.error || !existing.data) {
      return send(res, 404, {
        ok: false,
        error: (existing.error && existing.error.message) || "document_not_found"
      });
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

    await writeAudit(admin, {
      actor_user_id: gate.user.id,
      target_kind: "document",
      target_id: updated.data.id,
      target_user_id: updated.data.user_id,
      from_status: existing.data.status,
      to_status: nextStatus,
      note,
      meta_json: { doc_kind: updated.data.doc_kind }
    });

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
    const gate = await requireOwner(ctx);
    if (gate.error) return send(res, gate.error.status, gate.error.body);
    const body = (req && req.body) || {};
    const kind = String(body.kind || "driver").trim(); // driver | company
    const appId = Number(body.application_id || body.id);
    const nextStatus = String(body.status || "").trim();
    const note = String(body.reviewer_note || "").trim() || null;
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
    const existing = await admin
      .from(table)
      .select("id,user_id,status")
      .eq("id", appId)
      .maybeSingle();
    if (existing.error || !existing.data) {
      return send(res, 404, {
        ok: false,
        error: (existing.error && existing.error.message) || "application_not_found"
      });
    }

    const patch = {
      status: nextStatus,
      reviewed_at: nextStatus === "pending" ? null : new Date().toISOString(),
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

    await writeAudit(admin, {
      actor_user_id: gate.user.id,
      target_kind: kind === "company" ? "company_application" : "driver_application",
      target_id: appId,
      target_user_id: updated.data.user_id || null,
      from_status: existing.data.status,
      to_status: nextStatus,
      note,
      meta_json: { kind }
    });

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

  if (action === "delivery_taxi_owner_review_fleet") {
    const gate = await requireOwner(ctx);
    if (gate.error) return send(res, gate.error.status, gate.error.body);
    const body = (req && req.body) || {};
    const fleetId = Number(body.fleet_id || body.id);
    const decision = String(body.decision || body.status || "").trim().toLowerCase();
    const note = String(body.reviewer_note || "").trim() || null;
    let nextStatus = decision;
    if (decision === "approve" || decision === "approved") nextStatus = FLEET_APPROVE;
    if (decision === "reject" || decision === "rejected") nextStatus = FLEET_REJECT;
    if (!Number.isFinite(fleetId) || fleetId <= 0) {
      return send(res, 400, { ok: false, error: "fleet_id_required" });
    }
    if (!FLEET_REVIEW_STATUSES.has(nextStatus) || nextStatus === "pending") {
      return send(res, 400, {
        ok: false,
        error: "status must be approve/active or reject/suspended (or retired)"
      });
    }
    const admin = getSupabaseAdmin();
    if (!admin) {
      return send(res, 503, { ok: false, error: "admin_unavailable" });
    }

    const existing = await admin
      .from("delivery_fleet_vehicles")
      .select(
        "id,company_user_id,plate,vehicle_class,status,make,model"
      )
      .eq("id", fleetId)
      .maybeSingle();
    if (existing.error || !existing.data) {
      return send(res, 404, {
        ok: false,
        error: (existing.error && existing.error.message) || "fleet_not_found"
      });
    }

    if (nextStatus === FLEET_APPROVE) {
      const docsGate = await companyApprovedDocsGate(
        admin,
        existing.data.company_user_id
      );
      if (!docsGate.ok) {
        return send(res, 400, {
          ok: false,
          code: docsGate.code || "DOCS_REQUIRED",
          error: docsGate.error,
          booking_armed: false,
          money_armed: false
        });
      }
    }

    const updated = await admin
      .from("delivery_fleet_vehicles")
      .update({
        status: nextStatus,
        reviewed_at: new Date().toISOString(),
        reviewer_note: note,
        reviewer_user_id: gate.user.id,
        updated_at: new Date().toISOString()
      })
      .eq("id", fleetId)
      .select(
        "id,company_user_id,plate,vehicle_class,status,reviewed_at,reviewer_note,make,model"
      )
      .maybeSingle();
    if (updated.error || !updated.data) {
      return send(res, 500, {
        ok: false,
        error: (updated.error && updated.error.message) || "fleet_update_failed"
      });
    }

    await writeAudit(admin, {
      actor_user_id: gate.user.id,
      target_kind: "fleet_vehicle",
      target_id: fleetId,
      target_user_id: updated.data.company_user_id,
      from_status: existing.data.status,
      to_status: nextStatus,
      note,
      meta_json: {
        plate: updated.data.plate,
        vehicle_class: updated.data.vehicle_class,
        decision
      }
    });

    await recordDeliveryNotification(admin, {
      user_id: updated.data.company_user_id,
      event_type: "fleet_update",
      channel: "in_app",
      status: nextStatus,
      extra: String(fleetId),
      payload_json: {
        fleet_id: fleetId,
        plate: updated.data.plate,
        status: nextStatus
      }
    });

    return send(res, 200, {
      ok: true,
      action: "delivery_taxi_owner_review_fleet",
      charged: false,
      booking_armed: false,
      money_armed: false,
      vehicle: updated.data,
      note:
        nextStatus === FLEET_APPROVE
          ? "Fleet vehicle activated after Owner docs check. Taxi/airport booking + money stay OFF."
          : "Fleet vehicle not active for passenger use."
    });
  }

  return false;
}

module.exports = {
  handleDeliveryTaxiAction,
  companyApprovedDocsGate,
  FLEET_APPROVE,
  FLEET_REJECT
};
