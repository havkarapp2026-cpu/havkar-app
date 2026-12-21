const {
  authorizePage,
  cookieHeader,
  bearerFromReq,
  isGatedPage
} = require("../lib/havkar-page-gate.cjs");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }
  const page = String((req.body && req.body.page) || "").trim();
  if (!isGatedPage(page)) {
    return res.status(404).json({ ok: false, error: "not_gated" });
  }
  const auth = await authorizePage(req, page);
  if (!auth.ok) {
    return res.status(auth.status || 403).json({ ok: false, error: auth.error });
  }
  const token = bearerFromReq(req);
  res.setHeader("Set-Cookie", cookieHeader(token));
  return res.status(200).json({ ok: true, role: auth.role });
};
