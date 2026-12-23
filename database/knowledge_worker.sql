-- Connects the knowledge queue to its worker. Run after database/knowledge.sql and after deploying supabase/functions/knowledge.
-- Replace PROJECT_REF first. To stop: select cron.unschedule('knowledge'), cron.unschedule('knowledge-log');
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
insert into public.kn_worker (url) values ('https://PROJECT_REF.supabase.co/functions/v1/knowledge')
  on conflict (only_row) do update set url = excluded.url;
select cron.schedule('knowledge', '* * * * *', 'select public.kn_kick()');
-- The scheduler writes a line every minute and never deletes them.
select cron.schedule('knowledge-log', '17 3 * * *', $$delete from cron.job_run_details where start_time < now() - interval '7 days'$$);
