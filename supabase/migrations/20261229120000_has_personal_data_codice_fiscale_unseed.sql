-- Additive follow-up: do not leave owner Codice Fiscale seeded from the public git tree.
-- Does NOT arm tax_invoicing, SdI, or accountant approval.
-- Applied only after Owner/coordinator approval (not part of phase-1 agent apply).

UPDATE public.havkar_finance_issuance_gates
SET
  codice_fiscale_published = NULL,
  updated_at = now()
WHERE id = true;