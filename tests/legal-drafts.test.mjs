import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

for (const name of ["privacy.html", "terms.html"]) {
  const html = read(name);
  assert.match(html, /Draft for the HAVKAR owner and legal counsel/);
  assert.match(html, /not a certification|not a final contract/);
  assert.match(html, /privacy-request\.html/);
  assert.match(html, /dir="rtl"/);
  assert.equal(html.includes("icon.png"), false, name);
}

assert.match(read("signup.html"), /href="privacy\.html"/);
assert.match(read("signup.html"), /href="terms\.html"/);
assert.match(read("login.html"), /href="privacy\.html"/);
assert.match(read("login.html"), /href="terms\.html"/);
assert.match(read("support.html"), /href="privacy\.html"/);
assert.match(read("support.html"), /href="terms\.html"/);
assert.match(read("about.html"), /href="privacy\.html"/);
assert.match(read("privacy-request.html"), /does not delete the account/);
assert.match(read("privacy.html"), /Processors observed in the current system/);
assert.match(read("privacy.html"), /eu-west-1/);
assert.match(read("privacy.html"), /generativelanguage\.googleapis\.com/);
assert.match(read("privacy.html"), /Items still blank for counsel/);
assert.match(read("privacy.html"), /persistSession/);
assert.match(read("privacy.html"), /Stripe/);
assert.match(read("privacy.html"), /marketplace-fees/);
// Operator Partita/REA may appear once Owner-provided; never invent secrets or claim SCCs/adequacy.
assert.doesNotMatch(
  read("privacy.html"),
  /sk_live_|service_role|standard contractual clauses are in place|adequacy decision is confirmed/
);
assert.doesNotMatch(read("terms.html"), /sk_live_|service_role/);

const terms = read("terms.html");
assert.match(terms, /id="marketplace-fees"/);
assert.match(terms, /id="marketplace-refunds"/);
assert.match(terms, /Buyer fee: <strong>2%<\/strong>/);
assert.match(terms, /Seller fee: <strong>3%<\/strong>/);
assert.match(terms, /Still blank for counsel/);
assert.match(terms, /direct_split/);
assert.match(terms, /MiCA/);
assert.match(terms, /id="marketplace-tax"/);
assert.match(terms, /Directive 2011\/83\/EU|Consumer Code/);
assert.match(terms, /IVA/);
assert.match(terms, /id="events-ticketing"/);
assert.match(terms, /5% organizer commission/);
assert.match(terms, /0% separate buyer fee/);
assert.match(terms, /event_refund_requests/);
assert.match(terms, /Still blank for counsel/);
assert.match(terms, /Merchant-of-record/);
assert.match(terms, /Limited Live/);
assert.match(terms, /Directive 2011\/83\/EU/);
assert.match(terms, /Regulation \(EU\) 2022\/2065/);
assert.match(terms, /04086440791/);
assert.match(terms, /ticket GMV|Ticket GMV/i);
const eventsSec = terms.slice(terms.indexOf('id="events-ticketing"'));
assert.doesNotMatch(eventsSec, /settlement not armed/i);
assert.doesNotMatch(eventsSec, /امروز شارژ زنده نمی‌شود/);
assert.doesNotMatch(eventsSec, /when later armed/i);

console.log("LEGAL_DRAFTS_TEST_OK");
