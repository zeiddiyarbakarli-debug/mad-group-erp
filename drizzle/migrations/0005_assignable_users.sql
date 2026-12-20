CREATE OR REPLACE FUNCTION public.assignable_users() RETURNS TABLE (id uuid, full_name text, full_name_ar text, role public.app_role) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT p.id, p.full_name, p.full_name_ar, ur.role FROM public.profiles p JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE ur.role IN ('site_engineer','contractor','craftsman') AND p.active AND p.deleted_at IS NULL AND public.is_office_staff((select auth.uid()))
  ORDER BY p.full_name; $f$;
REVOKE EXECUTE ON FUNCTION public.assignable_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assignable_users() TO authenticated, service_role;