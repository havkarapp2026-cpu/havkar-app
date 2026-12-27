import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { formatOnlyCheck } = require("../lib/havkar-finance-vies.cjs");
const page = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
const api = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");

assert.match(page, /id="viesOut"/);
assert.match(page, /id="invoiceActionOut"/);
assert.match(page, /id="archiveActionOut"/);
assert.match(page, /id="searchActionOut"/);
assert.match(page, /vies_waiting/);
assert.match(page, /action_waiting/);
assert.match(page, /showLocalResult\("viesOut", "wait"/);
assert.match(page, /showLocalResult\(boardId, "wait"/);
assert.match(page, /msg === "not_found"/);
assert.match(page, /doc_not_found/);
assert.match(page, /vatCountryFromInput/);
assert.doesNotMatch(page, /country: "DE"/);
assert.doesNotMatch(page, /"VIES: "/);
assert.doesNotMatch(page, /live:\s*1/);
assert.doesNotMatch(page, /live=1/);
assert.match(page, /tax_confirmation === true/);
assert.match(page, /check_mode === "live_vies"/);
assert.match(page, /paintBoardLang\("draft-local", boardId/);
assert.match(page, /paintBoardLang\("status-local", boardId/);
assert.doesNotMatch(page, /fmt === "draft"[\s\S]{0,1800}showSection\("invoices"\)/);
assert.doesNotMatch(page, /fmt === "status"[\s\S]{0,1800}showSection\("invoices"\)/);

assert.match(api, /prefixCountry \|\| requestedCountry/);
assert.match(api, /tax_confirmation: false/);
assert.match(api, /formatOnlyCheck\(vatId, country\)/);
assert.match(api, /enableLive/);

const italian = formatOnlyCheck("IT04086440791", "IT");
assert.equal(italian.check_mode, "format_only");
assert.equal(italian.format_valid, true);
assert.equal(italian.live_valid, null);
assert.equal(italian.vies_live_claimed, false);
assert.equal(italian.label, "FORMAT_ONLY_NOT_VIES");

const forcedDe = formatOnlyCheck("IT04086440791", "DE");
assert.equal(forcedDe.format_valid, false);
assert.equal(forcedDe.detail.error, "vat_country_mismatch");
assert.equal(forcedDe.vies_live_claimed, false);

const prefixed = formatOnlyCheck("IT04086440791", "");
assert.equal(prefixed.format_valid, true);
assert.equal(prefixed.country_code, "IT");
assert.equal(prefixed.live_valid, null);

console.log("HAVKAR_FINANCE_ACTION_VISIBILITY_TEST_OK");
