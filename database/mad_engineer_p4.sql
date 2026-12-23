-- MAD ENGINEER part 4: a lead engineer who gives tasks to specialists, and a budget that is reserved before every model call.
-- Needs mad_engineer_p3.sql and replaces some of its functions. Reverse: database/rollback/mad_engineer_p4.sql.

-- One row per task of a specialist, with its own conversation and a structured result.
create table public.me_agent_tasks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.me_agent_runs(id) on delete cascade,
  seq integer not null,
  batch integer not null check (batch between 1 and 40),
  key text not null check (key ~ '^[a-z0-9_-]{1,40}$'),
  agent text not null check (agent in ('architect','structural','electrical','mechanical','interior','products','quantities','cost','cad','quality')),
  title text not null check (char_length(title) between 1 and 200),
  brief jsonb not null check (jsonb_typeof(brief) = 'object' and octet_length(brief::text) < 100000),
  depends_on text[] not null default '{}',
  status text not null default 'planned' check (status in ('planned','running','done','blocked')),
  -- The engine that began the conversation also finishes it.
  engine text check (char_length(engine) <= 120),
  turn integer not null default 0,
  messages text[] not null default '{}' check (octet_length(array_to_string(messages, '')) < 8000000),
  result jsonb check (jsonb_typeof(result) = 'object' and octet_length(result::text) < 200000),
  plan_version integer,
  reported boolean not null default false,
  claimed_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (run_id, key),
  unique (run_id, seq),
  check (status in ('planned','running') or result is not null)
);

alter table public.me_agent_runs add column engine text check (char_length(engine) <= 120);
alter table public.me_agent_calls
  add column task_id uuid references public.me_agent_tasks(id) on delete set null,
  add column agent text not null default 'lead',
  add column provider text not null default 'anthropic',
  add column data_class text not null default 'confidential' check (data_class in ('public','internal','confidential')),
  add column latency_ms integer check (latency_ms >= 0),
  -- A reserved call counts with its highest possible cost until it is settled, also when the server stopped in between.
  add column state text not null default 'settled' check (state in ('reserved','settled','failed'));
create index me_agent_calls_task_idx on public.me_agent_calls(task_id);

drop function public.me_agent_claim(uuid), public.me_agent_save(uuid,integer,text[],jsonb,text,text),
  public.me_agent_charge(uuid,text,integer,integer,integer,integer,numeric);

-- Hands out the next piece of work: a task whose dependencies are finished, or the lead when no task is open.
create function public.me_team_next(_run uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs; k public.me_agent_tasks; n integer;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into r from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'running' then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  -- Work that needs a blocked task cannot start. Quality still checks what there is.
  loop
    update public.me_agent_tasks t set status = 'blocked', updated_at = now(),
      result = jsonb_build_object('status', 'blocked', 'reason', 'DEPENDENCY', 'summary', '')
      where t.run_id = _run and t.status = 'planned' and t.agent <> 'quality'
        and exists (select 1 from public.me_agent_tasks d where d.run_id = _run and d.key = any(t.depends_on) and d.status = 'blocked');
    exit when not found;
  end loop;
  select count(*) into n from public.me_agent_tasks where run_id = _run and claimed_until > now();
  if n >= 3 then raise exception 'BUSY' using errcode = 'P0001'; end if;
  select * into k from public.me_agent_tasks t where t.run_id = _run and t.status in ('planned','running')
    and (t.claimed_until is null or t.claimed_until <= now())
    and not exists (select 1 from public.me_agent_tasks d where d.run_id = _run and d.key = any(t.depends_on) and d.status not in ('done','blocked'))
    order by t.seq limit 1;
  if found then
    update public.me_agent_tasks set status = 'running', claimed_until = now() + interval '10 minutes' where id = k.id;
    return jsonb_build_object('unit', 'task', 'run', to_jsonb(r) - 'messages', 'task', to_jsonb(k),
      'inputs', (select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'agent', d.agent, 'engine', d.engine, 'result', d.result) order by d.seq), '[]')
        from public.me_agent_tasks d where d.run_id = _run and d.key = any(k.depends_on)));
  end if;
  if exists (select 1 from public.me_agent_tasks where run_id = _run and status in ('planned','running')) or r.claimed_until > now() then
    raise exception 'BUSY' using errcode = 'P0001'; end if;
  update public.me_agent_runs set claimed_until = now() + interval '10 minutes' where id = _run;
  return jsonb_build_object('unit', 'lead', 'run', to_jsonb(r),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(d) - 'messages' order by d.seq), '[]') from public.me_agent_tasks d where d.run_id = _run));
end $$;

