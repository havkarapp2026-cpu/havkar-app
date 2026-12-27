import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");
const financePath = require.resolve("../lib/havkar-finance-api.cjs");
const OWNER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";

function mockRes() {
  return {
    statusCode: 0,
    body: "",
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = JSON.stringify(payload);
      return this;
    },
    end(payload) {
      this.body = payload || "";
    }
  };
}

test("receipt test helper accepts only Staging document 9", () => {
  const finance = require("../lib/havkar-finance-api.cjs");
  assert.equal(finance.stagingReceiptTestAllowsDocument(9, "STAGING-RECEIPT-TEST-20261227"), true);
  assert.equal(finance.stagingReceiptTestAllowsDocument(6, "HAS164-TEST-DOC-001"), false);
  assert.equal(finance.stagingReceiptTestAllowsDocument(9, "HAS164-TEST-DOC-001"), false);
  assert.equal(finance.stagingReceiptTestAllowsDocument(8, "STAGING-RECEIPT-TEST-20261227"), false);
});

test("receipt test page accepts only document 9 and does not call the general receipt action", () => {
  const html = readFileSync(new URL("../owner-staging-receipt-test.html", import.meta.url), "utf8");
  assert.match(html, /documentId !== 9/);
  assert.match(html, /staging_receipt_test_register/);
  assert.doesNotMatch(html, /sdi_register_receipt/);
  assert.match(html, /ثبت رسید روی Staging/);
});

test("staging receipt test register rejects document 6 before any write", async () => {
  const writes = [];
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient() {
        return {
          auth: {
            async getUser() {
              return { data: { user: { id: OWNER_ID, email: "owner@example.com" } }, error: null };
            }
          },
          from(table) {
            const chain = {
              select() { return chain; },
              eq() { return chain; },
              update(payload) {
                writes.push({ table, op: "update", payload });
                return chain;
              },
              insert(payload) {
                writes.push({ table, op: "insert", payload });
                return chain;
              },
              maybeSingle() {
                return Promise.resolve({
                  data: { id: 6, document_number: "HAS164-TEST-DOC-001", metadata: {} },
                  error: null
                });
              }
            };
            return chain;
          }
        };
      }
    }
  };
  delete require.cache[financePath];
  delete require.cache[require.resolve("../lib/havkar-preview-supabase.cjs")];

  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";

  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "POST",
      query: { action: "staging_receipt_test_register" },
      headers: {
        host: "staging.havkar.online",
        authorization: "Bearer owner-session"
      },
      body: { id: 6, receipt_code: "RC" }
    },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(String(res.body), /staging_receipt_test_document_required/);
  assert.equal(writes.length, 0);

  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});
