#!/usr/bin/env bash
# Starts a throwaway local Postgres, rebuilds the whole schema from the repo, runs the RLS suite, then deletes the cluster.
# Never touches a hosted database. Usage: bash scripts/dev/db-test.sh [--fingerprint]   (--fingerprint also prints schema hashes to compare with production)
set -uo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
bin="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
[ -n "$bin" ] || bin="$(dirname "$(command -v initdb 2>/dev/null || echo /missing/initdb)")"
[ -x "$bin/initdb" ] || { echo "SKIP: no Postgres server binaries found"; exit 3; }

# Postgres refuses to run as root, so drop to the postgres user when needed.
if [ "$(id -u)" = 0 ]; then
  work="$(mktemp -d /var/lib/postgresql/madtest.XXXXXX)"; chown postgres "$work"
  as() { (cd / && su postgres -c "$1"); }
else
  work="$(mktemp -d)"; as() { bash -c "$1"; }
fi
export PGHOST=127.0.0.1 PGPORT="${DB_TEST_PORT:-54329}" PGUSER=postgres
trap 'as "$bin/pg_ctl -D $work/d -m immediate stop" >/dev/null 2>&1; rm -rf "$work"' EXIT
as "$bin/initdb -D $work/d -A trust -U postgres" >/dev/null || exit 1
as "$bin/pg_ctl -D $work/d -o '-p $PGPORT -k $work -c listen_addresses=127.0.0.1' -l $work/log -w start" >/dev/null || { cat "$work/log"; exit 1; }

log="$work/rls.txt"; bad=0
bash "$root/database/tests/run.sh" >"$log" 2>&1 || bad=1
# run.sh keeps going after an SQL error, which silently drops probes: treat any ERROR as a failure.
if grep -E "ERROR:|\| *FAIL" "$log"; then bad=1; fi
grep -A5 "SUMMARY" "$log" || { bad=1; tail -20 "$log"; }
grep -q "ROUND2 PASS" "$log" || { echo "round 2 did not pass"; bad=1; }

# Later feature SQL, in the order it was applied to production.
# The stub imitates old Supabase projects, which granted new tables to anon; production does not.
psql -q -d madtest -c 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated'
for f in $(bash "$root/scripts/dev/schema-files.sh" features); do
  psql -q -d madtest -v ON_ERROR_STOP=1 -1 -f "$root/$f" >/dev/null 2>"$work/err" || { echo "FAIL $f"; cat "$work/err"; bad=1; }
done
psql -d madtest -v ON_ERROR_STOP=1 -At -f "$root/database/tests/30_engineer.sql" >"$work/eng" 2>&1
if grep -E "ERROR:|\|FAIL" "$work/eng" || ! grep -q "VERSIONS OK" "$work/eng"; then echo "FAIL engineer and studio probes"; bad=1; else grep "ENGINEER PROBES" "$work/eng"; fi
psql -d madtest -v ON_ERROR_STOP=1 -At -f "$root/database/tests/40_knowledge.sql" >"$work/kn" 2>&1
if grep -E "ERROR:|FAIL" "$work/kn" || ! grep "KNOWLEDGE PROBES" "$work/kn"; then echo "FAIL knowledge probes"; tail -5 "$work/kn"; bad=1; fi
# The reverse scripts must remove everything the feature added.
left="$(psql -d madtest -v ON_ERROR_STOP=1 -At 2>&1 <<SQL
begin;
set client_min_messages = error;
\i $root/database/rollback/knowledge.sql
\i $root/database/rollback/mad_engineer_p6.sql
\i $root/database/rollback/mad_engineer_p5.sql
\i $root/database/rollback/mad_engineer_p4.sql
\i $root/database/rollback/mad_engineer_p3.sql
\i $root/database/rollback/mad_engineer_p2.sql
\i $root/database/rollback/mad_engineer.sql
select 'LEFT ' || (select count(*) from pg_class where relname ~ '^(me|kn)_') + (select count(*) from pg_proc where proname ~ '^(me|kn)_');
rollback;
SQL
)"
[[ "$left" == *"LEFT 0"* ]] || { echo "FAIL rollback of mad_engineer: $left"; bad=1; }
q() { psql -d madtest -Atc "$1"; }
sed -n "/===== WARNINGS/,/ rows)/p" "$log"
norls="$(q "select string_agg(tablename, ', ') from pg_tables where schemaname='public' and not rowsecurity")"
[ -z "$norls" ] || { echo "FAIL tables without RLS: $norls"; bad=1; }
echo "schema: $(q "select count(*) from pg_tables where schemaname='public'") tables, $(q "select count(*) from pg_policies where schemaname='public'") policies"
[ "${1:-}" = --fingerprint ] && psql -d madtest -At -f "$root/scripts/dev/schema-fingerprint.sql"

