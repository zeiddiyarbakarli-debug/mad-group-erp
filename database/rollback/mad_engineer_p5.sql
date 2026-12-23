-- Reverses database/mad_engineer_p5.sql. The page drives the runs again. This deletes the execution record: export it first.
do $$ begin if to_regclass('cron.job') is not null then execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'team'$q$; end if; end $$;
drop function if exists public.me_note(text,jsonb), public.me_waiting(), public.me_kick(), public.me_take(uuid), public.me_worker_report(jsonb), public.me_reclaim(uuid),
  public.me_team_next(uuid,text), public.me_step_beat(uuid,text), public.me_lead_save(uuid,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,text[],jsonb,text,text,jsonb,integer,text), public.me_step_retry(uuid,jsonb,text,boolean), public.me_agent_reserve(uuid,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean,text), public.me_step_hold(uuid), public.me_ready_tasks(uuid);
alter table public.me_agent_calls drop column step_id;
update public.me_agent_calls set state = 'failed' where state = 'lost';
alter table public.me_agent_calls drop constraint me_agent_calls_state_check, add constraint me_agent_calls_state_check check (state in ('reserved','settled','failed'));
alter table public.me_agent_tasks drop column lease, drop column attempts, drop column run_after, drop column pending;
alter table public.me_agent_runs drop column acts_for, drop column lease, drop column attempts, drop column run_after, drop column pending;
drop table public.me_agent_steps, public.me_tickets, public.me_worker, public.me_limits;
-- The functions of parts 3 and 4, as they were.
create or replace function public.me_agent_start(_fs uuid, _text text)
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
create or replace function public.me_agent_say(_run uuid, _text text default null)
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

revoke all on function public.me_team_next(uuid), public.me_lead_save(uuid,integer,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,integer,text[],jsonb,text,text,jsonb,integer,text), public.me_agent_reserve(uuid,uuid,text,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean) from public, anon;
grant execute on function public.me_team_next(uuid), public.me_lead_save(uuid,integer,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,integer,text[],jsonb,text,text,jsonb,integer,text), public.me_agent_reserve(uuid,uuid,text,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean) to authenticated, service_role;
