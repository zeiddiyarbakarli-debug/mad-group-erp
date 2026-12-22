#!/usr/bin/env bash
# Rebuilds a scratch database from scratch (Supabase stubs -> every migration -> seed) and runs the RLS suite.
# Usage: PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres database/tests/run.sh   (scratch Postgres only, never production)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$here/../.."
psql -q -c "DROP DATABASE IF EXISTS madtest" -c "CREATE DATABASE madtest"
psql -q -d madtest -v ON_ERROR_STOP=1 -f "$here/stub.sql" 2>&1 | grep -v -E "WARNING|HINT" || true
for f in "$root"/drizzle/migrations/0*.sql; do psql -q -d madtest -v ON_ERROR_STOP=1 -1 -f "$f" >/dev/null; done
[ -f "$root/database/security_followup.sql" ] && psql -q -d madtest -v ON_ERROR_STOP=1 -f "$root/database/security_followup.sql" >/dev/null
psql -q -d madtest -v ON_ERROR_STOP=1 -f "$here/00_seed.sql"
psql -q -d madtest -v ON_ERROR_STOP=1 -f "$here/01_probe_fn.sql"
psql -d madtest -v ON_ERROR_STOP=0 -f "$here/10_rls_tests.sql"
psql -d madtest -v ON_ERROR_STOP=1 -f "$here/20_round2.sql"
