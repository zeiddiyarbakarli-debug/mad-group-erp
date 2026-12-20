-- Phase 3: CRM, supplier bills, stock, labor, petty cash, legal vault, config snapshots, sample-data registry.

-- ───────────────────────── CRM ─────────────────────────
ALTER TABLE public.leads
  ADD COLUMN next_follow_up date, ADD COLUMN archived_at timestamptz, ADD COLUMN converted_client_id uuid;
CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON public.leads (next_follow_up) WHERE archived_at IS NULL;
DROP POLICY leads_select ON public.leads;
DROP POLICY leads_insert ON public.leads;
DROP POLICY leads_update ON public.leads;
-- Field roles and clients never reach leads; office staff only see leads assigned to them.
CREATE POLICY leads_select ON public.leads FOR SELECT TO authenticated USING (
  (SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (assigned_to = (SELECT auth.uid()) AND (SELECT public.is_back_office((SELECT auth.uid())))));
CREATE POLICY leads_insert ON public.leads FOR INSERT TO authenticated WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (assigned_to = (SELECT auth.uid()) AND (SELECT public.is_back_office((SELECT auth.uid())))));
CREATE POLICY leads_update ON public.leads FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (assigned_to = (SELECT auth.uid()) AND (SELECT public.is_back_office((SELECT auth.uid())))))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (assigned_to = (SELECT auth.uid()) AND (SELECT public.is_back_office((SELECT auth.uid())))));

CREATE TABLE public.lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  author_id uuid DEFAULT auth.uid(),
  kind text NOT NULL DEFAULT 'note' CHECK (kind IN ('note','call','visit','stage_change','created')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX idx_lead_activities_lead ON public.lead_activities (lead_id, created_at DESC);
GRANT SELECT, INSERT ON public.lead_activities TO authenticated;
GRANT ALL ON public.lead_activities TO service_role;
ALTER TABLE public.lead_activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY lead_activities_select ON public.lead_activities FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_activities.lead_id));
CREATE POLICY lead_activities_insert ON public.lead_activities FOR INSERT TO authenticated
  WITH CHECK (author_id = (SELECT auth.uid()) AND kind IN ('note','call','visit') AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_activities.lead_id));

CREATE OR REPLACE FUNCTION public.log_lead_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.lead_activities (lead_id, author_id, kind, body) VALUES (NEW.id, auth.uid(), 'created', NEW.stage);
  ELSIF NEW.stage <> OLD.stage THEN
    INSERT INTO public.lead_activities (lead_id, author_id, kind, body) VALUES (NEW.id, auth.uid(), 'stage_change', OLD.stage || ' → ' || NEW.stage);
  END IF;
  IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
    PERFORM public.notify_users(ARRAY[NEW.assigned_to], 'lead_assigned', 'عميل محتمل جديد مسند إليك', 'A lead was assigned to you', NEW.full_name, NEW.full_name,
      '/crm', 'lead', NEW.id, 'lead_assigned:' || NEW.id || ':' || NEW.assigned_to);
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER lead_change_log AFTER INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.log_lead_change();

-- ───────────────────────── Supplier bills ─────────────────────────
CREATE TABLE public.supplier_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  project_id uuid REFERENCES public.projects(id),
  bill_number text,
  bill_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date,
  description text NOT NULL,
  amount numeric(20,2) NOT NULL CHECK (amount > 0),
  currency public.currency_code NOT NULL,
  manual_fx_rate numeric CHECK (manual_fx_rate IS NULL OR manual_fx_rate > 0),
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','cancelled')),
  paid_at date, paid_fx_rate numeric CHECK (paid_fx_rate IS NULL OR paid_fx_rate > 0), paid_by uuid,
  cancelled_at timestamptz, cancel_reason text,
  recorded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX idx_supplier_bills_supplier ON public.supplier_bills (supplier_id);
