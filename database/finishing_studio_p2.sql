-- MAD Finishing Studio, phases 2-5 (applied as migration `finishing_studio_phases_2_5`).
-- Visuals + schedule, room product selections with alternatives, client share links with token-gated
-- anonymous access (RPC only, price data only, never costs), and conversion of an approved file into an execution stage.

alter table public.fs_projects
  add column converted_stage_id uuid references public.stages(id) on delete set null,
  add column converted_at timestamptz;

-- ---------- visuals (client-facing images live in a public bucket with unguessable paths) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-visuals', 'studio-visuals', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy fs_visuals_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'studio-visuals' and (select public.fs_can_write((select auth.uid()))));
create policy fs_visuals_delete on storage.objects for delete to authenticated
  using (bucket_id = 'studio-visuals' and (select public.fs_can_write((select auth.uid()))));

create table public.fs_visuals (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  room_id uuid references public.fs_rooms(id) on delete set null,
  kind text not null default 'mood_board' check (kind in ('mood_board','reference','render','material_sample','photo')),
  title text not null check (char_length(title) between 1 and 160),
  caption text check (char_length(caption) <= 600),
  file_path text not null unique,
  file_name text,
  file_size bigint check (file_size is null or file_size >= 0),
  is_generated boolean not null default false,       -- generated images are shown as illustrations, never as real products
  client_visible boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index fs_visuals_project_idx on public.fs_visuals(fs_project_id, sort_order);

-- ---------- schedule (relative days, no invented durations) ----------
create table public.fs_schedule_items (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  trade text check (char_length(trade) <= 80),
  title text not null check (char_length(title) between 1 and 200),
  start_day integer not null default 0 check (start_day >= 0),
  duration_days integer not null check (duration_days > 0),
  depends_on uuid references public.fs_schedule_items(id) on delete set null,
  notes text check (char_length(notes) <= 1000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fs_schedule_project_idx on public.fs_schedule_items(fs_project_id, sort_order);

-- ---------- room product selections and alternatives ----------
create table public.fs_room_products (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  room_id uuid not null references public.fs_rooms(id) on delete cascade,
  product_id uuid not null references public.fs_products(id) on delete restrict,
  variant_id uuid references public.fs_product_variants(id) on delete set null,
  slot text not null check (char_length(slot) between 1 and 80),       -- e.g. floor, wall, sanitary: free text
  role text not null default 'selected' check (role in ('selected','alternative')),
  tier text check (tier in ('essential','premium','signature')),
  notes text check (char_length(notes) <= 600),
  created_at timestamptz not null default now(),
  unique (room_id, slot, product_id)
);
create index fs_room_products_project_idx on public.fs_room_products(fs_project_id);

-- ---------- share links and client responses ----------
create table public.fs_share_links (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  version_id uuid not null references public.fs_proposal_versions(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  expires_at timestamptz,
  revoked_at timestamptz,
  note text check (char_length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.fs_client_responses (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.fs_share_links(id) on delete cascade,
  item_code text not null check (char_length(item_code) between 1 and 40),   -- '__all__' = the whole proposal
  decision text not null check (decision in ('approved','rejected','alternative_requested')),
  comment text check (char_length(comment) <= 1000),
  client_name text check (char_length(client_name) <= 120),
  created_at timestamptz not null default now()
);
create index fs_responses_link_idx on public.fs_client_responses(link_id, created_at);

create or replace function public.fs_share_guard() returns trigger language plpgsql set search_path = public as $$
declare v record;
begin
  select status, fs_project_id into v from public.fs_proposal_versions where id = new.version_id;
  if v.status not in ('issued','approved') then raise exception 'Only an issued version can be shared' using errcode = 'P0001'; end if;
  if v.fs_project_id <> new.fs_project_id then raise exception 'Version belongs to another file' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger fs_share_guard before insert on public.fs_share_links for each row execute function public.fs_share_guard();
create trigger fs_schedule_updated before update on public.fs_schedule_items for each row execute function public.set_updated_at();
do $$ declare t text; begin
  foreach t in array array['fs_visuals','fs_schedule_items','fs_room_products','fs_share_links'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['fs_visuals','fs_schedule_items','fs_room_products','fs_share_links','fs_client_responses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.fs_can_read((select auth.uid()))))', t || '_read', t);
  end loop;
  foreach t in array array['fs_visuals','fs_schedule_items','fs_room_products','fs_share_links'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.fs_can_write((select auth.uid()))))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.fs_can_write((select auth.uid())))) with check ((select public.fs_can_write((select auth.uid()))))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.fs_can_write((select auth.uid()))))', t || '_del', t);
  end loop;
end $$;
grant select, insert, update, delete on public.fs_visuals, public.fs_schedule_items, public.fs_room_products, public.fs_share_links to authenticated;
grant select on public.fs_client_responses to authenticated;
grant all on public.fs_visuals, public.fs_schedule_items, public.fs_room_products, public.fs_share_links, public.fs_client_responses to service_role;

-- ---------- anonymous access: two functions, nothing else ----------
create or replace function public.fs_public_proposal(_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l record; v record; snap jsonb;
begin
  if _token is null or char_length(_token) <> 64 then return null; end if;
  select * into l from public.fs_share_links where token = _token and revoked_at is null and (expires_at is null or expires_at > now());
  if not found then return null; end if;
  select * into v from public.fs_proposal_versions where id = l.version_id;
  snap := v.snapshot;
  return jsonb_build_object(
    'revision', v.revision, 'status', v.status, 'issued_at', v.issued_at,
    'project', jsonb_build_object('code', snap#>>'{project,code}', 'title', snap#>>'{project,title}', 'client_name', snap#>>'{project,client_name}',
      'scope', snap#>>'{project,scope}', 'tower', snap#>>'{project,tower}', 'floor_label', snap#>>'{project,floor_label}',
      'gross_area_m2', snap#>'{project,gross_area_m2}', 'style_notes', snap#>>'{project,style_notes}', 'currency', snap#>>'{totals,currency}'),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('id', r->>'id', 'name_ar', r->>'name_ar', 'name_en', r->>'name_en', 'floor_area_m2', r->'floor_area_m2'))
                       from jsonb_array_elements(coalesce(snap->'rooms','[]'::jsonb)) r where r->>'floor_area_m2' is not null), '[]'::jsonb),
    'drawings', coalesce((select jsonb_agg(jsonb_build_object('drawing_number', d->>'drawing_number', 'title', d->>'title', 'revision', d->>'revision', 'status', d->>'status'))
                          from jsonb_array_elements(coalesce(snap->'drawings','[]'::jsonb)) d), '[]'::jsonb),
    'boq', coalesce((select jsonb_agg(jsonb_build_object('item_code', i->>'item_code', 'description', i->>'description', 'unit', i->>'unit',
                       'net_quantity', i->'net_quantity', 'unit_price', i->'selling_unit_price', 'total_price', i->'total_price', 'tier', i->>'tier', 'room_id', i->>'room_id',
                       'decision', (select cr.decision from public.fs_client_responses cr where cr.link_id = l.id and cr.item_code = i->>'item_code' order by cr.created_at desc limit 1))
                       order by i->>'item_code')
                     from jsonb_array_elements(coalesce(snap->'boq','[]'::jsonb)) i), '[]'::jsonb),
    'total', snap#>'{totals,price}',
    'overall', (select cr.decision from public.fs_client_responses cr where cr.link_id = l.id and cr.item_code = '__all__' order by cr.created_at desc limit 1),
    'open_flags', coalesce(snap->'open_flags','[]'::jsonb),
    'visuals', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'caption', x.caption, 'path', x.file_path, 'is_generated', x.is_generated) order by x.sort_order, x.created_at)
                         from public.fs_visuals x where x.fs_project_id = l.fs_project_id and x.client_visible), '[]'::jsonb),
    'can_respond', v.status = 'issued'
  );
