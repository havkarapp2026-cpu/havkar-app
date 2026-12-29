-- Staging-only Auth repair.
-- GoTrue FindUserByID requires auth.users.instance_id = 00000000-0000-0000-0000-000000000000.
-- A NULL instance_id leaves an existing row invisible to Auth Admin and returns 404 user_not_found.
-- confirmation_token, recovery_token, email_change_token_new, and email_change are scanned as text.
-- NULL values in those columns can make a visible Auth row fail to load.
-- Safe to re-run. Does not change rows that already have the nil instance id and empty-safe tokens.
-- Do not apply this file to Production.
-- Do not place this file in supabase/migrations.

update auth.users
set
  instance_id = coalesce(instance_id, '00000000-0000-0000-0000-000000000000'),
  confirmation_token = coalesce(confirmation_token, ''),
  recovery_token = coalesce(recovery_token, ''),
  email_change_token_new = coalesce(email_change_token_new, ''),
  email_change = coalesce(email_change, '')
where instance_id is null
   or confirmation_token is null
   or recovery_token is null
   or email_change_token_new is null
   or email_change is null;
