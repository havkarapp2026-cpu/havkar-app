/* HAVKAR operator / contact configuration.
   Public pages may show support + info emails and business phone on Support.
   SORAN is the confidential owner mailbox for investment / ownership talks.
   Personal Gmail addresses must never appear on public HAVKAR pages.
   Bank account / IBAN / BIC must never appear on public pages or in this file. */
window.HAVKAR_OPERATOR = {
  legalEntityName: "HAVKAR DI JALILNIA AMIR",
  legalName: "Amir Jalilnia",
  legalForm: "impresa_individuale",
  primaryOwnerUserId: "9b34b0bb-271a-49ee-aeb7-a9d28be06a06",
  /* Owner login email is never published on client pages. */
  primaryOwnerEmail: "",
  infoEmail: "info@havkar.online",
  supportEmail: "support@havkar.online",
  soranEmail: "soran@havkar.online",
  soranEmailStatus: "configured_public_contact",
  businessPhone: "+39 334 263 2863",
  businessPhoneTel: "+393342632863",
  /* From Official Visura Camerale 17/11/2026 (Owner-verified) + prior Chamber fields.
     Registration number matches REA KR-234170. Partita IVA / REA / PEC / ATECO
     synced HAS-70. Codice Fiscale is intentionally NOT published in this public
     client file (server finance gates + OPERATOR_DEFAULTS only). */
  registrationNumber: "KR234170",
  registeredAddress: "Francesco Antonio Lucifero 40, 88900 Crotone, Italy",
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
  chamberRegistrationStatus:
    "visura_camerale_official_2026-11-17_has70_pec_rea_partita_ateco",
  /* Personal Owner Gmail addresses / Codice Fiscale are never listed in public client config. */
  hidePersonalEmails: []
};
