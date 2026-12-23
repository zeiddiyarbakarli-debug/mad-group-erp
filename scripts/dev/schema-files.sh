#!/usr/bin/env bash
# The SQL files that build the schema, in the order production received them. Add new files here.
# Usage: bash scripts/dev/schema-files.sh [base|features]   (no argument: all)
cd "$(dirname "$0")/../.." || exit 1
[ "${1:-}" = features ] || { ls drizzle/migrations/0*.sql; echo database/security_followup.sql; }
[ "${1:-}" = base ] || for f in platform_setup site_content site_items site_seed site_inquiries \
  finishing_studio finishing_studio_seed finishing_studio_p2 finishing_studio_snapshot_arrays finishing_studio_p3 finishing_studio_p4 mad_engineer mad_engineer_p2 mad_engineer_p3 mad_engineer_p4 mad_engineer_p5 mad_engineer_p6 knowledge; do
  echo "database/$f.sql"
done
