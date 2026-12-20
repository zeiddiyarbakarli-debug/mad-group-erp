/*
# Phase 1.5 — Security hardening (Section A) + Phase 2/3 prep (Section E)

1. change_orders policy fix (A.1)
- Old policies referenced bare `unit_id` inside the EXISTS subquery over `unit_clients`,
  which Postgres resolved to `uc.unit_id` — a tautology (any linked client could read/update
  all change orders). Recreated with `change_orders.unit_id` explicitly qualified.

2. Blueprint permissions (A.2)
- Old `blueprints_update` allowed anyone passing can_access_unit. Recreated: only
  super_admin / engineering_supervisor, or the linked client (approval + comment only).
- New `guard_blueprint_update` trigger: contractor/craftsman cannot modify blueprints at all;
  clients cannot touch file/metadata fields.

3. Task/snag guards (A.3)
- `guard_assigned_task_update`: contractor/craftsman restricted to status/notes; site_engineer
  updating their own task restricted to status/notes (no weights/assignee/title changes).
- New snag guard: assignee can only update status, not reassign or edit titles/dates.

4. Storage (A.4)
- Created private buckets `project-files` and `site-photos` with 25 MB limit and
  pdf/png/jpeg/svg MIME allowlist. Row-level driven storage policies; clients only see
  is_client_visible photos.

5. Payments overdue (A.5)
- `payments_status` view (security_invoker) computes overdue dynamically from due_date.
- Demoted the stale stored 'overdue' value: seeded rows normalized to 'pending'.

6. Realtime (B)
- Added the operational tables to the supabase_realtime publication.

7. Phase 2/3 prep (E)
- `app_settings` (jsonb, readable by all authenticated, writable by super_admin).
- `stage_templates` + `stage_template_tasks`, RLS-locked to super_admin.
- `audit_trigger()` function attachable to any table (writes audit_logs).
- `contractor_payable` view: payable per contractor/unit for done tasks not in approved extracts.
*/
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. change_orders policies (qualified)
-- ============================================================
DROP POLICY IF EXISTS change_orders_select ON public.change_orders;
CREATE POLICY change_orders_select ON public.change_orders FOR SELECT TO authenticated
  USING (
    public.is_office_staff((select auth.uid()))
    OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = change_orders.unit_id AND uc.client_id = (select auth.uid()))
  );

DROP POLICY IF EXISTS change_orders_update ON public.change_orders;
CREATE POLICY change_orders_update ON public.change_orders FOR UPDATE TO authenticated
  USING (
    public.has_role((select auth.uid()), 'super_admin')
    OR public.has_role((select auth.uid()), 'engineering_supervisor')
    OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = change_orders.unit_id AND uc.client_id = (select auth.uid()))
  )
  WITH CHECK (
    public.has_role((select auth.uid()), 'super_admin')
    OR public.has_role((select auth.uid()), 'engineering_supervisor')
    OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = change_orders.unit_id AND uc.client_id = (select auth.uid()))
  );

-- ============================================================
-- 2. Blueprint policies + guard
-- ============================================================
DROP POLICY IF EXISTS blueprints_update ON public.blueprints;
CREATE POLICY blueprints_update ON public.blueprints FOR UPDATE TO authenticated
  USING (
    public.has_role((select auth.uid()), 'super_admin')
    OR public.has_role((select auth.uid()), 'engineering_supervisor')
    OR (
      public.has_role((select auth.uid()), 'client')
      AND EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = blueprints.unit_id AND uc.client_id = (select auth.uid()))
    )
  )
  WITH CHECK (
    public.has_role((select auth.uid()), 'super_admin')
    OR public.has_role((select auth.uid()), 'engineering_supervisor')
    OR (
      public.has_role((select auth.uid()), 'client')
      AND EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = blueprints.unit_id AND uc.client_id = (select auth.uid()))
    )
  );

CREATE OR REPLACE FUNCTION public.guard_blueprint_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := (select auth.uid());
BEGIN
  IF public.has_role(caller, 'contractor') OR public.has_role(caller, 'craftsman') THEN
    RAISE EXCEPTION 'Contractors and craftsmen cannot modify blueprints';
  END IF;
  IF public.has_role(caller, 'client') THEN
    IF NEW.unit_id IS DISTINCT FROM OLD.unit_id
      OR NEW.title_ar IS DISTINCT FROM OLD.title_ar OR NEW.title_en IS DISTINCT FROM OLD.title_en
      OR NEW.discipline IS DISTINCT FROM OLD.discipline OR NEW.version IS DISTINCT FROM OLD.version
      OR NEW.file_name IS DISTINCT FROM OLD.file_name OR NEW.file_path IS DISTINCT FROM OLD.file_path
      OR NEW.mime_type IS DISTINCT FROM OLD.mime_type OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
      RAISE EXCEPTION 'Clients may only update approval status and comments';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS blueprint_client_guard ON public.blueprints;
