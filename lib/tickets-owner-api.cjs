"use strict";

const {
  requireHavkarUser,
  isPrimaryHavkarOwner,
  getSupabaseAdmin
} = require("./tickets-flight-auth.cjs");
const { handleDuffelFraudOwnerAction } = require("./duffel-fraud-owner-api.cjs");
const { buildTicketsSalesReadiness } = require("./tickets-sales-readiness.cjs");

function send(res, status, body) {
  return res.status(status).json(body);
}

async function authenticateUser(req) {
  return requireHavkarUser(req);
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Method not allowed." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = String(body.action || "").trim();

  if (
    action === "duffel_fraud_owner_list" ||
    action === "duffel_fraud_badge" ||
    action === "duffel_fraud_manual_intake" ||
    action === "duffel_fraud_owner_review"
  ) {
    const handled = await handleDuffelFraudOwnerAction({
      action,
      req,
      res,
      body,
      authenticateUser,
      isPrimaryHavkarOwner: (userId) => isPrimaryHavkarOwner(userId),
      getSupabaseAdmin: () => getSupabaseAdmin()
    });
    if (handled === false) {
      return send(res, 400, { ok: false, error: "Unknown fraud action." });
    }
    return;
  }

  const auth = await requireHavkarUser(req);
  if (!auth.user) {
    return send(res, auth.status, { ok: false, error: auth.error });
  }
  if (!(await isPrimaryHavkarOwner(auth.user.id))) {
    return send(res, 403, { ok: false, error: "Owner only." });
  }

  if (action === "tickets_owner_status") {
    const readiness = buildTicketsSalesReadiness(process.env);
    return send(res, 200, {
      ok: true,
      readiness,
      webhook_secret_configured: Boolean(String(process.env.DUFFEL_WEBHOOK_SECRET || "").trim()),
      fraud_alert_email_suggestion: "info@havkar.online",
      fraud_alert_contact_registered_internally: true,
      fraud_alert_email_sent: false,
      invoice_tax_review: "unreviewed"
    });
  }

  return send(res, 400, { ok: false, error: "Unknown action." });
}

module.exports = function previewIsolatedTicketOwner(req, res) {
  return require("./havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
};
