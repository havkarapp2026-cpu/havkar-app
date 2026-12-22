import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const imap = require("../lib/havkar-aruba-pec-imap.cjs");

test("postal PEC receipts are not classified as official SdI esiti", () => {
  const acc = imap.classifyPecOrSdiHeader({
    subject: "ACCETTAZIONE: Invio fattura",
    from: "posta-certificata@pec.aruba.it"
  });
  assert.equal(acc.kind, "pec_accettazione");
  assert.equal(acc.receipt_layer, "pec_postal");
  assert.equal(acc.receipt_code, null);
  assert.equal(acc.ingest_as_sdi_esito, false);

  const delivered = imap.classifyPecOrSdiHeader({
    subject: "POSTA CERTIFICATA: avvenuta consegna",
    from: "posta-certificata@pec.aruba.it"
  });
  assert.equal(delivered.kind, "pec_avvenuta_consegna");
  assert.equal(delivered.receipt_layer, "pec_postal");
  assert.equal(delivered.receipt_code, null);
  assert.equal(delivered.ingest_as_sdi_esito, false);

  const failed = imap.classifyPecOrSdiHeader({
    subject: "POSTA CERTIFICATA: mancata consegna",
    from: "posta-certificata@pec.aruba.it"
  });
  assert.equal(failed.kind, "pec_mancata_consegna");
  assert.equal(failed.receipt_code, null);
  assert.equal(failed.ingest_as_sdi_esito, false);
});

test("SdI PEC wrapper subjects map to official FPR12 receipts", () => {
  const rc = imap.classifyPecOrSdiHeader({
    subject: "POSTA CERTIFICATA: Ricevuta di consegna",
    from: "sdi01@pec.fatturapa.it"
  });
  assert.equal(rc.kind, "sdi_esito_rc");
  assert.equal(rc.receipt_code, "RC");
  assert.equal(rc.invoice_flow, "FPR12");
  assert.equal(rc.ingest_as_sdi_esito, false);

  const ns = imap.classifyPecOrSdiHeader({
    subject: "POSTA CERTIFICATA: Notifica di scarto",
    from: "sdi01@pec.fatturapa.it"
  });
  assert.equal(ns.receipt_code, "NS");
  assert.equal(ns.ingest_as_sdi_esito, false);

  const mc = imap.classifyPecOrSdiHeader({
    subject: "POSTA CERTIFICATA: Mancata consegna",
    from: "sdi04@pec.fatturapa.it"
  });
  assert.equal(mc.kind, "sdi_esito_mc");
  assert.equal(mc.receipt_code, "MC");
  assert.equal(mc.ingest_as_sdi_esito, false);
});

test("official SdI filenames with underscore codes are recognized", () => {
  const rc = imap.classifyPecOrSdiHeader({
    subject: "POSTA CERTIFICATA: IT04086440791_00001_RC_001.xml",
    from: "sdi01@pec.fatturapa.it",
    file_name: "IT04086440791_00001_RC_001.xml"
  });
  assert.equal(rc.receipt_code, "RC");
  assert.equal(rc.ingest_as_sdi_esito, false);
});

test("FPA12 NE/DT/AT are not ingested as FPR12 delivery receipts", () => {
  for (const [subject, code] of [
    ["Notifica di esito NE", "NE"],
    ["Decorrenza termini DT", "DT"],
    ["Attestazione di avvenuta trasmissione AT", "AT"]
  ]) {
    const row = imap.classifyPecOrSdiHeader({
      subject: subject,
      from: "sdi01@pec.fatturapa.it"
    });
    assert.equal(row.receipt_code, code);
    assert.equal(row.invoice_flow, "FPA12");
    assert.equal(row.ingest_as_sdi_esito, false);
  }
});

test("SdI metadata MT is not treated as acceptance", () => {
  const mt = imap.classifyPecOrSdiHeader({
    subject: "File dei metadati",
    from: "sdi01@pec.fatturapa.it",
    file_name: "IT04086440791_00001_MT_001.xml"
  });
  assert.equal(mt.kind, "sdi_metadati");
  assert.equal(mt.receipt_code, null);
  assert.equal(mt.ingest_as_sdi_esito, false);
});