CREATE TRIGGER blueprint_client_guard BEFORE UPDATE ON public.blueprints
  FOR EACH ROW EXECUTE FUNCTION public.guard_blueprint_update();

-- ============================================================
-- 3. Task + snag guards
-- ============================================================
CREATE OR REPLACE FUNCTION public.guard_assigned_task_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := (select auth.uid());
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = caller AND role IN ('contractor','craftsman'))
     OR (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = caller AND role = 'site_engineer')
         AND OLD.assignee_id IS NOT DISTINCT FROM caller) THEN
    IF NEW.stage_id IS DISTINCT FROM OLD.stage_id OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id
      OR NEW.title_ar IS DISTINCT FROM OLD.title_ar OR NEW.title_en IS DISTINCT FROM OLD.title_en
      OR NEW.completion_weight IS DISTINCT FROM OLD.completion_weight OR NEW.due_date IS DISTINCT FROM OLD.due_date THEN
      RAISE EXCEPTION 'Field roles may only update task status and notes';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS assigned_task_guard ON public.tasks;
CREATE TRIGGER assigned_task_guard BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.guard_assigned_task_update();

CREATE OR REPLACE FUNCTION public.guard_snag_assignee_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := (select auth.uid());
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = caller AND role IN ('contractor','craftsman')) THEN
    IF NEW.assignee_id IS DISTINCT FROM OLD.assignee_id OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
      OR NEW.title_ar IS DISTINCT FROM OLD.title_ar OR NEW.title_en IS DISTINCT FROM OLD.title_en
      OR NEW.due_date IS DISTINCT FROM OLD.due_date THEN
      RAISE EXCEPTION 'Assigned users may only update snag status';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS snag_assignee_guard ON public.snag_items;
CREATE TRIGGER snag_assignee_guard BEFORE UPDATE ON public.snag_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_snag_assignee_update();

-- ============================================================
-- 4. Storage buckets + policies
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('project-files','project-files', false, 26214400, ARRAY['application/pdf','image/png','image/jpeg','image/jpg','image/svg+xml']),
  ('site-photos','site-photos', false, 26214400, ARRAY['application/pdf','image/png','image/jpeg','image/jpg','image/svg+xml'])
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types, public = false;

DROP POLICY IF EXISTS "project-files read" ON storage.objects;
CREATE POLICY "project-files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'project-files' AND EXISTS (
    SELECT 1 FROM public.blueprints b
    WHERE b.file_path = storage.objects.name AND public.can_access_unit((select auth.uid()), b.unit_id)));

DROP POLICY IF EXISTS "project-files upload" ON storage.objects;
CREATE POLICY "project-files upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'project-files' AND public.is_office_staff((select auth.uid())));

DROP POLICY IF EXISTS "project-files cleanup" ON storage.objects;
CREATE POLICY "project-files cleanup" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'project-files' AND (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor')));

DROP POLICY IF EXISTS "site-photos read" ON storage.objects;
CREATE POLICY "site-photos read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'site-photos' AND EXISTS (
    SELECT 1 FROM public.site_photos p
    WHERE p.file_path = storage.objects.name
      AND public.can_access_unit((select auth.uid()), p.unit_id)
      AND (p.is_client_visible OR public.is_office_staff((select auth.uid())) OR p.uploaded_by = (select auth.uid()))));

-- Site engineers and craftsmen upload directly into their unit folders.
DROP POLICY IF EXISTS "site-photos upload" ON storage.objects;
CREATE POLICY "site-photos upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'site-photos' AND (public.is_office_staff((select auth.uid())) OR public.has_role((select auth.uid()), 'craftsman')));

