/**
 * Isolated Staging receipt registration must use the Staging service role.
 * The publishable key is the anon role and cannot read finance documents.
 * These tests use an in-memory store. They do not touch live document 9.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");
const financePath = require.resolve("../lib/havkar-finance-api.cjs");
const previewPath = require.resolve("../lib/havkar-preview-supabase.cjs");
const stagingOwner = require("../lib/havkar-staging-owner.cjs");
const STAGING_URL = "https://keglioewbkgdabsizvys.supabase.co";
const SERVICE_ROLE = "staging-service-role-for-preview";
const PUBLISHABLE = "staging-publishable-for-preview";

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

function ownerUser() {
  return {
    id: stagingOwner.STAGING_OWNER_USER_ID,
    email: stagingOwner.PRIMARY_OWNER_EMAIL,
    email_confirmed_at: "2026-01-01T00:00:00Z"
  };
}

function createStore() {
  return {
    documents: {
      9: {
        id: 9,
        document_number: "STAGING-RECEIPT-TEST-20261227",
        status: "draft",
        sdi_status: "not_applicable",
        sdi_submitted: false,
        sdi_ready: false,
        metadata: {}
      },
      6: {
        id: 6,
        document_number: "HAS164-TEST-DOC-001",
        status: "issued",
        sdi_status: "not_applicable",
        sdi_submitted: false,
        sdi_ready: false,
        metadata: {}
      }
    },
    receiptEvents: [],
    submissions: [],
    audits: [],
    writes: [],
    nextSubmissionId: 1,
    failEventInsert: false,
    failDocumentUpdate: false,
    failSubmissionInsert: false,
    failAuditInsert: false,
    failPayloadHash: false
  };
}

function mockFinanceClient(store, keys) {
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient(url, key) {
        keys.push({ url: String(url), key: String(key) });
        return {
          auth: {
            async getUser() {
              return { data: { user: ownerUser() }, error: null };
            }
          },
          async rpc(name, args) {
            if (name !== "havkar_finance_register_sdi_receipt_atomic") {
              return { data: null, error: { message: "unknown_rpc" } };
            }
            const docId = Number(args && args.p_document_id);
            const current = store.documents[docId];
            if (!current) {
              return { data: { ok: false, error: "not_found", accepted: false }, error: null };
            }
            const code = String((args && args.p_receipt_code) || "").toUpperCase();
            const duplicate = store.receiptEvents.some(
              (row) => Number(row.document_id) === docId && String(row.receipt_code) === code
            ) || (
              current.metadata &&
              current.metadata.sdi_receipt &&
              String(current.metadata.sdi_receipt.receipt_code || "").toUpperCase() === code
            );
            if (duplicate) {
              return {
                data: { ok: false, error: "duplicate_receipt_registration", accepted: false },
                error: null
              };
            }
            if (
              store.failSubmissionInsert ||
              store.failPayloadHash ||
              store.failDocumentUpdate ||
              store.failEventInsert ||
              store.failAuditInsert
            ) {
              return {
                data: { ok: false, error: "receipt_atomic_write_failed", accepted: false },
                error: null
              };
            }
            const registered = (args && args.p_registered) || {};
            const submission = {
              id: store.nextSubmissionId++,
              document_id: docId,
              payload_hash: require("../lib/havkar-finance-api.cjs").sdiReceiptSubmissionPayloadHash(
                docId,
                registered
              ),
              status: registered.accepted === true ? "accepted" : "queued",
              receipt_code: code,
              evidence_ref: args.p_evidence_ref || null,
              metadata: registered
            };
            store.submissions.push(submission);
            store.documents[docId] = Object.assign({}, current, {
              sdi_status: registered.accepted === true ? "accepted" : current.sdi_status,
              sdi_submitted: true,
              sdi_ready: registered.accepted === true,
              metadata: Object.assign({}, current.metadata || {}, {
                sdi_receipt: registered,
                sdi_accepted: registered.accepted === true,
                italian_sdi_claimed: registered.accepted === true,
                assigned_sdi_pec: registered.assigned_sdi_pec || null,
                sdi_lifecycle: registered.lifecycle_status
              })
            });
            store.receiptEvents.push({
              document_id: docId,
              submission_id: submission.id,
              receipt_code: code,
              lifecycle_status: args.p_lifecycle_status,
              evidence_ref: args.p_evidence_ref || null,
              assigned_sdi_pec: args.p_assigned_sdi_pec || null,
              registered_by: args.p_registered_by || null
            });
            store.audits.push({
              action: "sdi_register_receipt",
              detail: {
                document_id: docId,
                receipt_code: code,
                accepted: registered.accepted === true
              }
            });
            store.writes.push({ table: "rpc", op: "atomic", payload: { document_id: docId } });
            return {
              data: {
                ok: true,
                accepted: registered.accepted === true,
                receipt_code: code,
                payload_hash: submission.payload_hash
              },
              error: null
            };
          },
          from(table) {
            const state = { filters: {}, payload: null, op: "select", inserted: null };
            function finishInsert() {
              if (state.inserted) return state.inserted;
              const payload = Object.assign({}, state.payload);
              if (table === "havkar_finance_sdi_receipt_events" && store.failEventInsert) {
                state.inserted = {
                  data: null,
                  error: { message: "receipt event write failed", code: "XX000" }
                };
                return state.inserted;
              }
              if (table === "havkar_finance_sdi_submissions") {
                payload.id = store.nextSubmissionId++;
                store.submissions.push(payload);
              } else if (table === "havkar_finance_sdi_receipt_events") {
                store.receiptEvents.push(payload);
              } else if (table === "havkar_finance_audit_events") {
                store.audits.push(payload);
              }
              store.writes.push({ table, op: "insert", payload });
              state.inserted = { data: payload, error: null };
              return state.inserted;
            }
            const chain = {
              select() {
                state.op = state.op === "select" ? "select" : state.op;
                return chain;
              },
              eq(column, value) {
                state.filters[column] = value;
                return chain;
              },
              update(payload) {
                state.op = "update";
                state.payload = payload;
                return chain;
              },
              insert(payload) {
                state.op = "insert";
                state.payload = payload;
                return chain;
              },
              maybeSingle() {
                if (state.op === "insert") {
                  return Promise.resolve(finishInsert());
                }
                if (table !== "havkar_finance_documents") {
                  return Promise.resolve({ data: null, error: null });
                }
                const id = Number(state.filters.id);
                return Promise.resolve({
                  data: store.documents[id] || null,
                  error: null
                });
              },
              then(resolve, reject) {
                if (state.op === "insert") {
                  return Promise.resolve(finishInsert()).then(resolve, reject);
                }
                if (state.op === "update" && table === "havkar_finance_documents") {
                  if (store.failDocumentUpdate) {
                    return Promise.resolve({
                      data: null,
                      error: { message: "document update failed", code: "XX000" }
                    }).then(resolve, reject);
                  }
                  const id = Number(state.filters.id);
                  const current = store.documents[id];
                  if (current) {
                    store.documents[id] = Object.assign({}, current, state.payload);
                    store.writes.push({ table, op: "update", payload: state.payload });
                  }
                  return Promise.resolve({ data: store.documents[id] || null, error: null }).then(
                    resolve,
                    reject
                  );
                }
                if (table === "havkar_finance_sdi_receipt_events") {
                  const docId = Number(state.filters.document_id);
                  const rows = store.receiptEvents.filter(
                    (row) => Number(row.document_id) === docId
                  );
                  return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
                }
                return Promise.resolve({ data: [], error: null }).then(resolve, reject);
              }
            };
            return chain;
          }
        };
      }
    }
  };
  delete require.cache[financePath];
  delete require.cache[previewPath];
}

async function withEnv(vars, fn) {
  const previous = {};
  for (const key of Object.keys(vars)) previous[key] = process.env[key];
  for (const [key, value] of Object.entries(vars)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function previewEnv(extra) {
  return Object.assign(
    {
      VERCEL_ENV: "preview",
      HAVKAR_STAGING_SUPABASE_URL: STAGING_URL,
      HAVKAR_STAGING_PUBLISHABLE_KEY: PUBLISHABLE,
      HAVKAR_STAGING_SERVICE_ROLE_KEY: SERVICE_ROLE,
      SUPABASE_URL: "https://gispovnciifgikvgpzck.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "production-service-role-must-not-be-used"
    },
    extra || {}
  );
}

async function registerReceipt(body) {
  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "POST",
      query: { action: "staging_receipt_test_register" },
      headers: {
        host: "staging.havkar.online",
        authorization: "Bearer staging-owner-session"
      },
      body
    },
    res
  );
  return res;
}

test("Preview finance admin client uses the Staging service role and fails closed without it", async () => {
  const keys = [];
  const store = createStore();
  await withEnv(previewEnv({ HAVKAR_STAGING_SERVICE_ROLE_KEY: null }), async () => {
    mockFinanceClient(store, keys);
    const finance = require("../lib/havkar-finance-api.cjs");
    const admin = finance.getAdminClient();
    assert.equal(admin.ok, false);
    assert.equal(admin.error, "staging_supabase_config_missing");
    assert.equal(keys.length, 0);
    const res = await registerReceipt({
      id: 9,
      receipt_code: "RC",
      evidence_ref: "isolated-test-evidence"
    });
    assert.equal(res.statusCode, 500);
    assert.match(String(res.body), /staging_supabase_config_missing/);
    assert.equal(store.writes.length, 0);
    assert.equal(store.documents[9].status, "draft");
    assert.equal(store.receiptEvents.length, 0);
  });
});

test("isolated Staging receipt registration writes document 9 and a matching payload_hash", async () => {
  const keys = [];
  const store = createStore();
  await withEnv(previewEnv(), async () => {
    mockFinanceClient(store, keys);
    const res = await registerReceipt({
      id: 9,
      receipt_code: "RC",
      evidence_ref: "isolated-test-evidence"
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(String(res.body));
    assert.equal(body.ok, true);
    assert.equal(body.registered.receipt_code, "RC");
    assert.equal(body.registered.accepted, true);
    assert.equal(keys.length > 0, true);
    assert.equal(
      keys.every((item) => item.url.includes("keglioewbkgdabsizvys") && item.key === SERVICE_ROLE),
      true
    );
    assert.equal(
      keys.some((item) => item.key === PUBLISHABLE || item.url.includes("gispovnciifgikvgpzck")),
      false
    );
    assert.equal(store.documents[9].status, "draft");
    assert.equal(store.documents[9].sdi_submitted, true);
    assert.equal(store.documents[9].sdi_ready, true);
    assert.equal(store.documents[9].metadata.sdi_receipt.receipt_code, "RC");
    assert.equal(store.documents[6].status, "issued");
    assert.equal(store.documents[6].sdi_submitted, false);
    assert.equal(store.receiptEvents.length, 1);
    assert.equal(store.submissions.length, 1);
    assert.equal(store.receiptEvents[0].submission_id, store.submissions[0].id);
    const expectedHash = createHash("sha256")
      .update(
        JSON.stringify({
          document_id: 9,
          receipt_code: "RC",
          evidence_ref: "isolated-test-evidence",
          lifecycle_status: body.registered.lifecycle_status,
          assigned_sdi_pec: null,
          accepted: true
        }),
        "utf8"
      )
      .digest("hex");
    const finance = require("../lib/havkar-finance-api.cjs");
    assert.equal(store.submissions[0].document_id, 9);
    assert.equal(store.submissions[0].payload_hash, expectedHash);
    assert.equal(
      store.submissions[0].payload_hash,
      finance.sdiReceiptSubmissionPayloadHash(9, body.registered)
    );
    assert.equal(store.submissions[0].receipt_code, "RC");
    assert.equal(store.submissions[0].evidence_ref, "isolated-test-evidence");
  });
});

test("isolated Staging receipt registration still refuses document 6", async () => {
  const keys = [];
  const store = createStore();
  await withEnv(previewEnv(), async () => {
    mockFinanceClient(store, keys);
    const res = await registerReceipt({
      id: 6,
      receipt_code: "RC",
      evidence_ref: "isolated-test-evidence"
    });
    assert.equal(res.statusCode, 400);
    assert.match(String(res.body), /staging_receipt_test_document_required/);
    assert.equal(store.writes.length, 0);
    assert.equal(store.documents[6].status, "issued");
    assert.equal(store.receiptEvents.length, 0);
  });
});

test("isolated Staging receipt registration rejects a duplicate and keeps document 9 draft", async () => {
  const keys = [];
  const store = createStore();
  await withEnv(previewEnv(), async () => {
    mockFinanceClient(store, keys);
    const first = await registerReceipt({
      id: 9,
      receipt_code: "RC",
      evidence_ref: "isolated-test-evidence"
    });
    assert.equal(first.statusCode, 200);
    const second = await registerReceipt({
      id: 9,
      receipt_code: "RC",
      evidence_ref: "isolated-test-evidence"
    });
    assert.equal(second.statusCode, 400);
    assert.match(String(second.body), /duplicate_receipt_registration/);
    assert.equal(store.documents[9].status, "draft");
    assert.equal(store.receiptEvents.length, 1);
    assert.equal(store.submissions.length, 1);
    assert.equal(store.receiptEvents[0].submission_id, store.submissions[0].id);
    assert.equal(store.documents[6].status, "issued");
  });
});

async function assertAtomicFailureLeavesNoRows(flag) {
  const keys = [];
  const store = createStore();
  store[flag] = true;
  await withEnv(previewEnv(), async () => {
    mockFinanceClient(store, keys);
    const res = await registerReceipt({
      id: 9,
      receipt_code: "RC",
      evidence_ref: "isolated-test-evidence"
    });
    assert.equal(res.statusCode, 400);
    assert.match(String(res.body), /receipt_atomic_write_failed/);
    assert.equal(store.documents[9].status, "draft");
    assert.equal(store.documents[9].sdi_submitted, false);
    assert.equal(store.documents[9].metadata.sdi_receipt, undefined);
    assert.equal(store.receiptEvents.length, 0);
    assert.equal(store.submissions.length, 0);
    assert.equal(store.audits.length, 0);
    assert.equal(store.documents[6].status, "issued");
  });
}

test("isolated Staging receipt registration does not report success when the receipt event write fails", async () => {
  await assertAtomicFailureLeavesNoRows("failEventInsert");
});

test("isolated Staging receipt registration does not report success when the document update fails", async () => {
  await assertAtomicFailureLeavesNoRows("failDocumentUpdate");
});

test("isolated Staging receipt registration leaves no partial rows when the submission write fails", async () => {
  await assertAtomicFailureLeavesNoRows("failSubmissionInsert");
});

test("isolated Staging receipt registration leaves no partial rows when the payload hash write fails", async () => {
  await assertAtomicFailureLeavesNoRows("failPayloadHash");
});

test("isolated Staging receipt registration leaves no partial rows when the audit write fails", async () => {
  await assertAtomicFailureLeavesNoRows("failAuditInsert");
});
