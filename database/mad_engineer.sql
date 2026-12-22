-- MAD ENGINEER core: saved reviews, the project master file (versioned facts) and the knowledge base.
-- New objects only (prefix me_); nothing existing is altered. Reverse: database/rollback/mad_engineer.sql.
-- Rows are never edited or deleted by users: a change is a new version, a decision goes through a function.

create table public.me_runs (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  engine_version text not null check (char_length(engine_version) between 1 and 40),
  report jsonb not null check (jsonb_typeof(report) = 'object' and pg_column_size(report) < 1000000),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index me_runs_project_idx on public.me_runs(fs_project_id, created_at desc);

create table public.me_facts (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  section text not null check (section in ('identity','architecture','civil','mep','products','interior','smart_home',
    'quantities','costs','execution','quality','approvals')),
  key text not null check (key ~ '^[a-z0-9_.:-]{1,120}$'),
  basis text not null default 'design' check (basis in ('design','as_built')),
  version integer not null check (version >= 1),
  label text not null check (char_length(label) between 1 and 200),
  value text not null check (char_length(value) between 1 and 4000),
  unit text check (char_length(unit) <= 20),
  source text not null check (char_length(btrim(source)) between 3 and 400),
  source_date date,
  calculation text check (char_length(calculation) <= 600),
  assumptions text check (char_length(assumptions) <= 1000),
  confidence text not null check (confidence in ('low','medium','high')),
  origin text not null check (origin in ('engine','person')),
  state text not null default 'proposed' check (state in ('proposed','approved','rejected')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  unique (fs_project_id, section, key, basis, version),
  check ((state = 'proposed') = (decided_by is null) and (decided_by is null) = (decided_at is null))
);

create table public.me_references (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9._-]{1,59}$'),
  version integer not null default 1 check (version >= 1),
  title text not null check (char_length(title) between 3 and 300),
  kind text not null check (kind in ('mandatory_code','standard','guideline','manufacturer','internal','lesson','price_reference')),
  discipline text not null check (discipline in ('architecture','civil','finishing','waterproofing','plumbing','electrical','hvac',
    'lighting','smart_home','interior','furniture','bim_cad','quality','pricing')),
  publisher text not null check (char_length(publisher) between 2 and 200),
  document_version text check (char_length(document_version) <= 80),
  published_on date,
  market text not null check (char_length(market) between 2 and 80),
  applicability text check (char_length(applicability) <= 1000),
  source_url text check (source_url ~ '^https?://' and char_length(source_url) <= 600),
  content text not null check (char_length(content) between 10 and 20000),
  status text not null default 'unverified' check (status in ('unverified','verified','withdrawn')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  search tsvector generated always as (to_tsvector('simple', code || ' ' || title || ' ' || publisher || ' ' || content)) stored,
  unique (code, version),
  check ((status = 'unverified') = (decided_by is null))
);
create index me_references_search_idx on public.me_references using gin (search);

-- ---------- functions: the only way to add or decide a fact, and to decide a reference ----------
create function public.me_record_fact(_fs uuid, _section text, _key text, _label text, _value text, _source text, _confidence text,
  _origin text default 'person', _unit text default null, _source_date date default null, _calculation text default null,
  _assumptions text default null, _basis text default 'design')
returns uuid language plpgsql security definer set search_path = public as $$
declare last public.me_facts; new_id uuid;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  perform 1 from public.fs_projects where id = _fs for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into last from public.me_facts where fs_project_id = _fs and section = _section and key = _key and basis = _basis
    order by version desc limit 1;
  -- Repeating the same information does not create a version.
  if last.id is not null and (last.value, last.source, last.confidence, last.unit, last.calculation, last.assumptions, last.source_date)
     is not distinct from (_value, _source, _confidence, _unit, _calculation, _assumptions, _source_date) then return null; end if;
  insert into public.me_facts (fs_project_id, section, key, basis, version, label, value, unit, source, source_date, calculation,
      assumptions, confidence, origin, created_by)
    values (_fs, _section, _key, _basis, coalesce(last.version, 0) + 1, _label, _value, _unit, _source, _source_date, _calculation,
      _assumptions, _confidence, _origin, auth.uid())
    returning id into new_id;
  return new_id;
end $$;

create function public.me_decide_fact(_id uuid, _approve boolean, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.me_facts;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into f from public.me_facts where id = _id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if f.state <> 'proposed' then raise exception 'ALREADY_DECIDED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.me_facts n where n.fs_project_id = f.fs_project_id and n.section = f.section and n.key = f.key
      and n.basis = f.basis and n.version > f.version) then raise exception 'NEWER_VERSION_EXISTS' using errcode = 'P0001'; end if;
  if not _approve and char_length(btrim(coalesce(_note, ''))) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.me_facts set state = case when _approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
    decision_note = nullif(btrim(_note), '') where id = _id;
end $$;

create function public.me_decide_reference(_id uuid, _status text, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.me_references;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  if _status is null or _status not in ('verified','withdrawn') then raise exception 'BAD_STATUS' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(_note, ''))) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  select * into r from public.me_references where id = _id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status = 'withdrawn' or r.status = _status then raise exception 'ALREADY_DECIDED' using errcode = 'P0001'; end if;
  update public.me_references set status = _status, decided_by = auth.uid(), decided_at = now(), decision_note = btrim(_note) where id = _id;
end $$;

-- ---------- access ----------
do $$ declare t text; begin
  foreach t in array array['me_runs','me_facts','me_references'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.fs_can_read((select auth.uid()))))', t || '_read', t);
  end loop;
  foreach t in array array['me_facts','me_references'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;
grant insert on public.me_runs, public.me_references to authenticated;
create policy me_runs_ins on public.me_runs for insert to authenticated
  with check ((select public.fs_can_write((select auth.uid()))) and created_by = (select auth.uid()));
create policy me_references_ins on public.me_references for insert to authenticated
  with check ((select public.fs_can_write((select auth.uid()))) and created_by = (select auth.uid()) and status = 'unverified');

revoke all on function public.me_record_fact(uuid,text,text,text,text,text,text,text,text,date,text,text,text),
  public.me_decide_fact(uuid,boolean,text), public.me_decide_reference(uuid,text,text) from public, anon;
grant execute on function public.me_record_fact(uuid,text,text,text,text,text,text,text,text,date,text,text,text),
  public.me_decide_fact(uuid,boolean,text), public.me_decide_reference(uuid,text,text) to authenticated, service_role;
