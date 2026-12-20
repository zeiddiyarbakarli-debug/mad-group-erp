-- ============ audit ============
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS entity_key text;
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON public.audit_logs(entity_type, created_at DESC);
DROP POLICY IF EXISTS audit_insert ON public.audit_logs;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.audit_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE pk text := COALESCE(TG_ARGV[0], 'id'); o jsonb; n jsonb; keyval text; eid uuid; skip text[] := ARRAY['updated_at','completion_percentage'];
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' AND (o - skip) = (n - skip) THEN RETURN NEW; END IF;
  keyval := COALESCE(n ->> pk, o ->> pk);
  BEGIN eid := keyval::uuid; EXCEPTION WHEN others THEN eid := NULL; END;
  INSERT INTO public.audit_logs (actor_id, entity_type, entity_id, entity_key, action, old_values, new_values)
    VALUES (auth.uid(), TG_TABLE_NAME, eid, keyval, lower(TG_OP), o, n);
  RETURN COALESCE(NEW, OLD);
END; $f$;

-- ============ settings ============
CREATE TABLE public.app_settings (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_.]{1,60}$'),
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_public boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_settings_select ON public.app_settings FOR SELECT TO authenticated USING ((is_public AND (select public.is_active_user((select auth.uid())))) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY app_settings_insert ON public.app_settings FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY app_settings_update ON public.app_settings FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY app_settings_delete ON public.app_settings FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'super_admin')));
CREATE OR REPLACE FUNCTION public.stamp_setting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN NEW.updated_at := now(); NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by); RETURN NEW; END; $f$;
CREATE TRIGGER app_settings_stamp BEFORE INSERT OR UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.stamp_setting();
INSERT INTO public.app_settings (key, value, is_public) VALUES
  ('display.currency', '{"primary":"USD"}', true),
  ('display.digits', '{"format":"western"}', true),
  ('display.density', '{"default":"comfortable"}', true),
  ('labels.overrides', '{"ar":{},"en":{}}', true),
  ('print.header', '{"ar":"MAD Group","en":"MAD Group"}', true),
  ('print.footer', '{"ar":"","en":""}', true),
  ('finance.default_fx_rate', '{"usd_to_syp":null}', false);

-- ============ stage templates ============
CREATE TABLE public.stage_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name_ar text NOT NULL, name_en text NOT NULL,
  kind public.stage_kind NOT NULL DEFAULT 'finishing', description text, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.stage_template_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), template_id uuid NOT NULL REFERENCES public.stage_templates(id) ON DELETE CASCADE,
  name_ar text NOT NULL, name_en text NOT NULL, weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (weight > 0),
  default_duration_days integer CHECK (default_duration_days IS NULL OR default_duration_days > 0), sort_order integer NOT NULL DEFAULT 0
);
CREATE TABLE public.stage_template_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), template_stage_id uuid NOT NULL REFERENCES public.stage_template_stages(id) ON DELETE CASCADE,
  title_ar text NOT NULL, title_en text NOT NULL, completion_weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (completion_weight > 0), sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX idx_template_stages_template ON public.stage_template_stages(template_id, sort_order);
CREATE INDEX idx_template_tasks_stage ON public.stage_template_tasks(template_stage_id, sort_order);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stage_templates, public.stage_template_stages, public.stage_template_tasks TO authenticated;
GRANT ALL ON public.stage_templates, public.stage_template_stages, public.stage_template_tasks TO service_role;
ALTER TABLE public.stage_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_template_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_template_tasks ENABLE ROW LEVEL SECURITY;
DO $do$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['stage_templates','stage_template_stages','stage_template_tasks'] LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((select public.is_manager((select auth.uid()))))', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), ''super_admin'')))', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), ''super_admin''))) WITH CHECK ((select public.has_role((select auth.uid()), ''super_admin'')))', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), ''super_admin'')))', t || '_delete', t);
  END LOOP; END $do$;
