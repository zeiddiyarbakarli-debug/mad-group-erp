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
for f in platform_setup site_content site_items site_seed site_inquiries finishing_studio finishing_studio_seed finishing_studio_p2 finishing_studio_snapshot_arrays finishing_studio_p3 finishing_studio_p4; do
  psql -q -d madtest -v ON_ERROR_STOP=1 -1 -f "$root/database/$f.sql" >/dev/null 2>"$work/err" || { echo "FAIL database/$f.sql"; cat "$work/err"; bad=1; }
done
q() { psql -d madtest -Atc "$1"; }
sed -n "/===== WARNINGS/,/ rows)/p" "$log"
norls="$(q "select string_agg(tablename, ', ') from pg_tables where schemaname='public' and not rowsecurity")"
[ -z "$norls" ] || { echo "FAIL tables without RLS: $norls"; bad=1; }
echo "schema: $(q "select count(*) from pg_tables where schemaname='public'") tables, $(q "select count(*) from pg_policies where schemaname='public'") policies"
[ "${1:-}" = --fingerprint ] && psql -d madtest -At -f "$root/scripts/dev/schema-fingerprint.sql"
[ $bad = 0 ] && echo "DB TEST PASS" || echo "DB TEST FAIL"
exit $bad
