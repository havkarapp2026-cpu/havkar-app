"use strict";

/**
 * Detect HAVKAR Hotels *test* fixtures so they are never treated as real hosts
 * and never publicly published. Does not invent ownership.
 */

function normalizeEmail(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

function isHotelsTestEmail(email) {
  const value = normalizeEmail(email);
  if (!value) return false;
  return (
    value.endsWith("@havkar.test") ||
    /^owner\.e2e\./i.test(value) ||
    value.indexOf("+e2e@") !== -1
  );
}

function isHotelsTestDisplayName(name) {
  const value = String(name || "").trim();
  if (!value) return false;
  return /\bE2E\b/i.test(value) || /^test[\s_-]/i.test(value);
}

function isHotelsTestFixture(input) {
  const row = input || {};
  return (
    isHotelsTestEmail(row.operator_email || row.email) ||
    isHotelsTestDisplayName(row.display_name || row.title)
  );
}

module.exports = {
  isHotelsTestEmail,
  isHotelsTestDisplayName,
  isHotelsTestFixture
};
