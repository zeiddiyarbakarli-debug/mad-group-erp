-- MAD ENGINEER part 6: one blocked discipline no longer stops the others. Replaces me_team_next of mad_engineer_p5.sql and nothing else.
-- Reverse: database/rollback/mad_engineer_p6.sql.
create or replace function public.me_team_next(_run uuid, _worker text) returns jsonb language plpgsql security definer set search_path = public as $$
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
  -- Without the plan, or a cost without its quantities, work cannot start. Any other blocked task, such as products when
  -- the library is empty, is handed on as a blocked result: the others do their part and name what is missing.
  loop
    update public.me_agent_tasks t set status = 'blocked', updated_at = now(), result = '{"status":"blocked","reason":"DEPENDENCY","summary":""}'
      where t.run_id = _run and t.status = 'planned' and t.agent <> 'quality'
        and exists (select 1 from public.me_agent_tasks d where d.run_id = _run and d.key = any(t.depends_on) and d.status = 'blocked'
          and (d.agent = 'architect' or (d.agent = 'quantities' and t.agent = 'cost')));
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
