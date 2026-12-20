/*
# Phase 1 foundation schema (from database/foundation.sql)

1. Applies the existing Phase 1 ERP foundation that was not yet present in this database:
   enums, all ERP tables, helper functions (has_role, is_office_staff, can_access_unit...),
   progress recalculation triggers, blueprint/change-order/task guard triggers, RLS on all
   tables with per-verb policies, indexes, and demo seed data (projects, units, stages,
   tasks, task costs, snags, blueprints, payments, ledger entries, change orders, BOQ categories).
2. Security: RLS enabled on every table, policies scoped to authenticated with role helpers.
*/
CREATE TYPE public.app_role AS ENUM ('super_admin','accountant','engineering_supervisor','site_engineer','contractor','craftsman','client');
CREATE TYPE public.unit_status AS ENUM ('available','reserved','sold');
CREATE TYPE public.stage_kind AS ENUM ('construction','finishing');
CREATE TYPE public.task_status AS ENUM ('pending','in_progress','done','issue');
CREATE TYPE public.approval_status AS ENUM ('pending','approved','rejected');
CREATE TYPE public.currency_code AS ENUM ('USD','SYP');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  full_name_ar text,
  phone text,
  preferred_language text NOT NULL DEFAULT 'ar' CHECK (preferred_language IN ('ar','en')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  assigned_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE,
  name_ar text NOT NULL, name_en text NOT NULL,
  location_ar text NOT NULL DEFAULT 'مدينة ماروتا، دمشق', location_en text NOT NULL DEFAULT 'Marota City, Damascus',
  description_ar text, description_en text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','on_hold')),
  completion_percentage numeric(5,2) NOT NULL DEFAULT 0,
  start_date date, target_date date, created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  unit_number text NOT NULL, floor integer NOT NULL, area_sqm numeric(10,2) NOT NULL CHECK (area_sqm > 0),
  orientation_ar text, orientation_en text, status public.unit_status NOT NULL DEFAULT 'available',
  price_usd numeric(15,2) CHECK (price_usd IS NULL OR price_usd >= 0),
  price_syp numeric(20,2) CHECK (price_syp IS NULL OR price_syp >= 0),
  completion_percentage numeric(5,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id, unit_number)
);
CREATE TABLE public.unit_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL UNIQUE REFERENCES public.units(id) ON DELETE CASCADE,
  client_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  linked_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  unit_id uuid REFERENCES public.units(id) ON DELETE CASCADE, kind public.stage_kind NOT NULL,
  name_ar text NOT NULL, name_en text NOT NULL, sort_order integer NOT NULL DEFAULT 0,
  weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (weight > 0), completion_percentage numeric(5,2) NOT NULL DEFAULT 0,
  start_date date, due_date date, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stage_id uuid NOT NULL REFERENCES public.stages(id) ON DELETE CASCADE,
  title_ar text NOT NULL, title_en text NOT NULL, description text,
  status public.task_status NOT NULL DEFAULT 'pending', assignee_id uuid REFERENCES auth.users(id),
  completion_weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (completion_weight > 0), due_date date,
  completed_at timestamptz, sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.task_costs (
  task_id uuid PRIMARY KEY REFERENCES public.tasks(id) ON DELETE CASCADE,
  cost_usd numeric(15,2) CHECK (cost_usd IS NULL OR cost_usd >= 0), cost_syp numeric(20,2) CHECK (cost_syp IS NULL OR cost_syp >= 0),
  contractor_rate_usd numeric(15,2) CHECK (contractor_rate_usd IS NULL OR contractor_rate_usd >= 0),
  contractor_rate_syp numeric(20,2) CHECK (contractor_rate_syp IS NULL OR contractor_rate_syp >= 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.snag_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  stage_id uuid REFERENCES public.stages(id) ON DELETE SET NULL, title_ar text NOT NULL, title_en text NOT NULL,
  description text, status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed')),
  assignee_id uuid REFERENCES auth.users(id), due_date date, created_by uuid REFERENCES auth.users(id),
  completed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.blueprints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  title_ar text NOT NULL, title_en text NOT NULL, discipline text NOT NULL, version text NOT NULL,
  file_name text, file_path text, mime_type text, status public.approval_status NOT NULL DEFAULT 'pending',
  client_comment text, uploaded_by uuid REFERENCES auth.users(id), approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(unit_id, discipline, version)
);
CREATE TABLE public.blueprint_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), blueprint_id uuid NOT NULL REFERENCES public.blueprints(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id), body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  is_internal boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.site_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  file_path text NOT NULL, caption_ar text, caption_en text, uploaded_by uuid REFERENCES auth.users(id),
  taken_at timestamptz NOT NULL DEFAULT now(), is_client_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  client_id uuid REFERENCES auth.users(id), label_ar text NOT NULL, label_en text NOT NULL,
  amount numeric(20,2) NOT NULL CHECK (amount >= 0), currency public.currency_code NOT NULL,
  due_date date NOT NULL, paid_at date, manual_fx_rate numeric(18,6) CHECK (manual_fx_rate IS NULL OR manual_fx_rate > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','overdue')),
  recorded_by uuid REFERENCES auth.users(id), notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid REFERENCES public.projects(id), unit_id uuid REFERENCES public.units(id),
  direction text NOT NULL CHECK (direction IN ('in','out')), category text NOT NULL,
  description_ar text NOT NULL, description_en text NOT NULL, amount numeric(20,2) NOT NULL CHECK (amount >= 0),
  currency public.currency_code NOT NULL, transaction_date date NOT NULL,
  manual_fx_rate numeric(18,6) CHECK (manual_fx_rate IS NULL OR manual_fx_rate > 0),
  reference_type text, reference_id uuid, recorded_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.change_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  title_ar text NOT NULL, title_en text NOT NULL, description text,
  amount numeric(20,2) NOT NULL DEFAULT 0 CHECK (amount >= 0), currency public.currency_code NOT NULL,
  status public.approval_status NOT NULL DEFAULT 'pending', requested_by uuid REFERENCES auth.users(id),
  decided_by uuid REFERENCES auth.users(id), decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.contractor_extracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contractor_id uuid NOT NULL REFERENCES auth.users(id),
  project_id uuid NOT NULL REFERENCES public.projects(id), unit_id uuid REFERENCES public.units(id),
  period_start date NOT NULL, period_end date NOT NULL, amount_usd numeric(15,2) NOT NULL DEFAULT 0,
  amount_syp numeric(20,2) NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.contractor_extract_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), extract_id uuid NOT NULL REFERENCES public.contractor_extracts(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id), completion_percentage numeric(5,2) NOT NULL,
  amount_usd numeric(15,2) NOT NULL DEFAULT 0, amount_syp numeric(20,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(extract_id, task_id)
);

