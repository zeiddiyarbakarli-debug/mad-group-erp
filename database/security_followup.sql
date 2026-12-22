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

-- ============================================================================
-- Round 2 (Lovable security scan findings). Safe to re-run.
-- ============================================================================

-- 1. Role helpers must not let a client, contractor or craftsman ask "what role does user X have?".
--    A caller may always ask about themselves; office staff may ask about anyone (they can already read
--    profiles); internal calls with no JWT (service role, triggers) are unaffected.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT (_user_id = (select auth.uid()) OR (select auth.uid()) IS NULL OR EXISTS (SELECT 1 FROM public.user_roles cr WHERE cr.user_id = (select auth.uid()) AND cr.role IN ('super_admin','accountant','engineering_supervisor','site_engineer'))) AND EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role = _role AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_office_staff(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT (_user_id = (select auth.uid()) OR (select auth.uid()) IS NULL OR EXISTS (SELECT 1 FROM public.user_roles cr WHERE cr.user_id = (select auth.uid()) AND cr.role IN ('super_admin','accountant','engineering_supervisor','site_engineer'))) AND EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','accountant','engineering_supervisor','site_engineer') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_manager(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT (_user_id = (select auth.uid()) OR (select auth.uid()) IS NULL OR EXISTS (SELECT 1 FROM public.user_roles cr WHERE cr.user_id = (select auth.uid()) AND cr.role IN ('super_admin','accountant','engineering_supervisor','site_engineer'))) AND EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','engineering_supervisor') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_finance(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT (_user_id = (select auth.uid()) OR (select auth.uid()) IS NULL OR EXISTS (SELECT 1 FROM public.user_roles cr WHERE cr.user_id = (select auth.uid()) AND cr.role IN ('super_admin','accountant','engineering_supervisor','site_engineer'))) AND EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','accountant') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_active_user(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT (_user_id = (select auth.uid()) OR (select auth.uid()) IS NULL OR EXISTS (SELECT 1 FROM public.user_roles cr WHERE cr.user_id = (select auth.uid()) AND cr.role IN ('super_admin','accountant','engineering_supervisor','site_engineer'))) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id AND p.active AND p.deleted_at IS NULL); $f$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role), public.is_office_staff(uuid), public.is_manager(uuid), public.is_finance(uuid), public.is_active_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role), public.is_office_staff(uuid), public.is_manager(uuid), public.is_finance(uuid), public.is_active_user(uuid) TO authenticated, service_role;

-- 2. Files in project-files: each branch now carries its own check instead of relying on the
--    visibility of another table, so the rule cannot widen if one of those tables' policies changes.
DROP POLICY IF EXISTS project_files_select ON storage.objects;
CREATE POLICY project_files_select ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'project-files' AND (
    EXISTS (SELECT 1 FROM public.blueprints b WHERE b.file_path = objects.name AND public.can_access_unit((select auth.uid()), b.unit_id))
    OR EXISTS (SELECT 1 FROM public.file_attachments a WHERE a.file_path = objects.name
               AND public.attachment_access((select auth.uid()), a.entity_type, a.entity_id, false))
    OR EXISTS (SELECT 1 FROM public.legal_documents l WHERE l.file_path = objects.name
               AND public.module_allowed((select auth.uid()), 'legal')
               AND (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')
                    OR (l.shared_with_client AND l.is_current AND l.unit_id IS NOT NULL AND public.is_unit_client((select auth.uid()), l.unit_id))))
    OR (owner_id = ((select auth.uid()))::text AND public.is_active_user((select auth.uid())))
  )
);

-- 3. A deactivated or removed account can no longer edit even its own profile row.
DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING ((id = (select auth.uid()) AND public.is_active_user((select auth.uid()))) OR public.has_role((select auth.uid()), 'super_admin'))
  WITH CHECK ((id = (select auth.uid()) AND public.is_active_user((select auth.uid()))) OR public.has_role((select auth.uid()), 'super_admin'));

