const {
  authorizePage,
  readPageHtml,
  loaderHtml,
  isGatedPage
} = require("../lib/havkar-page-gate.cjs");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const page = String((req.query && req.query.page) || "").trim();
  if (!isGatedPage(page)) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end("Not found");
  }
  const auth = await authorizePage(req, page);
  if (!auth.ok) {
    res.statusCode = auth.status === 403 ? 403 : 401;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(loaderHtml(page));
  }
  const html = readPageHtml(page);
  if (!html) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end("Not found");
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.end(html);
};
