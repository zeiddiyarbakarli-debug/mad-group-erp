-- MAD Finishing Studio, Phase 1 foundation.
-- New tables only (prefix fs_). Nothing existing is altered. Applied as migration `finishing_studio_phase1`.
-- Rules baked into the schema: no invented specs/prices (every technical value can carry a source and
-- a "needs confirmation" flag), USD and SYP never mixed inside one project, issued proposal versions are immutable.

-- ---------- access helpers (anon cannot execute; authenticated only) ----------
create or replace function public.fs_can_read(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active_user(_uid)
    and public.module_allowed(_uid, 'finishing_studio')
    and (public.has_role(_uid,'super_admin') or public.has_role(_uid,'accountant') or public.has_role(_uid,'engineering_supervisor'));
$$;
create or replace function public.fs_can_write(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.fs_can_read(_uid) and (public.has_role(_uid,'super_admin') or public.has_role(_uid,'engineering_supervisor'));
$$;
create or replace function public.fs_can_price(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.fs_can_read(_uid) and (public.has_role(_uid,'super_admin') or public.has_role(_uid,'accountant'));
$$;
revoke all on function public.fs_can_read(uuid), public.fs_can_write(uuid), public.fs_can_price(uuid) from public, anon;
grant execute on function public.fs_can_read(uuid), public.fs_can_write(uuid), public.fs_can_price(uuid) to authenticated, service_role;

create sequence if not exists public.fs_project_seq;

-- ---------- property file ----------
create table public.fs_projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('FS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.fs_project_seq')::text, 4, '0')),
  title text not null check (char_length(title) between 1 and 200),
  project_id uuid references public.projects(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  client_name text check (char_length(client_name) <= 200),
  client_user_id uuid references auth.users(id) on delete set null,
  tower text check (char_length(tower) <= 100),
  address text check (char_length(address) <= 400),
  floor_label text check (char_length(floor_label) <= 50),
  gross_area_m2 numeric(10,2) check (gross_area_m2 is null or gross_area_m2 >= 0),
  net_area_m2 numeric(10,2) check (net_area_m2 is null or net_area_m2 >= 0),
  survey_date date,
  engineer_id uuid references auth.users(id) on delete set null,
  designer_id uuid references auth.users(id) on delete set null,
  pricing_id uuid references auth.users(id) on delete set null,
  scope text not null default 'full_finishing' check (scope in
    ('basic_finishing','full_finishing','luxury_finishing','design_only','finishing_and_furnishing','finishing_and_smart','specific_works')),
  client_budget numeric(14,2) check (client_budget is null or client_budget >= 0),
  currency text not null default 'USD' check (currency in ('USD','SYP')),
  fx_rate numeric(14,4) check (fx_rate is null or fx_rate > 0),
  fx_rate_date date,
  style_notes text check (char_length(style_notes) <= 4000),
  notes text check (char_length(notes) <= 4000),
  profile jsonb not null default '{}'::jsonb,           -- bedrooms, bathrooms, kitchens, ceiling heights ...
  stage text not null default 'property' check (stage in ('property','design','engineering','products','specs','boq','visuals','proposal')),
  status text not null default 'intake' check (status in ('intake','in_progress','proposal_issued','approved','converted','cancelled')),
  duration_days integer check (duration_days is null or duration_days > 0),
  source_ref text check (char_length(source_ref) <= 200), -- e.g. legacy quotation number
  source_note text check (char_length(source_note) <= 2000),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fs_projects_unit_idx on public.fs_projects(unit_id);
create index fs_projects_project_idx on public.fs_projects(project_id);

create table public.fs_rooms (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  kind text not null default 'custom' check (kind in ('entrance','living','dining','master_bedroom','bedroom','kitchen','main_bathroom','guest_bathroom','corridor','balcony','laundry','storage','custom')),
  name_ar text not null check (char_length(name_ar) between 1 and 120),
  name_en text check (char_length(name_en) <= 120),
  length_m numeric(8,2) check (length_m is null or length_m > 0),
  width_m numeric(8,2) check (width_m is null or width_m > 0),
  height_m numeric(6,2) check (height_m is null or height_m > 0),
  floor_area_m2 numeric(10,2) check (floor_area_m2 is null or floor_area_m2 >= 0),
  wall_area_m2 numeric(10,2) check (wall_area_m2 is null or wall_area_m2 >= 0),
  ceiling_area_m2 numeric(10,2) check (ceiling_area_m2 is null or ceiling_area_m2 >= 0),
  openings_area_m2 numeric(10,2) check (openings_area_m2 is null or openings_area_m2 >= 0),
  measure_source text not null default 'unverified' check (measure_source in ('unverified','from_drawing','site_survey','computed')),
  measure_note text check (char_length(measure_note) <= 1000),
  finishes jsonb not null default '{}'::jsonb,   -- floor / wall / ceiling finish references
  notes text check (char_length(notes) <= 2000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fs_rooms_project_idx on public.fs_rooms(fs_project_id, sort_order);

-- ---------- drawings ----------
create table public.fs_drawings (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  drawing_number text not null check (char_length(drawing_number) between 1 and 60),
  title text not null check (char_length(title) between 1 and 200),
  discipline text not null check (discipline in ('architectural','electrical','plumbing','waterproofing','hvac','smart_home','structural','survey','other')),
  drawing_type text check (char_length(drawing_type) <= 120),
  revision text not null default 'A' check (char_length(revision) <= 20),
  drawing_date date,
  scale text check (char_length(scale) <= 40),
  prepared_by text check (char_length(prepared_by) <= 120),
  checked_by text check (char_length(checked_by) <= 120),
  approved_by text check (char_length(approved_by) <= 120),
  status text not null default 'draft' check (status in ('draft','under_review','approved','issued_for_construction','as_built')),
  file_path text unique,
  file_name text,
  mime_type text,
  file_size bigint check (file_size is null or file_size >= 0),
  supersedes_id uuid references public.fs_drawings(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a drawing is never "approved" on paper alone: an approver must be named
  constraint fs_drawings_approved_by_named check (status not in ('approved','issued_for_construction','as_built') or approved_by is not null)
);
create index fs_drawings_project_idx on public.fs_drawings(fs_project_id, discipline);

-- ---------- product catalog (dynamic) ----------
create table public.fs_catalog_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.fs_catalog_categories(id) on delete restrict,
  code text not null unique check (char_length(code) between 1 and 60),
  name_ar text not null check (char_length(name_ar) between 1 and 160),
  name_en text not null check (char_length(name_en) between 1 and 160),
  field_schema jsonb not null default '[]'::jsonb,   -- [{key,label_ar,label_en,type}] custom technical fields per category
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.fs_products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.fs_catalog_categories(id) on delete restrict,
  name_ar text check (char_length(name_ar) <= 200),
  name_en text check (char_length(name_en) <= 200),
  manufacturer text check (char_length(manufacturer) <= 160),
  brand text check (char_length(brand) <= 160),
  model text check (char_length(model) <= 160),
  sku text check (char_length(sku) <= 120),
  product_code text check (char_length(product_code) <= 120),
  ean text check (char_length(ean) <= 40),
  origin_country text check (char_length(origin_country) <= 80),
  material text check (char_length(material) <= 160),
  color text check (char_length(color) <= 80),
  finish text check (char_length(finish) <= 80),
  dimensions text check (char_length(dimensions) <= 160),
  specs jsonb not null default '{}'::jsonb,             -- technical fields, shaped by the category's field_schema
  warranty text check (char_length(warranty) <= 400),
  certifications text check (char_length(certifications) <= 400),
  manufacturer_url text check (manufacturer_url is null or manufacturer_url ~ '^https?://'),
  datasheet_url text check (datasheet_url is null or datasheet_url ~ '^https?://'),
  image_url text check (image_url is null or image_url ~ '^https?://'),
  image_rights text check (image_rights in ('own','licensed','manufacturer_permitted','unknown')),
  supplier_id uuid references public.suppliers(id) on delete set null,
  availability text not null default 'unknown' check (availability in
    ('global_reference','unknown','supplier_confirmed','price_confirmed','lead_time_confirmed','approved_for_project','discontinued')),
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  purchase_price numeric(14,2) check (purchase_price is null or purchase_price >= 0),
  selling_price numeric(14,2) check (selling_price is null or selling_price >= 0),
  currency text not null default 'USD' check (currency in ('USD','SYP')),
  price_source text check (char_length(price_source) <= 400),
  price_date date,
  price_valid_until date,
  source_name text check (char_length(source_name) <= 160),
  source_url text check (source_url is null or source_url ~ '^https?://'),
  source_updated_at date,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a price counts only with a source and a date
  constraint fs_products_price_needs_source check ((purchase_price is null and selling_price is null) or (price_source is not null and price_date is not null))
);
create index fs_products_category_idx on public.fs_products(category_id);

create table public.fs_product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.fs_products(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 160),
  attributes jsonb not null default '{}'::jsonb,  -- size, color, finish, thickness, collection ...
  sku text check (char_length(sku) <= 120),
  purchase_price numeric(14,2) check (purchase_price is null or purchase_price >= 0),
  selling_price numeric(14,2) check (selling_price is null or selling_price >= 0),
  price_date date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fs_variants_product_idx on public.fs_product_variants(product_id);

-- ---------- technical assemblies ----------
create table public.fs_assemblies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 1 and 60),
  trade text not null check (char_length(trade) between 1 and 60),
  name_ar text not null check (char_length(name_ar) between 1 and 200),
  name_en text not null check (char_length(name_en) between 1 and 200),
  description text check (char_length(description) <= 2000),
  status text not null default 'template' check (status in ('template','proposed','approved')),
  approved_by text check (char_length(approved_by) <= 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fs_assemblies_approved_named check (status <> 'approved' or approved_by is not null)
);
create table public.fs_assembly_steps (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references public.fs_assemblies(id) on delete cascade,
  seq integer not null,
  title_ar text not null check (char_length(title_ar) between 1 and 200),
  title_en text not null check (char_length(title_en) between 1 and 200),
  specification text check (char_length(specification) <= 3000),   -- project-specific; never a generic default
  spec_source text check (char_length(spec_source) <= 400),
  needs_confirmation boolean not null default true,
  confirmed_by text check (char_length(confirmed_by) <= 120),
  unique (assembly_id, seq)
);

-- ---------- BOQ ----------
create table public.fs_boq_items (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  room_id uuid references public.fs_rooms(id) on delete set null,
  assembly_id uuid references public.fs_assemblies(id) on delete set null,
  product_id uuid references public.fs_products(id) on delete set null,
  variant_id uuid references public.fs_product_variants(id) on delete set null,
  drawing_id uuid references public.fs_drawings(id) on delete set null,
  item_code text not null check (char_length(item_code) between 1 and 40),
  category text check (char_length(category) <= 120),
  trade text check (char_length(trade) <= 80),
  description text not null check (char_length(description) between 1 and 600),
  specification text check (char_length(specification) <= 3000),
  unit text not null check (unit in ('m','m2','m3','pcs','set','kg','liter','hour','lot')),
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  quantity_formula text check (char_length(quantity_formula) <= 600),
  quantity_source text check (char_length(quantity_source) <= 400),
  quantity_changed_reason text check (char_length(quantity_changed_reason) <= 400),
  waste_pct numeric(5,2) not null default 0 check (waste_pct between 0 and 100),
  material_cost numeric(14,2) not null default 0 check (material_cost >= 0),
  labor_cost numeric(14,2) not null default 0 check (labor_cost >= 0),
  equipment_cost numeric(14,2) not null default 0 check (equipment_cost >= 0),
  transport_cost numeric(14,2) not null default 0 check (transport_cost >= 0),
  selling_unit_price numeric(14,2) not null default 0 check (selling_unit_price >= 0),
  currency text not null default 'USD' check (currency in ('USD','SYP')),
  price_basis text check (char_length(price_basis) <= 400),
  tier text check (tier in ('essential','premium','signature')),
  spec_status text not null default 'proposed' check (spec_status in ('proposed','needs_confirmation','approved')),
  client_status text not null default 'pending' check (client_status in ('pending','proposed','approved','rejected','alternative_requested')),
  sort_order integer not null default 0,
  net_quantity numeric(16,3) generated always as (quantity * (1 + waste_pct / 100)) stored,
  unit_cost numeric(16,2) generated always as (material_cost + labor_cost + equipment_cost + transport_cost) stored,
  total_cost numeric(18,2) generated always as (quantity * (1 + waste_pct / 100) * (material_cost + labor_cost + equipment_cost + transport_cost)) stored,
  total_price numeric(18,2) generated always as (quantity * (1 + waste_pct / 100) * selling_unit_price) stored,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fs_project_id, item_code)
);
create index fs_boq_project_idx on public.fs_boq_items(fs_project_id, sort_order);
create index fs_boq_room_idx on public.fs_boq_items(room_id);

-- ---------- proposal versions (issued ones are immutable) ----------
create table public.fs_proposal_versions (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  revision integer not null check (revision >= 1),
  status text not null default 'draft' check (status in ('draft','issued','approved','superseded')),
  snapshot jsonb not null default '{}'::jsonb,
  note text check (char_length(note) <= 1000),
  issued_at timestamptz,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (fs_project_id, revision)
);

-- ---------- guards ----------
create or replace function public.fs_boq_guard() returns trigger language plpgsql set search_path = public as $$
declare proj record;
begin
  select currency, status into proj from public.fs_projects where id = coalesce(new.fs_project_id, old.fs_project_id);
  if proj.status in ('approved','converted') then
    raise exception 'The proposal is approved: create a new revision before changing the BOQ' using errcode = 'P0001';
  end if;
  if tg_op <> 'DELETE' and new.currency <> proj.currency then
    raise exception 'BOQ currency (%) must match the project currency (%): USD and SYP are never mixed', new.currency, proj.currency using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.quantity <> old.quantity and new.quantity_changed_reason is not distinct from old.quantity_changed_reason
     and old.quantity_formula is not null then
    raise exception 'Changing a calculated quantity requires a reason' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger fs_boq_guard before insert or update or delete on public.fs_boq_items for each row execute function public.fs_boq_guard();

create or replace function public.fs_version_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Issued proposal versions cannot be deleted' using errcode = 'P0001'; end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.snapshot is distinct from old.snapshot or new.revision <> old.revision or new.fs_project_id <> old.fs_project_id) then
    raise exception 'Issued proposal versions are immutable: create a new revision' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fs_version_guard before update or delete on public.fs_proposal_versions for each row execute function public.fs_version_guard();

-- ---------- updated_at + audit ----------
do $$ declare t text; begin
  foreach t in array array['fs_projects','fs_rooms','fs_drawings','fs_catalog_categories','fs_products','fs_product_variants','fs_assemblies','fs_boq_items'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated', t);
  end loop;
  foreach t in array array['fs_projects','fs_rooms','fs_drawings','fs_products','fs_assemblies','fs_assembly_steps','fs_boq_items','fs_proposal_versions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['fs_projects','fs_rooms','fs_drawings','fs_catalog_categories','fs_products','fs_product_variants','fs_assemblies','fs_assembly_steps','fs_boq_items','fs_proposal_versions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.fs_can_read((select auth.uid()))))', t || '_read', t);
  end loop;
  -- writers: design and engineering staff
  foreach t in array array['fs_projects','fs_rooms','fs_drawings','fs_catalog_categories','fs_assemblies','fs_assembly_steps','fs_boq_items','fs_proposal_versions'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.fs_can_write((select auth.uid()))))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.fs_can_write((select auth.uid())))) with check ((select public.fs_can_write((select auth.uid()))))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.fs_can_write((select auth.uid()))))', t || '_del', t);
  end loop;
  -- products and variants: design staff and finance/procurement (prices)
  foreach t in array array['fs_products','fs_product_variants'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.fs_can_write((select auth.uid()))) or (select public.fs_can_price((select auth.uid()))))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.fs_can_write((select auth.uid()))) or (select public.fs_can_price((select auth.uid())))) with check ((select public.fs_can_write((select auth.uid()))) or (select public.fs_can_price((select auth.uid()))))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.fs_can_write((select auth.uid()))))', t || '_del', t);
  end loop;
end $$;

grant select, insert, update, delete on public.fs_projects, public.fs_rooms, public.fs_drawings, public.fs_catalog_categories,
  public.fs_products, public.fs_product_variants, public.fs_assemblies, public.fs_assembly_steps, public.fs_boq_items,
  public.fs_proposal_versions to authenticated;
grant all on public.fs_projects, public.fs_rooms, public.fs_drawings, public.fs_catalog_categories, public.fs_products,
  public.fs_product_variants, public.fs_assemblies, public.fs_assembly_steps, public.fs_boq_items, public.fs_proposal_versions to service_role;
grant usage on sequence public.fs_project_seq to authenticated, service_role;

-- ---------- storage: drawings live in project-files under studio/<fs_project_id>/ ----------
create policy fs_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'studio' and (select public.fs_can_write((select auth.uid()))));
create policy fs_files_select on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'studio' and (select public.fs_can_read((select auth.uid()))));
create policy fs_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'studio' and (select public.fs_can_write((select auth.uid()))));

-- ---------- seed (applied as migration `finishing_studio_seed`) ----------
-- Categories carry only label fields (no technical values). Assemblies are step titles only, all "needs confirmation".
-- See the migration history for the exact insert statements.
