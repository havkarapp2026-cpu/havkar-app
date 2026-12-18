/**
 * Workstream E re-audit of Worker D social tables — regression guards.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261212_messenger_d_tables_rls_reaudit.sql"),
  "utf8"
);

test("D re-audit migration closes world-readable stories SELECT", () => {
  assert.match(migration, /havkar_can_view_messenger_story/);
  assert.match(migration, /messenger_contacts c/);
  assert.match(migration, /messenger_story_mutes/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.doesNotMatch(migration, /^\s*DROP\s+TABLE\b/im);
  assert.match(
    migration,
    /NOT \(\(SELECT auth\.uid\(\)\) = ANY \(COALESCE\(hide_user_ids/
  );
});

test("story views insert requires can_view helper", () => {
  assert.match(migration, /messenger_story_views_insert/);
  assert.match(migration, /havkar_can_view_messenger_story\(story_id\)/);
});

test("live location peer select hides stopped/expired", () => {
  assert.match(migration, /stopped_at IS NULL/);
  assert.match(migration, /expires_at > now\(\)/);
});
