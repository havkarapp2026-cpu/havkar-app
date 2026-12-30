"use strict";

/**
 * Owner-only fiscal identifiers must not live in the public git tree.
 * Runtime sources (in order): finance gates row, then environment variables.
 */

const ENV_OWNER_CODICE_FISCALE = "HAVKAR_OWNER_CODICE_FISCALE";
const ENV_ACCOUNTANT_DISPLAY_NAME = "HAVKAR_ACCOUNTANT_DISPLAY_NAME";
const ENV_OWNER_PERSONAL_EMAIL = "HAVKAR_OWNER_PERSONAL_EMAIL";
const ENV_MARKETPLACE_PROBE_BUYER_EMAIL =
  "HAVKAR_MARKETPLACE_PROBE_BUYER_EMAIL";

/** Fictional placeholder for FAC-SIMILE samples when env/gates are unset. */
const FACSIMILE_SELLER_CF_PLACEHOLDER = "HVKRPL00A00H000X";

function resolveOwnerCodiceFiscale(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const gates = opts.gates || null;
  const operator = opts.operator || null;
  const fromEnv = String(env[ENV_OWNER_CODICE_FISCALE] || "").trim();
  if (fromEnv) return fromEnv;
  const fromGates =
    gates && String(gates.codice_fiscale_published || "").trim();
  if (fromGates) return fromGates;
  const fromOperator =
    operator && String(operator.codiceFiscale || "").trim();
  if (fromOperator) return fromOperator;
  return "";
}

function resolveOwnerCodiceFiscaleForFacsimile(options) {
  const resolved = resolveOwnerCodiceFiscale(options);
  if (resolved) return resolved;
  return FACSIMILE_SELLER_CF_PLACEHOLDER;
}

function resolveAccountantDisplayName(options) {
  const env = (options && options.env) || process.env;
  return String(env[ENV_ACCOUNTANT_DISPLAY_NAME] || "Accountant").trim();
}

function resolveOwnerPersonalEmail(options) {
  const env = (options && options.env) || process.env;
  return String(env[ENV_OWNER_PERSONAL_EMAIL] || "")
    .trim()
    .toLowerCase();
}

function resolveMarketplaceProbeBuyerEmail(options) {
  const env = (options && options.env) || process.env;
  return String(env[ENV_MARKETPLACE_PROBE_BUYER_EMAIL] || "")
    .trim()
    .toLowerCase();
}

module.exports = {
  ENV_OWNER_CODICE_FISCALE,
  ENV_ACCOUNTANT_DISPLAY_NAME,
  ENV_OWNER_PERSONAL_EMAIL,
  ENV_MARKETPLACE_PROBE_BUYER_EMAIL,
  FACSIMILE_SELLER_CF_PLACEHOLDER,
  resolveOwnerCodiceFiscale,
  resolveOwnerCodiceFiscaleForFacsimile,
  resolveAccountantDisplayName,
  resolveOwnerPersonalEmail,
  resolveMarketplaceProbeBuyerEmail
};