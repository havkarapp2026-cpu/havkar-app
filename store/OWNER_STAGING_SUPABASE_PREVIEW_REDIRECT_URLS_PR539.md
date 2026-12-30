# Owner — Staging Supabase Auth: Vercel Preview redirect URLs (PR #539)

**Staging Auth project only** (`keglioewbkgdabsizvys`). Do **not** change Production Auth (`gispovnciifgikvgpzck`).

Messenger Google sign-in on a **Vercel Preview** sends `redirectTo` to **that same preview origin**, for example:

```
https://havkar-app-git-cursor-messe-7e3e4c-havkarapp2026-4055s-projects.vercel.app/login.html?havkar_db=staging&next=%2Fchat.html%3Fhavkar_db%3Dstaging%26hm_deliv%3Dhm-wa-20261213x&hm_deliv=hm-wa-20261213x
```

If this URL is **not** on the Staging allow list, Supabase Auth falls back to **Site URL** (`staging.havkar.online`). The live `staging.havkar.online` build cannot bounce back to Preview without a deploy there; **add Redirect URLs in Supabase** instead.

## Dashboard

```
https://supabase.com/dashboard/project/keglioewbkgdabsizvys/auth/url-configuration
```

## Add under Redirect URLs

**Recommended (all HAVKAR Preview deployments on this Vercel team):**

```
https://*-havkarapp2026-4055s-projects.vercel.app/**
```

**Minimum for PR #539 branch alias only:**

```
https://havkar-app-git-cursor-messe-7e3e4c-havkarapp2026-4055s-projects.vercel.app/**
```

**Optional — current deployment host for commit `6507c16a` / newer:**

```
https://havkar-nfnv8u7gm-havkarapp2026-4055s-projects.vercel.app/**
```

(Each new Preview deployment also gets a unique `havkar-<id>-havkarapp2026-4055s-projects.vercel.app` host; the team wildcard above covers them.)

Save. No change to `staging.havkar.online` DNS or hosting required.

## Verify

1. Open Preview chat with `?havkar_db=staging`.
2. Sign in with Google.
3. Land on the **same** `*.vercel.app` host `/login.html` (not `staging.havkar.online`), then continue to `/chat.html`.