CREATE TRIGGER zz_set_updated_at BEFORE UPDATE ON public.stage_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.apply_stage_template(_template_id uuid, _project_id uuid, _unit_id uuid DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE tpl public.stage_templates; ts record; base integer; new_stage uuid; made integer := 0; start_on date := current_date;
BEGIN
  SELECT * INTO tpl FROM public.stage_templates WHERE id = _template_id AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'TEMPLATE_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF tpl.kind = 'finishing' AND _unit_id IS NULL THEN RAISE EXCEPTION 'UNIT_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF tpl.kind = 'construction' AND _unit_id IS NOT NULL THEN RAISE EXCEPTION 'UNIT_NOT_ALLOWED' USING ERRCODE = 'P0001'; END IF;
  IF _unit_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.units WHERE id = _unit_id AND project_id = _project_id) THEN RAISE EXCEPTION 'UNIT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  SELECT COALESCE(MAX(sort_order), 0) INTO base FROM public.stages WHERE project_id = _project_id AND unit_id IS NOT DISTINCT FROM _unit_id AND kind = tpl.kind;
  FOR ts IN SELECT * FROM public.stage_template_stages WHERE template_id = _template_id ORDER BY sort_order, name_en LOOP
    made := made + 1;
    INSERT INTO public.stages (project_id, unit_id, kind, name_ar, name_en, weight, sort_order, start_date, due_date)
      VALUES (_project_id, _unit_id, tpl.kind, ts.name_ar, ts.name_en, ts.weight, base + made, CASE WHEN ts.default_duration_days IS NOT NULL THEN start_on END, CASE WHEN ts.default_duration_days IS NOT NULL THEN start_on + ts.default_duration_days END)
      RETURNING id INTO new_stage;
    IF ts.default_duration_days IS NOT NULL THEN start_on := start_on + ts.default_duration_days; END IF;
    INSERT INTO public.tasks (stage_id, title_ar, title_en, completion_weight, sort_order)
      SELECT new_stage, tt.title_ar, tt.title_en, tt.completion_weight, row_number() OVER (ORDER BY tt.sort_order, tt.title_en) FROM public.stage_template_tasks tt WHERE tt.template_stage_id = ts.id;
  END LOOP;
  IF made = 0 THEN RAISE EXCEPTION 'TEMPLATE_EMPTY' USING ERRCODE = 'P0001'; END IF;
  RETURN made;
END; $f$;
REVOKE EXECUTE ON FUNCTION public.apply_stage_template(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_stage_template(uuid, uuid, uuid) TO authenticated;

-- ============ notifications ============
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL, title_ar text NOT NULL, title_en text NOT NULL, body_ar text, body_en text,
  link text, entity_type text, entity_id uuid, dedupe_key text NOT NULL,
  read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipient_id, dedupe_key)
);
CREATE INDEX idx_notifications_recipient ON public.notifications(recipient_id, created_at DESC);
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated USING (recipient_id = (select auth.uid()) AND (select public.is_active_user((select auth.uid()))));
CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated USING (recipient_id = (select auth.uid()) AND (select public.is_active_user((select auth.uid())))) WITH CHECK (recipient_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.role_user_ids(VARIADIC _roles public.app_role[]) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT COALESCE(array_agg(ur.user_id), '{}') FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = ANY(_roles) AND p.active AND p.deleted_at IS NULL; $f$;
CREATE OR REPLACE FUNCTION public.unit_client_ids(_unit_id uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT COALESCE(array_agg(uc.client_id), '{}') FROM public.unit_clients uc WHERE uc.unit_id = _unit_id; $f$;
CREATE OR REPLACE FUNCTION public.notify_users(_recipients uuid[], _kind text, _title_ar text, _title_en text, _body_ar text, _body_en text, _link text, _entity_type text, _entity_id uuid, _dedupe text, _include_actor boolean DEFAULT false) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $f$
  INSERT INTO public.notifications (recipient_id, kind, title_ar, title_en, body_ar, body_en, link, entity_type, entity_id, dedupe_key)
  SELECT DISTINCT r, _kind, _title_ar, _title_en, _body_ar, _body_en, _link, _entity_type, _entity_id, _dedupe
  FROM unnest(_recipients) r JOIN public.profiles p ON p.id = r AND p.active AND p.deleted_at IS NULL
  WHERE r IS NOT NULL AND (_include_actor OR r IS DISTINCT FROM auth.uid())
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING; $f$;
REVOKE EXECUTE ON FUNCTION public.role_user_ids(public.app_role[]), public.unit_client_ids(uuid), public.notify_users(uuid[], text, text, text, text, text, text, text, uuid, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_task_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE u uuid; lnk text; stamp text := to_char(now(), 'YYYYMMDDHH24MI');
BEGIN
  SELECT s.unit_id INTO u FROM public.stages s WHERE s.id = NEW.stage_id;
  lnk := CASE WHEN u IS NULL THEN '/development' ELSE '/finishing?unit=' || u END;
  IF NEW.assignee_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) THEN
    PERFORM public.notify_users(ARRAY[NEW.assignee_id], 'task_assigned', 'مهمة جديدة مُسندة إليك', 'New task assigned to you', NEW.title_ar, NEW.title_en, '/field', 'task', NEW.id, 'task_assigned:' || NEW.id || ':' || NEW.assignee_id);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'issue' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor','site_engineer'), 'task_issue', 'تم الإبلاغ عن مشكلة في مهمة', 'Task issue reported', NEW.title_ar, NEW.title_en, lnk, 'task', NEW.id, 'task_issue:' || NEW.id || ':' || stamp);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'done' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor'), 'task_done', 'تم إنجاز مهمة', 'Task completed', NEW.title_ar, NEW.title_en, lnk, 'task', NEW.id, 'task_done:' || NEW.id || ':' || stamp);
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER notify_task AFTER INSERT OR UPDATE OF status, assignee_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.notify_task_change();