DROP POLICY IF EXISTS "site-photos cleanup" ON storage.objects;
CREATE POLICY "site-photos cleanup" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'site-photos' AND (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor')));

-- ============================================================
-- 5. Payments computed status
-- ============================================================
UPDATE public.payments SET status = 'pending' WHERE status = 'overdue';

CREATE OR REPLACE VIEW public.payments_status
WITH (security_invoker = true) AS
SELECT p.*,
  CASE
    WHEN p.status = 'paid' THEN 'paid'
    WHEN p.due_date < current_date THEN 'overdue'
    ELSE 'pending'
  END::text AS computed_status
FROM public.payments p;

GRANT SELECT ON public.payments_status TO authenticated;

-- ============================================================
-- 6. Realtime
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.stages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.blueprints;
ALTER PUBLICATION supabase_realtime ADD TABLE public.change_orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.snag_items;
ALTER PUBLICATION supabase_realtime ADD TABLE public.site_photos;
ALTER PUBLICATION supabase_realtime ADD TABLE public.unit_clients;

-- ============================================================
-- 7. Phase 2/3 prep (Section E)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.app_settings TO authenticated;

DROP POLICY IF EXISTS app_settings_select ON public.app_settings;
CREATE POLICY app_settings_select ON public.app_settings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS app_settings_insert ON public.app_settings;
CREATE POLICY app_settings_insert ON public.app_settings FOR INSERT TO authenticated
  WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS app_settings_update ON public.app_settings;
CREATE POLICY app_settings_update ON public.app_settings FOR UPDATE TO authenticated
  USING (public.has_role((select auth.uid()), 'super_admin'))
  WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS app_settings_delete ON public.app_settings;
CREATE POLICY app_settings_delete ON public.app_settings FOR DELETE TO authenticated
  USING (public.has_role((select auth.uid()), 'super_admin'));

CREATE TABLE IF NOT EXISTS public.stage_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL, name_en text NOT NULL,
  kind public.stage_kind NOT NULL DEFAULT 'finishing',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.stage_template_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.stage_templates(id) ON DELETE CASCADE,
  title_ar text NOT NULL, title_en text NOT NULL,
  completion_weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (completion_weight > 0),
  sort_order integer NOT NULL DEFAULT 0
);
ALTER TABLE public.stage_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_template_tasks ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stage_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stage_template_tasks TO authenticated;

DROP POLICY IF EXISTS stage_templates_select ON public.stage_templates;
CREATE POLICY stage_templates_select ON public.stage_templates FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_templates_insert ON public.stage_templates;
CREATE POLICY stage_templates_insert ON public.stage_templates FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_templates_update ON public.stage_templates;
CREATE POLICY stage_templates_update ON public.stage_templates FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_templates_delete ON public.stage_templates;
CREATE POLICY stage_templates_delete ON public.stage_templates FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_template_tasks_select ON public.stage_template_tasks;
CREATE POLICY stage_template_tasks_select ON public.stage_template_tasks FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_template_tasks_insert ON public.stage_template_tasks;
CREATE POLICY stage_template_tasks_insert ON public.stage_template_tasks FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_template_tasks_update ON public.stage_template_tasks;
CREATE POLICY stage_template_tasks_update ON public.stage_template_tasks FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS stage_template_tasks_delete ON public.stage_template_tasks;
CREATE POLICY stage_template_tasks_delete ON public.stage_template_tasks FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));

CREATE OR REPLACE FUNCTION public.audit_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  record_old jsonb;
  record_new jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    record_old := to_jsonb(OLD); record_new := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    record_old := NULL; record_new := to_jsonb(NEW);
  ELSE
    record_old := to_jsonb(OLD); record_new := to_jsonb(NEW);
  END IF;
  INSERT INTO public.audit_logs (actor_id, entity_type, entity_id, action, old_values, new_values)
  VALUES ((select auth.uid()), TG_TABLE_NAME, COALESCE(NEW.id, OLD.id)::uuid, lower(TG_OP), record_old, record_new);
  RETURN COALESCE(NEW, OLD);
END; $$;

REVOKE EXECUTE ON FUNCTION public.audit_trigger() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_trigger() TO authenticated, service_role;

-- Attach audit to admin-managed content tables (writes audit_logs rows via DB trigger).
CREATE TRIGGER audit_projects AFTER INSERT OR UPDATE OR DELETE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_units AFTER INSERT OR UPDATE OR DELETE ON public.units FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_payments AFTER INSERT OR UPDATE OR DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

CREATE OR REPLACE VIEW public.contractor_payable
WITH (security_invoker = true) AS
SELECT t.assignee_id AS contractor_id,
       s.unit_id,
       s.project_id,
       SUM(CASE WHEN tc.contractor_rate_usd IS NOT NULL THEN t.completion_weight * tc.contractor_rate_usd ELSE 0 END) AS payable_usd,
       SUM(CASE WHEN tc.contractor_rate_syp IS NOT NULL THEN t.completion_weight * tc.contractor_rate_syp ELSE 0 END) AS payable_syp,
       COUNT(*) AS task_count
FROM public.tasks t
JOIN public.stages s ON s.id = t.stage_id
LEFT JOIN public.task_costs tc ON tc.task_id = t.id
WHERE t.status = 'done'
  AND NOT EXISTS (
    SELECT 1 FROM public.contractor_extract_items cei
    JOIN public.contractor_extracts ce ON ce.id = cei.extract_id AND ce.status IN ('approved','paid')
    WHERE cei.task_id = t.id)
GROUP BY t.assignee_id, s.unit_id, s.project_id;

GRANT SELECT ON public.contractor_payable TO authenticated;
