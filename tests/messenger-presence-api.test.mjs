import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const handlerPath = require.resolve("../lib/messenger-presence.cjs");
const supabasePath = require.resolve("@supabase/supabase-js");

function mockResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(key, value) { this.headers[key] = value; },
    end(chunk) { this.body = String(chunk || ""); }
  };
}

test("presence heartbeat API rejects missing auth and forwards the caller token", async () => {
  const calls = [];
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient(url, _key, opts) {
        return {
          auth: {
            async getUser(token) {
              calls.push({ url, token, kind: "user" });
              if (String(url).includes("gispovnciifgikvgpzck") && token === "production-token") {
                return { data: { user: { id: "user-a" } }, error: null };
              }
              if (String(url).includes("keglioewbkgdabsizvys") && token === "staging-token") {
                return { data: { user: { id: "user-b" } }, error: null };
              }
              return { data: { user: null }, error: { message: "no" } };
            }
          },
          async rpc(name, args) {
            calls.push({ url, name, args, auth: opts && opts.global && opts.global.headers && opts.global.headers.Authorization });
            return { data: { ok: true }, error: null };
          }
        };
      }
    }
  };
  delete require.cache[handlerPath];
  const previousEnv = process.env.VERCEL_ENV;
  delete process.env.VERCEL_ENV;
  const handler = require("../lib/messenger-presence.cjs");

  const denied = mockResponse();
  await handler({ method: "POST", headers: { host: "havkar.online" }, body: { deviceId: "dev-1", offline: true, seq: 3 } }, denied);
  assert.equal(denied.statusCode, 401);

  const stagingMiss = mockResponse();
  await handler({
    method: "POST",
    headers: { host: "havkar.online", authorization: "Bearer staging-token" },
    body: { deviceId: "dev-1", offline: true, seq: 4 }
  }, stagingMiss);
  assert.equal(stagingMiss.statusCode, 401);
  assert.equal(
    calls.some((row) => String(row.url).includes("keglioewbkgdabsizvys")),
    false,
    "Production presence must not fall back to Staging after a Production Auth miss"
  );

  const ok = mockResponse();
  await handler({
    method: "POST",
    headers: { host: "havkar.online", authorization: "Bearer production-token" },
    body: { deviceId: "dev-1", offline: true, seq: 5 }
  }, ok);
  assert.equal(ok.statusCode, 200);
  const rpc = calls.find((row) => row.name === "havkar_presence_heartbeat");
  assert.equal(rpc.args.p_device_id, "dev-1");
  assert.equal(rpc.args.p_offline, true);
  assert.equal(rpc.args.p_seq, 5);
  assert.equal(rpc.auth, "Bearer production-token");
  assert.match(rpc.url, /gispovnciifgikvgpzck/);
  if (previousEnv == null) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = previousEnv;
});

test("Preview presence Auth uses Staging and never Production", async () => {
  const calls = [];
  const previousEnv = process.env.VERCEL_ENV;
  const previousUrl = process.env.SUPABASE_URL;
  const previousStagingUrl = process.env.HAVKAR_STAGING_SUPABASE_URL;
  const previousStagingKey = process.env.HAVKAR_STAGING_PUBLISHABLE_KEY;
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient(url, _key, opts) {
        return {
          auth: {
            async getUser(token) {
              calls.push({ url, token, kind: "user" });
              if (String(url).includes("keglioewbkgdabsizvys") && token === "staging-token") {
                return { data: { user: { id: "user-b" } }, error: null };
              }
              return { data: { user: null }, error: { message: "no" } };
            }
          },
          async rpc(name, args) {
            calls.push({
              url,
              name,
              args,
              auth: opts && opts.global && opts.global.headers && opts.global.headers.Authorization
            });
            return { data: { ok: true }, error: null };
          }
        };
      }
    }
  };
  delete require.cache[handlerPath];
  const handler = require("../lib/messenger-presence.cjs");
  const denied = mockResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer not-a-real-session" },
    body: { deviceId: "dev-preview", offline: false, seq: 1 }
  }, denied);
  assert.equal(denied.statusCode, 401);
  assert.equal(
    calls.some((row) => String(row.url).includes("gispovnciifgikvgpzck")),
    false,
    "Preview presence must not call Production Auth"
  );
  assert.ok(
    calls.some((row) => String(row.url).includes("keglioewbkgdabsizvys")),
    "Preview presence must call Staging Auth"
  );
  if (previousEnv == null) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = previousEnv;
  if (previousUrl == null) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previousUrl;
  if (previousStagingUrl == null) delete process.env.HAVKAR_STAGING_SUPABASE_URL;
  else process.env.HAVKAR_STAGING_SUPABASE_URL = previousStagingUrl;
  if (previousStagingKey == null) delete process.env.HAVKAR_STAGING_PUBLISHABLE_KEY;
  else process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = previousStagingKey;
});

test("Preview presence fails closed when Staging settings are missing", async () => {
  const calls = [];
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  delete process.env.HAVKAR_STAGING_SUPABASE_URL;
  delete process.env.HAVKAR_STAGING_PUBLISHABLE_KEY;
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient(url) {
        calls.push(String(url));
        return {
          auth: {
            async getUser() {
              return { data: { user: null }, error: { message: "no" } };
            }
          }
        };
      }
    }
  };
  delete require.cache[handlerPath];
  delete require.cache[require.resolve("../lib/havkar-preview-supabase.cjs")];
  const handler = require("../lib/messenger-presence.cjs");
  const denied = mockResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer not-a-real-session" },
    body: { deviceId: "dev-preview-missing", offline: false, seq: 1 }
  }, denied);
  assert.equal(denied.statusCode, 401);
  assert.equal(calls.length, 0);
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});
