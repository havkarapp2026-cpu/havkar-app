"use strict";

/**
 * Zero-cost receipt intake scheduling.
 * Hobby already uses both daily cron slots. This module never writes vercel.json
 * and never enables a Production schedule or a paid plan.
 * The automatic tick runs only in an isolated test environment.
 */

const { intakeIsolatedReceiptMime } = require("./havkar-pec-mime-intake.cjs");

function hobbyCronSlots(vercelConfig) {
  const crons = (vercelConfig && vercelConfig.crons) || [];
  return {
    used: crons.length,
    hobby_limit: 2,
    pec_cron_present: crons.some(function (c) {
      return String((c && c.path) || "").indexOf("havkar-pec-worker") >= 0;
    }),
    paths: crons.map(function (c) {
      return c.path;
    })
  };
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
  if (slots.used >= slots.hobby_limit && !slots.pec_cron_present) {
    return {
      ok: true,
      enabled: false,
      mode: "isolated_test_timer_only",
      reason: "hobby_daily_cron_slots_already_used",
      production_schedule: false,
      paid_plan: false,
      github_schedule_on_default_branch: false,
      slots: slots
    };
  }
  return {
    ok: true,
    enabled: false,
    mode: "not_registered",
    production_schedule: false,
    paid_plan: false,
    slots: slots
  };
}

function runIsolatedReceiptTick(input) {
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
  const results = messages.map(function (message) {
    return intakeIsolatedReceiptMime(message);
  });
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
    const timer = setInterval(function () {
      ticks += 1;
      collected.push(runIsolatedReceiptTick(i));
      if (ticks >= maxTicks) {
        clearInterval(timer);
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
      }
    }, intervalMs);
  });
}

module.exports = {
  hobbyCronSlots,
  planTestReceiptIntake,
  runIsolatedReceiptTick,
  runAutomaticTestReceiptSchedule
};
