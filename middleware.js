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
  "xlm-invoice.html"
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
    "/xlm-invoice.html"
  ]
};

function financeLoginNext(url) {
  const raw = String(url.searchParams.get("next") || "").trim();
  const path = raw.split("?")[0].split("#")[0];
  if (path === "/owner-finance.html" || path === "/finance.html") return path;
  if (path === "owner-finance.html" || path === "finance.html") return "/" + path;
  return "";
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

export default function middleware(request) {
  const url = new URL(request.url);
  const branchRedirect = previewBranchLoginRedirect(request, url);
  if (branchRedirect) return branchRedirect;
  const page = url.pathname.replace(/^\//, "");
  if (!GATED.has(page)) return;
  const dest = new URL("/api/create-event-checkout", request.url);
  dest.searchParams.set("havkarAction", "gatedPage");
  dest.searchParams.set("page", page);
  return new Response(null, {
    headers: {
      "x-middleware-rewrite": dest.toString()
    }
  });
}
