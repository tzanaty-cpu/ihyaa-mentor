-- Row level security on every table in "public", with no policies.
--
-- The app connects as the role that owns these tables, which is not subject to
-- RLS, so nothing changes for the app. Supabase's Data API reaches the database
-- as the "anon" and "authenticated" roles; with RLS on and no policies, and
-- their grants revoked, they can neither read nor write anything.
--
-- Safe to run again, and on plain Postgres or PGlite (where those roles don't
-- exist). A table added by a later migration must enable RLS itself; the
-- integration test "every table has row level security" fails until it does.
DO $$
DECLARE
  t record;
  api_roles text[] := ARRAY(SELECT rolname::text FROM pg_roles WHERE rolname IN ('anon', 'authenticated'));
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    IF array_length(api_roles, 1) > 0 THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM %s', t.tablename, array_to_string(api_roles, ', '));
    END IF;
  END LOOP;
  IF array_length(api_roles, 1) > 0 THEN
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %s', array_to_string(api_roles, ', '));
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %s', array_to_string(api_roles, ', '));
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %s', array_to_string(api_roles, ', '));
  END IF;
END $$;
