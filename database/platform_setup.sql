-- Supabase project setup: private buckets, no direct calls to trigger functions, and table access for the API roles.
-- Runs after security_followup.sql and before the site and studio files.
-- Production migrations: `buckets_and_trigger_fn_revoke`, `explicit_table_grants_for_api_roles`.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('project-files','project-files', false, 26214400, ARRAY['application/pdf','image/png','image/jpeg','image/jpg','image/svg+xml']),
  ('site-photos','site-photos', false, 26214400, ARRAY['application/pdf','image/png','image/jpeg','image/jpg','image/svg+xml'])
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types, public = false;

-- Trigger functions are never meant to be called as RPC; triggers do not need EXECUTE at fire time.
DO $r$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
  END LOOP;
END $r$;

-- New Supabase projects no longer auto-grant table access to the API roles. RLS decides rows; these grants let it run.
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
-- anon (signed-out visitors) gets no table access at all.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
