-- MAD Group - security follow-up (apply through Lovable: "run this as a new database migration").
-- Found by the RLS suite in database/tests. Safe to re-run.

-- display_names turned any ACTIVE account into a name directory. An account with no role at all
-- (for example one created through an open sign-up form) must not be able to resolve user IDs to names.
CREATE OR REPLACE FUNCTION public.display_names(_ids uuid[]) RETURNS TABLE (id uuid, full_name text, full_name_ar text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT p.id, p.full_name, p.full_name_ar
  FROM public.profiles p
  WHERE p.id = ANY(_ids)
    AND public.is_active_user((select auth.uid()))
    AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()));
$f$;
REVOKE EXECUTE ON FUNCTION public.display_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.display_names(uuid[]) TO authenticated, service_role;
