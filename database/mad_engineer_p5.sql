-- MAD ENGINEER part 5: the team works without an open page. The database hands out steps on a short lease, starts a
-- worker for them, keeps an answer the moment it is paid for, tries again within bounds, and holds the spending limits.
-- Needs mad_engineer_p4.sql and replaces some of its functions. Reverse: database/rollback/mad_engineer_p5.sql.
-- After it: database/mad_engineer_worker.sql connects the worker.

-- ---------- limits, worker, passes ----------
-- The owner approved 20 USD a month and 5 USD a run. The checks make a higher number a deliberate change of this file.
create table public.me_limits (
  only_row boolean primary key default true check (only_row),
  month_usd numeric not null default 20 check (month_usd between 0 and 20),
  day_usd numeric not null default 20 check (day_usd between 0 and 20),
  project_usd numeric not null default 20 check (project_usd between 0 and 20),
  run_usd numeric not null default 5 check (run_usd between 0 and 5),
  -- Steps side by side in one run.
  hands integer not null default 3 check (hands between 1 and 3)
);
insert into public.me_limits default values;

create table public.me_worker (
  only_row boolean primary key default true check (only_row),
  -- Without an address nothing is called; a worker on the company's own machine asks for work itself.
  url text check (url ~ '^(https://[a-z]{20}\.supabase\.co|http://(127\.0\.0\.1|172\.\d+\.\d+\.\d+):\d+)/functions/v1/team$'),
  state jsonb not null default '{}' check (jsonb_typeof(state) = 'object' and octet_length(state::text) < 20000),
  seen_at timestamptz
);
insert into public.me_worker default values;
create table public.me_tickets (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.me_agent_runs(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create index me_tickets_run_idx on public.me_tickets(run_id);

-- ---------- execution record ----------
-- One row per step a worker took. Its id is the lease: whoever does not hold it can save nothing.
create table public.me_agent_steps (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.me_agent_runs(id) on delete cascade,
  task_id uuid references public.me_agent_tasks(id) on delete cascade,
  attempt integer not null,
  worker text not null check (char_length(worker) between 1 and 80),
  began_at timestamptz not null default now(),
  ended_at timestamptz,
  outcome text not null default 'working' check (outcome in ('working','saved','retry','lost','stopped')),
  -- True when the step continued an answer that an earlier worker had already received.
  resumed boolean not null default false
);
create index me_agent_steps_run_idx on public.me_agent_steps(run_id, began_at);
create index me_agent_steps_task_idx on public.me_agent_steps(task_id);

alter table public.me_agent_runs
  add column acts_for uuid references auth.users(id) on delete restrict,
  add column lease uuid, add column attempts integer not null default 0, add column run_after timestamptz not null default now(),
  add column pending text check (octet_length(pending) < 4000000);
update public.me_agent_runs set acts_for = created_by;
alter table public.me_agent_runs alter column acts_for set not null;
create index me_agent_runs_acts_idx on public.me_agent_runs(acts_for);
alter table public.me_agent_tasks
  add column lease uuid, add column attempts integer not null default 0, add column run_after timestamptz not null default now(),
  add column pending text check (octet_length(pending) < 4000000);
alter table public.me_agent_calls add column step_id uuid references public.me_agent_steps(id) on delete set null;
create index me_agent_calls_step_idx on public.me_agent_calls(step_id);
-- lost: the worker disappeared during a paid call, so nobody knows whether it was charged. It counts with its highest cost.
alter table public.me_agent_calls drop constraint me_agent_calls_state_check,
  add constraint me_agent_calls_state_check check (state in ('reserved','settled','failed','lost'));

drop function public.me_team_next(uuid), public.me_lead_save(uuid,integer,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,integer,text[],jsonb,text,text,jsonb,integer,text), public.me_agent_reserve(uuid,uuid,text,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean);

create function public.me_note(_k text, _more jsonb default '{}') returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_array(jsonb_build_object('k', _k, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) || _more) $$;

-- ---------- who may work now ----------
-- Tasks of a run that could be taken now: free or abandoned, not waiting for a retry, dependencies finished.
create function public.me_ready_tasks(_run uuid) returns setof public.me_agent_tasks language sql stable security definer set search_path = public as $$
  select t.* from public.me_agent_tasks t where t.run_id = _run and t.status in ('planned','running') and t.run_after <= now()
    and (t.claimed_until is null or t.claimed_until <= now())
    and not exists (select 1 from public.me_agent_tasks d where d.run_id = _run and d.key = any(t.depends_on) and d.status not in ('done','blocked')) $$;

-- How many workers each running run could use now.
create function public.me_waiting() returns table (run uuid, n integer) language sql stable security definer set search_path = public as $$
  select r.id, least(l.hands - (select count(*) from public.me_agent_tasks t where t.run_id = r.id and t.claimed_until > now()),
      case when exists (select 1 from public.me_agent_tasks t where t.run_id = r.id and t.status in ('planned','running'))
        then (select count(*) from public.me_ready_tasks(r.id))
        else (case when r.run_after <= now() and (r.claimed_until is null or r.claimed_until <= now()) then 1 else 0 end) end)::integer
  from public.me_agent_runs r cross join public.me_limits l where r.status = 'running' $$;

-- Calls the worker: once per step that could start, and now and then just to hear which engines are set up.
create function public.me_kick() returns integer language plpgsql security definer set search_path = public as $$
declare w public.me_worker; x record; t uuid; total integer := 0;
begin
  delete from public.me_tickets where expires_at < now();
  select * into w from public.me_worker;
  if w.url is null then return 0; end if;
  for x in select v.run, v.n - (select count(*) from public.me_tickets k where k.run_id = v.run and k.expires_at > now() + interval '4 minutes 30 seconds') as n from public.me_waiting() v loop
    for i in 1..x.n loop
      insert into public.me_tickets (run_id) values (x.run) returning id into t;
      execute 'select net.http_post(url := $1, body := $2, timeout_milliseconds := 10000)' using w.url, jsonb_build_object('ticket', t);
      total := total + 1;
    end loop;
  end loop;
  if total = 0 and coalesce(w.seen_at, '-infinity') < now() - interval '10 minutes'
    and not exists (select 1 from public.me_tickets where run_id is null and expires_at > now() + interval '4 minutes') then
    insert into public.me_tickets default values returning id into t;
    execute 'select net.http_post(url := $1, body := $2, timeout_milliseconds := 10000)' using w.url, jsonb_build_object('ticket', t);
  end if;
  return total;
end $$;

-- A pass works once. Without it the worker's address does nothing for a stranger.
create function public.me_take(_ticket uuid) returns jsonb language sql security definer set search_path = public as $$
  with t as (delete from public.me_tickets where id = _ticket returning run_id, expires_at)
  select jsonb_build_object('run', run_id) from t where expires_at > now() $$;
create function public.me_worker_report(_state jsonb) returns void language sql security definer set search_path = public as $$
  update public.me_worker set state = _state, seen_at = now() where only_row $$; -- the API refuses an update without "where"

-- ---------- steps ----------
-- Takes back what a worker that disappeared was holding. Its answer, if it had arrived, is still in pending.
create function public.me_reclaim(_run uuid) returns void language plpgsql security definer set search_path = public as $$
declare unsure integer;
begin
  update public.me_agent_steps s set outcome = 'lost', ended_at = now() where s.run_id = _run and s.outcome = 'working' and (
    exists (select 1 from public.me_agent_tasks t where t.lease = s.id and t.claimed_until <= now())
    or exists (select 1 from public.me_agent_runs r where r.id = _run and r.lease = s.id and r.claimed_until <= now()));
  if not found then return; end if;
  update public.me_agent_tasks set lease = null, claimed_until = null where run_id = _run and claimed_until <= now();
  update public.me_agent_runs set lease = null, claimed_until = null where id = _run and claimed_until <= now();
  with c as (update public.me_agent_calls c set state = case when c.cost_usd > 0 then 'lost' else 'failed' end from public.me_agent_steps s
    where s.id = c.step_id and s.run_id = _run and s.outcome = 'lost' and c.state = 'reserved' returning c.state)
    select count(*) filter (where state = 'lost') into unsure from c;
  -- Repeating a paid call that may have been charged is a person's decision.
  if unsure > 0 then
    update public.me_agent_runs set status = 'waiting', log = log || public.me_note('interrupted'), updated_at = now() where id = _run and status = 'running';
  end if;
end $$;

-- Hands out the next piece of work: a task whose dependencies are finished, or the lead when no task is open.
create function public.me_team_next(_run uuid, _worker text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs; k public.me_agent_tasks; n integer; s uuid;
begin
  perform 1 from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.me_reclaim(_run);
  select * into r from public.me_agent_runs where id = _run;
  if r.status <> 'running' then return null; end if;
  if not public.fs_can_write(r.acts_for) then
    update public.me_agent_runs set status = 'failed', log = log || public.me_note('failed', '{"why":"access"}'), updated_at = now() where id = _run;
    return null;
  end if;
  -- A step that brought down five workers is not tried a sixth time.
  update public.me_agent_tasks set status = 'blocked', pending = null, result = '{"status":"blocked","reason":"STOPPED","summary":""}', updated_at = now()
    where run_id = _run and status = 'running' and lease is null and attempts >= 5;
  -- Work that needs a blocked task cannot start. Quality still checks what there is.
  loop
    update public.me_agent_tasks t set status = 'blocked', updated_at = now(), result = '{"status":"blocked","reason":"DEPENDENCY","summary":""}'
      where t.run_id = _run and t.status = 'planned' and t.agent <> 'quality'
        and exists (select 1 from public.me_agent_tasks d where d.run_id = _run and d.key = any(t.depends_on) and d.status = 'blocked');
    exit when not found;
  end loop;
  select count(*) into n from public.me_agent_tasks where run_id = _run and claimed_until > now();
  if n >= (select hands from public.me_limits) then raise exception 'BUSY' using errcode = 'P0001'; end if;
  select * into k from public.me_ready_tasks(_run) order by seq limit 1;
  if found then
    insert into public.me_agent_steps (run_id, task_id, attempt, worker, resumed) values (_run, k.id, k.attempts + 1, _worker, k.pending is not null) returning id into s;
    update public.me_agent_tasks set status = 'running', lease = s, claimed_until = now() + interval '2 minutes', attempts = attempts + 1 where id = k.id;
    return jsonb_build_object('unit', 'task', 'lease', s, 'run', to_jsonb(r) - 'messages' - 'pending', 'task', to_jsonb(k),
      'inputs', (select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'agent', d.agent, 'engine', d.engine, 'result', d.result) order by d.seq), '[]')
        from public.me_agent_tasks d where d.run_id = _run and d.key = any(k.depends_on)));
  end if;
  if exists (select 1 from public.me_agent_tasks where run_id = _run and status in ('planned','running')) or r.claimed_until > now() or r.run_after > now() then
    raise exception 'BUSY' using errcode = 'P0001'; end if;
  if r.attempts >= 5 then
    update public.me_agent_runs set status = 'failed', pending = null, log = log || public.me_note('failed', '{"why":"crash"}'), updated_at = now() where id = _run;
    return null;
  end if;
  insert into public.me_agent_steps (run_id, attempt, worker, resumed) values (_run, r.attempts + 1, _worker, r.pending is not null) returning id into s;
  update public.me_agent_runs set lease = s, claimed_until = now() + interval '2 minutes', attempts = attempts + 1 where id = _run;
  return jsonb_build_object('unit', 'lead', 'lease', s, 'run', to_jsonb(r),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(d) - 'messages' - 'pending' order by d.seq), '[]') from public.me_agent_tasks d where d.run_id = _run));
