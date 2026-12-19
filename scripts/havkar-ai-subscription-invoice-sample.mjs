#!/usr/bin/env node
/**
 * SAMPLE-ONLY FatturaPA XML for a HAVKAR AI Plus monthly subscription (€7.99).
 * Uses Giovanni forfettario RF19 policy text. Never for SdI live send.
 */

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { buildFatturaPaXmlSample } = require("../lib/havkar-finance-einvoice.cjs");
const policy = require("../lib/havkar-giovanni-forfettario-policy.cjs");

const outDir = process.argv[2] || "fixtures/forfettario-samples";
fs.mkdirSync(outDir, { recursive: true });

const amountCents = 799;
const sample = buildFatturaPaXmlSample({
  amount_cents: amountCents,
  document_number: "SAMPLE-AI-PLUS-1",
  issue_date: "2026-12-18",
  with_bollo: false,
  description: "HAVKAR AI Plus — abbonamento mensile (SAMPLE_TEST_ONLY)"
});

const xmlPath = path.join(outDir, "sample-ai-plus-subscription.xml");
const metaPath = path.join(outDir, "sample-ai-plus-subscription.meta.json");
fs.writeFileSync(xmlPath, sample.xml || sample, "utf8");
fs.writeFileSync(metaPath, JSON.stringify({
  ok: true,
  sample_only: true,
  never_submit_to_sdi: true,
  product: "havkar_ai_plus_monthly",
  list_price_eur: 7.99,
  amount_cents: amountCents,
  regime: policy.REGIME || policy.regime || { fatturapa_code: "RF19" },
  giovanni_reply_dates: ["2026-12-12", "2026-12-14"],
  production_gates: {
    tax_invoicing_enabled: false,
    sdi_enabled: false,
    note: "Live issuance remains OFF until Owner arms gates after accountant confirmation flags."
  },
  xml_path: xmlPath
}, null, 2));

console.log(JSON.stringify({ ok: true, xml_path: xmlPath, meta_path: metaPath }, null, 2));
