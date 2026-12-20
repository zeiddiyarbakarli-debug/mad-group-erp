-- Phase 2: module gates, attachments, ledger rules, change-order workflow, BOQ + quotations, contractor payouts.

-- ───────────────────────── Helpers ─────────────────────────
CREATE OR REPLACE FUNCTION public.is_back_office(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id AND ur.role IN ('super_admin','accountant','engineering_supervisor') AND p.active AND p.deleted_at IS NULL); $$;

-- Overrides can only take access away; a Super Admin is never restricted.
CREATE OR REPLACE FUNCTION public.module_allowed(_user_id uuid, _resource text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user(_user_id) AND (
    public.has_role(_user_id, 'super_admin')
    OR NOT EXISTS (SELECT 1 FROM public.permission_overrides po JOIN public.user_roles ur ON ur.role = po.role
      WHERE ur.user_id = _user_id AND po.resource = _resource AND po.action = 'view' AND NOT po.allowed)); $$;

REVOKE EXECUTE ON FUNCTION public.is_back_office(uuid), public.module_allowed(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_back_office(uuid), public.module_allowed(uuid, text) TO authenticated, service_role;

-- ───────────────────────── Ledger ─────────────────────────
ALTER TABLE public.ledger_entries
  ADD COLUMN reverses_id uuid REFERENCES public.ledger_entries(id),
  ADD COLUMN reversal_reason text,
  ADD COLUMN counterparty_type text CHECK (counterparty_type IN ('client','supplier','contractor','holder','worker')),
  ADD COLUMN counterparty_id uuid,
  ADD COLUMN counterparty_name text;
CREATE UNIQUE INDEX IF NOT EXISTS ledger_entries_reverses_once ON public.ledger_entries (reverses_id) WHERE reverses_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_reference ON public.ledger_entries (reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_ledger_date ON public.ledger_entries (transaction_date DESC, id);
CREATE INDEX IF NOT EXISTS idx_ledger_counterparty ON public.ledger_entries (counterparty_type, counterparty_id);

CREATE OR REPLACE FUNCTION public.guard_ledger_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid(); op text := COALESCE(current_setting('app.ledger_op', true), '');
BEGIN
  IF COALESCE(current_setting('app.purge', true), '') = 'on' OR caller IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'LEDGER_IMMUTABLE' USING ERRCODE = 'P0001'; END IF;
  IF op <> 'system' THEN
    NEW.recorded_by := caller; NEW.reference_type := 'manual'; NEW.reference_id := NULL; NEW.reverses_id := NULL; NEW.reversal_reason := NULL;
    IF NEW.amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER ledger_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

DROP POLICY ledger_update ON public.ledger_entries;
DROP POLICY ledger_delete ON public.ledger_entries;
DROP POLICY ledger_select ON public.ledger_entries;
CREATE POLICY ledger_select ON public.ledger_entries FOR SELECT TO authenticated USING (
  (SELECT public.is_finance((SELECT auth.uid())))
  OR ((SELECT public.has_role((SELECT auth.uid()), 'engineering_supervisor'))
      AND category IN ('materials','construction','finishing','supplier_bill','labor','petty_cash')));

-- Internal: only other database functions post system rows.
CREATE OR REPLACE FUNCTION public.post_ledger(_direction text, _category text, _desc_ar text, _desc_en text, _amount numeric, _currency public.currency_code,
  _date date, _fx numeric, _ref_type text, _ref_id uuid, _project uuid, _unit uuid, _cp_type text, _cp_id uuid, _cp_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  PERFORM set_config('app.ledger_op', 'system', true);
  INSERT INTO public.ledger_entries (direction, category, description_ar, description_en, amount, currency, transaction_date, manual_fx_rate,
      reference_type, reference_id, project_id, unit_id, counterparty_type, counterparty_id, counterparty_name, recorded_by)
    VALUES (_direction, _category, _desc_ar, _desc_en, _amount, _currency, _date, _fx, _ref_type, _ref_id, _project, _unit, _cp_type, _cp_id, _cp_name, auth.uid())
    RETURNING id INTO new_id;
  PERFORM set_config('app.ledger_op', '', true);
  RETURN new_id;
END; $$;

CREATE OR REPLACE FUNCTION public.reverse_ledger_ref(_ref_type text, _ref_id uuid, _reason text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  PERFORM set_config('app.ledger_op', 'system', true);
  INSERT INTO public.ledger_entries (direction, category, description_ar, description_en, amount, currency, transaction_date, manual_fx_rate,
      reference_type, reference_id, project_id, unit_id, counterparty_type, counterparty_id, counterparty_name, recorded_by, reverses_id, reversal_reason)
    SELECT CASE e.direction WHEN 'in' THEN 'out' ELSE 'in' END, e.category, 'عكس قيد: ' || e.description_ar, 'Reversal: ' || e.description_en, e.amount, e.currency,
      current_date, e.manual_fx_rate, e.reference_type, e.reference_id, e.project_id, e.unit_id, e.counterparty_type, e.counterparty_id, e.counterparty_name, auth.uid(), e.id, btrim(_reason)
    FROM public.ledger_entries e
    WHERE e.reference_type = _ref_type AND e.reference_id = _ref_id AND e.reverses_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = e.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.ledger_op', '', true);
  RETURN n;
END; $$;
REVOKE EXECUTE ON FUNCTION public.post_ledger(text, text, text, text, numeric, public.currency_code, date, numeric, text, uuid, uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reverse_ledger_ref(text, uuid, text) FROM PUBLIC, anon, authenticated;

-- Corrections are reversing entries; a posted row is never edited.
CREATE OR REPLACE FUNCTION public.reverse_ledger_entry(_entry_id uuid, _reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.ledger_entries; new_id uuid;
BEGIN
  IF NOT public.is_finance(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'ledger') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO e FROM public.ledger_entries WHERE id = _entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF COALESCE(e.reference_type, 'manual') <> 'manual' THEN RAISE EXCEPTION 'LEDGER_SYSTEM_ENTRY' USING ERRCODE = 'P0001'; END IF;
  IF e.reverses_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = e.id) THEN
    RAISE EXCEPTION 'LEDGER_ALREADY_REVERSED' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.ledger_op', 'system', true);
  INSERT INTO public.ledger_entries (direction, category, description_ar, description_en, amount, currency, transaction_date, manual_fx_rate,
      reference_type, reference_id, project_id, unit_id, counterparty_type, counterparty_id, counterparty_name, recorded_by, reverses_id, reversal_reason)
    VALUES (CASE e.direction WHEN 'in' THEN 'out' ELSE 'in' END, e.category, 'عكس قيد: ' || e.description_ar, 'Reversal: ' || e.description_en, e.amount, e.currency,
      current_date, e.manual_fx_rate, 'manual', NULL, e.project_id, e.unit_id, e.counterparty_type, e.counterparty_id, e.counterparty_name, auth.uid(), e.id, btrim(_reason))
    RETURNING id INTO new_id;
  PERFORM set_config('app.ledger_op', '', true);
  RETURN new_id;
END; $$;
REVOKE EXECUTE ON FUNCTION public.reverse_ledger_entry(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_ledger_entry(uuid, text) TO authenticated;

-- A reversal cancels its original instead of inflating both sides.
CREATE OR REPLACE VIEW public.dashboard_cash_flow WITH (security_invoker = true) AS
  SELECT (date_trunc('month', e.transaction_date::timestamptz))::date AS month, e.currency,
    CASE WHEN e.reverses_id IS NULL THEN e.direction WHEN e.direction = 'in' THEN 'out' ELSE 'in' END AS direction,
    sum(CASE WHEN e.reverses_id IS NULL THEN e.amount ELSE -e.amount END) AS total
  FROM public.ledger_entries e GROUP BY 1, 2, 3;

CREATE OR REPLACE FUNCTION public.ledger_summary(_from date DEFAULT NULL, _to date DEFAULT NULL, _direction text DEFAULT NULL, _category text DEFAULT NULL,
  _project uuid DEFAULT NULL, _unit uuid DEFAULT NULL, _cp_type text DEFAULT NULL, _cp_id uuid DEFAULT NULL)
RETURNS TABLE (currency public.currency_code, total_in numeric, total_out numeric, entry_count bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT e.currency,
    COALESCE(sum(CASE WHEN (e.direction = 'in') = (e.reverses_id IS NULL) THEN (CASE WHEN e.reverses_id IS NULL THEN e.amount ELSE -e.amount END) END), 0),
    COALESCE(sum(CASE WHEN (e.direction = 'out') = (e.reverses_id IS NULL) THEN (CASE WHEN e.reverses_id IS NULL THEN e.amount ELSE -e.amount END) END), 0),
    count(*)
  FROM public.ledger_entries e
  WHERE (_from IS NULL OR e.transaction_date >= _from) AND (_to IS NULL OR e.transaction_date <= _to)
    AND (_direction IS NULL OR e.direction = _direction) AND (_category IS NULL OR e.category = _category)
    AND (_project IS NULL OR e.project_id = _project) AND (_unit IS NULL OR e.unit_id = _unit)
    AND (_cp_type IS NULL OR e.counterparty_type = _cp_type) AND (_cp_id IS NULL OR e.counterparty_id = _cp_id)
  GROUP BY e.currency; $$;
REVOKE EXECUTE ON FUNCTION public.ledger_summary(date, date, text, text, uuid, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_summary(date, date, text, text, uuid, uuid, text, uuid) TO authenticated;

-- ───────────────────────── Payments: kinds + ledger posting ─────────────────────────
ALTER TABLE public.payments
  ADD COLUMN kind text NOT NULL DEFAULT 'installment' CHECK (kind IN ('installment','change_order','quotation')),
  ADD COLUMN source_id uuid;
CREATE INDEX IF NOT EXISTS idx_payments_source ON public.payments (kind, source_id);

CREATE OR REPLACE FUNCTION public.guard_payment_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid(); op text := COALESCE(current_setting('app.payment_op', true), ''); cap numeric; used numeric;
BEGIN
  IF COALESCE(current_setting('app.purge', true), '') = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    IF caller IS NOT NULL AND OLD.status <> 'pending' THEN RAISE EXCEPTION 'PAYMENT_LOCKED' USING ERRCODE = 'P0001'; END IF;
    RETURN OLD;
  END IF;
  IF caller IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.recorded_by := caller; NEW.status := 'pending'; NEW.paid_at := NULL; NEW.paid_by := NULL; NEW.paid_fx_rate := NULL;
    NEW.cancelled_at := NULL; NEW.cancelled_by := NULL; NEW.cancel_reason := NULL;
    IF op <> 'source' THEN NEW.kind := 'installment'; NEW.source_id := NULL; END IF;
  ELSE
    IF NEW.id <> OLD.id OR NEW.unit_id <> OLD.unit_id OR NEW.kind <> OLD.kind OR NEW.source_id IS DISTINCT FROM OLD.source_id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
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
  -- Only the unit's own sale installments are capped by its price; change orders and finishing quotations are extra work.
  IF NEW.kind = 'installment' AND NEW.status <> 'cancelled' AND (TG_OP = 'INSERT' OR NEW.amount <> OLD.amount OR NEW.currency <> OLD.currency) THEN
    SELECT CASE WHEN NEW.currency = 'USD' THEN u.price_usd ELSE u.price_syp END INTO cap FROM public.units u WHERE u.id = NEW.unit_id FOR UPDATE;
    IF cap IS NOT NULL THEN
      SELECT COALESCE(SUM(p.amount), 0) INTO used FROM public.payments p WHERE p.unit_id = NEW.unit_id AND p.currency = NEW.currency AND p.kind = 'installment' AND p.status <> 'cancelled' AND p.id <> NEW.id;
      IF used + NEW.amount > cap THEN RAISE EXCEPTION 'EXCEEDS_UNIT_PRICE' USING ERRCODE = 'P0001'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

-- A recorded installment posts one ledger row; a reversal posts the opposite row. No second entry by hand.
CREATE OR REPLACE FUNCTION public.post_payment_ledger() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE proj uuid; cid uuid; cname text;
BEGIN
  IF NEW.status = 'paid' AND OLD.status <> 'paid' THEN
    SELECT u.project_id INTO proj FROM public.units u WHERE u.id = NEW.unit_id;
    SELECT uc.client_id, p.full_name INTO cid, cname FROM public.unit_clients uc JOIN public.profiles p ON p.id = uc.client_id WHERE uc.unit_id = NEW.unit_id LIMIT 1;
    PERFORM public.post_ledger('in', CASE NEW.kind WHEN 'change_order' THEN 'change_order' ELSE 'client_installment' END, NEW.label_ar, NEW.label_en,
      NEW.amount, NEW.currency, NEW.paid_at, NEW.paid_fx_rate, 'payment', NEW.id, proj, NEW.unit_id, 'client', cid, cname);
  ELSIF OLD.status = 'paid' AND NEW.status = 'cancelled' THEN
    PERFORM public.reverse_ledger_ref('payment', NEW.id, COALESCE(NEW.cancel_reason, 'reversed'));
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER post_payment_ledger AFTER UPDATE OF status ON public.payments FOR EACH ROW EXECUTE FUNCTION public.post_payment_ledger();

CREATE OR REPLACE VIEW public.payments_status WITH (security_invoker = true) AS
  SELECT p.id, p.unit_id, p.client_id, p.label_ar, p.label_en, p.amount, p.currency, p.due_date, p.paid_at, p.manual_fx_rate, p.status, p.recorded_by, p.notes,
    p.created_at, p.updated_at, p.paid_fx_rate, p.paid_by, p.cancelled_at, p.cancelled_by, p.cancel_reason, p.replaces_payment_id,
    CASE WHEN p.status = 'paid' THEN 'paid' WHEN p.status = 'cancelled' THEN 'cancelled' WHEN p.due_date < CURRENT_DATE THEN 'overdue' ELSE 'pending' END AS computed_status,
    p.kind, p.source_id
  FROM public.payments p;

-- ───────────────────────── Attachments ─────────────────────────
CREATE TABLE public.file_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('ledger','change_order','quotation','petty_cash','stock_movement','supplier_bill')),
  entity_id uuid NOT NULL,
  file_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text,
  uploaded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_attachments_entity ON public.file_attachments (entity_type, entity_id);
GRANT SELECT, INSERT, DELETE ON public.file_attachments TO authenticated;
GRANT ALL ON public.file_attachments TO service_role;
ALTER TABLE public.file_attachments ENABLE ROW LEVEL SECURITY;

-- Who may see or change the files of a record follows the record itself.
CREATE OR REPLACE FUNCTION public.attachment_access(_user_id uuid, _entity_type text, _entity_id uuid, _write boolean) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE ok boolean := false;
BEGIN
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
    EXECUTE 'SELECT public.is_finance($1) OR (NOT $3 AND public.has_role($1, ''engineering_supervisor'')) OR EXISTS (SELECT 1 FROM public.petty_cash_logs l WHERE l.id = $2 AND l.holder_id = $1)'
      INTO ok USING _user_id, _entity_id, _write;
    ok := COALESCE(ok, false) AND public.module_allowed(_user_id, 'petty_cash');
  ELSIF _entity_type = 'stock_movement' THEN
    ok := public.is_office_staff(_user_id) AND public.module_allowed(_user_id, 'materials');
  END IF;
  RETURN COALESCE(ok, false);
END; $$;
REVOKE EXECUTE ON FUNCTION public.attachment_access(uuid, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attachment_access(uuid, text, uuid, boolean) TO authenticated, service_role;

CREATE POLICY attachments_select ON public.file_attachments FOR SELECT TO authenticated
  USING (public.attachment_access((SELECT auth.uid()), entity_type, entity_id, false));
CREATE POLICY attachments_insert ON public.file_attachments FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = (SELECT auth.uid()) AND public.attachment_access((SELECT auth.uid()), entity_type, entity_id, true));
CREATE POLICY attachments_delete ON public.file_attachments FOR DELETE TO authenticated
  USING (public.attachment_access((SELECT auth.uid()), entity_type, entity_id, true));
CREATE TRIGGER attachment_file_cleanup AFTER DELETE ON public.file_attachments FOR EACH ROW EXECUTE FUNCTION public.queue_file_cleanup('project-files');
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.file_attachments FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

-- ───────────────────────── Change orders ─────────────────────────
ALTER TABLE public.change_orders
  ADD COLUMN workflow_status text NOT NULL DEFAULT 'draft' CHECK (workflow_status IN ('draft','sent','approved','rejected','cancelled')),
  ADD COLUMN client_comment text,
  ADD COLUMN sent_at timestamptz,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancel_reason text,
  ADD COLUMN override_reason text,
  ADD COLUMN payment_due_date date,
  ADD COLUMN payment_id uuid REFERENCES public.payments(id);
UPDATE public.change_orders SET workflow_status = CASE status WHEN 'pending' THEN 'sent' WHEN 'approved' THEN 'approved' ELSE 'rejected' END,
  sent_at = CASE WHEN status = 'pending' THEN created_at END;
COMMENT ON COLUMN public.change_orders.status IS 'DEPRECATED: replaced by workflow_status (kept in step by the guard trigger)';
CREATE INDEX IF NOT EXISTS idx_change_orders_workflow ON public.change_orders (workflow_status);
CREATE INDEX IF NOT EXISTS idx_change_orders_payment ON public.change_orders (payment_id);

DROP TRIGGER change_order_client_guard ON public.change_orders;
CREATE OR REPLACE FUNCTION public.guard_change_order_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid(); op text := COALESCE(current_setting('app.co_op', true), '');
BEGIN
  IF caller IS NOT NULL AND COALESCE(current_setting('app.purge', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.requested_by := caller; NEW.workflow_status := 'draft'; NEW.decided_by := NULL; NEW.decided_at := NULL; NEW.sent_at := NULL;
      NEW.payment_id := NULL; NEW.client_comment := NULL; NEW.override_reason := NULL; NEW.cancelled_at := NULL; NEW.cancel_reason := NULL;
    ELSIF op <> 'workflow' THEN
      IF OLD.workflow_status <> 'draft' THEN RAISE EXCEPTION 'CHANGE_ORDER_LOCKED' USING ERRCODE = 'P0001'; END IF;
      IF NEW.workflow_status <> OLD.workflow_status OR NEW.unit_id <> OLD.unit_id OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
        OR NEW.payment_id IS DISTINCT FROM OLD.payment_id OR NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN
        RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    END IF;
  END IF;
  NEW.status := CASE NEW.workflow_status WHEN 'approved' THEN 'approved' WHEN 'rejected' THEN 'rejected' WHEN 'cancelled' THEN 'rejected' ELSE 'pending' END::public.approval_status;
  RETURN NEW;
END; $$;
CREATE TRIGGER change_order_guard BEFORE INSERT OR UPDATE ON public.change_orders FOR EACH ROW EXECUTE FUNCTION public.guard_change_order_write();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.change_orders FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

DROP POLICY change_orders_select ON public.change_orders;
DROP POLICY change_orders_update ON public.change_orders;
DROP POLICY change_orders_delete ON public.change_orders;
CREATE POLICY change_orders_select ON public.change_orders FOR SELECT TO authenticated USING (
  (SELECT public.is_manager((SELECT auth.uid()))) OR (SELECT public.has_role((SELECT auth.uid()), 'accountant'))
  OR (workflow_status <> 'draft' AND public.is_unit_client((SELECT auth.uid()), unit_id)));
CREATE POLICY change_orders_update ON public.change_orders FOR UPDATE TO authenticated
  USING ((SELECT public.is_manager((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_manager((SELECT auth.uid()))));
CREATE POLICY change_orders_delete ON public.change_orders FOR DELETE TO authenticated
  USING (workflow_status = 'draft' AND (SELECT public.is_manager((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.send_change_order(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.change_orders;
BEGIN
  IF NOT public.is_manager(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'change_orders') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.change_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR c.workflow_status <> 'draft' THEN RAISE EXCEPTION 'CHANGE_ORDER_STATE' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.co_op', 'workflow', true);
  UPDATE public.change_orders SET workflow_status = 'sent', sent_at = now() WHERE id = _id;
  PERFORM set_config('app.co_op', '', true);
  PERFORM public.notify_users(public.unit_client_ids(c.unit_id), 'change_order_sent', 'أمر تغيير بانتظار قرارك', 'A change order needs your decision',
    c.title_ar, c.title_en, '/portal', 'change_order', c.id, 'change_order_sent:' || c.id);
END; $$;

CREATE OR REPLACE FUNCTION public.decide_change_order(_id uuid, _approve boolean, _comment text DEFAULT NULL, _override_reason text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.change_orders; caller uuid := auth.uid(); is_client boolean; pay_id uuid;
BEGIN
  SELECT * INTO c FROM public.change_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF NOT public.module_allowed(caller, 'change_orders') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  is_client := public.is_unit_client(caller, c.unit_id);
  IF NOT is_client THEN
    IF NOT public.has_role(caller, 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF char_length(btrim(COALESCE(_override_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  END IF;
  IF c.workflow_status <> 'sent' THEN RAISE EXCEPTION 'CHANGE_ORDER_STATE' USING ERRCODE = 'P0001'; END IF;
  IF _approve AND c.amount > 0 THEN
    PERFORM set_config('app.payment_op', 'source', true);
    INSERT INTO public.payments (unit_id, label_ar, label_en, amount, currency, due_date, kind, source_id)
      VALUES (c.unit_id, 'أمر تغيير: ' || c.title_ar, 'Change order: ' || c.title_en, c.amount, c.currency, COALESCE(c.payment_due_date, current_date + 30), 'change_order', c.id)
      RETURNING id INTO pay_id;
    PERFORM set_config('app.payment_op', '', true);
  END IF;
  PERFORM set_config('app.co_op', 'workflow', true);
  UPDATE public.change_orders SET workflow_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, decided_by = caller, decided_at = now(),
    client_comment = NULLIF(btrim(COALESCE(_comment, '')), ''), override_reason = CASE WHEN is_client THEN NULL ELSE btrim(_override_reason) END, payment_id = pay_id
    WHERE id = _id;
  PERFORM set_config('app.co_op', '', true);
  PERFORM public.notify_users(public.role_user_ids('super_admin','engineering_supervisor','accountant'), 'change_order_decided',
    CASE WHEN _approve THEN 'تمت الموافقة على أمر تغيير' ELSE 'تم رفض أمر تغيير' END, CASE WHEN _approve THEN 'Change order approved' ELSE 'Change order rejected' END,
    c.title_ar, c.title_en, '/change-orders', 'change_order', c.id, 'change_order_decided:' || c.id);
  IF NOT is_client THEN
    PERFORM public.notify_users(public.unit_client_ids(c.unit_id), 'change_order_decided',
      CASE WHEN _approve THEN 'تم اعتماد أمر تغيير لوحدتك' ELSE 'تم رفض أمر تغيير لوحدتك' END, CASE WHEN _approve THEN 'A change order for your unit was approved' ELSE 'A change order for your unit was rejected' END,
      c.title_ar, c.title_en, '/portal', 'change_order', c.id, 'change_order_decided:' || c.id);
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.cancel_change_order(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.change_orders; caller uuid := auth.uid(); pay_status text;
BEGIN
  IF NOT public.is_manager(caller) OR NOT public.module_allowed(caller, 'change_orders') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO c FROM public.change_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR c.workflow_status IN ('rejected','cancelled') THEN RAISE EXCEPTION 'CHANGE_ORDER_STATE' USING ERRCODE = 'P0001'; END IF;
  IF c.workflow_status = 'approved' THEN
    IF NOT public.has_role(caller, 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF c.payment_id IS NOT NULL THEN
      SELECT status INTO pay_status FROM public.payments WHERE id = c.payment_id FOR UPDATE;
      IF pay_status = 'paid' THEN RAISE EXCEPTION 'CHANGE_ORDER_PAID' USING ERRCODE = 'P0001'; END IF;
      IF pay_status = 'pending' THEN UPDATE public.payments SET status = 'cancelled', cancel_reason = btrim(_reason) WHERE id = c.payment_id; END IF;
    END IF;
  END IF;
  PERFORM set_config('app.co_op', 'workflow', true);
  UPDATE public.change_orders SET workflow_status = 'cancelled', cancelled_at = now(), cancel_reason = btrim(_reason) WHERE id = _id;
  PERFORM set_config('app.co_op', '', true);
  IF c.workflow_status <> 'draft' THEN
    PERFORM public.notify_users(public.unit_client_ids(c.unit_id), 'change_order_cancelled', 'تم إلغاء أمر تغيير', 'A change order was cancelled',
      c.title_ar, c.title_en, '/portal', 'change_order', c.id, 'change_order_cancelled:' || c.id);
  END IF;
END; $$;
REVOKE EXECUTE ON FUNCTION public.send_change_order(uuid), public.decide_change_order(uuid, boolean, text, text), public.cancel_change_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_change_order(uuid), public.decide_change_order(uuid, boolean, text, text), public.cancel_change_order(uuid, text) TO authenticated;

-- ───────────────────────── BOQ catalog ─────────────────────────
CREATE TABLE public.boq_option_costs (
  option_id uuid PRIMARY KEY REFERENCES public.boq_options(id) ON DELETE CASCADE,
  cost_usd numeric(15,2) CHECK (cost_usd IS NULL OR cost_usd >= 0),
  cost_syp numeric(20,2) CHECK (cost_syp IS NULL OR cost_syp >= 0),
  updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.boq_option_costs (option_id, cost_usd, cost_syp) SELECT id, cost_usd, cost_syp FROM public.boq_options WHERE cost_usd IS NOT NULL OR cost_syp IS NOT NULL;
UPDATE public.boq_options SET cost_usd = NULL, cost_syp = NULL WHERE cost_usd IS NOT NULL OR cost_syp IS NOT NULL;
ALTER TABLE public.boq_options ADD CONSTRAINT boq_options_costs_moved CHECK (cost_usd IS NULL AND cost_syp IS NULL);
COMMENT ON COLUMN public.boq_options.cost_usd IS 'DEPRECATED: replaced by boq_option_costs.cost_usd (Super Admin only)';
COMMENT ON COLUMN public.boq_options.cost_syp IS 'DEPRECATED: replaced by boq_option_costs.cost_syp (Super Admin only)';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.boq_option_costs TO authenticated;
GRANT ALL ON public.boq_option_costs TO service_role;
ALTER TABLE public.boq_option_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY boq_costs_all ON public.boq_option_costs FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));
CREATE TRIGGER zz_set_updated_at BEFORE UPDATE ON public.boq_option_costs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.boq_option_costs FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('option_id');

DROP POLICY boq_categories_select ON public.boq_categories;
DROP POLICY boq_options_select ON public.boq_options;
CREATE POLICY boq_categories_select ON public.boq_categories FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'accountant')));
CREATE POLICY boq_options_select ON public.boq_options FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'accountant')));

CREATE TABLE public.payment_schedule_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL,
  name_en text NOT NULL,
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_schedule_templates TO authenticated;
GRANT ALL ON public.payment_schedule_templates TO service_role;
ALTER TABLE public.payment_schedule_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY schedule_templates_select ON public.payment_schedule_templates FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'accountant')));
CREATE POLICY schedule_templates_insert ON public.payment_schedule_templates FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));
CREATE POLICY schedule_templates_update ON public.payment_schedule_templates FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));
CREATE POLICY schedule_templates_delete ON public.payment_schedule_templates FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));
CREATE TRIGGER zz_set_updated_at BEFORE UPDATE ON public.payment_schedule_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.payment_schedule_templates FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
INSERT INTO public.payment_schedule_templates (name_ar, name_en, sort_order, milestones) VALUES
  ('أربع دفعات قياسية', 'Standard four milestones', 1, '[{"label_ar":"دفعة أولى عند التوقيع","label_en":"Down payment on signing","percent":30,"offset_days":0},{"label_ar":"بعد أعمال التأسيس","label_en":"After first-fix works","percent":30,"offset_days":45},{"label_ar":"بعد الأرضيات والدهان","label_en":"After flooring and painting","percent":30,"offset_days":90},{"label_ar":"عند التسليم","label_en":"On handover","percent":10,"offset_days":120}]'),
  ('نصف مقدماً ونصف عند التسليم', 'Half upfront, half on handover', 2, '[{"label_ar":"دفعة مقدمة","label_en":"Upfront payment","percent":50,"offset_days":0},{"label_ar":"عند التسليم","label_en":"On handover","percent":50,"offset_days":90}]');

CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.boq_categories FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.boq_options FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.task_costs FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('task_id');

-- ───────────────────────── Quotations ─────────────────────────
ALTER TABLE public.quotations
  ADD COLUMN version integer NOT NULL DEFAULT 1,
  ADD COLUMN root_id uuid,
  ADD COLUMN supersedes_id uuid REFERENCES public.quotations(id),
  ADD COLUMN is_current boolean NOT NULL DEFAULT true,
  ADD COLUMN client_name text,
  ADD COLUMN quote_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN valid_until date,
  ADD COLUMN terms text,
  ADD COLUMN sent_at timestamptz,
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN decided_by uuid,
  ADD COLUMN decision_note text,
  ADD COLUMN pdf_path text,
  ADD COLUMN schedule_created_at timestamptz;
ALTER TABLE public.quotations ALTER COLUMN quotation_number SET DEFAULT '';
ALTER TABLE public.quotations DROP CONSTRAINT quotations_status_check;
ALTER TABLE public.quotations ADD CONSTRAINT quotations_status_check CHECK (status IN ('draft','sent','approved','rejected','expired','superseded'));
CREATE INDEX IF NOT EXISTS idx_quotations_root ON public.quotations (root_id);
CREATE INDEX IF NOT EXISTS idx_quotations_supersedes ON public.quotations (supersedes_id);
ALTER TABLE public.quotation_items
  ADD COLUMN category_ar text, ADD COLUMN category_en text, ADD COLUMN name_ar text, ADD COLUMN name_en text, ADD COLUMN unit text,
  ADD COLUMN price_overridden boolean NOT NULL DEFAULT false;
ALTER TABLE public.quotation_financials ADD COLUMN item_costs jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.quotation_counters (year integer PRIMARY KEY, last_value integer NOT NULL);
GRANT ALL ON public.quotation_counters TO service_role;
ALTER TABLE public.quotation_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY quotation_counters_admin_read ON public.quotation_counters FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));
GRANT SELECT ON public.quotation_counters TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_quotation_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid(); op text := COALESCE(current_setting('app.quote_op', true), ''); n integer; yr integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF op <> 'revise' OR COALESCE(NEW.quotation_number, '') = '' THEN
      yr := extract(year FROM COALESCE(NEW.quote_date, current_date))::integer;
      INSERT INTO public.quotation_counters AS c (year, last_value) VALUES (yr, 1)
        ON CONFLICT (year) DO UPDATE SET last_value = c.last_value + 1 RETURNING c.last_value INTO n;
      NEW.quotation_number := 'Q-' || yr || '-' || lpad(n::text, 4, '0');
      NEW.version := 1; NEW.supersedes_id := NULL;
    END IF;
    IF NEW.root_id IS NULL THEN NEW.root_id := NEW.id; END IF;
    IF caller IS NOT NULL THEN
      NEW.created_by := caller; NEW.status := 'draft'; NEW.sent_at := NULL; NEW.decided_at := NULL; NEW.decided_by := NULL; NEW.schedule_created_at := NULL; NEW.is_current := true;
    END IF;
    RETURN NEW;
  END IF;
  IF caller IS NULL OR op IN ('workflow','revise') OR COALESCE(current_setting('app.purge', true), '') = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'QUOTATION_LOCKED' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.status <> OLD.status OR NEW.quotation_number <> OLD.quotation_number OR NEW.version <> OLD.version
      OR NEW.root_id IS DISTINCT FROM OLD.root_id OR NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;
CREATE TRIGGER quotation_guard BEFORE INSERT OR UPDATE OR DELETE ON public.quotations FOR EACH ROW EXECUTE FUNCTION public.guard_quotation_write();

CREATE OR REPLACE FUNCTION public.guard_quotation_child_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE qid uuid := COALESCE(NEW.quotation_id, OLD.quotation_id); st text;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(current_setting('app.quote_op', true), '') IN ('workflow','revise') OR COALESCE(current_setting('app.purge', true), '') = 'on' THEN
    RETURN COALESCE(NEW, OLD); END IF;
  SELECT status INTO st FROM public.quotations WHERE id = qid;
  IF st IS NOT NULL AND st <> 'draft' THEN RAISE EXCEPTION 'QUOTATION_LOCKED' USING ERRCODE = 'P0001'; END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;
CREATE TRIGGER quotation_item_guard BEFORE INSERT OR UPDATE OR DELETE ON public.quotation_items FOR EACH ROW EXECUTE FUNCTION public.guard_quotation_child_write();
CREATE TRIGGER quotation_financials_guard BEFORE INSERT OR UPDATE OR DELETE ON public.quotation_financials FOR EACH ROW EXECUTE FUNCTION public.guard_quotation_child_write();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.quotations FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.quotation_financials FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('quotation_id');

DROP POLICY quotations_select ON public.quotations;
CREATE POLICY quotations_select ON public.quotations FOR SELECT TO authenticated USING (
  (SELECT public.has_role((SELECT auth.uid()), 'super_admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'accountant'))
  OR (client_id = (SELECT auth.uid()) AND status IN ('sent','approved','rejected','expired')));
DROP POLICY quotation_items_select ON public.quotation_items;
CREATE POLICY quotation_items_select ON public.quotation_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_items.quotation_id));

-- One atomic save for the builder. Totals are recomputed here; cost and margin go only to the Super-Admin-only table.
CREATE OR REPLACE FUNCTION public.save_quotation(_id uuid, _header jsonb, _items jsonb, _financials jsonb) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE qid uuid := _id; total numeric; area numeric := (_header ->> 'area_sqm')::numeric; rate numeric := (_header ->> 'manual_fx_rate')::numeric;
  cur public.currency_code := (_header ->> 'currency')::public.currency_code; schedule jsonb := COALESCE(_header -> 'payment_schedule', '[]'::jsonb);
  pct numeric; cost numeric := COALESCE((_financials ->> 'total_internal_cost')::numeric, 0); profit numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF area IS NULL OR area <= 0 THEN RAISE EXCEPTION 'INVALID_AREA' USING ERRCODE = 'P0001'; END IF;
  IF rate IS NULL OR rate <= 0 THEN RAISE EXCEPTION 'INVALID_FX_RATE' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_array_length(schedule) > 0 THEN
    SELECT COALESCE(sum((m ->> 'percent')::numeric), 0) INTO pct FROM jsonb_array_elements(schedule) m;
    IF pct <> 100 THEN RAISE EXCEPTION 'SCHEDULE_NOT_100' USING ERRCODE = 'P0001'; END IF;
  END IF;
  SELECT COALESCE(sum(round(x.quantity * x.unit_price, 2)), 0) INTO total
    FROM jsonb_to_recordset(COALESCE(_items, '[]'::jsonb)) AS x(quantity numeric, unit_price numeric);
  IF qid IS NULL THEN
    INSERT INTO public.quotations (unit_id, client_id, client_name, currency, manual_fx_rate, area_sqm, design_preferences, payment_schedule, valid_until, terms, selling_total, selling_price_per_sqm)
      VALUES ((_header ->> 'unit_id')::uuid, NULLIF(_header ->> 'client_id', '')::uuid, NULLIF(btrim(COALESCE(_header ->> 'client_name', '')), ''), cur, rate, area,
        NULLIF(_header ->> 'design_preferences', ''), schedule, NULLIF(_header ->> 'valid_until', '')::date, NULLIF(_header ->> 'terms', ''), total, round(total / area, 2))
      RETURNING id INTO qid;
  ELSE
    UPDATE public.quotations SET unit_id = (_header ->> 'unit_id')::uuid, client_id = NULLIF(_header ->> 'client_id', '')::uuid,
      client_name = NULLIF(btrim(COALESCE(_header ->> 'client_name', '')), ''), currency = cur, manual_fx_rate = rate, area_sqm = area,
      design_preferences = NULLIF(_header ->> 'design_preferences', ''), payment_schedule = schedule, valid_until = NULLIF(_header ->> 'valid_until', '')::date,
      terms = NULLIF(_header ->> 'terms', ''), selling_total = total, selling_price_per_sqm = round(total / area, 2)
      WHERE id = qid;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
    DELETE FROM public.quotation_items WHERE quotation_id = qid;
  END IF;
  INSERT INTO public.quotation_items (quotation_id, option_id, category_ar, category_en, name_ar, name_en, unit, specification, quantity, unit_price, price_overridden, sort_order)
    SELECT qid, x.option_id, x.category_ar, x.category_en, x.name_ar, x.name_en, x.unit, x.specification, x.quantity, x.unit_price, COALESCE(x.price_overridden, false), COALESCE(x.sort_order, 0)
    FROM jsonb_to_recordset(COALESCE(_items, '[]'::jsonb)) AS x(option_id uuid, category_ar text, category_en text, name_ar text, name_en text, unit text, specification text,
      quantity numeric, unit_price numeric, price_overridden boolean, sort_order integer)
    WHERE x.quantity > 0;
  profit := total - cost;
  INSERT INTO public.quotation_financials (quotation_id, internal_cost_per_sqm, total_internal_cost, profit_margin_percentage, net_profit_usd, net_profit_syp, item_costs)
    VALUES (qid, round(cost / area, 2), cost, LEAST(GREATEST(COALESCE((_financials ->> 'profit_margin_percentage')::numeric, 0), -999), 9999),
      CASE WHEN cur = 'USD' THEN profit ELSE round(profit / rate, 2) END, CASE WHEN cur = 'SYP' THEN profit ELSE round(profit * rate, 2) END,
      COALESCE(_financials -> 'item_costs', '{}'::jsonb))
    ON CONFLICT (quotation_id) DO UPDATE SET internal_cost_per_sqm = EXCLUDED.internal_cost_per_sqm, total_internal_cost = EXCLUDED.total_internal_cost,
      profit_margin_percentage = EXCLUDED.profit_margin_percentage, net_profit_usd = EXCLUDED.net_profit_usd, net_profit_syp = EXCLUDED.net_profit_syp,
      item_costs = EXCLUDED.item_costs, updated_at = now();
  RETURN qid;
END; $$;

CREATE OR REPLACE FUNCTION public.set_quotation_status(_id uuid, _status text, _note text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quotations; caller uuid := auth.uid();
BEGIN
  IF NOT public.has_role(caller, 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF NOT ((q.status = 'draft' AND _status = 'sent') OR (q.status = 'sent' AND _status IN ('approved','rejected','expired'))) THEN
    RAISE EXCEPTION 'QUOTATION_STATE' USING ERRCODE = 'P0001'; END IF;
  IF _status = 'sent' AND NOT EXISTS (SELECT 1 FROM public.quotation_items WHERE quotation_id = _id) THEN RAISE EXCEPTION 'QUOTATION_EMPTY' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.quote_op', 'workflow', true);
  UPDATE public.quotations SET status = _status, sent_at = CASE WHEN _status = 'sent' THEN now() ELSE sent_at END,
    decided_at = CASE WHEN _status <> 'sent' THEN now() END, decided_by = CASE WHEN _status <> 'sent' THEN caller END,
    decision_note = NULLIF(btrim(COALESCE(_note, '')), '') WHERE id = _id;
  PERFORM set_config('app.quote_op', '', true);
  IF _status = 'sent' AND q.client_id IS NOT NULL THEN
    PERFORM public.notify_users(ARRAY[q.client_id], 'quotation_sent', 'عرض سعر جديد', 'New quotation', q.quotation_number, q.quotation_number, '/portal', 'quotation', q.id, 'quotation_sent:' || q.id);
  ELSIF _status IN ('approved','rejected') THEN
    PERFORM public.notify_users(public.role_user_ids('super_admin','accountant'), 'quotation_decided',
      CASE WHEN _status = 'approved' THEN 'تم اعتماد عرض سعر' ELSE 'تم رفض عرض سعر' END, CASE WHEN _status = 'approved' THEN 'Quotation approved' ELSE 'Quotation rejected' END,
      q.quotation_number, q.quotation_number, '/quotations', 'quotation', q.id, 'quotation_decided:' || q.id);
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.copy_quotation(_id uuid, _revise boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quotations; new_id uuid; root public.quotations; next_version integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF _revise THEN
    IF q.status NOT IN ('sent','rejected','expired') OR NOT q.is_current THEN RAISE EXCEPTION 'QUOTATION_STATE' USING ERRCODE = 'P0001'; END IF;
    SELECT * INTO root FROM public.quotations WHERE id = COALESCE(q.root_id, q.id);
    SELECT max(version) + 1 INTO next_version FROM public.quotations WHERE COALESCE(root_id, id) = root.id;
    PERFORM set_config('app.quote_op', 'revise', true);
    INSERT INTO public.quotations (quotation_number, unit_id, client_id, client_name, currency, manual_fx_rate, area_sqm, design_preferences, payment_schedule, status,
        selling_price_per_sqm, selling_total, created_by, version, root_id, supersedes_id, valid_until, terms)
      VALUES (root.quotation_number || '-R' || next_version, q.unit_id, q.client_id, q.client_name, q.currency, q.manual_fx_rate, q.area_sqm, q.design_preferences, q.payment_schedule, 'draft',
        q.selling_price_per_sqm, q.selling_total, auth.uid(), next_version, root.id, q.id, q.valid_until, q.terms)
      RETURNING id INTO new_id;
    UPDATE public.quotations SET is_current = false, status = CASE WHEN status = 'sent' THEN 'superseded' ELSE status END WHERE id = q.id;
  ELSE
    PERFORM set_config('app.quote_op', 'workflow', true);
    INSERT INTO public.quotations (unit_id, client_id, client_name, currency, manual_fx_rate, area_sqm, design_preferences, payment_schedule, selling_price_per_sqm, selling_total, valid_until, terms)
      VALUES (q.unit_id, q.client_id, q.client_name, q.currency, q.manual_fx_rate, q.area_sqm, q.design_preferences, q.payment_schedule, q.selling_price_per_sqm, q.selling_total, q.valid_until, q.terms)
      RETURNING id INTO new_id;
  END IF;
  INSERT INTO public.quotation_items (quotation_id, option_id, category_ar, category_en, name_ar, name_en, unit, specification, quantity, unit_price, price_overridden, sort_order)
    SELECT new_id, option_id, category_ar, category_en, name_ar, name_en, unit, specification, quantity, unit_price, price_overridden, sort_order FROM public.quotation_items WHERE quotation_id = q.id;
  INSERT INTO public.quotation_financials (quotation_id, internal_cost_per_sqm, total_internal_cost, profit_margin_percentage, net_profit_usd, net_profit_syp, item_costs)
    SELECT new_id, internal_cost_per_sqm, total_internal_cost, profit_margin_percentage, net_profit_usd, net_profit_syp, item_costs FROM public.quotation_financials WHERE quotation_id = q.id;
  PERFORM set_config('app.quote_op', '', true);
  RETURN new_id;
END; $$;

-- An approved quotation becomes the unit's installments in one step, once.
CREATE OR REPLACE FUNCTION public.create_schedule_from_quotation(_id uuid, _start date) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quotations; n integer := 0; m jsonb; assigned numeric := 0; amt numeric; total_items integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR q.status <> 'approved' THEN RAISE EXCEPTION 'QUOTATION_STATE' USING ERRCODE = 'P0001'; END IF;
  IF q.schedule_created_at IS NOT NULL THEN RAISE EXCEPTION 'SCHEDULE_EXISTS' USING ERRCODE = 'P0001'; END IF;
  total_items := jsonb_array_length(q.payment_schedule);
  IF total_items = 0 THEN RAISE EXCEPTION 'SCHEDULE_NOT_100' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.payment_op', 'source', true);
  FOR m IN SELECT * FROM jsonb_array_elements(q.payment_schedule) LOOP
    n := n + 1;
    -- The last installment takes the rounding remainder so the schedule always equals the quoted total.
    amt := CASE WHEN n = total_items THEN q.selling_total - assigned ELSE round(q.selling_total * (m ->> 'percent')::numeric / 100, 2) END;
    assigned := assigned + amt;
    INSERT INTO public.payments (unit_id, client_id, label_ar, label_en, amount, currency, due_date, manual_fx_rate, kind, source_id)
      VALUES (q.unit_id, q.client_id, COALESCE(m ->> 'label_ar', 'دفعة ' || n) || ' — ' || q.quotation_number, COALESCE(m ->> 'label_en', 'Installment ' || n) || ' — ' || q.quotation_number,
        amt, q.currency, COALESCE(_start, current_date) + COALESCE((m ->> 'offset_days')::integer, 0), q.manual_fx_rate, 'quotation', q.id);
  END LOOP;
  PERFORM set_config('app.payment_op', '', true);
  PERFORM set_config('app.quote_op', 'workflow', true);
  UPDATE public.quotations SET schedule_created_at = now() WHERE id = _id;
  PERFORM set_config('app.quote_op', '', true);
  RETURN n;
END; $$;
CREATE OR REPLACE FUNCTION public.set_quotation_pdf(_id uuid, _path text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.quote_op', 'workflow', true);
  UPDATE public.quotations SET pdf_path = _path WHERE id = _id;
  PERFORM set_config('app.quote_op', '', true);
END; $$;
REVOKE EXECUTE ON FUNCTION public.save_quotation(uuid, jsonb, jsonb, jsonb), public.set_quotation_status(uuid, text, text), public.copy_quotation(uuid, boolean),
  public.create_schedule_from_quotation(uuid, date), public.set_quotation_pdf(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_quotation(uuid, jsonb, jsonb, jsonb), public.set_quotation_status(uuid, text, text), public.copy_quotation(uuid, boolean),
  public.create_schedule_from_quotation(uuid, date), public.set_quotation_pdf(uuid, text) TO authenticated;

-- The printed quotation is built only from this view: it has no cost, margin or profit column, and never reads quotation_financials.
CREATE VIEW public.quotation_documents WITH (security_invoker = true) AS
  SELECT q.id, q.quotation_number, q.version, q.status, q.quote_date, q.valid_until, q.currency, q.manual_fx_rate, q.area_sqm, q.design_preferences, q.payment_schedule,
    q.selling_price_per_sqm, q.selling_total, q.terms, q.client_id, q.client_name, q.unit_id, u.unit_number, u.floor,
    p.name_ar AS project_name_ar, p.name_en AS project_name_en, p.location_ar, p.location_en,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('category_ar', i.category_ar, 'category_en', i.category_en, 'name_ar', i.name_ar, 'name_en', i.name_en,
        'unit', i.unit, 'quantity', i.quantity, 'specification', i.specification) ORDER BY i.sort_order, i.created_at)
      FROM public.quotation_items i WHERE i.quotation_id = q.id), '[]'::jsonb) AS items
  FROM public.quotations q JOIN public.units u ON u.id = q.unit_id JOIN public.projects p ON p.id = u.project_id;
GRANT SELECT ON public.quotation_documents TO authenticated;

-- ───────────────────────── Contractor payouts ─────────────────────────
ALTER TABLE public.contractor_extracts
  ADD COLUMN approved_by uuid, ADD COLUMN approved_at timestamptz, ADD COLUMN paid_at date,
  ADD COLUMN paid_fx_rate numeric CHECK (paid_fx_rate IS NULL OR paid_fx_rate > 0), ADD COLUMN paid_by uuid, ADD COLUMN notes text, ADD COLUMN created_by uuid;
-- A task can sit in one extract only, so it can never be paid twice.
CREATE UNIQUE INDEX IF NOT EXISTS contractor_extract_items_task_once ON public.contractor_extract_items (task_id);
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.contractor_extracts FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

DROP POLICY extracts_insert ON public.contractor_extracts;
DROP POLICY extracts_update ON public.contractor_extracts;
DROP POLICY extracts_delete ON public.contractor_extracts;
DROP POLICY extracts_select ON public.contractor_extracts;
DROP POLICY extract_items_insert ON public.contractor_extract_items;
DROP POLICY extract_items_update ON public.contractor_extract_items;
DROP POLICY extract_items_delete ON public.contractor_extract_items;
-- Extracts change only through the functions below; a payee sees their own once approved.
CREATE POLICY extracts_select ON public.contractor_extracts FOR SELECT TO authenticated USING (
  (SELECT public.is_finance((SELECT auth.uid()))) OR (contractor_id = (SELECT auth.uid()) AND status IN ('approved','paid')));

CREATE OR REPLACE VIEW public.contractor_payable WITH (security_invoker = true) AS
  SELECT t.assignee_id AS contractor_id, s.project_id, s.unit_id,
    COALESCE(sum(tc.contractor_rate_usd), 0) AS payable_usd, COALESCE(sum(tc.contractor_rate_syp), 0) AS payable_syp, count(*) AS task_count
  FROM public.tasks t JOIN public.stages s ON s.id = t.stage_id JOIN public.task_costs tc ON tc.task_id = t.id
  WHERE t.status = 'done' AND t.assignee_id IS NOT NULL AND (COALESCE(tc.contractor_rate_usd, 0) > 0 OR COALESCE(tc.contractor_rate_syp, 0) > 0)
    AND NOT EXISTS (SELECT 1 FROM public.contractor_extract_items cei WHERE cei.task_id = t.id)
  GROUP BY t.assignee_id, s.project_id, s.unit_id;

CREATE OR REPLACE FUNCTION public.assert_payout_manager() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_finance(auth.uid()) OR NOT public.module_allowed(auth.uid(), 'payouts') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.generate_contractor_extract(_contractor uuid, _project uuid, _unit uuid, _start date, _end date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid; n integer;
BEGIN
  PERFORM public.assert_payout_manager();
  IF _start IS NULL OR _end IS NULL OR _start > _end THEN RAISE EXCEPTION 'INVALID_PERIOD' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.contractor_extracts (contractor_id, project_id, unit_id, period_start, period_end, status, created_by)
    VALUES (_contractor, _project, _unit, _start, _end, 'draft', auth.uid()) RETURNING id INTO new_id;
  INSERT INTO public.contractor_extract_items (extract_id, task_id, completion_percentage, amount_usd, amount_syp)
    SELECT new_id, t.id, 100, COALESCE(tc.contractor_rate_usd, 0), COALESCE(tc.contractor_rate_syp, 0)
    FROM public.tasks t JOIN public.stages s ON s.id = t.stage_id JOIN public.task_costs tc ON tc.task_id = t.id
    WHERE t.assignee_id = _contractor AND t.status = 'done' AND s.project_id = _project AND (_unit IS NULL OR s.unit_id = _unit)
      AND COALESCE(t.completed_at, t.updated_at)::date BETWEEN _start AND _end
      AND (COALESCE(tc.contractor_rate_usd, 0) > 0 OR COALESCE(tc.contractor_rate_syp, 0) > 0)
      AND NOT EXISTS (SELECT 1 FROM public.contractor_extract_items cei WHERE cei.task_id = t.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'NO_PAYABLE_TASKS' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.contractor_extracts e SET amount_usd = x.usd, amount_syp = x.syp
    FROM (SELECT sum(amount_usd) usd, sum(amount_syp) syp FROM public.contractor_extract_items WHERE extract_id = new_id) x WHERE e.id = new_id;
  RETURN new_id;
END; $$;

CREATE OR REPLACE FUNCTION public.approve_contractor_extract(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.contractor_extracts;
BEGIN
  PERFORM public.assert_payout_manager();
  SELECT * INTO e FROM public.contractor_extracts WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR e.status <> 'draft' THEN RAISE EXCEPTION 'EXTRACT_STATE' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.contractor_extracts SET status = 'approved', approved_by = auth.uid(), approved_at = now() WHERE id = _id;
  PERFORM public.notify_users(ARRAY[e.contractor_id], 'payout_approved', 'تم اعتماد مستخلصك', 'Your payout statement was approved',
    to_char(e.period_start, 'YYYY-MM-DD') || ' → ' || to_char(e.period_end, 'YYYY-MM-DD'), to_char(e.period_start, 'YYYY-MM-DD') || ' → ' || to_char(e.period_end, 'YYYY-MM-DD'),
    '/payouts', 'contractor_extract', e.id, 'payout_approved:' || e.id);
END; $$;

CREATE OR REPLACE FUNCTION public.pay_contractor_extract(_id uuid, _paid_at date, _fx_rate numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.contractor_extracts; cname text;
BEGIN
  PERFORM public.assert_payout_manager();
  IF _paid_at IS NULL OR _paid_at > current_date THEN RAISE EXCEPTION 'INVALID_PAID_DATE' USING ERRCODE = 'P0001'; END IF;
  IF _fx_rate IS NULL OR _fx_rate <= 0 THEN RAISE EXCEPTION 'INVALID_FX_RATE' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO e FROM public.contractor_extracts WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR e.status <> 'approved' THEN RAISE EXCEPTION 'EXTRACT_STATE' USING ERRCODE = 'P0001'; END IF;
  SELECT full_name INTO cname FROM public.profiles WHERE id = e.contractor_id;
  UPDATE public.contractor_extracts SET status = 'paid', paid_at = _paid_at, paid_fx_rate = _fx_rate, paid_by = auth.uid() WHERE id = _id;
  IF e.amount_usd > 0 THEN
    PERFORM public.post_ledger('out', 'contractor_payout', 'مستخلص مقاول: ' || COALESCE(cname, ''), 'Contractor payout: ' || COALESCE(cname, ''), e.amount_usd, 'USD', _paid_at, _fx_rate,
      'contractor_extract', e.id, e.project_id, e.unit_id, 'contractor', e.contractor_id, cname);
  END IF;
  IF e.amount_syp > 0 THEN
    PERFORM public.post_ledger('out', 'contractor_payout', 'مستخلص مقاول: ' || COALESCE(cname, ''), 'Contractor payout: ' || COALESCE(cname, ''), e.amount_syp, 'SYP', _paid_at, _fx_rate,
      'contractor_extract', e.id, e.project_id, e.unit_id, 'contractor', e.contractor_id, cname);
  END IF;
  PERFORM public.notify_users(ARRAY[e.contractor_id], 'payout_paid', 'تم صرف مستخلصك', 'Your payout was paid',
    to_char(_paid_at, 'YYYY-MM-DD'), to_char(_paid_at, 'YYYY-MM-DD'), '/payouts', 'contractor_extract', e.id, 'payout_paid:' || e.id);
END; $$;

CREATE OR REPLACE FUNCTION public.delete_contractor_extract(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_payout_manager();
  DELETE FROM public.contractor_extracts WHERE id = _id AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'EXTRACT_STATE' USING ERRCODE = 'P0001'; END IF;
END; $$;

-- A payee's own totals, per currency. Rates stay hidden from everyone else.
CREATE OR REPLACE FUNCTION public.my_payout_summary() RETURNS TABLE (currency text, earned numeric, paid numeric, approved numeric, in_review numeric, not_extracted numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH mine AS (
    SELECT t.id, COALESCE(tc.contractor_rate_usd, 0) AS usd, COALESCE(tc.contractor_rate_syp, 0) AS syp,
      (SELECT ce.status FROM public.contractor_extract_items cei JOIN public.contractor_extracts ce ON ce.id = cei.extract_id WHERE cei.task_id = t.id) AS st
    FROM public.tasks t JOIN public.task_costs tc ON tc.task_id = t.id
    WHERE t.assignee_id = auth.uid() AND t.status = 'done' AND public.is_active_user(auth.uid()) AND public.module_allowed(auth.uid(), 'payouts'))
  SELECT c.currency, COALESCE(sum(c.amount), 0), COALESCE(sum(c.amount) FILTER (WHERE c.st = 'paid'), 0), COALESCE(sum(c.amount) FILTER (WHERE c.st = 'approved'), 0),
    COALESCE(sum(c.amount) FILTER (WHERE c.st = 'draft'), 0), COALESCE(sum(c.amount) FILTER (WHERE c.st IS NULL), 0)
  FROM (SELECT 'USD' AS currency, usd AS amount, st FROM mine UNION ALL SELECT 'SYP', syp, st FROM mine) c GROUP BY c.currency; $$;
REVOKE EXECUTE ON FUNCTION public.assert_payout_manager(), public.generate_contractor_extract(uuid, uuid, uuid, date, date), public.approve_contractor_extract(uuid),
  public.pay_contractor_extract(uuid, date, numeric), public.delete_contractor_extract(uuid), public.my_payout_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_contractor_extract(uuid, uuid, uuid, date, date), public.approve_contractor_extract(uuid),
  public.pay_contractor_extract(uuid, date, numeric), public.delete_contractor_extract(uuid), public.my_payout_summary() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.assert_payout_manager() FROM authenticated;

-- ───────────────────────── Permission overrides + module gates ─────────────────────────
DROP POLICY overrides_select ON public.permission_overrides;
CREATE POLICY overrides_select ON public.permission_overrides FOR SELECT TO authenticated USING (
  (SELECT public.has_role((SELECT auth.uid()), 'super_admin'))
  OR role IN (SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid())));
CREATE OR REPLACE FUNCTION public.guard_permission_override() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role = 'super_admin' THEN RAISE EXCEPTION 'CANNOT_RESTRICT_ADMIN' USING ERRCODE = 'P0001'; END IF;
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by); NEW.updated_at := now();
  RETURN NEW;
END; $$;
CREATE TRIGGER permission_override_guard BEFORE INSERT OR UPDATE ON public.permission_overrides FOR EACH ROW EXECUTE FUNCTION public.guard_permission_override();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.permission_overrides FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER zzz_audit AFTER INSERT OR UPDATE OR DELETE ON public.config_snapshots FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

-- The same override table the screens read is enforced here, so hiding a module cannot be bypassed.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('ledger_entries','ledger'), ('change_orders','change_orders'), ('quotations','quotations'), ('quotation_items','quotations'),
    ('quotation_financials','costs'), ('boq_option_costs','costs'), ('task_costs','costs'),
    ('contractor_extracts','payouts'), ('contractor_extract_items','payouts'), ('leads','crm'), ('suppliers','suppliers'),
    ('materials','materials'), ('stock_movements','materials'), ('labor_logs','labor'), ('petty_cash_logs','petty_cash'), ('legal_documents','legal')
  ) AS v(tbl, res) LOOP
    EXECUTE format('CREATE POLICY module_gate ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.module_allowed((SELECT auth.uid()), %L))) WITH CHECK ((SELECT public.module_allowed((SELECT auth.uid()), %L)))', r.tbl, r.res, r.res);
  END LOOP;
END $$;

-- ───────────────────────── Storage: attachments and legal folders ─────────────────────────
DROP POLICY project_files_select ON storage.objects;
CREATE POLICY project_files_select ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'project-files' AND (
    EXISTS (SELECT 1 FROM public.blueprints b WHERE b.file_path = objects.name AND public.can_access_unit((SELECT auth.uid()), b.unit_id))
    OR EXISTS (SELECT 1 FROM public.file_attachments a WHERE a.file_path = objects.name)
    OR EXISTS (SELECT 1 FROM public.legal_documents l WHERE l.file_path = objects.name)
    OR (owner_id = ((SELECT auth.uid()))::text AND (SELECT public.is_active_user((SELECT auth.uid()))))));
DROP POLICY project_files_insert ON storage.objects;
CREATE POLICY project_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'project-files' AND (
    ((SELECT public.is_manager((SELECT auth.uid()))) AND EXISTS (SELECT 1 FROM public.units u WHERE (u.id)::text = (storage.foldername(objects.name))[1]))
    OR ((storage.foldername(objects.name))[1] = 'attachments' AND (storage.foldername(objects.name))[2] = ((SELECT auth.uid()))::text
        AND (SELECT public.is_office_staff((SELECT auth.uid()))))
    OR ((storage.foldername(objects.name))[1] = 'legal' AND (SELECT public.has_role((SELECT auth.uid()), 'super_admin')))));
DROP POLICY project_files_delete ON storage.objects;
CREATE POLICY project_files_delete ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'project-files' AND (
    (SELECT public.is_manager((SELECT auth.uid()))) OR (SELECT public.is_finance((SELECT auth.uid())))
    OR (owner_id = ((SELECT auth.uid()))::text AND (SELECT public.is_active_user((SELECT auth.uid()))))));
