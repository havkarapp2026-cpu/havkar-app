/* HAVKAR operator / contact configuration.
   Public pages may show support + info emails and business phone on Support.
   SORAN is the confidential owner mailbox for investment / ownership talks.
   Personal Gmail addresses must never appear on public HAVKAR pages.
   Bank account / IBAN / BIC must never appear on public pages or in this file. */
window.HAVKAR_OPERATOR = {
  legalEntityName: "HAVKAR DI JALILNIA AMIR",
  /* Visura owner order (surname first). */
  legalName: "JALILNIA AMIR",
  legalForm: "impresa_individuale",
  impresaStatus: "active",
  primaryOwnerUserId: "9b34b0bb-271a-49ee-aeb7-a9d28be06a06",
  /* Owner login email is never published on client pages. */
  primaryOwnerEmail: "",
  infoEmail: "info@havkar.online",
  supportEmail: "support@havkar.online",
  soranEmail: "soran@havkar.online",
  soranEmailStatus: "configured_public_contact",
  businessPhone: "+39 334 263 2863",
  businessPhoneTel: "+393342632863",
  /* Official Visura Camerale 17/11/2026 (Owner-verified) + HAS-91 identity sync.
     Partita IVA / REA / PEC / ATECO / address / registry dates synced.
     Codice Fiscale is intentionally NOT published in this public
     client file (server finance gates + OPERATOR_DEFAULTS only).
     AA9/12 forfettario declaration is server/gates only — not a public tax claim. */
  registrationNumber: "KR234170",
  registeredAddress:
    "VIA FRANCESCO ANTONIO LUCIFERO 40, 88900 CROTONE (KR), ITALIA",
  registeredCountry: "IT",
  partitaIva: "04086440791",
  reaNumber: "KR-234170",
  pecEmail: "amirjalilnia@pec.it",
  atecoPrimary: "63.91.00",
  atecoSecondary: [
    "47.91.10",
    "47.91.20",
    "55.40.00",
    "62.10.00",
    "63.10.10",
    "73.11.02"
  ],
  taxStartDate: "2026-10-21",
  activityStartDate: "2026-10-30",
  companyRegistrationDate: "2026-11-03",
  visuraExtractDate: "2026-11-17",
  chamberRegistrationStatus:
    "visura_camerale_official_2026-11-17_has91_identity_aa9_owner_declared",
  /* Personal Owner Gmail addresses / Codice Fiscale are never listed in public client config. */
  hidePersonalEmails: []
};
