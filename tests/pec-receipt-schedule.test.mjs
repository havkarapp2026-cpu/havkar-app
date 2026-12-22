import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const schedule = require("../lib/havkar-pec-receipt-schedule.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

test("automatic isolated schedule refuses production and leaves Hobby crons unchanged", async () => {
  const vercelPath = path.join(root, "vercel.json");
  const before = fs.readFileSync(vercelPath, "utf8");
  const vercel = JSON.parse(before);

  const denied = await schedule.runAutomaticTestReceiptSchedule({
    env: { VERCEL_ENV: "production", HAVKAR_PEC_SCHEDULE_TEST: "1" },
    vercelConfig: vercel,
    messages: [],
    interval_ms: 15,
    max_ticks: 1
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.error, "production_schedule_forbidden");
  assert.equal(denied.ran, false);

  const ran = await schedule.runAutomaticTestReceiptSchedule({
    env: { VERCEL_ENV: "preview", HAVKAR_PEC_SCHEDULE_TEST: "1" },
    vercelConfig: vercel,
    messages: [],
    interval_ms: 15,
    max_ticks: 1
  });
  assert.equal(ran.ok, true);
  assert.equal(ran.ran, true);
  assert.equal(ran.ticks, 1);
  assert.equal(ran.live_mailbox_read, false);
  assert.equal(ran.production_schedule, false);
  assert.equal(ran.paid_plan, false);

  const after = fs.readFileSync(vercelPath, "utf8");
  assert.equal(after, before);
  assert.equal(vercel.crons.length, 2);
  assert.equal(vercel.crons[0].path, "/api/jobs-xlm-auto-settle");
  assert.equal(vercel.crons[1].path, "/api/travel-life?action=dispatch_reminders");
});

test("test workflow has no GitHub schedule trigger and does not target main", () => {
  const workflow = fs.readFileSync(
    path.join(root, ".github/workflows/havkar-pec-receipt-test-schedule.yml"),
    "utf8"
  );
  assert.equal(/^\s*schedule\s*:/m.test(workflow), false);
  assert.match(workflow, /workflow_dispatch/);
  assert.match(workflow, /cursor\/pec-smime-auth-schedule-d2b8/);
  assert.match(workflow, /github\.ref != 'refs\/heads\/main'/);
  assert.match(workflow, /runAutomaticTestReceiptSchedule/);
});

test("scheduler auth rejects x-vercel-cron alone and requires CRON_SECRET", () => {
  const missing = schedule.authorizeReceiptScheduler(
    { headers: { "x-vercel-cron": "1" } },
    {}
  );
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "cron_secret_not_configured");

  const headerOnly = schedule.authorizeReceiptScheduler(
    { headers: { "x-vercel-cron": "1" } },
    { CRON_SECRET: "schedule-secret-not-for-production" }
  );
  assert.equal(headerOnly.ok, false);
  assert.equal(headerOnly.error, "unauthorized");
  assert.equal(headerOnly.vercel_cron_alone_rejected, true);

  const accepted = schedule.authorizeReceiptScheduler(
    { headers: { authorization: "Bearer schedule-secret-not-for-production" } },
    { CRON_SECRET: "schedule-secret-not-for-production" }
  );
  assert.equal(accepted.ok, true);
  assert.equal(accepted.mode, "cron_secret");
});