CREATE TABLE public.boq_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name_ar text NOT NULL, name_en text NOT NULL, description text,
  sort_order integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.boq_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), category_id uuid NOT NULL REFERENCES public.boq_categories(id) ON DELETE CASCADE,
  name_ar text NOT NULL, name_en text NOT NULL, technical_description text, unit text NOT NULL DEFAULT 'm2',
  cost_usd numeric(15,2), cost_syp numeric(20,2), sort_order integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quotation_number text NOT NULL UNIQUE,
  unit_id uuid NOT NULL REFERENCES public.units(id), client_id uuid REFERENCES auth.users(id),
  currency public.currency_code NOT NULL, manual_fx_rate numeric(18,6) NOT NULL CHECK (manual_fx_rate > 0),
  area_sqm numeric(10,2) NOT NULL, design_preferences text, payment_schedule jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','approved','rejected')),
  selling_price_per_sqm numeric(20,2) NOT NULL DEFAULT 0, selling_total numeric(20,2) NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.quotation_financials (
  quotation_id uuid PRIMARY KEY REFERENCES public.quotations(id) ON DELETE CASCADE,
  internal_cost_per_sqm numeric(20,2) NOT NULL DEFAULT 0, total_internal_cost numeric(20,2) NOT NULL DEFAULT 0,
  profit_margin_percentage numeric(6,2) NOT NULL DEFAULT 0, net_profit_usd numeric(15,2) NOT NULL DEFAULT 0,
  net_profit_syp numeric(20,2) NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.quotation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quotation_id uuid NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  option_id uuid REFERENCES public.boq_options(id), specification text, quantity numeric(15,2) NOT NULL DEFAULT 1,
  unit_price numeric(20,2) NOT NULL DEFAULT 0, sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), full_name text NOT NULL, phone text, email text, source text,
  stage text NOT NULL DEFAULT 'inquiry' CHECK (stage IN ('inquiry','viewing','negotiation','contract')),
  interested_unit_id uuid REFERENCES public.units(id), assigned_to uuid REFERENCES auth.users(id), notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, contact_name text, phone text, email text,
  specialty text, notes text, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sku text NOT NULL UNIQUE, name_ar text NOT NULL, name_en text NOT NULL,
  unit text NOT NULL, stock_quantity numeric(15,3) NOT NULL DEFAULT 0, reorder_level numeric(15,3) NOT NULL DEFAULT 0,
  supplier_id uuid REFERENCES public.suppliers(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), material_id uuid NOT NULL REFERENCES public.materials(id),
  project_id uuid REFERENCES public.projects(id), movement_type text NOT NULL CHECK (movement_type IN ('receipt','issue','adjustment','delivery_confirmation')),
  quantity numeric(15,3) NOT NULL, notes text, recorded_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.labor_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id),
  worker_name text NOT NULL, work_date date NOT NULL, hours numeric(6,2) NOT NULL CHECK (hours >= 0),
  amount numeric(20,2) NOT NULL CHECK (amount >= 0), currency public.currency_code NOT NULL,
  manual_fx_rate numeric(18,6), notes text, recorded_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.petty_cash_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid REFERENCES public.projects(id),
  entry_type text NOT NULL CHECK (entry_type IN ('advance','expense','return')),
  amount numeric(20,2) NOT NULL CHECK (amount >= 0), currency public.currency_code NOT NULL,
  manual_fx_rate numeric(18,6), description text NOT NULL, entry_date date NOT NULL,
  recorded_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.legal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid REFERENCES public.projects(id), unit_id uuid REFERENCES public.units(id),
  title text NOT NULL, document_type text NOT NULL, file_path text NOT NULL, version text NOT NULL DEFAULT 'V1',
  uploaded_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.permission_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), role public.app_role NOT NULL, resource text NOT NULL, action text NOT NULL,
  allowed boolean NOT NULL, configuration jsonb NOT NULL DEFAULT '{}'::jsonb, updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(role, resource, action)
);
CREATE TABLE public.config_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, configuration jsonb NOT NULL,
  created_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid REFERENCES auth.users(id), entity_type text NOT NULL,
  entity_id uuid, action text NOT NULL, old_values jsonb, new_values jsonb, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_units_project ON public.units(project_id);