CREATE INDEX idx_supplier_bills_project ON public.supplier_bills (project_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_bills TO authenticated;
GRANT ALL ON public.supplier_bills TO service_role;
ALTER TABLE public.supplier_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY supplier_bills_select ON public.supplier_bills FOR SELECT TO authenticated USING ((SELECT public.is_finance((SELECT auth.uid()))));
CREATE POLICY supplier_bills_insert ON public.supplier_bills FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_finance((SELECT auth.uid()))));
CREATE POLICY supplier_bills_update ON public.supplier_bills FOR UPDATE TO authenticated
  USING ((SELECT public.is_finance((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_finance((SELECT auth.uid()))));
CREATE POLICY supplier_bills_delete ON public.supplier_bills FOR DELETE TO authenticated USING (status = 'unpaid' AND (SELECT public.is_finance((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.guard_supplier_bill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid();
BEGIN
  IF caller IS NULL OR COALESCE(current_setting('app.purge', true), '') = 'on' OR COALESCE(current_setting('app.bill_op', true), '') = 'workflow' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.recorded_by := caller; NEW.status := 'unpaid'; NEW.paid_at := NULL; NEW.paid_fx_rate := NULL; NEW.paid_by := NULL; NEW.cancelled_at := NULL; NEW.cancel_reason := NULL;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'unpaid' THEN RAISE EXCEPTION 'BILL_LOCKED' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;
CREATE TRIGGER supplier_bill_guard BEFORE INSERT OR UPDATE OR DELETE ON public.supplier_bills FOR EACH ROW EXECUTE FUNCTION public.guard_supplier_bill();

CREATE OR REPLACE FUNCTION public.pay_supplier_bill(_id uuid, _paid_at date, _fx_rate numeric DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.supplier_bills; sname text;
BEGIN
  IF NOT public.is_finance(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'suppliers') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF _paid_at IS NULL OR _paid_at > current_date THEN RAISE EXCEPTION 'INVALID_PAID_DATE' USING ERRCODE = 'P0001'; END IF;
  IF _fx_rate IS NOT NULL AND _fx_rate <= 0 THEN RAISE EXCEPTION 'INVALID_FX_RATE' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO b FROM public.supplier_bills WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR b.status <> 'unpaid' THEN RAISE EXCEPTION 'BILL_LOCKED' USING ERRCODE = 'P0001'; END IF;
  SELECT name INTO sname FROM public.suppliers WHERE id = b.supplier_id;
  PERFORM set_config('app.bill_op', 'workflow', true);
  UPDATE public.supplier_bills SET status = 'paid', paid_at = _paid_at, paid_fx_rate = _fx_rate, paid_by = auth.uid() WHERE id = _id;
  PERFORM set_config('app.bill_op', '', true);
  PERFORM public.post_ledger('out', 'supplier_bill', 'فاتورة مورد: ' || sname || ' — ' || b.description, 'Supplier bill: ' || sname || ' — ' || b.description,
    b.amount, b.currency, _paid_at, _fx_rate, 'supplier_bill', b.id, b.project_id, NULL, 'supplier', b.supplier_id, sname);
END; $$;

CREATE OR REPLACE FUNCTION public.cancel_supplier_bill(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.supplier_bills;
BEGIN
  IF NOT public.is_finance(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'suppliers') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO b FROM public.supplier_bills WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR b.status = 'cancelled' THEN RAISE EXCEPTION 'BILL_LOCKED' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.bill_op', 'workflow', true);
  UPDATE public.supplier_bills SET status = 'cancelled', cancelled_at = now(), cancel_reason = btrim(_reason) WHERE id = _id;
  PERFORM set_config('app.bill_op', '', true);
  IF b.status = 'paid' THEN PERFORM public.reverse_ledger_ref('supplier_bill', b.id, _reason); END IF;
END; $$;

-- ───────────────────────── Materials and stock ─────────────────────────
ALTER TABLE public.stock_movements
  ADD COLUMN unit_id uuid REFERENCES public.units(id), ADD COLUMN task_id uuid REFERENCES public.tasks(id),
  ADD COLUMN supplier_id uuid REFERENCES public.suppliers(id), ADD COLUMN confirms_movement_id uuid REFERENCES public.stock_movements(id),
  ADD COLUMN request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS stock_movements_confirmed_once ON public.stock_movements (confirms_movement_id) WHERE confirms_movement_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stock_movements_task ON public.stock_movements (task_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_unit ON public.stock_movements (unit_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_supplier ON public.stock_movements (supplier_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_material_date ON public.stock_movements (material_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_stock_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid(); m public.stock_movements;
BEGIN
  IF caller IS NULL THEN RETURN NEW; END IF;
  NEW.recorded_by := caller;
  IF NEW.movement_type = 'delivery_confirmation' THEN
    IF NOT (public.is_manager(caller) OR public.has_role(caller, 'site_engineer')) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    SELECT * INTO m FROM public.stock_movements WHERE id = NEW.confirms_movement_id AND movement_type = 'issue';
    IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_CONFIRMATION' USING ERRCODE = 'P0001'; END IF;
    NEW.material_id := m.material_id; NEW.quantity := m.quantity; NEW.project_id := m.project_id; NEW.unit_id := m.unit_id; NEW.task_id := m.task_id;
  ELSE
    IF NOT (public.is_manager(caller) OR public.has_role(caller, 'accountant')) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    NEW.confirms_movement_id := NULL;
    IF (NEW.movement_type IN ('receipt','issue') AND NEW.quantity <= 0) OR NEW.quantity = 0 THEN RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER stock_movement_guard BEFORE INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.guard_stock_movement();

-- Stock is the sum of movements; the figure on the material is only a running total kept by this trigger.
CREATE OR REPLACE FUNCTION public.apply_stock_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE delta numeric; mat public.materials;
BEGIN
  delta := CASE NEW.movement_type WHEN 'receipt' THEN NEW.quantity WHEN 'issue' THEN -NEW.quantity WHEN 'adjustment' THEN NEW.quantity ELSE 0 END;
  IF delta = 0 THEN RETURN NEW; END IF;
  PERFORM set_config('app.stock_op', 'stock', true);
  UPDATE public.materials SET stock_quantity = stock_quantity + delta WHERE id = NEW.material_id RETURNING * INTO mat;
  PERFORM set_config('app.stock_op', '', true);
  IF mat.stock_quantity < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001'; END IF;
  IF delta < 0 AND mat.stock_quantity <= mat.reorder_level THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor'), 'low_stock', 'مخزون منخفض', 'Low stock', mat.name_ar, mat.name_en,
      '/materials', 'material', mat.id, 'low_stock:' || mat.id || ':' || current_date, true);
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER stock_movement_apply AFTER INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();

CREATE OR REPLACE FUNCTION public.guard_material_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR COALESCE(current_setting('app.stock_op', true), '') = 'stock' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.stock_quantity := 0;
  ELSIF NEW.stock_quantity <> OLD.stock_quantity THEN RAISE EXCEPTION 'STOCK_READ_ONLY' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER material_stock_guard BEFORE INSERT OR UPDATE ON public.materials FOR EACH ROW EXECUTE FUNCTION public.guard_material_stock();

-- A contractor or craftsman sees only what was issued for their own tasks.
CREATE OR REPLACE FUNCTION public.my_task_materials() RETURNS TABLE (task_id uuid, task_title_ar text, task_title_en text, material_ar text, material_en text, unit text, quantity numeric, confirmed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.title_ar, t.title_en, m.name_ar, m.name_en, m.unit, sum(sm.quantity),
    bool_and(EXISTS (SELECT 1 FROM public.stock_movements c WHERE c.confirms_movement_id = sm.id))
  FROM public.stock_movements sm JOIN public.tasks t ON t.id = sm.task_id JOIN public.materials m ON m.id = sm.material_id
  WHERE sm.movement_type = 'issue' AND t.assignee_id = auth.uid() AND public.is_active_user(auth.uid()) AND public.module_allowed(auth.uid(), 'materials')
  GROUP BY t.id, t.title_ar, t.title_en, m.name_ar, m.name_en, m.unit; $$;

CREATE TABLE public.material_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL REFERENCES public.materials(id),
  project_id uuid REFERENCES public.projects(id),
  unit_id uuid REFERENCES public.units(id),
  quantity numeric(15,3) NOT NULL CHECK (quantity > 0),
  needed_by date,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','purchased')),
  requested_by uuid DEFAULT auth.uid(),
  decided_by uuid, decided_at timestamptz, decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX idx_material_requests_material ON public.material_requests (material_id);
CREATE INDEX idx_material_requests_project ON public.material_requests (project_id);
CREATE INDEX idx_material_requests_unit ON public.material_requests (unit_id);
CREATE INDEX idx_material_requests_status ON public.material_requests (status);
GRANT SELECT, INSERT, DELETE ON public.material_requests TO authenticated;
GRANT ALL ON public.material_requests TO service_role;
ALTER TABLE public.material_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY material_requests_select ON public.material_requests FOR SELECT TO authenticated USING ((SELECT public.is_back_office((SELECT auth.uid()))));
CREATE POLICY material_requests_insert ON public.material_requests FOR INSERT TO authenticated
  WITH CHECK (requested_by = (SELECT auth.uid()) AND status = 'pending' AND decided_by IS NULL AND (SELECT public.is_manager((SELECT auth.uid()))));
CREATE POLICY material_requests_delete ON public.material_requests FOR DELETE TO authenticated
  USING (status = 'pending' AND (requested_by = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'super_admin'))));
CREATE OR REPLACE FUNCTION public.notify_material_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mat public.materials;
BEGIN
  SELECT * INTO mat FROM public.materials WHERE id = NEW.material_id;
  PERFORM public.notify_users(public.role_user_ids('super_admin'), 'material_request', 'طلب مواد بانتظار الموافقة', 'Material request awaiting approval', mat.name_ar, mat.name_en,
    '/materials', 'material_request', NEW.id, 'material_request:' || NEW.id);
  RETURN NEW;
END; $$;
CREATE TRIGGER material_request_notify AFTER INSERT ON public.material_requests FOR EACH ROW EXECUTE FUNCTION public.notify_material_request();

CREATE OR REPLACE FUNCTION public.set_material_request_status(_id uuid, _status text, _note text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.material_requests; caller uuid := auth.uid(); mat public.materials;
BEGIN
  IF NOT public.module_allowed(caller, 'materials') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.material_requests WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF r.status = 'pending' AND _status IN ('approved','rejected') THEN
    IF NOT public.has_role(caller, 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  ELSIF r.status = 'approved' AND _status = 'purchased' THEN
    IF NOT public.is_finance(caller) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  ELSE RAISE EXCEPTION 'REQUEST_STATE' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.material_requests SET status = _status, decided_by = caller, decided_at = now(), decision_note = COALESCE(NULLIF(btrim(COALESCE(_note, '')), ''), decision_note) WHERE id = _id;
  SELECT * INTO mat FROM public.materials WHERE id = r.material_id;
  PERFORM public.notify_users(ARRAY[r.requested_by] || CASE WHEN _status = 'approved' THEN public.role_user_ids('accountant') ELSE '{}'::uuid[] END, 'material_request_' || _status,
    CASE _status WHEN 'approved' THEN 'تمت الموافقة على طلب مواد' WHEN 'rejected' THEN 'تم رفض طلب مواد' ELSE 'تم شراء المواد المطلوبة' END,
    CASE _status WHEN 'approved' THEN 'Material request approved' WHEN 'rejected' THEN 'Material request rejected' ELSE 'Requested material purchased' END,
    mat.name_ar, mat.name_en, '/materials', 'material_request', r.id, 'material_request_' || _status || ':' || r.id);
END; $$;

-- ───────────────────────── Daily labor ─────────────────────────
ALTER TABLE public.labor_logs
  ADD COLUMN unit_id uuid REFERENCES public.units(id), ADD COLUMN voided_at timestamptz, ADD COLUMN voided_by uuid, ADD COLUMN void_reason text;
CREATE INDEX IF NOT EXISTS idx_labor_unit ON public.labor_logs (unit_id);
CREATE INDEX IF NOT EXISTS idx_labor_date ON public.labor_logs (work_date DESC);
DROP POLICY labor_update ON public.labor_logs;
DROP POLICY labor_delete ON public.labor_logs;

CREATE OR REPLACE FUNCTION public.guard_money_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR COALESCE(current_setting('app.purge', true), '') = 'on' OR COALESCE(current_setting('app.log_op', true), '') = 'workflow' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.recorded_by := auth.uid(); NEW.voided_at := NULL; NEW.voided_by := NULL; NEW.void_reason := NULL;
    IF NEW.amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001'; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'LEDGER_IMMUTABLE' USING ERRCODE = 'P0001';
END; $$;
CREATE TRIGGER labor_guard BEFORE INSERT OR UPDATE OR DELETE ON public.labor_logs FOR EACH ROW EXECUTE FUNCTION public.guard_money_log();

CREATE OR REPLACE FUNCTION public.post_labor_ledger() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.post_ledger('out', 'labor', 'أجور يومية: ' || NEW.worker_name, 'Daily labor: ' || NEW.worker_name, NEW.amount, NEW.currency, NEW.work_date, NEW.manual_fx_rate,
    'labor_log', NEW.id, NEW.project_id, NEW.unit_id, 'worker', NULL, NEW.worker_name);
  RETURN NEW;
END; $$;
CREATE TRIGGER labor_post_ledger AFTER INSERT ON public.labor_logs FOR EACH ROW EXECUTE FUNCTION public.post_labor_ledger();

CREATE OR REPLACE FUNCTION public.void_labor_log(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_finance(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'labor') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.log_op', 'workflow', true);
  UPDATE public.labor_logs SET voided_at = now(), voided_by = auth.uid(), void_reason = btrim(_reason) WHERE id = _id AND voided_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_VOIDED' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.log_op', '', true);
  PERFORM public.reverse_ledger_ref('labor_log', _id, _reason);
END; $$;

-- ───────────────────────── Petty cash ─────────────────────────
ALTER TABLE public.petty_cash_logs
  ADD COLUMN holder_id uuid REFERENCES public.profiles(id), ADD COLUMN unit_id uuid REFERENCES public.units(id),
  ADD COLUMN status text NOT NULL DEFAULT 'approved' CHECK (status IN ('pending','approved','rejected')),
  ADD COLUMN approved_by uuid, ADD COLUMN approved_at timestamptz,
  ADD COLUMN voided_at timestamptz, ADD COLUMN voided_by uuid, ADD COLUMN void_reason text;
CREATE INDEX IF NOT EXISTS idx_petty_holder ON public.petty_cash_logs (holder_id, currency);
CREATE INDEX IF NOT EXISTS idx_petty_unit ON public.petty_cash_logs (unit_id);
DROP POLICY petty_update ON public.petty_cash_logs;
DROP POLICY petty_delete ON public.petty_cash_logs;
DROP POLICY petty_select ON public.petty_cash_logs;
DROP POLICY petty_insert ON public.petty_cash_logs;
CREATE POLICY petty_select ON public.petty_cash_logs FOR SELECT TO authenticated USING (
  (SELECT public.is_finance((SELECT auth.uid()))) OR (SELECT public.has_role((SELECT auth.uid()), 'engineering_supervisor')) OR holder_id = (SELECT auth.uid()));
CREATE POLICY petty_insert ON public.petty_cash_logs FOR INSERT TO authenticated WITH CHECK (
  (SELECT public.is_finance((SELECT auth.uid())))
  OR (holder_id = (SELECT auth.uid()) AND entry_type = 'expense' AND (SELECT public.is_office_staff((SELECT auth.uid())))));

CREATE OR REPLACE FUNCTION public.guard_petty_cash() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cap numeric;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(current_setting('app.purge', true), '') = 'on' OR COALESCE(current_setting('app.log_op', true), '') = 'workflow' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'LEDGER_IMMUTABLE' USING ERRCODE = 'P0001'; END IF;
  NEW.recorded_by := auth.uid(); NEW.voided_at := NULL; NEW.voided_by := NULL; NEW.void_reason := NULL; NEW.approved_by := NULL; NEW.approved_at := NULL;
  IF NEW.holder_id IS NULL THEN RAISE EXCEPTION 'HOLDER_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF NEW.amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001'; END IF;
  NEW.status := 'approved';
  IF NEW.entry_type = 'expense' THEN
    SELECT (value ->> NEW.currency::text)::numeric INTO cap FROM public.app_settings WHERE key = 'finance.petty_cash_approval_limit';
    -- Above the configured limit an expense waits for the Super Admin, unless the Super Admin entered it.
    IF cap IS NOT NULL AND NEW.amount > cap AND NOT public.has_role(auth.uid(), 'super_admin') THEN NEW.status := 'pending'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER petty_cash_guard BEFORE INSERT OR UPDATE OR DELETE ON public.petty_cash_logs FOR EACH ROW EXECUTE FUNCTION public.guard_petty_cash();

-- Cash leaves the treasury when an advance is handed over and comes back on a return; an expense only uses up the holder's float.
CREATE OR REPLACE FUNCTION public.post_petty_ledger() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE hname text;
BEGIN
  SELECT full_name INTO hname FROM public.profiles WHERE id = NEW.holder_id;
  IF NEW.entry_type = 'advance' THEN
    PERFORM public.post_ledger('out', 'petty_cash', 'سلفة نثرية: ' || NEW.description, 'Petty cash advance: ' || NEW.description, NEW.amount, NEW.currency, NEW.entry_date, NEW.manual_fx_rate,
      'petty_cash', NEW.id, NEW.project_id, NEW.unit_id, 'holder', NEW.holder_id, hname);
  ELSIF NEW.entry_type = 'return' THEN
    PERFORM public.post_ledger('in', 'petty_cash', 'إعادة نثرية: ' || NEW.description, 'Petty cash return: ' || NEW.description, NEW.amount, NEW.currency, NEW.entry_date, NEW.manual_fx_rate,
      'petty_cash', NEW.id, NEW.project_id, NEW.unit_id, 'holder', NEW.holder_id, hname);
  ELSIF NEW.status = 'pending' THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin'), 'petty_cash_pending', 'مصروف نثري بانتظار الموافقة', 'Petty cash expense awaiting approval', NEW.description, NEW.description,
      '/petty-cash', 'petty_cash', NEW.id, 'petty_cash_pending:' || NEW.id);
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER petty_post_ledger AFTER INSERT ON public.petty_cash_logs FOR EACH ROW EXECUTE FUNCTION public.post_petty_ledger();

CREATE OR REPLACE FUNCTION public.decide_petty_cash(_id uuid, _approve boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l public.petty_cash_logs;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM public.petty_cash_logs WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR l.status <> 'pending' THEN RAISE EXCEPTION 'REQUEST_STATE' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.log_op', 'workflow', true);
  UPDATE public.petty_cash_logs SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, approved_by = auth.uid(), approved_at = now() WHERE id = _id;
  PERFORM set_config('app.log_op', '', true);
  PERFORM public.notify_users(ARRAY[l.holder_id, l.recorded_by], 'petty_cash_decided', CASE WHEN _approve THEN 'تمت الموافقة على مصروف نثري' ELSE 'تم رفض مصروف نثري' END,
    CASE WHEN _approve THEN 'Petty cash expense approved' ELSE 'Petty cash expense rejected' END, l.description, l.description, '/petty-cash', 'petty_cash', l.id, 'petty_cash_decided:' || l.id);
END; $$;

CREATE OR REPLACE FUNCTION public.void_petty_cash(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_finance(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'petty_cash') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.log_op', 'workflow', true);
  UPDATE public.petty_cash_logs SET voided_at = now(), voided_by = auth.uid(), void_reason = btrim(_reason) WHERE id = _id AND voided_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_VOIDED' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.log_op', '', true);
  PERFORM public.reverse_ledger_ref('petty_cash', _id, _reason);
END; $$;

INSERT INTO public.app_settings (key, value, is_public) VALUES ('finance.petty_cash_approval_limit', '{"USD": 200, "SYP": 2500000}'::jsonb, false) ON CONFLICT (key) DO NOTHING;

-- ───────────────────────── Legal vault ─────────────────────────
ALTER TABLE public.legal_documents
  ADD COLUMN expiry_date date, ADD COLUMN supersedes_id uuid REFERENCES public.legal_documents(id), ADD COLUMN is_current boolean NOT NULL DEFAULT true,
  ADD COLUMN shared_with_client boolean NOT NULL DEFAULT false, ADD COLUMN file_name text, ADD COLUMN mime_type text, ADD COLUMN notes text;
CREATE INDEX IF NOT EXISTS idx_legal_supersedes ON public.legal_documents (supersedes_id);
CREATE INDEX IF NOT EXISTS idx_legal_expiry ON public.legal_documents (expiry_date) WHERE is_current;
DROP POLICY legal_select ON public.legal_documents;
-- A client only ever gets their own unit's document, and only when it was explicitly shared.
CREATE POLICY legal_select ON public.legal_documents FOR SELECT TO authenticated USING (
  (SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'accountant'))
  OR (shared_with_client AND is_current AND unit_id IS NOT NULL AND public.is_unit_client((SELECT auth.uid()), unit_id)));
CREATE OR REPLACE FUNCTION public.on_legal_version_added() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.supersedes_id IS NOT NULL THEN UPDATE public.legal_documents SET is_current = false WHERE id = NEW.supersedes_id; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER legal_version_added AFTER INSERT ON public.legal_documents FOR EACH ROW EXECUTE FUNCTION public.on_legal_version_added();
CREATE TRIGGER legal_file_cleanup AFTER DELETE ON public.legal_documents FOR EACH ROW EXECUTE FUNCTION public.queue_file_cleanup('project-files');

-- ───────────────────────── updated_at, audit and module gates for the rest ─────────────────────────
DO $$
DECLARE t text; r record;
BEGIN
  FOREACH t IN ARRAY ARRAY['leads','suppliers','materials','supplier_bills','material_requests','quotations','contractor_extracts','boq_categories','boq_options','task_costs','labor_logs','petty_cash_logs','legal_documents','stock_movements','stage_template_stages','stage_template_tasks'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name = 'updated_at')
       AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = ('public.' || t)::regclass AND tgname = 'zz_set_updated_at') THEN
      EXECUTE format('CREATE TRIGGER zz_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = ('public.' || t)::regclass AND tgname = 'zzz_audit') THEN
      EXECUTE format('CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_trigger(%L)', t, CASE t WHEN 'task_costs' THEN 'task_id' ELSE 'id' END);
    END IF;
  END LOOP;
  FOR r IN SELECT * FROM (VALUES ('lead_activities','crm'), ('supplier_bills','suppliers'), ('material_requests','materials')) AS v(tbl, res) LOOP
    EXECUTE format('CREATE POLICY module_gate ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.module_allowed((SELECT auth.uid()), %L))) WITH CHECK ((SELECT public.module_allowed((SELECT auth.uid()), %L)))', r.tbl, r.res, r.res);
  END LOOP;
END $$;

-- ───────────────────────── Time-based notices ─────────────────────────
CREATE OR REPLACE FUNCTION public.refresh_due_notifications() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  FOR r IN SELECT l.id, l.full_name, l.assigned_to, l.next_follow_up FROM public.leads l
    WHERE l.next_follow_up <= current_date AND l.archived_at IS NULL AND l.stage <> 'contract' AND l.assigned_to IS NOT NULL LOOP
    PERFORM public.notify_users(ARRAY[r.assigned_to], 'lead_follow_up', 'متابعة عميل محتمل مستحقة', 'Lead follow-up due', r.full_name, r.full_name, '/crm', 'lead', r.id,
      'lead_follow_up:' || r.id || ':' || r.next_follow_up, true);
  END LOOP;
  FOR r IN SELECT d.id, d.title, (d.expiry_date < current_date) AS expired FROM public.legal_documents d WHERE d.is_current AND d.expiry_date <= current_date + 30 LOOP
    PERFORM public.notify_users(public.role_user_ids('super_admin','accountant'), 'document_expiry', CASE WHEN r.expired THEN 'وثيقة منتهية الصلاحية' ELSE 'وثيقة تنتهي قريباً' END,
      CASE WHEN r.expired THEN 'Document expired' ELSE 'Document expiring soon' END, r.title, r.title, '/legal', 'legal_document', r.id,
      CASE WHEN r.expired THEN 'document_expired:' ELSE 'document_expiring:' END || r.id, true);
  END LOOP;
  PERFORM set_config('app.quote_op', 'workflow', true);
  UPDATE public.quotations SET status = 'expired', decided_at = now() WHERE status = 'sent' AND valid_until < current_date;
  PERFORM set_config('app.quote_op', '', true);
END; $$;

-- ───────────────────────── Config snapshots ─────────────────────────
CREATE OR REPLACE FUNCTION public.build_config_snapshot() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('version', 1, 'created_at', now(),
    'settings', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', key, 'value', value, 'is_public', is_public) ORDER BY key), '[]'::jsonb) FROM public.app_settings),
    'stage_templates', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'kind', kind, 'description', description, 'active', active) ORDER BY id), '[]'::jsonb) FROM public.stage_templates),
    'stage_template_stages', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'template_id', template_id, 'name_ar', name_ar, 'name_en', name_en, 'weight', weight, 'default_duration_days', default_duration_days, 'sort_order', sort_order) ORDER BY id), '[]'::jsonb) FROM public.stage_template_stages),
    'stage_template_tasks', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'template_stage_id', template_stage_id, 'title_ar', title_ar, 'title_en', title_en, 'completion_weight', completion_weight, 'sort_order', sort_order) ORDER BY id), '[]'::jsonb) FROM public.stage_template_tasks),
    'boq_categories', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'description', description, 'sort_order', sort_order, 'active', active) ORDER BY id), '[]'::jsonb) FROM public.boq_categories),
    'boq_options', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'category_id', category_id, 'name_ar', name_ar, 'name_en', name_en, 'technical_description', technical_description, 'unit', unit, 'sort_order', sort_order, 'active', active) ORDER BY id), '[]'::jsonb) FROM public.boq_options),
    'boq_option_costs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('option_id', option_id, 'cost_usd', cost_usd, 'cost_syp', cost_syp) ORDER BY option_id), '[]'::jsonb) FROM public.boq_option_costs),
    'payment_schedule_templates', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'milestones', milestones, 'active', active, 'sort_order', sort_order) ORDER BY id), '[]'::jsonb) FROM public.payment_schedule_templates),
    'permission_overrides', (SELECT COALESCE(jsonb_agg(jsonb_build_object('role', role, 'resource', resource, 'action', action, 'allowed', allowed) ORDER BY role, resource), '[]'::jsonb) FROM public.permission_overrides));