# The development-database setup must give exactly the same schema.
dev=postgres://postgres@127.0.0.1:$PGPORT/maddev
psql -q -d postgres -c "CREATE DATABASE maddev" -c "CREATE DATABASE maddev2"
for d in maddev maddev2; do
  sed '/^DO \$\$ BEGIN/,/^END \$\$;/d' "$root/database/tests/stub.sql" | psql -q -v ON_ERROR_STOP=1 -d $d >/dev/null 2>&1
  # Like a new Supabase project: tables open to visitors by default. The setup must undo that.
  psql -q -d $d -c 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated'
done
# The one-file version for the SQL editor (one transaction).
bash "$root/scripts/dev/setup-dev-db.sh" --print >"$work/one.sql"
send() { psql -q -d "$2" -v ON_ERROR_STOP=1 -f "$1" >"$work/out" 2>"$work/err"; }
if send "$work/one.sql" maddev2 && grep -q "SETUP COMPLETE" "$work/out" && diff <(psql -d madtest -At -f "$root/scripts/dev/schema-fingerprint.sql") <(psql -d maddev2 -At -f "$root/scripts/dev/schema-fingerprint.sql"); then echo "development setup, one file: same schema"
else echo "FAIL development setup, one file"; head -5 "$work/err"; bad=1; fi
send "$work/one.sql" maddev2 && { echo "FAIL one-file setup ran on a database with tables"; bad=1; }
grep -q STOPPED "$work/err" || { echo "FAIL one-file setup gave no clear refusal"; bad=1; }
if DEV_DATABASE_URL=$dev bash "$root/scripts/dev/setup-dev-db.sh" >"$work/dev.txt" 2>&1; then
  if diff <(psql -d madtest -At -f "$root/scripts/dev/schema-fingerprint.sql") <(psql -d maddev -At -f "$root/scripts/dev/schema-fingerprint.sql"); then echo "development setup: same schema"
  else echo "FAIL development setup: schema differs"; bad=1; fi
else echo "FAIL development setup"; tail -20 "$work/dev.txt"; bad=1; fi
psql -q -d maddev -c "INSERT INTO auth.users (email) SELECT r || '@dev.example' FROM unnest(array['admin','accountant','supervisor','engineer','contractor','craftsman','client']) r"
for i in 1 2; do psql -q -d maddev -v ON_ERROR_STOP=1 -1 -f "$root/database/dev/test_roles.sql" || bad=1; done
[ "$(psql -d maddev -Atc 'select count(distinct role) from public.user_roles')" = 7 ] || { echo "FAIL test roles"; bad=1; }
DEV_DATABASE_URL=$dev bash "$root/scripts/dev/setup-dev-db.sh" >/dev/null 2>&1 && { echo "FAIL development setup ran twice"; bad=1; }
refusal="$(DEV_DATABASE_URL=postgres://postgres.kgnqsonykmrisibnoifi:x@127.0.0.1:1/postgres bash "$root/scripts/dev/setup-dev-db.sh" 2>&1)"
[[ "$refusal" == *LIVE* ]] || { echo "FAIL setup does not refuse the live database"; bad=1; }
[ $bad = 0 ] && echo "DB TEST PASS" || echo "DB TEST FAIL"
exit $bad
