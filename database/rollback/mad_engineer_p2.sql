-- Reverses database/mad_engineer_p2.sql. This deletes saved plans and inspection records: export them first.
drop function if exists public.me_save_plan(uuid,jsonb,integer,text), public.me_set_criterion(uuid,text,text), public.me_inspect(uuid,text,text);
drop table if exists public.me_plans, public.me_checks;
