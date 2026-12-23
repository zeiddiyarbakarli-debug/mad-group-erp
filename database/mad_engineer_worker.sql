-- Connects the team to its worker. Run after database/mad_engineer_p5.sql and after deploying supabase/functions/team.
-- Replace PROJECT_REF first. To stop: select cron.unschedule('team'); update public.me_worker set url = null;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
update public.me_worker set url = 'https://PROJECT_REF.supabase.co/functions/v1/team';
select cron.schedule('team', '* * * * *', 'select public.me_kick()');
