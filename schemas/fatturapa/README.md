# Official FatturaPA / FPR12 XSD (bundled)

Bundled for **offline** structural schema validation. Not a substitute for SdI acceptance.

| File | Source | Version | Notes |
|------|--------|---------|-------|
| `FatturaPA_VFPR12_v1.2.3.xsd` | [fatturapa.gov.it](https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Schema_VFPR12_v1.2.3.xsd) | **1.2.3** | Fattura ordinaria FPR12 — documentation valid from **1 April 2025** (still current as of 2026-12-09; 1.2.4 applies from 2027-01-11) |
| `xmldsig-core-schema.xsd` | [W3C](http://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd) | 2002-02-12 | Imported by the AdE schema |

Local change only: `xs:import` `schemaLocation` pointed at the bundled `xmldsig-core-schema.xsd` so `xmllint` validates offline.

Do **not** treat XSD pass as SdI `RC` / acceptance.