end $$;

create or replace function public.fs_client_respond(_token text, _item_code text, _decision text, _comment text, _name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare l record; v record;
begin
  if _token is null or char_length(_token) <> 64 then return false; end if;
  if _decision not in ('approved','rejected','alternative_requested') then return false; end if;
  if char_length(coalesce(_comment,'')) > 1000 or char_length(coalesce(_name,'')) > 120 then return false; end if;
  select * into l from public.fs_share_links where token = _token and revoked_at is null and (expires_at is null or expires_at > now());
  if not found then return false; end if;
  select * into v from public.fs_proposal_versions where id = l.version_id;
  if v.status <> 'issued' then return false; end if;
  if _item_code <> '__all__' and not exists (select 1 from jsonb_array_elements(coalesce(v.snapshot->'boq','[]'::jsonb)) i where i->>'item_code' = _item_code) then return false; end if;
  if (select count(*) from public.fs_client_responses where link_id = l.id) >= 500 then return false; end if;
  insert into public.fs_client_responses (link_id, item_code, decision, comment, client_name)
  values (l.id, _item_code, _decision, nullif(trim(_comment),''), nullif(trim(_name),''));
  return true;
end $$;
revoke all on function public.fs_public_proposal(text), public.fs_client_respond(text,text,text,text,text) from public;
grant execute on function public.fs_public_proposal(text), public.fs_client_respond(text,text,text,text,text) to anon, authenticated;

-- ---------- convert an approved file into an execution stage with one task per trade ----------
create or replace function public.fs_convert_to_project(_fs uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare p record; sid uuid; rev integer; ord integer;
begin
  if not public.fs_can_write((select auth.uid())) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into p from public.fs_projects where id = _fs for update;
  if not found then raise exception 'File not found' using errcode = 'P0001'; end if;
  if p.status <> 'approved' then raise exception 'Only an approved proposal can be converted' using errcode = 'P0001'; end if;
  if p.project_id is null or p.unit_id is null then raise exception 'The file needs a project and a unit before conversion' using errcode = 'P0001'; end if;
  select coalesce(max(sort_order), 0) + 1 into ord from public.stages where unit_id = p.unit_id;
  select max(revision) into rev from public.fs_proposal_versions where fs_project_id = p.id and status = 'approved';
  insert into public.stages (project_id, unit_id, kind, name_ar, name_en, sort_order)
  values (p.project_id, p.unit_id, 'finishing', 'إكساء: ' || p.title, 'Finishing: ' || p.title, ord) returning id into sid;
  insert into public.tasks (stage_id, title_ar, title_en, description, sort_order)
  select sid, coalesce(nullif(trade,''), 'بنود عامة'), coalesce(nullif(trade,''), 'General items'),
         p.code || ' R' || coalesce(rev,0) || ': ' || n || ' BOQ item(s)', rn
  from (select trade, count(*) n, row_number() over (order by trade nulls last) rn from public.fs_boq_items where fs_project_id = p.id group by trade) g;
  update public.fs_projects set status = 'converted', converted_stage_id = sid, converted_at = now() where id = p.id;
  return sid;
end $$;
revoke all on function public.fs_convert_to_project(uuid) from public, anon;
grant execute on function public.fs_convert_to_project(uuid) to authenticated;
