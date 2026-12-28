import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pageGate = require("../lib/havkar-page-gate.cjs");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const gateSource = fs.readFileSync(path.join(root, "lib/havkar-page-gate.cjs"), "utf8");
const ownerFinance = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
const profile = fs.readFileSync(path.join(root, "profile.html"), "utf8");
const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");

const includeFiles = String(
  (((vercel.functions || {})["api/create-event-checkout.js"] || {}).includeFiles) || ""
);

for (const page of pageGate.gatedPages()) {
  assert.equal(fs.existsSync(path.join(root, page)), true, page + " must exist");
  assert.equal(
    includeFiles,
    "{*.html,havkar-owner-finance-*.js}",
    "gated pages and scripts must be included in the function bundle"
  );
  assert.equal(
    gateSource.includes('path.join(process.cwd(), "' + page + '")'),
    true,
    page + " must use a literal traced path"
  );
  const html = pageGate.readPageHtml(page);
  assert.equal(typeof html, "string");
  assert.equal(html.length > 0, true);
}

assert.equal(pageGate.readPageHtml("index.html"), null);
assert.equal(pageGate.readPageHtml("not-a-gated-page.html"), null);
assert.equal(pageGate.readPageHtml("owner-finance.html.bak"), null);

const served = pageGate.readPageHtml("owner-finance.html");
assert.match(served, /id="pecAuthNoopBtn"/);
assert.match(served, /id="financeBackBar"/);
assert.match(served, /id="fromDate"/);
assert.match(served, /از تاریخ/);
assert.match(served, /بررسی ورود بدون ارسال صندوق پست گواهی‌شده/);
assert.match(served, /تا تاریخ/);
assert.match(served, /id="receiptLang"/);
assert.match(served, /فارسی/);
assert.match(served, /\/api\/havkar-pec-worker\?action=auth_noop/);
assert.match(served, /Authorization: "Bearer " \+ accessToken/);
assert.match(ownerFinance, /data-section="invoices"/);

assert.match(profile, /id="profileOwnerFinance"/);
assert.match(profile, /onclick="goTo\('owner-finance.html'\)"/);
assert.match(admin, /href="\/owner-finance.html"/);

const denied = await pageGate.authorizePage({ headers: {} }, "owner-finance.html");
assert.equal(denied.ok, false);
assert.equal(denied.status, 401);

console.log("OWNER_FINANCE_GATED_HTML_TEST_OK");