CREATE INDEX idx_unit_clients_client ON public.unit_clients(client_id);
CREATE INDEX idx_stages_project ON public.stages(project_id);
CREATE INDEX idx_stages_unit ON public.stages(unit_id);
CREATE INDEX idx_tasks_stage ON public.tasks(stage_id);
CREATE INDEX idx_tasks_assignee ON public.tasks(assignee_id);
CREATE INDEX idx_snags_unit ON public.snag_items(unit_id);
CREATE INDEX idx_blueprints_unit ON public.blueprints(unit_id);
CREATE INDEX idx_site_photos_unit ON public.site_photos(unit_id);
CREATE INDEX idx_payments_unit ON public.payments(unit_id);
CREATE INDEX idx_payments_client ON public.payments(client_id);
CREATE INDEX idx_ledger_date ON public.ledger_entries(transaction_date, currency, direction);
CREATE INDEX idx_change_orders_unit ON public.change_orders(unit_id);

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, full_name_ar)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)), NEW.raw_user_meta_data->>'full_name_ar');
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role); $$;
CREATE OR REPLACE FUNCTION public.is_office_staff(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('super_admin','accountant','engineering_supervisor','site_engineer')); $$;
CREATE OR REPLACE FUNCTION public.can_access_unit(_user_id uuid, _unit_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_office_staff(_user_id)
    OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = _unit_id AND uc.client_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.tasks t JOIN public.stages s ON s.id = t.stage_id WHERE s.unit_id = _unit_id AND t.assignee_id = _user_id
      AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _user_id AND ur.role IN ('contractor','craftsman'))); $$;
