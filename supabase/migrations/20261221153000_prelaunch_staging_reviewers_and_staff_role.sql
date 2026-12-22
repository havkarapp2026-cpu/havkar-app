-- Staging-first. Do not apply to Production until a complete backup exists.
-- Adds the accommodation reviewer table used by the page gate, and lets
-- havkar_session_role return staff or support. Does not delete records.

CREATE TABLE IF NOT EXISTS public.accommodation_reviewers (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.accommodation_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accommodation_reviewers FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.accommodation_reviewers FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.accommodation_reviewers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.accommodation_reviewers TO service_role;

DROP POLICY IF EXISTS accommodation_reviewers_select_self ON public.accommodation_reviewers;
CREATE POLICY accommodation_reviewers_select_self
  ON public.accommodation_reviewers
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION havkar_private.caller_has_assigned_role(p_role text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  actor uuid := auth.uid();
  generation bigint := havkar_private.jwt_role_generation();
BEGIN
  IF actor IS NULL OR generation IS NULL OR p_role IS NULL THEN
    RETURN false;
  END IF;
  IF NOT havkar_private.session_is_live(actor) THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM havkar_private.owner_identity owner_row
    WHERE owner_row.singleton AND owner_row.user_id = actor
  ) THEN
    RETURN false;
  END IF;
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') IS DISTINCT FROM p_role THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM havkar_private.role_assignments assignment
    WHERE assignment.user_id = actor
      AND assignment.role = p_role
      AND assignment.role_generation = generation
  );
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION havkar_private.caller_is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT havkar_private.caller_has_assigned_role('staff');
$$;

CREATE OR REPLACE FUNCTION havkar_private.caller_is_support()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT havkar_private.caller_has_assigned_role('support');
$$;

REVOKE ALL ON FUNCTION havkar_private.caller_has_assigned_role(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION havkar_private.caller_is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION havkar_private.caller_is_support() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION havkar_private.caller_has_assigned_role(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION havkar_private.caller_is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION havkar_private.caller_is_support() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.havkar_session_role()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF havkar_private.caller_is_owner() THEN
    RETURN 'owner';
  END IF;
  IF havkar_private.caller_is_admin() THEN
    RETURN 'admin';
  END IF;
  IF havkar_private.caller_is_staff() THEN
    RETURN 'staff';
  END IF;
  IF havkar_private.caller_is_support() THEN
    RETURN 'support';
  END IF;
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN 'user';
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_session_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_session_role() TO authenticated;
