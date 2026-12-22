-- probe(user, mode, statement): runs one statement as the `authenticated` role with that user's JWT subject, then rolls it back.
--   mode r: number of rows a SELECT can see        mode w: rows a DML statement changed        mode x: 'OK' if an expression/RPC call succeeds
-- Any error is returned as 'ERR: <message>'. Nothing is ever committed.
CREATE SCHEMA IF NOT EXISTS t;
CREATE OR REPLACE FUNCTION t.probe(uid uuid, mode text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; res text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', COALESCE(uid::text,''), true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF mode = 'r' THEN EXECUTE 'SELECT count(*) FROM (' || stmt || ') s' INTO n; res := n::text;
    ELSIF mode = 'w' THEN EXECUTE stmt; GET DIAGNOSTICS n = ROW_COUNT; res := n::text;
    ELSE EXECUTE 'SELECT ' || stmt; res := 'OK'; END IF;
    RAISE EXCEPTION 'ROLLBACK_PROBE';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'ROLLBACK_PROBE' THEN res := 'ERR: ' || left(SQLERRM, 80); END IF;
  END;
  RETURN res;
END $$;
