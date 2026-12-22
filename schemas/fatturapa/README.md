# Official FatturaPA / FPR12 XSD (bundled)

Bundled for **offline** structural schema validation. Not a substitute for SdI acceptance.

| File | Source | Version | Notes |
|------|--------|---------|-------|
| `FatturaPA_VFPR12_v1.2.3.xsd` | [fatturapa.gov.it](https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Schema_VFPR12_v1.2.3.xsd) | **1.2.3** | Live/default Fattura ordinaria FPR12 — documentation valid from **1 April 2025** until **10 January 2027** |
| `FatturaPA_VFPR12_v1.2.4.xsd` | [fatturapa.gov.it](https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.5/Schema_VFPR12_v1.2.4.xsd) | **1.2.4** | Isolated compatibility only. Official documentation valid from **11 January 2027**. Not the live issuance schema before that date. |
| `xmldsig-core-schema.xsd` | [W3C](http://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd) | 2002-02-12 | Imported by the AdE schema |

Local change only: `xs:import` `schemaLocation` pointed at the bundled `xmldsig-core-schema.xsd` so `xmllint` validates offline.

Default validator remains **1.2.3**. Do not switch live issuance to 1.2.4 before 11 January 2027.

Do **not** treat XSD pass as SdI `RC` / acceptance.
