#!/usr/bin/env bash
# Prints measured facts about the repository, to compare with docs/roadmap/STATUS.md. Read-only.
set -uo pipefail
cd "$(dirname "$0")/../../../.."
n() { wc -l | tr -d ' '; }
echo "commit               $(git rev-parse --short HEAD) on $(git branch --show-current)"
echo "screens              $(find src/routes -name '*.tsx' ! -name '__root.tsx' ! -name '_authenticated.tsx' | n)"
echo "server functions     $(grep -rhE '= createServerFn\(' src | n)"
echo "unit test files      $(find src -name '*.test.*' | n)"
echo "CI workflows         $(find .github/workflows -type f 2>/dev/null | n)"
echo "agents / skills      $(ls .claude/agents/*.md | n) / $(ls .claude/skills/*/SKILL.md | n)"
echo "SQL tables in repo   $(cat drizzle/migrations/*.sql database/finishing_studio*.sql database/site_*.sql | grep -oiE 'create table( if not exists)? public\.[a-z_]+' | awk '{print $NF}' | sort -u | n)"
echo "fs_ in types.ts      $(grep -c 'fs_' src/integrations/supabase/types.ts)"
echo "fs_ in RLS tests     $(cat database/tests/*.sql | grep -c 'fs_')"
echo "email templates      $(grep -cE "^ +'?[a-z-]+'?: [a-zA-Z]+Template" src/lib/email-templates/registry.ts)"
echo "AI provider calls    $(grep -rlE 'api\.openai|api\.anthropic|generativelanguage|ai-gateway' src | n) files"
echo "== components never imported"
for f in $(find src/components -maxdepth 1 -name '*.tsx'); do b=$(basename "$f" .tsx); grep -rqE "/$b\"" src || echo "$f"; done
echo "== backend functions the app never calls (excluding helpers)"
for f in apply_config create_config_snapshot remove_sample_data; do grep -rq "$f" src --include='*.tsx' || echo "$f"; done
echo "== possible secrets in tracked files (file names only; .env must hold publishable values only)"
git grep -lE 'sb_secret_[A-Za-z0-9]|eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}' -- . ':!bun.lock' ':!.claude/skills/project-auditing' || echo none