CREATE OR REPLACE FUNCTION public.notify_stage_complete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NEW.completion_percentage >= 100 AND OLD.completion_percentage < 100 THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor') || public.unit_client_ids(NEW.unit_id), 'stage_complete', 'اكتملت مرحلة', 'Stage completed', NEW.name_ar, NEW.name_en,
      CASE WHEN NEW.unit_id IS NULL THEN '/development' ELSE '/finishing?unit=' || NEW.unit_id END, 'stage', NEW.id, 'stage_complete:' || NEW.id || ':' || to_char(now(), 'YYYYMMDD'));
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER notify_stage AFTER UPDATE OF completion_percentage ON public.stages FOR EACH ROW EXECUTE FUNCTION public.notify_stage_complete();

CREATE OR REPLACE FUNCTION public.notify_site_photo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor'), 'photo_new', 'صورة موقع جديدة', 'New site photo', NEW.caption_ar, NEW.caption_en, '/admin/photos', 'site_photo', NEW.id, 'photo_new:' || NEW.id);
  END IF;
  IF NEW.is_client_visible AND (TG_OP = 'INSERT' OR NOT OLD.is_client_visible) THEN
    PERFORM public.notify_users(public.unit_client_ids(NEW.unit_id), 'photo_published', 'صورة جديدة من موقع وحدتك', 'New photo from your unit', NEW.caption_ar, NEW.caption_en, '/portal', 'site_photo', NEW.id, 'photo_published:' || NEW.id);
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER notify_photo AFTER INSERT OR UPDATE OF is_client_visible ON public.site_photos FOR EACH ROW EXECUTE FUNCTION public.notify_site_photo();

CREATE OR REPLACE FUNCTION public.notify_blueprint() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor'), 'blueprint_new', 'مخطط جديد', 'New blueprint uploaded', NEW.title_ar, NEW.title_en, '/finishing?unit=' || NEW.unit_id, 'blueprint', NEW.id, 'blueprint_new:' || NEW.id);
    PERFORM public.notify_users(public.unit_client_ids(NEW.unit_id), 'blueprint_new', 'مخطط جديد بانتظار اعتمادك', 'New blueprint awaiting your approval', NEW.title_ar, NEW.title_en, '/portal', 'blueprint', NEW.id, 'blueprint_new:' || NEW.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'pending' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor') || ARRAY[NEW.uploaded_by], 'blueprint_' || NEW.status,
      CASE WHEN NEW.status = 'approved' THEN 'تم اعتماد مخطط' ELSE 'تم رفض مخطط' END, CASE WHEN NEW.status = 'approved' THEN 'Blueprint approved' ELSE 'Blueprint rejected' END,
      NEW.title_ar, NEW.title_en, '/finishing?unit=' || NEW.unit_id, 'blueprint', NEW.id, 'blueprint_' || NEW.status || ':' || NEW.id);
    PERFORM public.notify_users(public.unit_client_ids(NEW.unit_id), 'blueprint_' || NEW.status,
      CASE WHEN NEW.status = 'approved' THEN 'تم اعتماد مخطط' ELSE 'تم رفض مخطط' END, CASE WHEN NEW.status = 'approved' THEN 'Blueprint approved' ELSE 'Blueprint rejected' END,
      NEW.title_ar, NEW.title_en, '/portal', 'blueprint', NEW.id, 'blueprint_' || NEW.status || ':' || NEW.id);
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER notify_blueprint AFTER INSERT OR UPDATE OF status ON public.blueprints FOR EACH ROW EXECUTE FUNCTION public.notify_blueprint();

CREATE OR REPLACE FUNCTION public.notify_blueprint_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE b public.blueprints;
BEGIN
  SELECT * INTO b FROM public.blueprints WHERE id = NEW.blueprint_id;
  PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor'), 'blueprint_comment', 'تعليق جديد على مخطط', 'New blueprint comment', b.title_ar, b.title_en, '/finishing?unit=' || b.unit_id, 'blueprint', b.id, 'blueprint_comment:' || NEW.id);
  IF NOT NEW.is_internal THEN
    PERFORM public.notify_users(public.unit_client_ids(b.unit_id), 'blueprint_comment', 'تعليق جديد على مخطط', 'New blueprint comment', b.title_ar, b.title_en, '/portal', 'blueprint', b.id, 'blueprint_comment:' || NEW.id);
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER notify_blueprint_comment AFTER INSERT ON public.blueprint_comments FOR EACH ROW EXECUTE FUNCTION public.notify_blueprint_comment();