end $$;

-- The worker is alive, and optionally: this is how far it got. False means the lease is gone and the worker must stop.
create function public.me_step_beat(_lease uuid, _pending text default null) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.me_agent_tasks set claimed_until = now() + interval '2 minutes', pending = coalesce(_pending, pending) where lease = _lease;
  if found then return true; end if;
  update public.me_agent_runs set claimed_until = now() + interval '2 minutes', pending = coalesce(_pending, pending) where lease = _lease;
  return found;
end $$;

-- Locks the run first, as in me_team_next, so two steps never wait for each other. Fails when the lease is gone.
create function public.me_step_hold(_lease uuid) returns public.me_agent_steps language plpgsql security definer set search_path = public as $$
declare s public.me_agent_steps;
begin
  select * into s from public.me_agent_steps where id = _lease;
  if not found then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  perform 1 from public.me_agent_runs where id = s.run_id for update;
  if not exists (select 1 from public.me_agent_tasks where id = s.task_id and lease = _lease)
    and not exists (select 1 from public.me_agent_runs where id = s.run_id and lease = _lease) then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  return s;
end $$;

-- Adds a step of the lead, together with the tasks it gave out. Nothing already in the conversation can be changed.
create function public.me_lead_save(_lease uuid, _messages text[], _log jsonb, _status text, _engine text, _tasks jsonb default '[]', _reported uuid[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare h public.me_agent_steps; b integer; s integer;
begin
  h := public.me_step_hold(_lease);
  if h.task_id is not null then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  if jsonb_array_length(_tasks) > 0 then
    select coalesce(max(batch), 0) + 1, coalesce(max(seq), 0) into b, s from public.me_agent_tasks where run_id = h.run_id;
    if s + jsonb_array_length(_tasks) > 40 then raise exception 'TOO_MANY_TASKS' using errcode = 'P0001'; end if;
    insert into public.me_agent_tasks (run_id, seq, batch, key, agent, title, brief, depends_on)
      select h.run_id, s + x.n, b, x.t->>'key', x.t->>'agent', x.t->>'title', x.t->'brief', array(select jsonb_array_elements_text(x.t->'depends_on'))
      from jsonb_array_elements(_tasks) with ordinality x(t, n);
  end if;
  update public.me_agent_tasks set reported = true where run_id = h.run_id and id = any(_reported);
  update public.me_agent_runs set messages = messages || _messages, log = log || _log, status = _status, engine = coalesce(engine, _engine),
    turn = turn + 1, lease = null, claimed_until = null, pending = null, attempts = 0, run_after = now(), updated_at = now() where id = h.run_id;
  update public.me_agent_steps set outcome = 'saved', ended_at = now() where id = _lease;
end $$;

-- Adds a step of one specialist. A step that was paid for is kept even if the run stopped on another task's error.
create function public.me_task_save(_lease uuid, _messages text[], _log jsonb, _status text, _engine text, _result jsonb default null, _plan_version integer default null, _run_status text default null)
returns text language plpgsql security definer set search_path = public as $$
declare h public.me_agent_steps; st text;
begin
  if _run_status is not null and _run_status not in ('waiting','failed') then raise exception 'BAD_STATUS' using errcode = 'P0001'; end if;
  h := public.me_step_hold(_lease);
  if h.task_id is null then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  update public.me_agent_tasks set messages = messages || _messages, status = _status, engine = coalesce(engine, _engine), result = _result,
    plan_version = coalesce(_plan_version, plan_version), turn = turn + 1, lease = null, claimed_until = null, pending = null, attempts = 0,
    run_after = now(), updated_at = now() where id = h.task_id;
  update public.me_agent_runs set log = log || _log, updated_at = now(),
    status = case when status = 'running' then coalesce(_run_status, status) else status end where id = h.run_id returning status into st;
  update public.me_agent_steps set outcome = 'saved', ended_at = now() where id = _lease;
  return st;
end $$;

-- Gives a step back for a later try: 1, 4, 16 and 64 minutes, then the run stops. A wait for the budget is no failed try.
create function public.me_step_retry(_lease uuid, _log jsonb, _why text, _counts boolean default true) returns text language plpgsql security definer set search_path = public as $$
declare h public.me_agent_steps; st text; later timestamptz;
begin
  h := public.me_step_hold(_lease);
  later := case when _counts then now() + interval '1 minute' * 4 ^ (h.attempt - 1) else now() + interval '20 seconds' end;
  update public.me_agent_tasks set lease = null, claimed_until = null, run_after = later, attempts = attempts - case when _counts then 0 else 1 end where lease = _lease;
  update public.me_agent_runs set lease = null, claimed_until = null, run_after = later, attempts = attempts - case when _counts then 0 else 1 end where lease = _lease;
  update public.me_agent_runs set updated_at = now(),
    log = log || _log || case when not _counts then '[]' when h.attempt >= 5 then public.me_note('failed', jsonb_build_object('why', _why))
      else public.me_note('retry', jsonb_build_object('why', _why, 'after', to_char(later at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) end,
    status = case when status = 'running' and _counts and h.attempt >= 5 then 'failed' else status end
    where id = h.run_id returning status into st;
  update public.me_agent_steps set outcome = 'retry', ended_at = now() where id = _lease;
  return st;
end $$;

-- ---------- for people ----------
create or replace function public.me_agent_start(_fs uuid, _text text) returns uuid language plpgsql security definer set search_path = public as $$
declare st text; new_id uuid;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  select status into st from public.fs_projects where id = _fs for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if st in ('approved','converted') then raise exception 'PROJECT_LOCKED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.me_agent_runs where fs_project_id = _fs and status in ('running','waiting')) then
    raise exception 'RUN_ACTIVE' using errcode = 'P0001'; end if;
  insert into public.me_agent_runs (fs_project_id, messages, log, created_by, acts_for)
    values (_fs, array[public.me_agent_message(_text)], jsonb_build_array(public.me_agent_entry(_text)), auth.uid(), auth.uid()) returning id into new_id;
  perform public.me_kick();
  return new_id;
end $$;

-- The owner answers, or resumes (without a message). From then on the team works with the rights of whoever did that.
create or replace function public.me_agent_say(_run uuid, _text text default null) returns void language plpgsql security definer set search_path = public as $$
declare r public.me_agent_runs; st text;
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  perform 1 from public.me_agent_runs where id = _run for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  -- A call that was cut off is settled here, so continuing is the decision to ask again.
  perform public.me_reclaim(_run);
  select * into r from public.me_agent_runs where id = _run;
  if r.status = 'running' or r.claimed_until > now() then raise exception 'BUSY' using errcode = 'P0001'; end if;
  if r.status = 'done' and _text is null then raise exception 'NOTHING_TO_DO' using errcode = 'P0001'; end if;
  select status into st from public.fs_projects where id = r.fs_project_id;
  if st in ('approved','converted') then raise exception 'PROJECT_LOCKED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.me_agent_runs where fs_project_id = r.fs_project_id and id <> _run and status in ('running','waiting')) then
    raise exception 'RUN_ACTIVE' using errcode = 'P0001'; end if;
  update public.me_agent_tasks set attempts = 0, run_after = now() where run_id = _run and status in ('planned','running');
  update public.me_agent_runs set status = 'running', acts_for = auth.uid(), attempts = 0, run_after = now(), turn = turn + 1, updated_at = now(),
    messages = case when _text is null then messages else messages || public.me_agent_message(_text) end,
    -- An answer that was waiting for its tools belongs before the new message, so it is only finished without one.
    pending = case when _text is null then pending end,
    log = log || case when _text is null then public.me_note('resumed') else jsonb_build_array(public.me_agent_entry(_text)) end
    where id = _run;
  perform public.me_kick();
end $$;

create or replace function public.me_agent_stop(_run uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.me_agent_runs set status = 'stopped', lease = null, claimed_until = null, turn = turn + 1, updated_at = now(), log = log || public.me_note('stopped')
    where id = _run and status in ('running','waiting');
  if not found then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  -- Without its lease a step under way can save nothing, and its worker ends the call at the next beat.
  update public.me_agent_tasks set lease = null, claimed_until = null where run_id = _run and status = 'running';
  update public.me_agent_steps set outcome = 'stopped', ended_at = now() where run_id = _run and outcome = 'working';
end $$;

-- ---------- money ----------
-- Sets the highest possible cost of a call aside, or refuses. One at a time, so calls side by side cannot pass a limit
-- together. The limits are those of me_limits; the worker's own settings can only lower them.
create function public.me_agent_reserve(_lease uuid, _provider text, _model text, _class text, _max numeric, _limits jsonb default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare h public.me_agent_steps; r public.me_agent_runs; new_id uuid; s record; over record; held numeric;
begin
  if _max is null or _max < 0 or _max = 'NaN' then raise exception 'BAD_COST' using errcode = 'P0001'; end if;
  h := public.me_step_hold(_lease);
  select * into r from public.me_agent_runs where id = h.run_id;
  -- Another step reached a limit or failed: nothing new is started.
  if r.status <> 'running' then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('me_agent_budget'));
  -- A free or local call is allowed when the budget is used up.
  if _max > 0 then
    with c as (select c.cost_usd usd, c.provider, c.run_id, x.fs_project_id fs, c.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc' m,
        c.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc' d, c.state = 'reserved' and c.created_at > now() - interval '10 minutes' open
      from public.me_agent_calls c left join public.me_agent_runs x on x.id = c.run_id),
    u as (select l.k, l.top, coalesce(sum(c.usd) filter (where case l.k when 'month' then c.m when 'provider' then c.m and c.provider = _provider
          when 'day' then c.d when 'project' then c.fs = r.fs_project_id else c.run_id = r.id end), 0) used,
        coalesce(sum(c.usd) filter (where c.open), 0) held
      from public.me_limits g cross join lateral (values ('month', g.month_usd), ('provider', g.month_usd), ('day', g.day_usd), ('project', g.project_usd), ('run', g.run_usd)) l(k, top)
      left join c on true group by l.k, l.top)
    select u.k, u.used - u.held + _max <= least(u.top, coalesce((_limits->>u.k)::numeric, u.top)) soon into over
      from u where u.used + _max > least(u.top, coalesce((_limits->>u.k)::numeric, u.top)) order by 2 limit 1;
    if found then
      -- Calls under way hold more than they will cost, so wait for them before calling it a limit.
      if over.soon then raise exception 'BUSY' using errcode = 'P0001'; end if;
      raise exception 'LIMIT_%', over.k using errcode = 'P0001';
    end if;
  end if;
  insert into public.me_agent_calls (run_id, task_id, step_id, agent, provider, model, data_class, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_usd, state, created_by)
    values (h.run_id, h.task_id, h.id, coalesce((select agent from public.me_agent_tasks where id = h.task_id), 'lead'), _provider, _model, _class, 0, 0, 0, 0, _max, 'reserved', r.acts_for)
    returning id into new_id;
  return new_id;
end $$;

-- Records what a call really cost and keeps its answer in the same moment, so a paid answer is never asked for twice.
-- The cost is recorded even when the lease is gone; false then tells the worker to stop.
create function public.me_agent_settle(_call uuid, _model text, _input integer, _cache_write integer, _cache_read integer, _output integer, _cost numeric, _latency integer, _ok boolean default true, _pending text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  update public.me_agent_calls set model = _model, input_tokens = _input, cache_write_tokens = _cache_write, cache_read_tokens = _cache_read,
    output_tokens = _output, cost_usd = _cost, latency_ms = _latency, state = case when _ok then 'settled' else 'failed' end
    where id = _call and state in ('reserved','lost') returning step_id into s;
  if not found then raise exception 'NOT_RESERVED' using errcode = 'P0001'; end if;
  return public.me_step_beat(s, _pending);
end $$;

-- ---------- access ----------
do $$ declare t text; f record; begin
  foreach t in array array['me_limits','me_worker','me_tickets','me_agent_steps'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    if t <> 'me_tickets' then
      execute format('grant select on public.%I to authenticated, service_role', t);
      execute format('create policy %I on public.%I for select to authenticated using ((select public.fs_can_read((select auth.uid()))))', t || '_read', t);
    end if;
  end loop;
  -- Only the worker hands out work, saves steps and touches money. People start, answer, stop and read.
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('me_note','me_ready_tasks','me_waiting','me_kick',
    'me_take','me_worker_report','me_reclaim','me_team_next','me_step_beat','me_step_hold','me_lead_save','me_task_save','me_step_retry','me_agent_reserve','me_agent_settle') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
