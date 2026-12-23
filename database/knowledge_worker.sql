-- Connects the knowledge queue to its worker. Run after database/knowledge.sql and after deploying supabase/functions/knowledge.
-- Replace PROJECT_REF first. To stop the worker: select cron.unschedule('knowledge');
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
insert into public.kn_worker (url) values ('https://PROJECT_REF.supabase.co/functions/v1/knowledge')
  on conflict (only_row) do update set url = excluded.url;
select cron.schedule('knowledge', '* * * * *', 'select public.kn_kick()');