-- 4. attachment_access only answers for the signed-in caller (no probing other people's access), and the
--    petty-cash branch is plain SQL instead of dynamic SQL.
CREATE OR REPLACE FUNCTION public.attachment_access(_user_id uuid, _entity_type text, _entity_id uuid, _write boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
DECLARE ok boolean := false;
BEGIN
  IF (select auth.uid()) IS NOT NULL AND _user_id IS DISTINCT FROM (select auth.uid()) THEN RETURN false; END IF;
  IF NOT public.is_active_user(_user_id) THEN RETURN false; END IF;
  IF _entity_type = 'ledger' THEN
    ok := public.is_finance(_user_id) AND public.module_allowed(_user_id, 'ledger');
  ELSIF _entity_type = 'supplier_bill' THEN
    ok := public.is_finance(_user_id) AND public.module_allowed(_user_id, 'suppliers');
  ELSIF _entity_type = 'change_order' THEN
    IF _write THEN ok := public.is_manager(_user_id);
    ELSE SELECT public.is_manager(_user_id) OR public.has_role(_user_id, 'accountant') OR (c.workflow_status <> 'draft' AND public.is_unit_client(_user_id, c.unit_id))
      INTO ok FROM public.change_orders c WHERE c.id = _entity_id; END IF;
    ok := COALESCE(ok, false) AND public.module_allowed(_user_id, 'change_orders');
  ELSIF _entity_type = 'quotation' THEN
    IF _write THEN ok := public.has_role(_user_id, 'super_admin');
    ELSE SELECT public.has_role(_user_id, 'super_admin') OR public.has_role(_user_id, 'accountant') OR (q.client_id = _user_id AND q.status <> 'draft')
      INTO ok FROM public.quotations q WHERE q.id = _entity_id; END IF;
    ok := COALESCE(ok, false) AND public.module_allowed(_user_id, 'quotations');
  ELSIF _entity_type = 'petty_cash' THEN
    ok := public.is_finance(_user_id)
       OR (NOT _write AND public.has_role(_user_id, 'engineering_supervisor'))
       OR EXISTS (SELECT 1 FROM public.petty_cash_logs l WHERE l.id = _entity_id AND l.holder_id = _user_id);
    ok := COALESCE(ok, false) AND public.module_allowed(_user_id, 'petty_cash');
  ELSIF _entity_type = 'stock_movement' THEN
    ok := public.is_office_staff(_user_id) AND public.module_allowed(_user_id, 'materials');
  END IF;
  RETURN COALESCE(ok, false);
END; $f$;
REVOKE EXECUTE ON FUNCTION public.attachment_access(uuid, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attachment_access(uuid, text, uuid, boolean) TO authenticated, service_role;

-- 5. Petty cash: an expense entered by someone who is not finance waits for approval unless a limit
--    is configured for that currency AND the amount is within it. (Before, a missing limit meant "approved".)
CREATE OR REPLACE FUNCTION public.guard_petty_cash() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE cap numeric;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(current_setting('app.purge', true), '') = 'on' OR COALESCE(current_setting('app.log_op', true), '') = 'workflow' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'LEDGER_IMMUTABLE' USING ERRCODE = 'P0001'; END IF;
  NEW.recorded_by := auth.uid(); NEW.voided_at := NULL; NEW.voided_by := NULL; NEW.void_reason := NULL; NEW.approved_by := NULL; NEW.approved_at := NULL;
  IF NEW.holder_id IS NULL THEN RAISE EXCEPTION 'HOLDER_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF NEW.amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001'; END IF;
  NEW.status := 'approved';
  IF NEW.entry_type = 'expense' AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    SELECT (value ->> NEW.currency::text)::numeric INTO cap FROM public.app_settings WHERE key = 'finance.petty_cash_approval_limit';
    IF cap IS NULL THEN
      IF NOT public.is_finance(auth.uid()) THEN NEW.status := 'pending'; END IF;
    ELSIF NEW.amount > cap THEN NEW.status := 'pending';
    END IF;
  END IF;
  RETURN NEW;
END; $f$;
-- ---------------------------------------------------------------------------
-- Explicit API-role grants. New Supabase projects do NOT auto-grant table
-- privileges to anon/authenticated, so RLS-protected tables fail with
-- "permission denied" until these run. RLS still decides which rows are visible.
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
