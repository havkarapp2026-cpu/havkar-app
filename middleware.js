const GATED = new Set([
  "admin.html",
  "staff.html",
  "owner-finance.html",
  "owner-staging-receipt-test.html",
  "finance.html",
  "accommodation-review.html",
  "accommodation-review-case.html",
  "owner-eur1-checkout.html",
  "owner-ads-live-verify.html",
  "health-owner-review.html",
  "verification-review.html",
  "checkout-currency.html",
  "calls-ice-probe.html",
  "wallet-ownership.html",
  "mainnet-wallet-ownership.html",
  "messenger-owner-entry.html",
  "messenger-dual-inbox-preview.html",
  "messenger-preview-login.html",
  "pi-a2u-test.html",
  "pi-testnet-signin.html",
  "xlm-invoice.html",
  "havkar-owner-finance-status.js",
  "havkar-owner-finance-page-i18n.js"
]);

/* Server-side source and test material. Browsers never load these folders, but
   the static output would otherwise serve them as plain files. */
const INTERNAL_FOLDERS = new Set([
  "lib",
  "tests",
  "supabase",
  "scripts",
  "fixtures"
]);

export const config = {
  matcher: [
    "/login.html",
    "/admin.html",
    "/staff.html",
    "/owner-finance.html",
    "/owner-staging-receipt-test.html",
    "/finance.html",
    "/accommodation-review.html",
    "/accommodation-review-case.html",
    "/owner-eur1-checkout.html",
    "/owner-ads-live-verify.html",
    "/health-owner-review.html",
    "/verification-review.html",
    "/checkout-currency.html",
    "/calls-ice-probe.html",
    "/wallet-ownership.html",
    "/mainnet-wallet-ownership.html",
    "/messenger-owner-entry.html",
    "/messenger-dual-inbox-preview.html",
    "/messenger-preview-login.html",
    "/pi-a2u-test.html",
    "/pi-testnet-signin.html",
    "/xlm-invoice.html",
    "/havkar-owner-finance-status.js",
    "/havkar-owner-finance-page-i18n.js",
    "/lib/:path*",
    "/tests/:path*",
    "/supabase/:path*",
    "/scripts/:path*",
    "/fixtures/:path*",
    /* Static files are matched after percent-decoding, matchers before it. */
    "/(.*%.*)",
    /* Literal backslashes do not contain %; without this, middleware never runs. */
    "/((?!api/).*)"
  ]
};

function financeLoginNext(url) {
  const raw = String(url.searchParams.get("next") || "").trim();
  const path = raw.split("?")[0].split("#")[0];
  if (path === "/owner-finance.html" || path === "/finance.html") return path;
  if (path === "owner-finance.html" || path === "finance.html") return "/" + path;
  return "";
}

const PRODUCTION_HOSTS = new Set([
  "havkar.online",
  "www.havkar.online",
  "testnet.havkar.online",
  "havkar-app.vercel.app",
  "havkar-app-havkarapp2026-4055s-projects.vercel.app",
  "havkar-app-git-main-havkarapp2026-4055s-projects.vercel.app"
]);

function requestHost(request, url) {
  return String(
    request.headers.get("x-forwarded-host") || url.hostname || ""
  )
    .split(",")[0]
    .trim()
    .split(":")[0]
    .toLowerCase();
}

function stagingReceiptTestAllowed(host) {
  if (!host || PRODUCTION_HOSTS.has(host)) return false;
  if (host === "staging.havkar.online") return true;
  return host.endsWith(".vercel.app");
}

function previewBranchLoginRedirect(request, url) {
  if (url.pathname !== "/login.html") return null;
  if (!financeLoginNext(url)) return null;
  const host = String(
    request.headers.get("x-forwarded-host") || url.hostname || ""
  )
    .split(":")[0]
    .toLowerCase();
  const previewHost = host.endsWith(".vercel.app") && host !== "havkar-app.vercel.app";
  if (!previewHost) return null;
  const branchHost = String(process.env.VERCEL_BRANCH_URL || "")
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .toLowerCase();
  if (!branchHost || host === branchHost) return null;
  const dest = new URL(url.toString());
  dest.protocol = "https:";
  dest.host = branchHost;
  return Response.redirect(dest.toString(), 302);
}

/* Resolve a request path the way the static file lookup does, so an encoded
   letter, a backslash used as a separator, or a trailing slash cannot step
   around the gate. */
export function servedPath(pathname) {
  let value = pathname;
  try {
    for (let i = 0; i < 3 && value.includes("%"); i += 1) {
      value = decodeURIComponent(value);
    }
  } catch (_err) {
    /* Keep what was decoded so far. */
  }
  value = value.replace(/\\/g, "/");
  while (value.includes("//")) {
    value = value.replace("//", "/");
  }
  const parts = [];
  for (const part of value.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function rewriteTo(request, params) {
  const dest = new URL("/api/create-event-checkout", request.url);
  for (const [key, value] of Object.entries(params)) {
    dest.searchParams.set(key, value);
  }
  return new Response(null, {
    headers: {
      "x-middleware-rewrite": dest.toString()
    }
  });
}

export default function middleware(request) {
  const url = new URL(request.url);
  const branchRedirect = previewBranchLoginRedirect(request, url);
  if (branchRedirect) return branchRedirect;
  const page = servedPath(url.pathname);
  if (
    page === "owner-staging-receipt-test.html" &&
    !stagingReceiptTestAllowed(requestHost(request, url))
  ) {
    return new Response("Not found", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }
  if (GATED.has(page)) {
    return rewriteTo(request, { havkarAction: "gatedPage", page });
  }
  if (INTERNAL_FOLDERS.has(page.split("/")[0])) {
    return rewriteTo(request, { havkarAction: "notFound" });
  }
}