CREATE OR REPLACE FUNCTION public.notify_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NEW.status = 'paid' AND OLD.status <> 'paid' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','accountant'), 'payment_recorded', 'تم تسجيل دفعة', 'Payment recorded', NEW.label_ar, NEW.label_en, '/admin/payments', 'payment', NEW.id, 'payment_recorded:' || NEW.id);
    PERFORM public.notify_users(public.unit_client_ids(NEW.unit_id), 'payment_recorded', 'تم تسجيل دفعتك', 'Your payment was recorded', NEW.label_ar, NEW.label_en, '/portal', 'payment', NEW.id, 'payment_recorded:' || NEW.id);
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER notify_payment AFTER UPDATE OF status ON public.payments FOR EACH ROW EXECUTE FUNCTION public.notify_payment();

CREATE OR REPLACE FUNCTION public.refresh_due_notifications() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE r record;
BEGIN
  IF NOT public.is_active_user(auth.uid()) THEN RETURN; END IF;
  FOR r IN SELECT t.id, t.title_ar, t.title_en, t.assignee_id, s.unit_id FROM public.tasks t JOIN public.stages s ON s.id = t.stage_id WHERE t.due_date < current_date AND t.status <> 'done' LOOP
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor') || ARRAY[r.assignee_id], 'task_overdue', 'مهمة متأخرة', 'Task overdue', r.title_ar, r.title_en,
      CASE WHEN r.unit_id IS NULL THEN '/development' ELSE '/finishing?unit=' || r.unit_id END, 'task', r.id, 'task_overdue:' || r.id, true);
  END LOOP;
  FOR r IN SELECT p.id, p.label_ar, p.label_en, p.unit_id, (p.due_date < current_date) AS late FROM public.payments p WHERE p.status = 'pending' AND p.due_date <= current_date + 7 LOOP
    PERFORM public.notify_users(public.role_user_ids('super_admin','accountant'), CASE WHEN r.late THEN 'payment_overdue' ELSE 'payment_upcoming' END,
      CASE WHEN r.late THEN 'دفعة متأخرة' ELSE 'دفعة مستحقة قريباً' END, CASE WHEN r.late THEN 'Installment overdue' ELSE 'Installment due soon' END, r.label_ar, r.label_en, '/admin/payments', 'payment', r.id,
      CASE WHEN r.late THEN 'payment_overdue:' ELSE 'payment_upcoming:' END || r.id, true);
    PERFORM public.notify_users(public.unit_client_ids(r.unit_id), CASE WHEN r.late THEN 'payment_overdue' ELSE 'payment_upcoming' END,
      CASE WHEN r.late THEN 'دفعة متأخرة' ELSE 'دفعة مستحقة قريباً' END, CASE WHEN r.late THEN 'Installment overdue' ELSE 'Installment due soon' END, r.label_ar, r.label_en, '/portal', 'payment', r.id,
      CASE WHEN r.late THEN 'payment_overdue:' ELSE 'payment_upcoming:' END || r.id, true);
  END LOOP;
END; $f$;
REVOKE EXECUTE ON FUNCTION public.refresh_due_notifications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_due_notifications() TO authenticated;

-- ============ contractor payable (agreed rate of completed tasks not yet in an approved/paid extract) ============
CREATE VIEW public.contractor_payable WITH (security_invoker = true) AS
SELECT t.assignee_id AS contractor_id, s.project_id, s.unit_id,
  COALESCE(SUM(tc.contractor_rate_usd), 0) AS payable_usd, COALESCE(SUM(tc.contractor_rate_syp), 0) AS payable_syp, COUNT(*) AS task_count
FROM public.tasks t JOIN public.stages s ON s.id = t.stage_id JOIN public.task_costs tc ON tc.task_id = t.id
WHERE t.status = 'done' AND t.assignee_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.contractor_extract_items cei JOIN public.contractor_extracts ce ON ce.id = cei.extract_id WHERE cei.task_id = t.id AND ce.status IN ('approved','paid'))
GROUP BY t.assignee_id, s.project_id, s.unit_id;
GRANT SELECT ON public.contractor_payable TO authenticated;
GRANT ALL ON public.contractor_payable TO service_role;

-- ============ audit triggers ============
DO $do$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['projects','units','profiles','unit_clients','stages','tasks','snag_items','blueprints','blueprint_comments','site_photos','payments','stage_templates'] LOOP
    EXECUTE format('CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_trigger()', t);
  END LOOP; END $do$;
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('user_id');
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('key');

-- trigger functions are never called directly
DO $do$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype = 'trigger'::regtype LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
  END LOOP; END $do$;

-- ============ realtime ============
DO $do$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['projects','units','stages','tasks','payments','blueprints','blueprint_comments','change_orders','snag_items','site_photos','unit_clients','notifications','task_activity'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP; END $do$;