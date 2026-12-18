/**
 * Static guards for profiles.phone privacy lockdown migration.
 * Runtime RLS proofs are run against Staging/Production via MCP/SQL role switch.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migration = fs.readFileSync(
  path.join(
    root,
    "supabase/migrations/20261212_profiles_phone_privacy_lockdown.sql"
  ),
  "utf8"
);

test("migration forces owner-only profiles SELECT", () => {
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(
    migration,
    /CREATE POLICY "Users can view profiles"[\s\S]*USING \(\(SELECT auth\.uid\(\)\) = id\)/
  );
});

test("migration revokes anon access to profiles", () => {
  assert.match(migration, /REVOKE ALL ON TABLE public\.profiles FROM PUBLIC, anon/);
});

test("owner phone RPCs never take a foreign user id", () => {
  assert.match(migration, /havkar_get_my_profile_phone\(\)/);
  assert.match(migration, /havkar_set_my_profile_phone\(p_phone text\)/);
  assert.doesNotMatch(migration, /havkar_get_my_profile_phone\([^)]*user/i);
  assert.doesNotMatch(migration, /p_user_id/);
});