CREATE OR REPLACE FUNCTION public.can_access_project(_user_id uuid, _project_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_office_staff(_user_id) OR EXISTS (SELECT 1 FROM public.units u WHERE u.project_id = _project_id AND public.can_access_unit(_user_id, u.id)); $$;

CREATE OR REPLACE FUNCTION public.recalculate_stage(_stage_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.stages s SET completion_percentage = COALESCE((SELECT round((SUM(CASE WHEN t.status = 'done' THEN t.completion_weight ELSE 0 END) / NULLIF(SUM(t.completion_weight), 0)) * 100, 2) FROM public.tasks t WHERE t.stage_id = _stage_id), 0), updated_at = now() WHERE s.id = _stage_id;
END; $$;
CREATE OR REPLACE FUNCTION public.on_task_progress_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN PERFORM public.recalculate_stage(OLD.stage_id); RETURN OLD; END IF;
  PERFORM public.recalculate_stage(NEW.stage_id);
  IF TG_OP = 'UPDATE' AND OLD.stage_id IS DISTINCT FROM NEW.stage_id THEN PERFORM public.recalculate_stage(OLD.stage_id); END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER task_progress_recalculation AFTER INSERT OR UPDATE OR DELETE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.on_task_progress_changed();

CREATE OR REPLACE FUNCTION public.on_stage_progress_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.unit_id IS NOT NULL THEN
    UPDATE public.units u SET completion_percentage = COALESCE((SELECT round((SUM(s.completion_percentage * s.weight) / NULLIF(SUM(s.weight), 0)), 2) FROM public.stages s WHERE s.unit_id = NEW.unit_id AND s.kind = 'finishing'), 0), updated_at = now() WHERE u.id = NEW.unit_id;
  ELSE
    UPDATE public.projects p SET completion_percentage = COALESCE((SELECT round((SUM(s.completion_percentage * s.weight) / NULLIF(SUM(s.weight), 0)), 2) FROM public.stages s WHERE s.project_id = NEW.project_id AND s.kind = 'construction' AND s.unit_id IS NULL), 0), updated_at = now() WHERE p.id = NEW.project_id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER stage_progress_recalculation AFTER INSERT OR UPDATE OF completion_percentage, weight, unit_id, project_id ON public.stages FOR EACH ROW EXECUTE FUNCTION public.on_stage_progress_changed();

CREATE OR REPLACE FUNCTION public.guard_client_blueprint_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.has_role(auth.uid(), 'client') THEN
    IF NEW.unit_id IS DISTINCT FROM OLD.unit_id OR NEW.title_ar IS DISTINCT FROM OLD.title_ar OR NEW.title_en IS DISTINCT FROM OLD.title_en OR NEW.discipline IS DISTINCT FROM OLD.discipline OR NEW.version IS DISTINCT FROM OLD.version OR NEW.file_path IS DISTINCT FROM OLD.file_path OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN RAISE EXCEPTION 'Clients may only update approval status and comments'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER blueprint_client_guard BEFORE UPDATE ON public.blueprints FOR EACH ROW EXECUTE FUNCTION public.guard_client_blueprint_update();
CREATE OR REPLACE FUNCTION public.guard_client_change_order_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.has_role(auth.uid(), 'client') THEN
    IF OLD.status <> 'pending' OR NEW.status NOT IN ('approved','rejected') OR NEW.unit_id IS DISTINCT FROM OLD.unit_id OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.title_ar IS DISTINCT FROM OLD.title_ar OR NEW.title_en IS DISTINCT FROM OLD.title_en THEN RAISE EXCEPTION 'Clients may only decide pending change orders'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER change_order_client_guard BEFORE UPDATE ON public.change_orders FOR EACH ROW EXECUTE FUNCTION public.guard_client_change_order_update();
CREATE OR REPLACE FUNCTION public.guard_assigned_task_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('contractor','craftsman')) THEN
    IF NEW.stage_id IS DISTINCT FROM OLD.stage_id OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id OR NEW.title_ar IS DISTINCT FROM OLD.title_ar OR NEW.title_en IS DISTINCT FROM OLD.title_en OR NEW.completion_weight IS DISTINCT FROM OLD.completion_weight THEN RAISE EXCEPTION 'Assigned users may only update task status'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER assigned_task_guard BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.guard_assigned_task_update();

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_office_staff(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_unit(uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_project(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_office_staff(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_unit(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_project(uuid, uuid) TO authenticated, service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.snag_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blueprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blueprint_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contractor_extracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contractor_extract_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boq_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boq_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_financials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labor_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petty_cash_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (id = (select auth.uid()) OR public.is_office_staff((select auth.uid())));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY roles_select ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY roles_insert ON public.user_roles FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY roles_update ON public.user_roles FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY roles_delete ON public.user_roles FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') AND user_id <> (select auth.uid()));
CREATE POLICY projects_select ON public.projects FOR SELECT TO authenticated USING (public.can_access_project((select auth.uid()), id));
CREATE POLICY projects_insert ON public.projects FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY projects_update ON public.projects FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY projects_delete ON public.projects FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY units_select ON public.units FOR SELECT TO authenticated USING (public.can_access_unit((select auth.uid()), id));
CREATE POLICY units_insert ON public.units FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY units_update ON public.units FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY units_delete ON public.units FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY unit_clients_select ON public.unit_clients FOR SELECT TO authenticated USING (client_id = (select auth.uid()) OR public.is_office_staff((select auth.uid())));
CREATE POLICY unit_clients_insert ON public.unit_clients FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY unit_clients_update ON public.unit_clients FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY unit_clients_delete ON public.unit_clients FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY stages_select ON public.stages FOR SELECT TO authenticated USING (public.can_access_project((select auth.uid()), project_id) OR (unit_id IS NOT NULL AND public.can_access_unit((select auth.uid()), unit_id)));
CREATE POLICY stages_insert ON public.stages FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY stages_update ON public.stages FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY stages_delete ON public.stages FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid()));
CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated USING (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid())) WITH CHECK (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid()));
CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY task_costs_select ON public.task_costs FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY task_costs_insert ON public.task_costs FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY task_costs_update ON public.task_costs FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY task_costs_delete ON public.task_costs FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY snags_select ON public.snag_items FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid()));
CREATE POLICY snags_insert ON public.snag_items FOR INSERT TO authenticated WITH CHECK (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid()));
CREATE POLICY snags_update ON public.snag_items FOR UPDATE TO authenticated USING (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid())) WITH CHECK (public.is_office_staff((select auth.uid())) OR assignee_id = (select auth.uid()));
CREATE POLICY snags_delete ON public.snag_items FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY blueprints_select ON public.blueprints FOR SELECT TO authenticated USING (public.can_access_unit((select auth.uid()), unit_id));
CREATE POLICY blueprints_insert ON public.blueprints FOR INSERT TO authenticated WITH CHECK (public.is_office_staff((select auth.uid())) AND public.can_access_unit((select auth.uid()), unit_id));
CREATE POLICY blueprints_update ON public.blueprints FOR UPDATE TO authenticated USING (public.can_access_unit((select auth.uid()), unit_id)) WITH CHECK (public.can_access_unit((select auth.uid()), unit_id));
CREATE POLICY blueprints_delete ON public.blueprints FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY blueprint_comments_select ON public.blueprint_comments FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.blueprints b WHERE b.id = blueprint_id AND public.can_access_unit((select auth.uid()), b.unit_id)) AND (NOT is_internal OR public.is_office_staff((select auth.uid())) OR author_id = (select auth.uid())));
CREATE POLICY blueprint_comments_insert ON public.blueprint_comments FOR INSERT TO authenticated WITH CHECK (author_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.blueprints b WHERE b.id = blueprint_id AND public.can_access_unit((select auth.uid()), b.unit_id)));
CREATE POLICY photos_select ON public.site_photos FOR SELECT TO authenticated USING (public.can_access_unit((select auth.uid()), unit_id) AND (is_client_visible OR public.is_office_staff((select auth.uid())) OR uploaded_by = (select auth.uid())));
CREATE POLICY photos_insert ON public.site_photos FOR INSERT TO authenticated WITH CHECK (public.can_access_unit((select auth.uid()), unit_id) AND NOT public.has_role((select auth.uid()), 'client'));
CREATE POLICY photos_update ON public.site_photos FOR UPDATE TO authenticated USING (public.is_office_staff((select auth.uid())) OR uploaded_by = (select auth.uid())) WITH CHECK (public.is_office_staff((select auth.uid())) OR uploaded_by = (select auth.uid()));
CREATE POLICY photos_delete ON public.site_photos FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated USING (client_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY payments_insert ON public.payments FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY payments_update ON public.payments FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY payments_delete ON public.payments FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY ledger_select ON public.ledger_entries FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY ledger_insert ON public.ledger_entries FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY ledger_update ON public.ledger_entries FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY ledger_delete ON public.ledger_entries FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY change_orders_select ON public.change_orders FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())) OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = unit_id AND uc.client_id = (select auth.uid())));
CREATE POLICY change_orders_insert ON public.change_orders FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY change_orders_update ON public.change_orders FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor') OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = unit_id AND uc.client_id = (select auth.uid()))) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor') OR EXISTS (SELECT 1 FROM public.unit_clients uc WHERE uc.unit_id = unit_id AND uc.client_id = (select auth.uid())));
CREATE POLICY change_orders_delete ON public.change_orders FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY extracts_select ON public.contractor_extracts FOR SELECT TO authenticated USING (contractor_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY extracts_insert ON public.contractor_extracts FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY extracts_update ON public.contractor_extracts FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY extracts_delete ON public.contractor_extracts FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY extract_items_select ON public.contractor_extract_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.contractor_extracts e WHERE e.id = extract_id AND (e.contractor_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'))));
CREATE POLICY extract_items_insert ON public.contractor_extract_items FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY extract_items_update ON public.contractor_extract_items FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY extract_items_delete ON public.contractor_extract_items FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY boq_categories_select ON public.boq_categories FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())));
CREATE POLICY boq_categories_insert ON public.boq_categories FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY boq_categories_update ON public.boq_categories FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY boq_categories_delete ON public.boq_categories FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY boq_options_select ON public.boq_options FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())));
CREATE POLICY boq_options_insert ON public.boq_options FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY boq_options_update ON public.boq_options FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY boq_options_delete ON public.boq_options FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotations_select ON public.quotations FOR SELECT TO authenticated USING (client_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY quotations_insert ON public.quotations FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotations_update ON public.quotations FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotations_delete ON public.quotations FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_financials_select ON public.quotation_financials FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_financials_insert ON public.quotation_financials FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_financials_update ON public.quotation_financials FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_financials_delete ON public.quotation_financials FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_items_select ON public.quotation_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND (q.client_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant') OR public.has_role((select auth.uid()), 'engineering_supervisor'))));
CREATE POLICY quotation_items_insert ON public.quotation_items FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_items_update ON public.quotation_items FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY quotation_items_delete ON public.quotation_items FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY leads_select ON public.leads FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR assigned_to = (select auth.uid()));
CREATE POLICY leads_insert ON public.leads FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY leads_update ON public.leads FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR assigned_to = (select auth.uid())) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR assigned_to = (select auth.uid()));
CREATE POLICY leads_delete ON public.leads FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY suppliers_select ON public.suppliers FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())));
CREATE POLICY suppliers_insert ON public.suppliers FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY suppliers_update ON public.suppliers FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY suppliers_delete ON public.suppliers FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY materials_select ON public.materials FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())));
CREATE POLICY materials_insert ON public.materials FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY materials_update ON public.materials FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY materials_delete ON public.materials FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY stock_select ON public.stock_movements FOR SELECT TO authenticated USING (public.is_office_staff((select auth.uid())));
CREATE POLICY stock_insert ON public.stock_movements FOR INSERT TO authenticated WITH CHECK (public.is_office_staff((select auth.uid())) AND recorded_by = (select auth.uid()));
CREATE POLICY labor_select ON public.labor_logs FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY labor_insert ON public.labor_logs FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY labor_update ON public.labor_logs FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY labor_delete ON public.labor_logs FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY petty_select ON public.petty_cash_logs FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant') OR public.has_role((select auth.uid()), 'engineering_supervisor'));
CREATE POLICY petty_insert ON public.petty_cash_logs FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY petty_update ON public.petty_cash_logs FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY petty_delete ON public.petty_cash_logs FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY legal_select ON public.legal_documents FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin') OR public.has_role((select auth.uid()), 'accountant'));
CREATE POLICY legal_insert ON public.legal_documents FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY legal_update ON public.legal_documents FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY legal_delete ON public.legal_documents FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY overrides_select ON public.permission_overrides FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY overrides_insert ON public.permission_overrides FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY overrides_update ON public.permission_overrides FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY overrides_delete ON public.permission_overrides FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY snapshots_select ON public.config_snapshots FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY snapshots_insert ON public.config_snapshots FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY snapshots_update ON public.config_snapshots FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY snapshots_delete ON public.config_snapshots FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY audit_select ON public.audit_logs FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY audit_insert ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));

