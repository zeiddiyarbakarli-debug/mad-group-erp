-- Studio phase 6: variant price source, quotation link, selection->BOQ link, client tier choice, richer conversion
alter table public.fs_product_variants add column if not exists price_source text check (char_length(price_source) <= 300);
alter table public.fs_product_variants add constraint fs_variant_price_needs_source
  check ((purchase_price is null and selling_price is null) or (price_source is not null and price_date is not null));
alter table public.fs_projects add column if not exists quotation_id uuid references public.quotations(id) on delete set null;
alter table public.fs_boq_items add column if not exists room_product_id uuid references public.fs_room_products(id) on delete set null;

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
    'chosen_tier', (select substr(cr.item_code, 9) from public.fs_client_responses cr where cr.link_id = l.id and left(cr.item_code, 8) = '__tier__' and cr.decision = 'approved' order by cr.created_at desc limit 1),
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
  if left(_item_code, 8) = '__tier__' then
    if _decision <> 'approved' or substr(_item_code, 9) not in ('essential','premium','signature') then return false; end if;
    if not exists (select 1 from jsonb_array_elements(coalesce(v.snapshot->'boq','[]'::jsonb)) i where i->>'tier' = substr(_item_code, 9)) then return false; end if;
  elsif _item_code <> '__all__' and not exists (select 1 from jsonb_array_elements(coalesce(v.snapshot->'boq','[]'::jsonb)) i where i->>'item_code' = _item_code) then return false; end if;
  if (select count(*) from public.fs_client_responses where link_id = l.id) >= 500 then return false; end if;
  insert into public.fs_client_responses (link_id, item_code, decision, comment, client_name)
  values (l.id, _item_code, _decision, nullif(trim(_comment),''), nullif(trim(_name),''));
  return true;
end $$;
revoke all on function public.fs_public_proposal(text), public.fs_client_respond(text,text,text,text,text) from public;
grant execute on function public.fs_public_proposal(text), public.fs_client_respond(text,text,text,text,text) to anon, authenticated;

-- conversion: each task lists its BOQ items with quantities (stored data only; no invented payment terms)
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
         left(p.code || ' R' || coalesce(rev,0) || E': ' || n || E' BOQ item(s)\n' || items, 4000), rn
  from (select trade, count(*) n, row_number() over (order by trade nulls last) rn,
               string_agg(item_code || ' - ' || description || ' - ' || net_quantity || ' ' || unit, E'\n' order by item_code) items
        from public.fs_boq_items where fs_project_id = p.id group by trade) g;
  update public.fs_projects set status = 'converted', converted_stage_id = sid, converted_at = now() where id = p.id;
  return sid;
end $$;
revoke all on function public.fs_convert_to_project(uuid) from public, anon;
grant execute on function public.fs_convert_to_project(uuid) to authenticated;
