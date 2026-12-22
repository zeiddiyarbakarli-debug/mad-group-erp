-- MAD ENGINEER part 3: runs of the AI agent, their conversation, and an append-only record of what each model call cost.
-- New objects only. Needs mad_engineer.sql and mad_engineer_p2.sql. Reverse: database/rollback/mad_engineer_p3.sql.

create table public.me_agent_runs (
  id uuid primary key default gen_random_uuid(),
  fs_project_id uuid not null references public.fs_projects(id) on delete cascade,
  status text not null default 'running' check (status in ('running','waiting','done','stopped','failed')),
  audit text not null default 'none' check (audit in ('none','due','done')),
  turn integer not null default 0,
  -- One JSON text per message, kept exactly as sent: jsonb would reorder keys and break the provider's cache.
  messages text[] not null default '{}' check (octet_length(array_to_string(messages, '')) < 8000000),
  log jsonb not null default '[]'::jsonb check (jsonb_typeof(log) = 'array' and octet_length(log::text) < 2000000),
  claimed_until timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index me_agent_runs_project_idx on public.me_agent_runs(fs_project_id, created_at desc);
create unique index me_agent_runs_open_idx on public.me_agent_runs(fs_project_id) where status in ('running','waiting');

create table public.me_agent_calls (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.me_agent_runs(id) on delete set null,
  model text not null check (char_length(model) between 1 and 80),
  input_tokens integer not null check (input_tokens >= 0),
  cache_write_tokens integer not null check (cache_write_tokens >= 0),
  cache_read_tokens integer not null check (cache_read_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  cost_usd numeric(12,6) not null check (cost_usd >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index me_agent_calls_run_idx on public.me_agent_calls(run_id);
create index me_agent_calls_time_idx on public.me_agent_calls(created_at);

-- What the owner writes, as a message for the model and as a line of the log.
create function public.me_agent_message(_text text)
returns text language plpgsql immutable set search_path = public as $$
begin
  if coalesce(char_length(btrim(_text)), 0) not between 1 and 8000 then raise exception 'BAD_TEXT' using errcode = 'P0001'; end if;
  return json_build_object('role', 'user', 'content', btrim(_text))::text;
end $$;
create function public.me_agent_entry(_text text)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('k', 'owner', 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'text', btrim(_text))
$$;

create function public.me_agent_start(_fs uuid, _text text)
returns uuid language plpgsql security definer set search_path = public as $$
declare st text; new_id uuid;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select status into st from public.fs_projects where id = _fs for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if st in ('approved','converted') then raise exception 'PROJECT_LOCKED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.me_agent_runs where fs_project_id = _fs and status in ('running','waiting')) then
    raise exception 'RUN_ACTIVE' using errcode = 'P0001'; end if;
  insert into public.me_agent_runs (fs_project_id, messages, log, created_by)
    values (_fs, array[public.me_agent_message(_text)], jsonb_build_array(public.me_agent_entry(_text)), auth.uid()) returning id into new_id;
  return new_id;
end $$;

-- Takes the run for one step, so two open pages cannot both call the model.
create function public.me_agent_claim(_run uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into r from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'running' then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  if r.claimed_until > now() then raise exception 'BUSY' using errcode = 'P0001'; end if;
  update public.me_agent_runs set claimed_until = now() + interval '15 minutes' where id = _run;
  return to_jsonb(r);
end $$;

-- Adds the result of a step. Nothing already in the conversation can be changed.
create function public.me_agent_save(_run uuid, _turn integer, _messages text[], _log jsonb, _status text, _audit text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into r from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'running' or r.turn <> _turn then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  update public.me_agent_runs set messages = messages || _messages, log = log || _log, status = _status, audit = _audit,
    turn = turn + 1, claimed_until = null, updated_at = now() where id = _run;
end $$;

-- The owner answers, or resumes (without a message) after a stop, an error or a reached limit.
create function public.me_agent_say(_run uuid, _text text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs; st text;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into r from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status = 'running' then raise exception 'BUSY' using errcode = 'P0001'; end if;
  if r.status = 'done' and _text is null then raise exception 'NOTHING_TO_DO' using errcode = 'P0001'; end if;
  select status into st from public.fs_projects where id = r.fs_project_id;
  if st in ('approved','converted') then raise exception 'PROJECT_LOCKED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.me_agent_runs where fs_project_id = r.fs_project_id and id <> _run and status in ('running','waiting')) then
    raise exception 'RUN_ACTIVE' using errcode = 'P0001'; end if;
  update public.me_agent_runs set status = 'running', claimed_until = null, turn = turn + 1, updated_at = now(),
    messages = case when _text is null then messages else messages || public.me_agent_message(_text) end,
    log = case when _text is null then log else log || jsonb_build_array(public.me_agent_entry(_text)) end,
    -- Work that still waits for its audit keeps waiting for it.
    audit = case when _text is not null and audit = 'done' then 'none' else audit end
    where id = _run;
end $$;

create function public.me_agent_stop(_run uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.me_agent_runs set status = 'stopped', claimed_until = null, turn = turn + 1, updated_at = now()
    where id = _run and status in ('running','waiting');
  if not found then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
end $$;

create function public.me_agent_charge(_run uuid, _model text, _input integer, _cache_write integer, _cache_read integer, _output integer, _cost numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  insert into public.me_agent_calls (run_id, model, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_usd, created_by)
    values (_run, _model, _input, _cache_write, _cache_read, _output, _cost, auth.uid());
end $$;

-- What was spent this calendar month (UTC), and on one run. Row security applies.
create function public.me_agent_spent(_run uuid default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'month', coalesce(sum(cost_usd) filter (where created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'), 0),
    'run', coalesce(sum(cost_usd) filter (where run_id = _run), 0))
  from public.me_agent_calls
$$;

-- ---------- access ----------
do $$ declare t text; begin
  foreach t in array array['me_agent_runs','me_agent_calls'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.fs_can_read((select auth.uid()))))', t || '_read', t);
  end loop;
end $$;
revoke all on function public.me_agent_message(text), public.me_agent_entry(text), public.me_agent_start(uuid,text), public.me_agent_claim(uuid), public.me_agent_save(uuid,integer,text[],jsonb,text,text),
  public.me_agent_say(uuid,text), public.me_agent_stop(uuid), public.me_agent_charge(uuid,text,integer,integer,integer,integer,numeric),
  public.me_agent_spent(uuid) from public, anon;
grant execute on function public.me_agent_message(text), public.me_agent_entry(text), public.me_agent_start(uuid,text), public.me_agent_claim(uuid), public.me_agent_save(uuid,integer,text[],jsonb,text,text),
  public.me_agent_say(uuid,text), public.me_agent_stop(uuid), public.me_agent_charge(uuid,text,integer,integer,integer,integer,numeric),
  public.me_agent_spent(uuid) to authenticated, service_role;
