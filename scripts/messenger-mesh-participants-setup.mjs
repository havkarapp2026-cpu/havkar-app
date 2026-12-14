#!/usr/bin/env node
/**
 * Ensure dualinbox.preview.c/d exist on Staging (signup if missing).
 * Password from E2E_PASS_FILE only — never printed.
 */
import fs from "node:fs";

const SUPA = (
  process.env.STAGING_SUPABASE_URL || "https://keglioewbkgdabsizvys.supabase.co"
).replace(/\/$/, "");
const KEY =
  process.env.STAGING_PUBLISHABLE_KEY ||
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";
const PASS_FILE = process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const emails = [
  "dualinbox.preview.c@havkar.test",
  "dualinbox.preview.d@havkar.test"
];

const password = fs.readFileSync(PASS_FILE, "utf8").trim();
const out = { when: new Date().toISOString(), accounts: [] };

for (const email of emails) {
  let state = "unknown";
  const signup = await fetch(`${SUPA}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const signBody = await signup.json().catch(() => ({}));
  if (signup.ok && signBody.access_token) {
    state = "signed_up";
  } else {
    const login = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const loginBody = await login.json().catch(() => ({}));
    state = login.ok ? "login_ok" : "failed";
    out.accounts.push({
      email,
      state,
      login_error: login.ok ? null : loginBody.error || loginBody.msg || login.status
    });
    continue;
  }
  out.accounts.push({ email, state });
}

console.log(JSON.stringify(out));