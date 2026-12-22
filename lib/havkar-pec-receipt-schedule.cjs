"use strict";

/**
 * Zero-cost receipt intake scheduling plan.
 * Hobby already uses both daily cron slots. This module never writes vercel.json
 * and never enables a Production schedule or a paid plan.
 */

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
      mode: "manual_or_preview_invoke_only",
      reason: "hobby_daily_cron_slots_already_used",
      production_schedule: false,
      paid_plan: false,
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

module.exports = {
  hobbyCronSlots,
  planTestReceiptIntake
};
