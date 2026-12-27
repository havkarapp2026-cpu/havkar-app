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

export default function middleware(request) {
  const url = new URL(request.url);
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
