-- MAD ENGINEER part 2: versioned 2D plans and the quality (inspection) plan.
-- New objects only. Needs mad_engineer.sql. Reverse: database/rollback/mad_engineer_p2.sql.

create table public.me_plans (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  version integer not null check (version >= 1),
  plan jsonb not null check (coalesce(jsonb_typeof(plan->'rooms') = 'array' and jsonb_typeof(plan->'openings') = 'array'
    and jsonb_typeof(plan->'points') = 'array', false) and octet_length(plan::text) < 1000000),
  note text check (char_length(note) <= 500),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (fs_project_id, version)
);

create table public.me_checks (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  room_id uuid references public.fs_rooms(id) on delete set null,
  boq_item_id uuid references public.fs_boq_items(id) on delete set null,
  step_id uuid references public.fs_assembly_steps(id) on delete set null,
  trade text check (char_length(trade) <= 80),
  title text not null check (char_length(title) between 3 and 300),
  criterion text check (char_length(btrim(criterion)) between 3 and 1000),   -- what counts as a pass; empty until an engineer states it
  source text check (char_length(btrim(source)) between 3 and 400),
  hold_point boolean not null default false,
  result text not null default 'open' check (result in ('open','pass','fail','withdrawn')),
  history jsonb not null default '[]'::jsonb,
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((criterion is null) = (source is null)),
  check (result not in ('pass','fail') or criterion is not null)
);
create index me_checks_project_idx on public.me_checks(fs_project_id, created_at);
create unique index me_checks_step_idx on public.me_checks(fs_project_id, boq_item_id, step_id) where step_id is not null and result <> 'withdrawn';

-- Saves the next version. _base is the version the editor started from, so nobody overwrites a colleague unseen.
create function public.me_save_plan(_fs uuid, _plan jsonb, _base integer, _note text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare st text; last integer;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select status into st from public.fs_projects where id = _fs for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if st in ('approved','converted') then raise exception 'PROJECT_LOCKED' using errcode = 'P0001'; end if;
  select coalesce(max(version), 0) into last from public.me_plans where fs_project_id = _fs;
  if last is distinct from _base then raise exception 'NEWER_VERSION_EXISTS' using errcode = 'P0001'; end if;
  insert into public.me_plans (fs_project_id, version, plan, note, created_by)
    values (_fs, last + 1, _plan, nullif(btrim(_note), ''), auth.uid());
  return last + 1;
end $$;

create function public.me_set_criterion(_id uuid, _criterion text, _source text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.me_checks;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into c from public.me_checks where id = _id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if c.result <> 'open' then raise exception 'ALREADY_DECIDED' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(_criterion, ''))) < 3 or char_length(btrim(coalesce(_source, ''))) < 3 then
    raise exception 'SOURCE_REQUIRED' using errcode = 'P0001'; end if;
  update public.me_checks set criterion = btrim(_criterion), source = btrim(_source),
    history = history || jsonb_build_object('at', now(), 'by', auth.uid(), 'criterion', btrim(_criterion), 'source', btrim(_source))
    where id = _id;
end $$;

-- A failed check may be inspected again; a passed or withdrawn one is final.
create function public.me_inspect(_id uuid, _result text, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.me_checks;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  if _result is null or _result not in ('pass','fail','withdrawn') then raise exception 'BAD_STATUS' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(_note, ''))) not between 3 and 1000 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  select * into c from public.me_checks where id = _id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if c.result in ('pass','withdrawn') then raise exception 'ALREADY_DECIDED' using errcode = 'P0001'; end if;
  if c.criterion is null and _result <> 'withdrawn' then raise exception 'CRITERION_REQUIRED' using errcode = 'P0001'; end if;
  update public.me_checks set result = _result,
    history = history || jsonb_build_object('at', now(), 'by', auth.uid(), 'result', _result, 'note', btrim(_note))
    where id = _id;
end $$;

-- ---------- access ----------
do $$ declare t text; begin
  foreach t in array array['me_plans','me_checks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.fs_can_read((select auth.uid()))))', t || '_read', t);
  end loop;
end $$;
create trigger me_checks_audit after insert or update or delete on public.me_checks for each row execute function public.audit_trigger();
grant insert on public.me_checks to authenticated;
create policy me_checks_ins on public.me_checks for insert to authenticated
  with check ((select public.fs_can_write((select auth.uid()))) and created_by = (select auth.uid()) and result = 'open' and history = '[]'::jsonb);

revoke all on function public.me_save_plan(uuid,jsonb,integer,text), public.me_set_criterion(uuid,text,text),
  public.me_inspect(uuid,text,text) from public, anon;
grant execute on function public.me_save_plan(uuid,jsonb,integer,text), public.me_set_criterion(uuid,text,text),
  public.me_inspect(uuid,text,text) to authenticated, service_role;
