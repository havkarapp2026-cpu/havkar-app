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
  const page = servedPath(new URL(request.url).pathname);
  if (GATED.has(page)) {
    return rewriteTo(request, { havkarAction: "gatedPage", page });
  }
  if (INTERNAL_FOLDERS.has(page.split("/")[0])) {
    return rewriteTo(request, { havkarAction: "notFound" });
  }
}
