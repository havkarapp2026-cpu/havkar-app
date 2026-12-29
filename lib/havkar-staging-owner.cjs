"use strict";

/**
 * Isolated Staging/Preview owner check.
 * Email alone is not enough. The verified Staging Auth user id and the
 * confirmed owner email (from env) must both match. Production hosts do not use this.
 */

const { resolveOwnerPersonalEmail } = require("./havkar-finance-operator-secrets.cjs");

const STAGING_OWNER_USER_ID = "f51484b0-78be-400f-b6b0-b31b82c6d40b";
const STAGING_SUPABASE_HOST = "keglioewbkgdabsizvys.supabase.co";

function isConfirmedStagingOwner(user, req, supabaseUrl) {
  const preview = require("./havkar-preview-supabase.cjs");
  if (!preview.isIsolatedTestHost(preview.requestHost(req))) return false;
  if (!supabaseUrl || preview.isProductionSupabaseUrl(supabaseUrl)) return false;
  let authHost = "";
  try {
    authHost = new URL(String(supabaseUrl)).host.toLowerCase();
  } catch (_err) {
    return false;
  }
  if (authHost !== STAGING_SUPABASE_HOST) return false;
  if (!user || !user.id) return false;
  if (String(user.id).trim().toLowerCase() !== STAGING_OWNER_USER_ID) return false;
  if (!user.email_confirmed_at && !user.confirmed_at) return false;
  const ownerEmail = resolveOwnerPersonalEmail();
  if (!ownerEmail) return false;
  const email = String(user.email || "")
    .trim()
    .toLowerCase();
  return email === ownerEmail;
}

module.exports = {
  STAGING_OWNER_USER_ID,
  isConfirmedStagingOwner
};