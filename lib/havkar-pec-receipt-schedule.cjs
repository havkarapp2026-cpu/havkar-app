"use strict";

/**
 * Zero-cost receipt intake scheduling.
 * Hobby currently allows daily cron jobs, but the two existing HAVKAR crons
 * must stay unchanged. This module never writes vercel.json and never enables
 * a Production schedule, live mailbox intake, or a paid plan.
 * The automatic tick runs only in an isolated test environment.
 * Scheduler calls must present CRON_SECRET. x-vercel-cron alone is not enough.
 */

const crypto = require("crypto");
const { intakeIsolatedReceiptMime } = require("./havkar-pec-mime-intake.cjs");

function hobbyCronSlots(vercelConfig) {
  const crons = (vercelConfig && vercelConfig.crons) || [];
  return {
    used: crons.length,
    hobby_limit: 100,
    hobby_minimum_interval: "once_per_day",
    pec_cron_present: crons.some(function (c) {
      return String((c && c.path) || "").indexOf("havkar-pec-worker") >= 0;
    }),
    paths: crons.map(function (c) {
      return c.path;
    })
  };
}

function tokenMatches(provided, expected) {
  const left = crypto.createHash("sha256").update(String(provided || "")).digest();
  const right = crypto.createHash("sha256").update(String(expected || "")).digest();
  return crypto.timingSafeEqual(left, right) && String(provided || "").length > 0;
}

function bearerToken(req) {
  const hdr = String((req && req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  if (hdr.toLowerCase().startsWith("bearer ")) return hdr.slice(7).trim();
  return "";
}

/**
 * Scheduler authentication. x-vercel-cron alone is rejected.
 * CRON_SECRET must be configured and presented as a Bearer token.
 */
function authorizeReceiptScheduler(req, env) {
  const source = env || process.env || {};
  const cronSecret = String(source.CRON_SECRET || "").trim();
  const vercelCron = String(
    (req && req.headers && (req.headers["x-vercel-cron"] || req.headers["X-Vercel-Cron"])) || ""
  );
  if (!cronSecret) {
    return { ok: false, error: "cron_secret_not_configured", vercel_cron_header_present: vercelCron === "1" };
  }
  if (!tokenMatches(bearerToken(req), cronSecret)) {
    return {
      ok: false,
      error: "unauthorized",
      vercel_cron_alone_rejected: vercelCron === "1"
    };
  }
  return { ok: true, mode: "cron_secret" };
}

function planTestReceiptIntake(env, vercelConfig) {
  const e = env || {};
  const slots = hobbyCronSlots(vercelConfig);
  const vercelEnv = String(e.VERCEL_ENV || "").toLowerCase();
  const testGate = String(e.HAVKAR_PEC_SCHEDULE_TEST || "") === "1";

  if (vercelEnv === "production") {
    return {
      ok: false,
      enabled: false,
      error: "production_schedule_forbidden",
      slots: slots
    };
  }
  if (!testGate) {
    return {
      ok: false,
      enabled: false,
      error: "test_schedule_gate_off",
      slots: slots
    };
  }
  return {
    ok: true,
    enabled: false,
    mode: "isolated_test_timer_only",
    reason: slots.pec_cron_present ? "pec_cron_must_not_run_live_intake" : "production_cron_not_registered",
    production_schedule: false,
    live_receipt_intake: false,
    paid_plan: false,
    github_schedule_on_default_branch: false,
    scheduler_auth: "CRON_SECRET",
    x_vercel_cron_alone_sufficient: false,
    slots: slots
  };
}

async function runIsolatedReceiptTick(input) {
  const i = input || {};
  const plan = planTestReceiptIntake(i.env || {}, i.vercelConfig || {});
  if (!plan.ok) {
    return {
      ok: false,
      ran: false,
      live_mailbox_read: false,
      production_schedule: false,
      error: plan.error,
      plan: plan
    };
  }
  const messages = Array.isArray(i.messages) ? i.messages : [];
  const seen = [];
  if (Array.isArray(i.seen_keys)) {
    i.seen_keys.forEach(function (key) {
      seen.push(key);
    });
  } else if (i.seen_keys && typeof i.seen_keys.forEach === "function") {
    i.seen_keys.forEach(function (key) {
      seen.push(key);
    });
  }
  const results = [];
  for (let n = 0; n < messages.length; n++) {
    const message = Object.assign({}, messages[n], { seen_keys: seen.slice() });
    const result = await intakeIsolatedReceiptMime(message);
    results.push(result);
    const key = result && result.receipt && result.receipt.dedupe_key;
    if (result && result.confirm_invoice === true && key && seen.indexOf(key) < 0) {
      seen.push(key);
    }
  }
  return {
    ok: true,
    ran: true,
    live_mailbox_read: false,
    production_schedule: false,
    paid_plan: false,
    processed: results.length,
    confirmed: results.filter(function (r) {
      return r.confirm_invoice === true;
    }).length,
    duplicates_rejected: results.filter(function (r) {
      return (r.reasons || []).indexOf("duplicate_receipt") >= 0;
    }).length,
    seen_keys: seen,
    results: results,
    plan: plan
  };
}

/**
 * Automatic isolated timer. Never targets Production and never reads a mailbox.
 */
function runAutomaticTestReceiptSchedule(input) {
  const i = input || {};
  const plan = planTestReceiptIntake(i.env || {}, i.vercelConfig || {});
  if (!plan.ok) {
    return Promise.resolve({
      ok: false,
      ran: false,
      ticks: 0,
      live_mailbox_read: false,
      production_schedule: false,
      error: plan.error,
      plan: plan
    });
  }
  const intervalMs = Math.max(10, Number(i.interval_ms || 25));
  const maxTicks = Math.max(1, Number(i.max_ticks || 1));
  return new Promise(function (resolve) {
    let ticks = 0;
    const collected = [];
    function next() {
      setTimeout(function () {
        runIsolatedReceiptTick(i).then(function (tick) {
          ticks += 1;
          collected.push(tick);
          if (ticks >= maxTicks) {
            resolve({
              ok: true,
              ran: true,
              ticks: ticks,
              live_mailbox_read: false,
              production_schedule: false,
              paid_plan: false,
              results: collected,
              plan: plan
            });
            return;
          }
          next();
        }).catch(function (err) {
          resolve({
            ok: false,
            ran: false,
            ticks: ticks,
            live_mailbox_read: false,
            production_schedule: false,
            error: "isolated_schedule_tick_failed",
            detail: String((err && err.message) || err).slice(0, 120)
          });
        });
      }, intervalMs);
    }
    next();
  });
}

module.exports = {
  hobbyCronSlots,
  authorizeReceiptScheduler,
  planTestReceiptIntake,
  runIsolatedReceiptTick,
  runAutomaticTestReceiptSchedule
};
