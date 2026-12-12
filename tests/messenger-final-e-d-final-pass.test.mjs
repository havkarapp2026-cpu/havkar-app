/**
 * Final D security pass after PR #402 — invite/phones/polls FORCE RLS + API auth gate.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("final pass migration FORCE RLS + tightens poll/invite/phone grants", () => {
  const sql = read(
    "supabase/migrations/20261212_messenger_d_final_security_pass.sql"
  );
  assert.match(sql, /messenger_invite_tokens[\s\S]*FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /messenger_user_phones[\s\S]*FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /messenger_polls[\s\S]*FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /messenger_poll_votes[\s\S]*FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE/);
  assert.match(sql, /GRANT SELECT ON TABLE public\.messenger_polls/);
  assert.doesNotMatch(sql, /^\s*DROP\s+TABLE\b/im);
});

test("social API blocks anonymous expire and requires auth for invite resolve", () => {
  const api = read("lib/havkar-messenger-social-api.cjs");
  assert.match(api, /auth_or_cron_required/);
  assert.match(api, /cronAuthorized/);
  assert.match(api, /messenger_social_resolve_invite[\s\S]*requireAuthUser/);
  assert.doesNotMatch(api, /\.catch\(\(\) => null\)/);
});
