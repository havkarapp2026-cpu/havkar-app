/**
 * Asserts preview-served messenger/login pages do not client-redirect to staging.
 * Run against a READY deployment URL (with share bypass if protected).
 */
import assert from "node:assert/strict";

const previewOrigin = process.env.PREVIEW_ORIGIN ||
  "https://havkar-app-git-cursor-combine-pr536-havkarapp2026-4055s-projects.vercel.app";
const share = process.env.VERCEL_SHARE ? `&_vercel_share=${process.env.VERCEL_SHARE}` : "";
const paths = [
  "/chat.html?havkar_db=staging",
  "/login.html?havkar_db=staging"
];

for (const path of paths) {
  const url = previewOrigin + path + share;
  const res = await fetch(url, { redirect: "manual" });
  assert.ok(
    res.status < 400 || res.status === 401 || res.status === 302,
    `${path} fetch failed: ${res.status}`
  );
  const body = res.status === 302 ? "" : await res.text();
  assert.doesNotMatch(
    body,
    /location\.(?:replace|href|assign)\s*\(\s*["']https:\/\/staging\.havkar\.online/i,
    `${path} must not navigate to staging.havkar.online`
  );
  assert.match(
    body,
    /pinPreviewMessengerHostIfNeeded/,
    `${path} must load preview host pin`
  );
}

console.log(JSON.stringify({ ok: true, previewOrigin, pathsChecked: paths.length }));