INSERT INTO public.projects (id, code, name_ar, name_en, description_ar, description_en, start_date, target_date) VALUES
('10000000-0000-0000-0000-000000000001','A12','برج ماروتا A12','Marota Tower A12','برج سكني وتجاري بمواصفات معمارية حديثة.','A residential and commercial tower with contemporary architectural specifications.','2025-11-01','2027-03-30'),
('10000000-0000-0000-0000-000000000002','B04','مجمع البوليفارد B04','Boulevard Complex B04','مجمع متعدد الاستخدامات على محور البوليفارد.','A mixed-use complex on the Boulevard axis.','2026-01-15','2027-08-15');
INSERT INTO public.units (id, project_id, unit_number, floor, area_sqm, orientation_ar, orientation_en, status, price_usd) VALUES
('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','A12-101',1,142,'شرقي','East','sold',185000),
('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','A12-102',1,168,'جنوبي شرقي','Southeast','sold',224000),
('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','A12-201',2,155,'غربي','West','reserved',201500),
('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','A12-202',2,121,'شمالي','North','available',145200),
('20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','A12-301',3,190,'جنوبي','South','available',256500),
('20000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000002','B04-201',2,176,'شرقي','East','sold',228800),
('20000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000002','B04-202',2,133,'غربي','West','reserved',166250),
('20000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000002','B04-301',3,205,'جنوبي شرقي','Southeast','available',276750);
INSERT INTO public.stages (project_id, kind, name_ar, name_en, sort_order, weight, start_date, due_date)
SELECT p.id, 'construction', v.ar, v.en, v.ord, v.weight, DATE '2026-01-01', DATE '2026-12-31' FROM public.projects p CROSS JOIN (VALUES
('الحفر والأساسات','Excavation & Foundations',1,20),('الهيكل الإنشائي','Structural Frame',2,25),('الطابوق والقواطع','Masonry & Partitions',3,20),('الواجهات','Facades',4,15),('الميكانيك والكهرباء والمصاعد','Central MEP & Elevators',5,12),('المناطق المشتركة','Common Areas',6,8)) AS v(ar,en,ord,weight);
INSERT INTO public.stages (project_id, unit_id, kind, name_ar, name_en, sort_order, weight, start_date, due_date)
SELECT u.project_id, u.id, 'finishing', v.ar, v.en, v.ord, v.weight, DATE '2026-06-01', DATE '2027-01-30' FROM public.units u CROSS JOIN (VALUES
('التأسيسات الميكانيكية والكهربائية','MEP Rough-in',1,25),('العزل والتبليط','Waterproofing & Tiling',2,25),('الجبس والدهان','Gypsum & Painting',3,20),('الديكور والزجاج','Decor & Glass',4,15),('التسليم وقائمة الملاحظات','Handover & Snag List',5,15)) AS v(ar,en,ord,weight) WHERE u.status = 'sold';
INSERT INTO public.tasks (stage_id, title_ar, title_en, status, due_date, completion_weight, sort_order)
SELECT s.id, 'تدقيق الأعمال والمطابقة','Work inspection and compliance', (CASE WHEN s.sort_order <= 2 THEN 'done' WHEN s.sort_order = 3 THEN 'in_progress' ELSE 'pending' END)::public.task_status, CURRENT_DATE + (s.sort_order * 12), 2, 1 FROM public.stages s;
INSERT INTO public.tasks (stage_id, title_ar, title_en, status, due_date, completion_weight, sort_order)
SELECT s.id, 'استلام المواد وتوثيق الموقع','Material receipt and site documentation', (CASE WHEN s.sort_order = 1 THEN 'done' WHEN s.sort_order = 2 THEN 'in_progress' WHEN s.sort_order = 4 THEN 'issue' ELSE 'pending' END)::public.task_status, CURRENT_DATE + (s.sort_order * 15), 1, 2 FROM public.stages s;
INSERT INTO public.task_costs (task_id, cost_usd, contractor_rate_usd) SELECT id, 1200 + (sort_order * 450), 650 + (sort_order * 250) FROM public.tasks;
INSERT INTO public.snag_items (unit_id, stage_id, title_ar, title_en, description, status, due_date, created_by)
SELECT u.id, s.id, v.ar, v.en, v.description, v.status, CURRENT_DATE + v.days, NULL FROM public.units u JOIN public.stages s ON s.unit_id = u.id AND s.sort_order = 5 CROSS JOIN (VALUES
('معايرة باب غرفة النوم','Bedroom door alignment','الباب يحتاج إلى معايرة نهائية قبل التسليم.','open',5),('لمسة دهان عند المدخل','Entrance paint touch-up','معالجة منطقة صغيرة بجانب إطار المدخل.','completed',2)) AS v(ar,en,description,status,days) WHERE u.unit_number IN ('A12-101','B04-201');
INSERT INTO public.blueprints (unit_id, title_ar, title_en, discipline, version, file_name, status)
SELECT u.id, v.ar, v.en, v.discipline, v.version, v.file_name, v.status::public.approval_status FROM public.units u CROSS JOIN (VALUES
('مخطط التوزيع الكهربائي','Electrical Layout','Electrical','V2','A12-electrical-v2.pdf','approved'),('مخطط توزيع الأسقف','Ceiling Plan','Ceiling','Final','A12-ceiling-final.pdf','pending'),('مخطط الأرضيات','Flooring Plan','Flooring','V1','A12-flooring-v1.pdf','pending')) AS v(ar,en,discipline,version,file_name,status) WHERE u.status = 'sold';
INSERT INTO public.payments (unit_id, label_ar, label_en, amount, currency, due_date, paid_at, status, manual_fx_rate)
SELECT u.id, v.ar, v.en, v.amount, v.currency, v.due, v.paid, v.status, v.fx FROM public.units u CROSS JOIN (VALUES
('الدفعة الأولى','Initial installment',45000::numeric,'USD'::public.currency_code,DATE '2026-07-15',DATE '2026-07-12','paid',NULL::numeric),('دفعة مرحلة التشطيب','Finishing milestone',30000::numeric,'USD'::public.currency_code,DATE '2026-11-30',DATE '2026-11-28','paid',NULL::numeric),('دفعة التسليم','Handover installment',25000::numeric,'USD'::public.currency_code,CURRENT_DATE - 10,NULL,'pending',NULL::numeric)) AS v(ar,en,amount,currency,due,paid,status,fx) WHERE u.status = 'sold';
INSERT INTO public.ledger_entries (project_id, direction, category, description_ar, description_en, amount, currency, transaction_date, manual_fx_rate)
SELECT p.id, v.direction, v.category, v.ar, v.en, v.amount, v.currency, v.day, v.fx FROM public.projects p CROSS JOIN (VALUES
('in','client_installment','دفعات العملاء','Client installments',78000::numeric,'USD'::public.currency_code,DATE '2026-07-12',NULL::numeric),('out','construction','أعمال الهيكل','Structural works',42000::numeric,'USD'::public.currency_code,DATE '2026-07-20',NULL::numeric),('in','client_installment','دفعات العملاء','Client installments',92000::numeric,'USD'::public.currency_code,DATE '2026-08-10',NULL::numeric),('out','materials','مواد التأسيس','Rough-in materials',36000::numeric,'USD'::public.currency_code,DATE '2026-08-22',NULL::numeric),('in','client_installment','دفعات العملاء','Client installments',66000::numeric,'USD'::public.currency_code,DATE '2026-09-14',NULL::numeric),('out','contractor','مستخلصات المقاولين','Contractor extracts',31000::numeric,'USD'::public.currency_code,DATE '2026-09-28',NULL::numeric),('in','client_installment','دفعات العملاء','Client installments',88000::numeric,'USD'::public.currency_code,DATE '2026-10-09',NULL::numeric),('out','materials','تبليط وعزل','Tiling and waterproofing',47000::numeric,'USD'::public.currency_code,DATE '2026-10-25',NULL::numeric),('in','client_installment','دفعات العملاء','Client installments',105000::numeric,'USD'::public.currency_code,DATE '2026-11-12',NULL::numeric),('out','finishing','أعمال التشطيب','Finishing works',52000::numeric,'USD'::public.currency_code,DATE '2026-11-27',NULL::numeric),('in','client_installment','دفعات بالليرة السورية','SYP client installments',425000000::numeric,'SYP'::public.currency_code,DATE '2026-12-03',12500::numeric),('out','labor','أجور يومية','Daily labor',118000000::numeric,'SYP'::public.currency_code,DATE '2026-12-11',12500::numeric)) AS v(direction,category,ar,en,amount,currency,day,fx);
INSERT INTO public.change_orders (unit_id, title_ar, title_en, description, amount, currency, status)
SELECT id, 'إضافة إنارة مخفية لغرفة المعيشة','Add concealed living-room lighting','تعديل مسار الإنارة وإضافة ست وحدات حسب المخطط النهائي.',1800,'USD','pending' FROM public.units WHERE unit_number = 'A12-101';
INSERT INTO public.boq_categories (name_ar,name_en,sort_order) VALUES
('المجبص والدهان','Plastering & Painting',1),('الكهرباء','Electrical',2),('الصحية','Plumbing',3),('الأرضيات','Flooring',4),('الأبواب والزجاج','Doors & Glass',5),('الأثاث والتجهيز','Furniture & Fit-out',6);
