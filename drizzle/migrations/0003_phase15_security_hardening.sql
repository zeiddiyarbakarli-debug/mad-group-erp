-- ============ columns ============
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.units ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.snag_items ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.blueprints ADD COLUMN IF NOT EXISTS decided_by uuid, ADD COLUMN IF NOT EXISTS supersedes_id uuid REFERENCES public.blueprints(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS is_current boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS idx_blueprints_supersedes ON public.blueprints(supersedes_id);
ALTER TABLE public.site_photos ALTER COLUMN is_client_visible SET DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS idx_site_photos_file_path ON public.site_photos(file_path);
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS paid_fx_rate numeric(20,6), ADD COLUMN IF NOT EXISTS paid_by uuid, ADD COLUMN IF NOT EXISTS cancelled_at timestamptz, ADD COLUMN IF NOT EXISTS cancelled_by uuid, ADD COLUMN IF NOT EXISTS cancel_reason text, ADD COLUMN IF NOT EXISTS replaces_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_payments_replaces ON public.payments(replaces_payment_id);
COMMENT ON COLUMN public.payments.client_id IS 'DEPRECATED: client access is derived from unit_clients via unit_id';

UPDATE public.payments SET status = 'pending' WHERE status = 'overdue';
DO $do$ DECLARE c record; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.payments'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%status%' LOOP
    EXECUTE format('ALTER TABLE public.payments DROP CONSTRAINT %I', c.conname);
  END LOOP; END $do$;
ALTER TABLE public.payments ADD CONSTRAINT payments_status_allowed CHECK (status IN ('pending','paid','cancelled'));
ALTER TABLE public.payments ADD CONSTRAINT payments_amount_positive CHECK (amount > 0) NOT VALID;
ALTER TABLE public.payments ADD CONSTRAINT payments_fx_positive CHECK ((manual_fx_rate IS NULL OR manual_fx_rate > 0) AND (paid_fx_rate IS NULL OR paid_fx_rate > 0)) NOT VALID;
ALTER TABLE public.payments ADD CONSTRAINT payments_paid_has_date CHECK (status <> 'paid' OR paid_at IS NOT NULL) NOT VALID;

-- ============ restrictive dependencies ============
ALTER TABLE public.units DROP CONSTRAINT units_project_id_fkey, ADD CONSTRAINT units_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE RESTRICT;
ALTER TABLE public.stages DROP CONSTRAINT stages_project_id_fkey, ADD CONSTRAINT stages_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE RESTRICT;
ALTER TABLE public.stages DROP CONSTRAINT stages_unit_id_fkey, ADD CONSTRAINT stages_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;
ALTER TABLE public.unit_clients DROP CONSTRAINT unit_clients_unit_id_fkey, ADD CONSTRAINT unit_clients_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;
ALTER TABLE public.snag_items DROP CONSTRAINT snag_items_unit_id_fkey, ADD CONSTRAINT snag_items_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;
ALTER TABLE public.blueprints DROP CONSTRAINT blueprints_unit_id_fkey, ADD CONSTRAINT blueprints_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;
ALTER TABLE public.site_photos DROP CONSTRAINT site_photos_unit_id_fkey, ADD CONSTRAINT site_photos_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;
ALTER TABLE public.payments DROP CONSTRAINT payments_unit_id_fkey, ADD CONSTRAINT payments_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;
ALTER TABLE public.change_orders DROP CONSTRAINT change_orders_unit_id_fkey, ADD CONSTRAINT change_orders_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE RESTRICT;

-- ============ role helpers (all require an active account) ============
CREATE OR REPLACE FUNCTION public.is_active_user(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role = _role AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_office_staff(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','accountant','engineering_supervisor','site_engineer') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_manager(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','engineering_supervisor') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_finance(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','accountant') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_field_role(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.user_id = _user_id AND ur.role IN ('site_engineer','contractor','craftsman') AND p.active AND p.deleted_at IS NULL); $f$;
CREATE OR REPLACE FUNCTION public.is_unit_client(_user_id uuid, _unit_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT public.has_role(_user_id, 'client') AND EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = _unit_id AND uc.client_id = _user_id); $f$;
CREATE OR REPLACE FUNCTION public.can_access_unit(_user_id uuid, _unit_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT public.is_office_staff(_user_id)
    OR public.is_unit_client(_user_id, _unit_id)
    OR ((public.has_role(_user_id, 'contractor') OR public.has_role(_user_id, 'craftsman')) AND (
      EXISTS (SELECT 1 FROM public.tasks t JOIN public.stages s ON s.id = t.stage_id WHERE s.unit_id = _unit_id AND t.assignee_id = _user_id)
      OR EXISTS (SELECT 1 FROM public.snag_items sn WHERE sn.unit_id = _unit_id AND sn.assignee_id = _user_id))); $f$;
CREATE OR REPLACE FUNCTION public.display_names(_ids uuid[]) RETURNS TABLE (id uuid, full_name text, full_name_ar text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT p.id, p.full_name, p.full_name_ar FROM public.profiles p WHERE p.id = ANY(_ids) AND public.is_active_user((select auth.uid())); $f$;
REVOKE EXECUTE ON FUNCTION public.is_active_user(uuid), public.is_manager(uuid), public.is_finance(uuid), public.is_field_role(uuid), public.is_unit_client(uuid, uuid), public.display_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_user(uuid), public.is_manager(uuid), public.is_finance(uuid), public.is_field_role(uuid), public.is_unit_client(uuid, uuid), public.display_names(uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $f$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $f$;
DO $do$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','projects','units','stages','tasks','snag_items','blueprints','payments','change_orders'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS zz_set_updated_at ON public.%I', t);
    EXECUTE format('CREATE TRIGGER zz_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t);
  END LOOP; END $do$;

-- ============ accounts ============
CREATE OR REPLACE FUNCTION public.assert_other_super_admin(_excluding uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  PERFORM pg_advisory_xact_lock(884201);
  IF NOT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'super_admin' AND ur.user_id <> _excluding AND p.active AND p.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'LAST_SUPER_ADMIN' USING ERRCODE = 'P0001';
  END IF;
END; $f$;
REVOKE EXECUTE ON FUNCTION public.assert_other_super_admin(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_profile_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE caller uuid := auth.uid();
BEGIN
  IF NEW.id <> OLD.id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF caller IS NOT NULL AND NOT public.has_role(caller, 'super_admin') AND (NEW.active IS DISTINCT FROM OLD.active OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at) THEN
    RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  IF (OLD.active AND NOT NEW.active) OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) THEN
    IF caller = OLD.id THEN RAISE EXCEPTION 'CANNOT_DEACTIVATE_SELF' USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = OLD.id AND role = 'super_admin') THEN PERFORM public.assert_other_super_admin(OLD.id); END IF;
  END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS profile_guard ON public.profiles;
CREATE TRIGGER profile_guard BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();

CREATE OR REPLACE FUNCTION public.guard_role_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF OLD.role = 'super_admin' AND (TG_OP = 'DELETE' OR NEW.role <> 'super_admin' OR NEW.user_id <> OLD.user_id) THEN PERFORM public.assert_other_super_admin(OLD.user_id); END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS role_guard ON public.user_roles;
CREATE TRIGGER role_guard BEFORE UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.guard_role_change();

DROP POLICY IF EXISTS unit_clients_select ON public.unit_clients;
CREATE POLICY unit_clients_select ON public.unit_clients FOR SELECT TO authenticated USING ((client_id = (select auth.uid()) AND (select public.is_active_user((select auth.uid())))) OR (select public.is_office_staff((select auth.uid()))));

CREATE OR REPLACE FUNCTION public.link_client_to_unit(_client_id uuid, _unit_id uuid, _replace boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE new_id uuid;
BEGIN
  IF NOT public.has_role((select auth.uid()), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF NOT public.has_role(_client_id, 'client') THEN RAISE EXCEPTION 'NOT_A_CLIENT' USING ERRCODE = 'P0001'; END IF;
  PERFORM 1 FROM public.units WHERE id = _unit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNIT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.unit_clients WHERE unit_id = _unit_id AND client_id <> _client_id) THEN
    IF NOT _replace THEN RAISE EXCEPTION 'UNIT_ALREADY_LINKED' USING ERRCODE = 'P0001'; END IF;
    DELETE FROM public.unit_clients WHERE unit_id = _unit_id;
  END IF;
  DELETE FROM public.unit_clients WHERE client_id = _client_id AND unit_id <> _unit_id;
  INSERT INTO public.unit_clients (unit_id, client_id, linked_by) VALUES (_unit_id, _client_id, (select auth.uid()))
    ON CONFLICT (unit_id) DO UPDATE SET linked_by = EXCLUDED.linked_by RETURNING id INTO new_id;
  RETURN new_id;
END; $f$;
REVOKE EXECUTE ON FUNCTION public.link_client_to_unit(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_client_to_unit(uuid, uuid, boolean) TO authenticated;

-- ============ change orders ============
DROP POLICY IF EXISTS change_orders_select ON public.change_orders;
CREATE POLICY change_orders_select ON public.change_orders FOR SELECT TO authenticated USING ((select public.is_office_staff((select auth.uid()))) OR public.is_unit_client((select auth.uid()), change_orders.unit_id));
DROP POLICY IF EXISTS change_orders_update ON public.change_orders;
CREATE POLICY change_orders_update ON public.change_orders FOR UPDATE TO authenticated
  USING ((select public.is_manager((select auth.uid()))) OR public.is_unit_client((select auth.uid()), change_orders.unit_id))
  WITH CHECK ((select public.is_manager((select auth.uid()))) OR public.is_unit_client((select auth.uid()), change_orders.unit_id));
CREATE OR REPLACE FUNCTION public.guard_client_change_order_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE caller uuid := auth.uid(); keep text[] := ARRAY['status','decided_by','decided_at','updated_at'];
BEGIN
  IF caller IS NULL OR public.is_manager(caller) THEN RETURN NEW; END IF;
  IF (to_jsonb(OLD) - keep) <> (to_jsonb(NEW) - keep) OR OLD.status <> 'pending' OR NEW.status NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Clients may only decide pending change orders' USING ERRCODE = '42501';
  END IF;
  NEW.decided_by := caller; NEW.decided_at := now();
  RETURN NEW;
END; $f$;

-- ============ blueprints ============
DROP POLICY IF EXISTS blueprints_insert ON public.blueprints;
CREATE POLICY blueprints_insert ON public.blueprints FOR INSERT TO authenticated WITH CHECK ((select public.is_manager((select auth.uid()))));
DROP POLICY IF EXISTS blueprints_update ON public.blueprints;
CREATE POLICY blueprints_update ON public.blueprints FOR UPDATE TO authenticated
  USING ((select public.is_manager((select auth.uid()))) OR public.is_unit_client((select auth.uid()), blueprints.unit_id))
  WITH CHECK ((select public.is_manager((select auth.uid()))) OR public.is_unit_client((select auth.uid()), blueprints.unit_id));

CREATE OR REPLACE FUNCTION public.guard_blueprint_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE caller uuid := auth.uid(); keep text[] := ARRAY['status','client_comment','approved_at','decided_by','updated_at'];
BEGIN
  IF caller IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.uploaded_by := caller; NEW.status := 'pending'; NEW.approved_at := NULL; NEW.decided_by := NULL; NEW.is_current := true;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF NOT public.is_manager(caller) THEN
    IF NOT public.is_unit_client(caller, OLD.unit_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF (to_jsonb(OLD) - keep) <> (to_jsonb(NEW) - keep) THEN RAISE EXCEPTION 'Clients may only update approval status and comments' USING ERRCODE = '42501'; END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status <> 'pending' OR NEW.status NOT IN ('approved','rejected') OR NOT OLD.is_current) THEN
      RAISE EXCEPTION 'BLUEPRINT_NOT_PENDING' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.approved_at := CASE WHEN NEW.status = 'approved' THEN now() END;
    NEW.decided_by := CASE WHEN NEW.status = 'pending' THEN NULL ELSE caller END;
  ELSE
    NEW.approved_at := OLD.approved_at; NEW.decided_by := OLD.decided_by;
  END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS blueprint_client_guard ON public.blueprints;
DROP FUNCTION IF EXISTS public.guard_client_blueprint_update();
CREATE TRIGGER blueprint_guard BEFORE INSERT OR UPDATE ON public.blueprints FOR EACH ROW EXECUTE FUNCTION public.guard_blueprint_write();
CREATE OR REPLACE FUNCTION public.on_blueprint_version_added() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NEW.supersedes_id IS NOT NULL THEN UPDATE public.blueprints SET is_current = false WHERE id = NEW.supersedes_id AND unit_id = NEW.unit_id; END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER blueprint_version_added AFTER INSERT ON public.blueprints FOR EACH ROW EXECUTE FUNCTION public.on_blueprint_version_added();

DROP POLICY IF EXISTS blueprint_comments_insert ON public.blueprint_comments;
CREATE POLICY blueprint_comments_insert ON public.blueprint_comments FOR INSERT TO authenticated WITH CHECK (
  author_id = (select auth.uid())
  AND (NOT is_internal OR (select public.is_office_staff((select auth.uid()))))
  AND ((select public.is_office_staff((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'client')))
  AND EXISTS (SELECT 1 FROM public.blueprints b WHERE b.id = blueprint_comments.blueprint_id AND public.can_access_unit((select auth.uid()), b.unit_id)));
DROP POLICY IF EXISTS blueprint_comments_select ON public.blueprint_comments;
CREATE POLICY blueprint_comments_select ON public.blueprint_comments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.blueprints b WHERE b.id = blueprint_comments.blueprint_id AND public.can_access_unit((select auth.uid()), b.unit_id))
  AND (NOT is_internal OR (select public.is_office_staff((select auth.uid())))));

-- ============ tasks ============
CREATE TABLE public.task_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_id uuid,
  previous_status public.task_status,
  new_status public.task_status NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_task_activity_task ON public.task_activity(task_id, created_at DESC);
CREATE INDEX idx_task_activity_author ON public.task_activity(author_id);
GRANT SELECT ON public.task_activity TO authenticated;
GRANT ALL ON public.task_activity TO service_role;
ALTER TABLE public.task_activity ENABLE ROW LEVEL SECURITY;
CREATE POLICY task_activity_select ON public.task_activity FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_activity.task_id));

DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated USING ((select public.is_office_staff((select auth.uid()))) OR (assignee_id = (select auth.uid()) AND (select public.is_active_user((select auth.uid())))));
DROP POLICY IF EXISTS tasks_update ON public.tasks;
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
  USING ((select public.is_manager((select auth.uid()))) OR (assignee_id = (select auth.uid()) AND (select public.is_field_role((select auth.uid())))))
  WITH CHECK ((select public.is_manager((select auth.uid()))) OR (assignee_id = (select auth.uid()) AND (select public.is_field_role((select auth.uid())))));

CREATE OR REPLACE FUNCTION public.guard_assigned_task_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE caller uuid := auth.uid(); keep text[] := ARRAY['status','completed_at','updated_at'];
BEGIN
  IF caller IS NULL THEN RETURN NEW; END IF;
  IF NEW.id <> OLD.id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF NOT public.is_manager(caller) AND (to_jsonb(OLD) - keep) <> (to_jsonb(NEW) - keep) THEN
    RAISE EXCEPTION 'Field roles may only update task status' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'issue' AND char_length(btrim(COALESCE(current_setting('app.task_note', true), ''))) < 5 THEN
      RAISE EXCEPTION 'ISSUE_NOTE_REQUIRED' USING ERRCODE = 'P0001';
    END IF;
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
  ELSE
    NEW.completed_at := OLD.completed_at;
  END IF;
  RETURN NEW;
END; $f$;

CREATE OR REPLACE FUNCTION public.log_task_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE n text := NULLIF(btrim(COALESCE(current_setting('app.task_note', true), '')), '');
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status OR n IS NOT NULL THEN
    INSERT INTO public.task_activity (task_id, author_id, previous_status, new_status, note) VALUES (NEW.id, auth.uid(), OLD.status, NEW.status, left(n, 1000));
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER task_activity_log AFTER UPDATE OF status ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.log_task_activity();

CREATE OR REPLACE FUNCTION public.update_task_status(_task_id uuid, _status public.task_status, _note text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE clean text := btrim(COALESCE(_note, ''));
BEGIN
  IF _status = 'issue' AND char_length(clean) < 5 THEN RAISE EXCEPTION 'ISSUE_NOTE_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF char_length(clean) > 1000 THEN RAISE EXCEPTION 'NOTE_TOO_LONG' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.task_note', clean, true);
  UPDATE public.tasks SET status = _status WHERE id = _task_id;
  IF NOT FOUND THEN PERFORM set_config('app.task_note', '', true); RAISE EXCEPTION 'TASK_NOT_UPDATABLE' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.task_note', '', true);
END; $f$;
REVOKE EXECUTE ON FUNCTION public.update_task_status(uuid, public.task_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_task_status(uuid, public.task_status, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_stage_delete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.stage_id = OLD.id AND t.status <> 'pending') THEN
    RAISE EXCEPTION 'STAGE_HAS_PROGRESS' USING ERRCODE = 'P0001';
  END IF;
  RETURN OLD;
END; $f$;
CREATE TRIGGER stage_delete_guard BEFORE DELETE ON public.stages FOR EACH ROW EXECUTE FUNCTION public.guard_stage_delete();

-- ============ snag items ============
DROP POLICY IF EXISTS snags_select ON public.snag_items;
CREATE POLICY snags_select ON public.snag_items FOR SELECT TO authenticated USING ((select public.is_office_staff((select auth.uid()))) OR (assignee_id = (select auth.uid()) AND (select public.is_active_user((select auth.uid())))));
DROP POLICY IF EXISTS snags_insert ON public.snag_items;
CREATE POLICY snags_insert ON public.snag_items FOR INSERT TO authenticated WITH CHECK ((select public.is_manager((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'site_engineer')));
DROP POLICY IF EXISTS snags_update ON public.snag_items;
CREATE POLICY snags_update ON public.snag_items FOR UPDATE TO authenticated
  USING ((select public.is_manager((select auth.uid()))) OR (assignee_id = (select auth.uid()) AND (select public.is_field_role((select auth.uid())))))
  WITH CHECK ((select public.is_manager((select auth.uid()))) OR (assignee_id = (select auth.uid()) AND (select public.is_field_role((select auth.uid())))));
CREATE OR REPLACE FUNCTION public.guard_snag_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE caller uuid := auth.uid(); keep text[] := ARRAY['status','completed_at','updated_at'];
BEGIN
  IF caller IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.created_by := caller; NEW.completed_at := CASE WHEN NEW.status = 'completed' THEN now() END; RETURN NEW; END IF;
  IF NEW.id <> OLD.id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF NOT public.is_manager(caller) AND (to_jsonb(OLD) - keep) <> (to_jsonb(NEW) - keep) THEN
    RAISE EXCEPTION 'Assigned users may only update snag status' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN NEW.completed_at := CASE WHEN NEW.status = 'completed' THEN now() END; ELSE NEW.completed_at := OLD.completed_at; END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER snag_guard BEFORE INSERT OR UPDATE ON public.snag_items FOR EACH ROW EXECUTE FUNCTION public.guard_snag_write();

-- ============ site photos ============
DROP POLICY IF EXISTS photos_select ON public.site_photos;
CREATE POLICY photos_select ON public.site_photos FOR SELECT TO authenticated USING (
  (select public.is_manager((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'site_engineer'))
  OR (is_client_visible AND public.is_unit_client((select auth.uid()), site_photos.unit_id))
  OR (((select public.has_role((select auth.uid()), 'contractor')) OR (select public.has_role((select auth.uid()), 'craftsman'))) AND public.can_access_unit((select auth.uid()), site_photos.unit_id)));
DROP POLICY IF EXISTS photos_insert ON public.site_photos;
CREATE POLICY photos_insert ON public.site_photos FOR INSERT TO authenticated WITH CHECK (
  uploaded_by = (select auth.uid())
  AND file_path LIKE unit_id::text || '/%'
  AND ((select public.is_manager((select auth.uid())))
    OR (((select public.has_role((select auth.uid()), 'site_engineer')) OR (select public.has_role((select auth.uid()), 'craftsman'))) AND public.can_access_unit((select auth.uid()), unit_id)))
  AND (NOT is_client_visible OR (select public.is_manager((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'site_engineer'))));
DROP POLICY IF EXISTS photos_update ON public.site_photos;
CREATE POLICY photos_update ON public.site_photos FOR UPDATE TO authenticated USING ((select public.is_manager((select auth.uid())))) WITH CHECK ((select public.is_manager((select auth.uid()))));
CREATE OR REPLACE FUNCTION public.guard_site_photo_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE keep text[] := ARRAY['caption_ar','caption_en','is_client_visible','taken_at'];
BEGIN
  IF (to_jsonb(OLD) - keep) <> (to_jsonb(NEW) - keep) THEN RAISE EXCEPTION 'Photo unit, file and uploader cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER site_photo_guard BEFORE UPDATE ON public.site_photos FOR EACH ROW EXECUTE FUNCTION public.guard_site_photo_update();

-- ============ payments ============
DROP POLICY IF EXISTS payments_select ON public.payments;
CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated USING ((select public.is_finance((select auth.uid()))) OR public.is_unit_client((select auth.uid()), payments.unit_id));

CREATE OR REPLACE FUNCTION public.guard_payment_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE caller uuid := auth.uid(); op text := COALESCE(current_setting('app.payment_op', true), ''); cap numeric; used numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF caller IS NOT NULL AND OLD.status <> 'pending' THEN RAISE EXCEPTION 'PAYMENT_LOCKED' USING ERRCODE = 'P0001'; END IF;
    RETURN OLD;
  END IF;
  IF caller IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.recorded_by := caller; NEW.status := 'pending'; NEW.paid_at := NULL; NEW.paid_by := NULL; NEW.paid_fx_rate := NULL;
    NEW.cancelled_at := NULL; NEW.cancelled_by := NULL; NEW.cancel_reason := NULL;
  ELSE
    IF NEW.id <> OLD.id OR NEW.unit_id <> OLD.unit_id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF OLD.status = 'cancelled' THEN RAISE EXCEPTION 'PAYMENT_LOCKED' USING ERRCODE = 'P0001'; END IF;
    IF OLD.status = 'paid' AND op <> 'reverse' THEN RAISE EXCEPTION 'PAYMENT_LOCKED' USING ERRCODE = 'P0001'; END IF;
    IF OLD.status = 'pending' AND NEW.status = 'paid' AND op <> 'record' THEN RAISE EXCEPTION 'USE_RECORD_PAYMENT' USING ERRCODE = 'P0001'; END IF;
    IF OLD.status = 'pending' AND NEW.status = 'cancelled' THEN
      IF char_length(btrim(COALESCE(NEW.cancel_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
      NEW.cancelled_at := now(); NEW.cancelled_by := caller;
    END IF;
    IF OLD.status = 'pending' AND NEW.status = 'pending' AND (NEW.paid_at IS NOT NULL OR NEW.paid_by IS NOT NULL OR NEW.paid_fx_rate IS NOT NULL) THEN
      RAISE EXCEPTION 'USE_RECORD_PAYMENT' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF NEW.status <> 'cancelled' AND (TG_OP = 'INSERT' OR NEW.amount <> OLD.amount OR NEW.currency <> OLD.currency) THEN
    SELECT CASE WHEN NEW.currency = 'USD' THEN u.price_usd ELSE u.price_syp END INTO cap FROM public.units u WHERE u.id = NEW.unit_id FOR UPDATE;
    IF cap IS NOT NULL THEN
      SELECT COALESCE(SUM(p.amount), 0) INTO used FROM public.payments p WHERE p.unit_id = NEW.unit_id AND p.currency = NEW.currency AND p.status <> 'cancelled' AND p.id <> NEW.id;
      IF used + NEW.amount > cap THEN RAISE EXCEPTION 'EXCEEDS_UNIT_PRICE' USING ERRCODE = 'P0001'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER payment_guard BEFORE INSERT OR UPDATE OR DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.guard_payment_write();

CREATE OR REPLACE FUNCTION public.record_payment(_payment_id uuid, _paid_at date, _fx_rate numeric DEFAULT NULL, _notes text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE p public.payments;
BEGIN
  SELECT * INTO p FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'PAYMENT_NOT_PENDING' USING ERRCODE = 'P0001'; END IF;
  IF _paid_at IS NULL OR _paid_at > current_date THEN RAISE EXCEPTION 'INVALID_PAID_DATE' USING ERRCODE = 'P0001'; END IF;
  IF _fx_rate IS NOT NULL AND _fx_rate <= 0 THEN RAISE EXCEPTION 'INVALID_FX_RATE' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.payment_op', 'record', true);
  UPDATE public.payments SET status = 'paid', paid_at = _paid_at, paid_fx_rate = _fx_rate, paid_by = (select auth.uid()), notes = COALESCE(NULLIF(btrim(_notes), ''), notes) WHERE id = _payment_id;
  PERFORM set_config('app.payment_op', '', true);
END; $f$;
CREATE OR REPLACE FUNCTION public.reverse_payment(_payment_id uuid, _reason text) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE p public.payments; new_id uuid;
BEGIN
  IF char_length(btrim(COALESCE(_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO p FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF p.status <> 'paid' THEN RAISE EXCEPTION 'PAYMENT_NOT_PAID' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.payment_op', 'reverse', true);
  UPDATE public.payments SET status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = btrim(_reason) WHERE id = _payment_id;
  PERFORM set_config('app.payment_op', '', true);
  INSERT INTO public.payments (unit_id, label_ar, label_en, amount, currency, due_date, manual_fx_rate, notes, replaces_payment_id)
    VALUES (p.unit_id, p.label_ar, p.label_en, p.amount, p.currency, p.due_date, p.manual_fx_rate, p.notes, p.id) RETURNING id INTO new_id;
  RETURN new_id;
END; $f$;
REVOKE EXECUTE ON FUNCTION public.record_payment(uuid, date, numeric, text), public.reverse_payment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_payment(uuid, date, numeric, text), public.reverse_payment(uuid, text) TO authenticated;

CREATE VIEW public.payments_status WITH (security_invoker = true) AS
SELECT p.*, CASE WHEN p.status = 'paid' THEN 'paid' WHEN p.status = 'cancelled' THEN 'cancelled' WHEN p.due_date < current_date THEN 'overdue' ELSE 'pending' END::text AS computed_status
FROM public.payments p;
GRANT SELECT ON public.payments_status TO authenticated;
GRANT ALL ON public.payments_status TO service_role;

DROP POLICY IF EXISTS extracts_select ON public.contractor_extracts;
CREATE POLICY extracts_select ON public.contractor_extracts FOR SELECT TO authenticated USING ((select public.is_finance((select auth.uid()))) OR (contractor_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'contractor'))));
DROP POLICY IF EXISTS extract_items_select ON public.contractor_extract_items;
CREATE POLICY extract_items_select ON public.contractor_extract_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.contractor_extracts e WHERE e.id = contractor_extract_items.extract_id));

-- ============ progress ============
CREATE OR REPLACE FUNCTION public.recalculate_stage(_stage_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  UPDATE public.stages s SET completion_percentage = LEAST(100, GREATEST(0, COALESCE((SELECT round((SUM(CASE WHEN t.status = 'done' THEN t.completion_weight ELSE 0 END) / NULLIF(SUM(t.completion_weight), 0)) * 100, 2) FROM public.tasks t WHERE t.stage_id = _stage_id), 0))) WHERE s.id = _stage_id;
END; $f$;
CREATE OR REPLACE FUNCTION public.recalculate_parent(_project_id uuid, _unit_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF _unit_id IS NOT NULL THEN
    UPDATE public.units u SET completion_percentage = LEAST(100, GREATEST(0, COALESCE((SELECT round(SUM(s.completion_percentage * s.weight) / NULLIF(SUM(s.weight), 0), 2) FROM public.stages s WHERE s.unit_id = _unit_id AND s.kind = 'finishing'), 0))) WHERE u.id = _unit_id;
  ELSE
    UPDATE public.projects p SET completion_percentage = LEAST(100, GREATEST(0, COALESCE((SELECT round(SUM(s.completion_percentage * s.weight) / NULLIF(SUM(s.weight), 0), 2) FROM public.stages s WHERE s.project_id = _project_id AND s.kind = 'construction' AND s.unit_id IS NULL), 0))) WHERE p.id = _project_id;
  END IF;
END; $f$;
CREATE OR REPLACE FUNCTION public.on_stage_progress_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF TG_OP = 'DELETE' THEN PERFORM public.recalculate_parent(OLD.project_id, OLD.unit_id); RETURN OLD; END IF;
  PERFORM public.recalculate_parent(NEW.project_id, NEW.unit_id);
  IF TG_OP = 'UPDATE' AND (OLD.project_id IS DISTINCT FROM NEW.project_id OR OLD.unit_id IS DISTINCT FROM NEW.unit_id) THEN PERFORM public.recalculate_parent(OLD.project_id, OLD.unit_id); END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS stage_progress_recalculation ON public.stages;
CREATE TRIGGER stage_progress_recalculation AFTER INSERT OR DELETE OR UPDATE OF completion_percentage, weight, unit_id, project_id, kind ON public.stages FOR EACH ROW EXECUTE FUNCTION public.on_stage_progress_changed();
REVOKE EXECUTE ON FUNCTION public.recalculate_stage(uuid), public.recalculate_parent(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ============ file cleanup queue ============
CREATE TABLE public.file_cleanup_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket text NOT NULL, path text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (bucket, path)
);
GRANT SELECT, DELETE ON public.file_cleanup_queue TO authenticated;
GRANT ALL ON public.file_cleanup_queue TO service_role;
ALTER TABLE public.file_cleanup_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY file_cleanup_select ON public.file_cleanup_queue FOR SELECT TO authenticated USING ((select public.is_manager((select auth.uid()))));
CREATE POLICY file_cleanup_delete ON public.file_cleanup_queue FOR DELETE TO authenticated USING ((select public.is_manager((select auth.uid()))));
CREATE OR REPLACE FUNCTION public.queue_file_cleanup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF OLD.file_path IS NOT NULL THEN INSERT INTO public.file_cleanup_queue (bucket, path) VALUES (TG_ARGV[0], OLD.file_path) ON CONFLICT DO NOTHING; END IF;
  RETURN OLD;
END; $f$;
CREATE TRIGGER blueprint_file_cleanup AFTER DELETE ON public.blueprints FOR EACH ROW EXECUTE FUNCTION public.queue_file_cleanup('project-files');
CREATE TRIGGER site_photo_file_cleanup AFTER DELETE ON public.site_photos FOR EACH ROW EXECUTE FUNCTION public.queue_file_cleanup('site-photos');

-- ============ storage policies ============
DROP POLICY IF EXISTS erp_files_select ON storage.objects;
DROP POLICY IF EXISTS erp_files_insert ON storage.objects;
DROP POLICY IF EXISTS erp_files_update ON storage.objects;
DROP POLICY IF EXISTS erp_files_delete ON storage.objects;
CREATE POLICY project_files_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'project-files' AND (
  EXISTS (SELECT 1 FROM public.blueprints b WHERE b.file_path = objects.name)
  OR (objects.owner_id = (select auth.uid())::text AND (select public.is_manager((select auth.uid()))))));
CREATE POLICY project_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'project-files' AND (select public.is_manager((select auth.uid())))
  AND EXISTS (SELECT 1 FROM public.units u WHERE u.id::text = (storage.foldername(objects.name))[1]));
CREATE POLICY project_files_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'project-files' AND (select public.is_manager((select auth.uid()))));
CREATE POLICY site_photos_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'site-photos' AND (
  EXISTS (SELECT 1 FROM public.site_photos p WHERE p.file_path = objects.name)
  OR (objects.owner_id = (select auth.uid())::text AND (select public.is_active_user((select auth.uid()))))));
CREATE POLICY site_photos_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'site-photos' AND EXISTS (
  SELECT 1 FROM public.units u WHERE u.id::text = (storage.foldername(objects.name))[1]
    AND ((select public.is_manager((select auth.uid())))
      OR (((select public.has_role((select auth.uid()), 'site_engineer')) OR (select public.has_role((select auth.uid()), 'craftsman'))) AND public.can_access_unit((select auth.uid()), u.id)))));
CREATE POLICY site_photos_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'site-photos' AND (
  (select public.is_manager((select auth.uid())))
  OR (objects.owner_id = (select auth.uid())::text AND (select public.is_active_user((select auth.uid()))) AND NOT EXISTS (SELECT 1 FROM public.site_photos p WHERE p.file_path = objects.name))));