END; $$;

CREATE OR REPLACE FUNCTION public.create_config_snapshot(_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  IF char_length(btrim(COALESCE(_name, ''))) < 2 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.config_snapshots (name, configuration, created_by) VALUES (btrim(_name), public.build_config_snapshot(), auth.uid()) RETURNING id INTO new_id;
  RETURN new_id;
END; $$;

-- Restores every section present in the document, in one transaction. Rows that are not in the document are switched off, never erased.
CREATE OR REPLACE FUNCTION public.apply_config(_cfg jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF COALESCE((_cfg ->> 'version')::integer, 0) <> 1 THEN RAISE EXCEPTION 'CONFIG_INVALID' USING ERRCODE = 'P0001'; END IF;
  IF _cfg ? 'settings' THEN
    INSERT INTO public.app_settings (key, value, is_public)
      SELECT x.key, x.value, COALESCE(x.is_public, false) FROM jsonb_to_recordset(_cfg -> 'settings') AS x(key text, value jsonb, is_public boolean)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, is_public = EXCLUDED.is_public;
  END IF;
  IF _cfg ? 'stage_templates' THEN
    INSERT INTO public.stage_templates (id, name_ar, name_en, kind, description, active)
      SELECT x.id, x.name_ar, x.name_en, x.kind, x.description, COALESCE(x.active, true)
      FROM jsonb_to_recordset(_cfg -> 'stage_templates') AS x(id uuid, name_ar text, name_en text, kind public.stage_kind, description text, active boolean)
      ON CONFLICT (id) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, kind = EXCLUDED.kind, description = EXCLUDED.description, active = EXCLUDED.active;
    UPDATE public.stage_templates SET active = false WHERE active AND id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'stage_templates') e);
  END IF;
  IF _cfg ? 'stage_template_stages' THEN
    DELETE FROM public.stage_template_tasks WHERE template_stage_id IN (
      SELECT s.id FROM public.stage_template_stages s WHERE s.template_id IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(COALESCE(_cfg -> 'stage_templates', '[]'::jsonb)) e)
        AND s.id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'stage_template_stages') e));
    DELETE FROM public.stage_template_stages s WHERE s.template_id IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(COALESCE(_cfg -> 'stage_templates', '[]'::jsonb)) e)
      AND s.id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'stage_template_stages') e);
    INSERT INTO public.stage_template_stages (id, template_id, name_ar, name_en, weight, default_duration_days, sort_order)
      SELECT x.id, x.template_id, x.name_ar, x.name_en, COALESCE(x.weight, 1), x.default_duration_days, COALESCE(x.sort_order, 0)
      FROM jsonb_to_recordset(_cfg -> 'stage_template_stages') AS x(id uuid, template_id uuid, name_ar text, name_en text, weight numeric, default_duration_days integer, sort_order integer)
      ON CONFLICT (id) DO UPDATE SET template_id = EXCLUDED.template_id, name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, weight = EXCLUDED.weight,
        default_duration_days = EXCLUDED.default_duration_days, sort_order = EXCLUDED.sort_order;
  END IF;
  IF _cfg ? 'stage_template_tasks' THEN
    DELETE FROM public.stage_template_tasks t WHERE t.template_stage_id IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(COALESCE(_cfg -> 'stage_template_stages', '[]'::jsonb)) e)
      AND t.id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'stage_template_tasks') e);
    INSERT INTO public.stage_template_tasks (id, template_stage_id, title_ar, title_en, completion_weight, sort_order)
      SELECT x.id, x.template_stage_id, x.title_ar, x.title_en, COALESCE(x.completion_weight, 1), COALESCE(x.sort_order, 0)
      FROM jsonb_to_recordset(_cfg -> 'stage_template_tasks') AS x(id uuid, template_stage_id uuid, title_ar text, title_en text, completion_weight numeric, sort_order integer)
      ON CONFLICT (id) DO UPDATE SET template_stage_id = EXCLUDED.template_stage_id, title_ar = EXCLUDED.title_ar, title_en = EXCLUDED.title_en,
        completion_weight = EXCLUDED.completion_weight, sort_order = EXCLUDED.sort_order;
  END IF;
  IF _cfg ? 'boq_categories' THEN
    INSERT INTO public.boq_categories (id, name_ar, name_en, description, sort_order, active)
      SELECT x.id, x.name_ar, x.name_en, x.description, COALESCE(x.sort_order, 0), COALESCE(x.active, true)
      FROM jsonb_to_recordset(_cfg -> 'boq_categories') AS x(id uuid, name_ar text, name_en text, description text, sort_order integer, active boolean)
      ON CONFLICT (id) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, description = EXCLUDED.description, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active;
    UPDATE public.boq_categories SET active = false WHERE active AND id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'boq_categories') e);
  END IF;
  IF _cfg ? 'boq_options' THEN
    INSERT INTO public.boq_options (id, category_id, name_ar, name_en, technical_description, unit, sort_order, active)
      SELECT x.id, x.category_id, x.name_ar, x.name_en, x.technical_description, COALESCE(x.unit, 'm2'), COALESCE(x.sort_order, 0), COALESCE(x.active, true)
      FROM jsonb_to_recordset(_cfg -> 'boq_options') AS x(id uuid, category_id uuid, name_ar text, name_en text, technical_description text, unit text, sort_order integer, active boolean)
      ON CONFLICT (id) DO UPDATE SET category_id = EXCLUDED.category_id, name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, technical_description = EXCLUDED.technical_description,
        unit = EXCLUDED.unit, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active;
    UPDATE public.boq_options SET active = false WHERE active AND id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'boq_options') e);
  END IF;
  IF _cfg ? 'boq_option_costs' THEN
    INSERT INTO public.boq_option_costs (option_id, cost_usd, cost_syp)
      SELECT x.option_id, x.cost_usd, x.cost_syp FROM jsonb_to_recordset(_cfg -> 'boq_option_costs') AS x(option_id uuid, cost_usd numeric, cost_syp numeric)
      ON CONFLICT (option_id) DO UPDATE SET cost_usd = EXCLUDED.cost_usd, cost_syp = EXCLUDED.cost_syp;
  END IF;
  IF _cfg ? 'payment_schedule_templates' THEN
    INSERT INTO public.payment_schedule_templates (id, name_ar, name_en, milestones, active, sort_order)
      SELECT x.id, x.name_ar, x.name_en, COALESCE(x.milestones, '[]'::jsonb), COALESCE(x.active, true), COALESCE(x.sort_order, 0)
      FROM jsonb_to_recordset(_cfg -> 'payment_schedule_templates') AS x(id uuid, name_ar text, name_en text, milestones jsonb, active boolean, sort_order integer)
      ON CONFLICT (id) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, milestones = EXCLUDED.milestones, active = EXCLUDED.active, sort_order = EXCLUDED.sort_order;
    UPDATE public.payment_schedule_templates SET active = false WHERE active AND id NOT IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(_cfg -> 'payment_schedule_templates') e);
  END IF;
  IF _cfg ? 'permission_overrides' THEN
    DELETE FROM public.permission_overrides WHERE (role::text, resource, action) NOT IN (SELECT e ->> 'role', e ->> 'resource', e ->> 'action' FROM jsonb_array_elements(_cfg -> 'permission_overrides') e);
    INSERT INTO public.permission_overrides (role, resource, action, allowed)
      SELECT x.role, x.resource, x.action, x.allowed FROM jsonb_to_recordset(_cfg -> 'permission_overrides') AS x(role public.app_role, resource text, action text, allowed boolean)
      ON CONFLICT (role, resource, action) DO UPDATE SET allowed = EXCLUDED.allowed;
  END IF;
