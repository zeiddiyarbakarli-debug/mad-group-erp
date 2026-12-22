#!/usr/bin/env bash
# Builds the schema and invented sample data in an EMPTY development database. Refuses the live project and any database with tables.
# Usage: DEV_DATABASE_URL='postgres://…' bash scripts/dev/setup-dev-db.sh   (the address holds a password: never commit or print it)
set -euo pipefail
cd "$(dirname "$0")/../.."
url="${DEV_DATABASE_URL:?Set DEV_DATABASE_URL to the development database address}"
live="$(grep -oE 'PRODUCTION_REF = "[a-z]+"' scripts/dev/database-guard.ts | cut -d'"' -f2)"
[ -n "$live" ] || { echo "Stopped: cannot read the live project ref"; exit 1; }
case "$url" in *"$live"*) echo "Stopped: this address is the LIVE database."; exit 1 ;; esac

# Allow only this machine or the project named in .env.development, so a wrong address cannot slip through.
dev="$(sed -nE 's/^SUPABASE_PROJECT_ID="?([a-z0-9]*)"?$/\1/p' .env.development)"
if ! [[ "$url" =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost)[:/] ]] && ! { [ -n "$dev" ] && [[ "$url" == *"$dev"* ]]; }; then
  echo "Stopped: the address does not match SUPABASE_PROJECT_ID in .env.development."; exit 1
fi

run() { psql "$url" -q -v ON_ERROR_STOP=1 "$@"; }
tables="$(run -Atc "select count(*) from pg_tables where schemaname = 'public'")"
[ "$tables" = 0 ] || { echo "Stopped: the database already has $tables tables. Use an empty project."; exit 1; }
for f in $(bash scripts/dev/schema-files.sh) database/dev/sample_data.sql; do
  echo "$f"; run -1 -f "$f" >/dev/null
done
echo "Done. Next: create the test users, then run database/dev/test_roles.sql (docs/engineering/development-database.md)."