-- Adds a step of the lead, together with the tasks it gave out. Nothing already in the conversation can be changed.
create function public.me_lead_save(_run uuid, _turn integer, _messages text[], _log jsonb, _status text, _engine text, _tasks jsonb default '[]', _reported uuid[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs; b integer; s integer;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select * into r from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'running' or r.turn <> _turn then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  if jsonb_array_length(_tasks) > 0 then
    select coalesce(max(batch), 0) + 1, coalesce(max(seq), 0) into b, s from public.me_agent_tasks where run_id = _run;
    if s + jsonb_array_length(_tasks) > 40 then raise exception 'TOO_MANY_TASKS' using errcode = 'P0001'; end if;
    insert into public.me_agent_tasks (run_id, seq, batch, key, agent, title, brief, depends_on)
      select _run, s + x.n, b, x.t->>'key', x.t->>'agent', x.t->>'title', x.t->'brief',
        array(select jsonb_array_elements_text(x.t->'depends_on'))
      from jsonb_array_elements(_tasks) with ordinality x(t, n);
  end if;
  update public.me_agent_tasks set reported = true where run_id = _run and id = any(_reported);
  update public.me_agent_runs set messages = messages || _messages, log = log || _log, status = _status, engine = coalesce(engine, _engine),
    turn = turn + 1, claimed_until = null, updated_at = now() where id = _run;
end $$;

-- Adds a step of one specialist. A step that was paid for is kept even if the run stopped on another task's error.
create function public.me_task_save(_task uuid, _turn integer, _messages text[], _log jsonb, _status text, _engine text, _result jsonb default null, _plan_version integer default null, _run_status text default null)
returns text language plpgsql security definer set search_path = public as $$
declare k public.me_agent_tasks; st text;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  if _run_status is not null and _run_status not in ('waiting','failed') then raise exception 'BAD_STATUS' using errcode = 'P0001'; end if;
  -- The run first, as in me_team_next, so two steps never wait for each other.
  perform 1 from public.me_agent_runs where id = (select run_id from public.me_agent_tasks where id = _task) for update;
  select * into k from public.me_agent_tasks where id = _task for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if k.status <> 'running' or k.turn <> _turn then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  update public.me_agent_tasks set messages = messages || _messages, status = _status, engine = coalesce(engine, _engine), result = _result,
    plan_version = coalesce(_plan_version, plan_version), turn = turn + 1, claimed_until = null, updated_at = now() where id = _task;
  update public.me_agent_runs set log = log || _log, updated_at = now(),
    status = case when status = 'running' then coalesce(_run_status, status) else status end where id = k.run_id returning status into st;
  return st;
end $$;

create or replace function public.me_agent_stop(_run uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.me_agent_runs set status = 'stopped', claimed_until = null, turn = turn + 1, updated_at = now()
    where id = _run and status in ('running','waiting');
  if not found then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  -- A step that is under way can no longer save.
  update public.me_agent_tasks set turn = turn + 1, claimed_until = null where run_id = _run and status = 'running';
end $$;

-- Sets the highest possible cost of a call aside, or refuses. One at a time, so calls side by side cannot pass a limit together.
create function public.me_agent_reserve(_run uuid, _task uuid, _agent text, _provider text, _model text, _class text, _max numeric, _limits jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare fs uuid; new_id uuid; s record; over text; held numeric;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('me_agent_budget'));
  select fs_project_id into fs from public.me_agent_runs where id = _run;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select coalesce(sum(c.cost_usd) filter (where c.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'), 0) as month,
    coalesce(sum(c.cost_usd) filter (where c.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc' and c.provider = _provider), 0) as provider,
    coalesce(sum(c.cost_usd) filter (where c.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'), 0) as day,
    coalesce(sum(c.cost_usd) filter (where c.run_id = _run), 0) as run,
    coalesce(sum(c.cost_usd) filter (where r.fs_project_id = fs), 0) as project
    into s from public.me_agent_calls c left join public.me_agent_runs r on r.id = c.run_id;
  -- A free or local call is allowed when the budget is used up.
  if _max > 0 then
    select l.k into over from (values ('month', s.month), ('provider', s.provider), ('day', s.day), ('project', s.project), ('run', s.run)) l(k, used)
      where l.used + _max > coalesce((_limits->>l.k)::numeric, 0) limit 1;
    if over is not null then
      -- Calls still under way hold more than they will cost, so wait for them before calling it a limit.
      select coalesce(sum(cost_usd), 0) into held from public.me_agent_calls where state = 'reserved' and created_at > now() - interval '10 minutes';
      if (case over when 'month' then s.month when 'provider' then s.provider when 'day' then s.day when 'project' then s.project else s.run end)
        - held + _max <= coalesce((_limits->>over)::numeric, 0) then raise exception 'BUSY' using errcode = 'P0001'; end if;
      raise exception 'LIMIT_%', over using errcode = 'P0001';
    end if;
  end if;
  insert into public.me_agent_calls (run_id, task_id, agent, provider, model, data_class, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_usd, state, created_by)
    values (_run, _task, _agent, _provider, _model, _class, 0, 0, 0, 0, _max, 'reserved', auth.uid()) returning id into new_id;
  return new_id;
end $$;

create function public.me_agent_settle(_call uuid, _model text, _input integer, _cache_write integer, _cache_read integer, _output integer, _cost numeric, _latency integer, _ok boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.me_agent_calls set model = _model, input_tokens = _input, cache_write_tokens = _cache_write, cache_read_tokens = _cache_read,
    output_tokens = _output, cost_usd = _cost, latency_ms = _latency, state = case when _ok then 'settled' else 'failed' end
    where id = _call and state = 'reserved' and created_by = auth.uid();
  if not found then raise exception 'NOT_RESERVED' using errcode = 'P0001'; end if;
end $$;

-- ---------- access ----------
alter table public.me_agent_tasks enable row level security;
revoke all on public.me_agent_tasks from public, anon, authenticated;
grant select on public.me_agent_tasks to authenticated;
grant all on public.me_agent_tasks to service_role;
create policy me_agent_tasks_read on public.me_agent_tasks for select to authenticated using ((select public.fs_can_read((select auth.uid()))));
revoke all on function public.me_team_next(uuid), public.me_lead_save(uuid,integer,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,integer,text[],jsonb,text,text,jsonb,integer,text), public.me_agent_reserve(uuid,uuid,text,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean) from public, anon;
grant execute on function public.me_team_next(uuid), public.me_lead_save(uuid,integer,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,integer,text[],jsonb,text,text,jsonb,integer,text), public.me_agent_reserve(uuid,uuid,text,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean) to authenticated, service_role;