END; $$;

-- ───────────────────────── Sample data registry ─────────────────────────
CREATE TABLE public.sample_records (
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id));
GRANT SELECT ON public.sample_records TO authenticated;
GRANT ALL ON public.sample_records TO service_role;
ALTER TABLE public.sample_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY sample_records_select ON public.sample_records FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));

-- Removes everything registered as sample data. A sample row that real records now depend on is kept and reported.
CREATE OR REPLACE FUNCTION public.remove_sample_data() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text; n integer; removed jsonb := '{}'::jsonb; kept jsonb := '{}'::jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.purge', 'on', true);
  FOREACH t IN ARRAY ARRAY['file_attachments','ledger_entries','contractor_extracts','change_orders','payments','quotations','lead_activities','leads','stock_movements','material_requests',
      'supplier_bills','labor_logs','petty_cash_logs','legal_documents','materials','suppliers'] LOOP
    BEGIN
      IF t = 'ledger_entries' THEN
        DELETE FROM public.ledger_entries WHERE reverses_id IN (SELECT entity_id FROM public.sample_records WHERE entity_type = t);
      END IF;
      EXECUTE format('DELETE FROM public.%I WHERE id IN (SELECT entity_id FROM public.sample_records WHERE entity_type = %L)', t, t);
      GET DIAGNOSTICS n = ROW_COUNT;
      removed := removed || jsonb_build_object(t, n);
    EXCEPTION WHEN foreign_key_violation THEN
      kept := kept || jsonb_build_object(t, true);
    END;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['file_attachments','ledger_entries','contractor_extracts','change_orders','payments','quotations','lead_activities','leads','stock_movements','material_requests',
      'supplier_bills','labor_logs','petty_cash_logs','legal_documents','materials','suppliers'] LOOP
    EXECUTE format('DELETE FROM public.sample_records s WHERE s.entity_type = %L AND NOT EXISTS (SELECT 1 FROM public.%I x WHERE x.id = s.entity_id)', t, t);
  END LOOP;
  -- Running stock totals are rebuilt from the movements that remain.
  PERFORM set_config('app.stock_op', 'stock', true);
  UPDATE public.materials m SET stock_quantity = COALESCE((SELECT sum(CASE sm.movement_type WHEN 'receipt' THEN sm.quantity WHEN 'issue' THEN -sm.quantity WHEN 'adjustment' THEN sm.quantity ELSE 0 END)
    FROM public.stock_movements sm WHERE sm.material_id = m.id), 0);
  PERFORM set_config('app.stock_op', '', true);
  PERFORM set_config('app.purge', '', true);
  RETURN jsonb_build_object('removed', removed, 'kept', kept);
END; $$;

REVOKE EXECUTE ON FUNCTION public.pay_supplier_bill(uuid, date, numeric), public.cancel_supplier_bill(uuid, text), public.my_task_materials(),
  public.set_material_request_status(uuid, text, text), public.void_labor_log(uuid, text), public.decide_petty_cash(uuid, boolean), public.void_petty_cash(uuid, text),
  public.build_config_snapshot(), public.create_config_snapshot(text), public.apply_config(jsonb), public.remove_sample_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_supplier_bill(uuid, date, numeric), public.cancel_supplier_bill(uuid, text), public.my_task_materials(),
  public.set_material_request_status(uuid, text, text), public.void_labor_log(uuid, text), public.decide_petty_cash(uuid, boolean), public.void_petty_cash(uuid, text),
  public.build_config_snapshot(), public.create_config_snapshot(text), public.apply_config(jsonb), public.remove_sample_data() TO authenticated;
