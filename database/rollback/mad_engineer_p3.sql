-- Reverses database/mad_engineer_p3.sql. This deletes the agent's conversations and its cost record: export them first.
drop function if exists public.me_agent_start(uuid,text), public.me_agent_claim(uuid), public.me_agent_save(uuid,integer,text[],jsonb,text,text),
  public.me_agent_say(uuid,text), public.me_agent_stop(uuid), public.me_agent_charge(uuid,text,integer,integer,integer,integer,numeric),
  public.me_agent_spent(uuid), public.me_agent_message(text), public.me_agent_entry(text);
drop table if exists public.me_agent_calls, public.me_agent_runs;
