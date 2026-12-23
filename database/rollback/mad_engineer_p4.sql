-- Reverses database/mad_engineer_p4.sql. This deletes the specialists' tasks and conversations: export them first.
drop function if exists public.me_team_next(uuid), public.me_lead_save(uuid,integer,text[],jsonb,text,text,jsonb,uuid[]),
  public.me_task_save(uuid,integer,text[],jsonb,text,text,jsonb,integer,text), public.me_agent_reserve(uuid,uuid,text,text,text,text,numeric,jsonb),
  public.me_agent_settle(uuid,text,integer,integer,integer,integer,numeric,integer,boolean);
alter table public.me_agent_calls drop column task_id, drop column agent, drop column provider, drop column data_class, drop column latency_ms, drop column state;
alter table public.me_agent_runs drop column engine;
drop table public.me_agent_tasks;
-- The functions of part 3, as they were.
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
create function public.me_agent_charge(_run uuid, _model text, _input integer, _cache_write integer, _cache_read integer, _output integer, _cost numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  insert into public.me_agent_calls (run_id, model, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_usd, created_by)
    values (_run, _model, _input, _cache_write, _cache_read, _output, _cost, auth.uid());
end $$;
create or replace function public.me_agent_stop(_run uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fs_can_write(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.me_agent_runs set status = 'stopped', claimed_until = null, turn = turn + 1, updated_at = now()
    where id = _run and status in ('running','waiting');
  if not found then raise exception 'NOT_RUNNING' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.me_agent_claim(uuid), public.me_agent_save(uuid,integer,text[],jsonb,text,text), public.me_agent_charge(uuid,text,integer,integer,integer,integer,numeric) from public, anon;
grant execute on function public.me_agent_claim(uuid), public.me_agent_save(uuid,integer,text[],jsonb,text,text), public.me_agent_charge(uuid,text,integer,integer,integer,integer,numeric) to authenticated, service_role;
