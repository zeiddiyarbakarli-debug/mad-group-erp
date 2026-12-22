#!/usr/bin/env bash
# The project's pre-commit check: types, unit tests, skill-tool tests, and lint on the files this branch changed.
# Usage: bash scripts/dev/verify.sh [--build] [--db]
set -uo pipefail
cd "$(dirname "$0")/../.."
[ -d node_modules ] || bun install --frozen-lockfile || exit 1
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
names=(); pids=()
start() { local n="$1"; shift; names+=("$n"); ("$@") >"$tmp/$n" 2>&1 & pids+=($!); }

start typecheck bun run typecheck
start test bun run test
start skill-tools python3 .claude/tests/test_tools.py
for a in "$@"; do case "$a" in
  --build) start build bun run build ;;
  --db) start db bash scripts/dev/db-test.sh ;;
  *) echo "unknown option $a"; exit 2 ;;
esac; done

# The repo has a large formatting backlog, so only changed files are linted. Generated files are left out.
base="$(git merge-base HEAD origin/main 2>/dev/null || echo HEAD)"
mapfile -t files < <({ git diff --name-only --diff-filter=ACMR "$base"; git ls-files --others --exclude-standard; } | sort -u \
  | grep -E '\.(ts|tsx)$' | grep -vE '^src/integrations/|routeTree\.gen\.ts$')
if [ ${#files[@]} -gt 0 ]; then start lint npx eslint "${files[@]}"; else echo "lint         no changed TypeScript files"; fi

bad=0
for i in "${!pids[@]}"; do
  if wait "${pids[$i]}"; then printf '%-12s PASS\n' "${names[$i]}"
  else bad=1; printf '%-12s FAIL\n' "${names[$i]}"; tail -40 "$tmp/${names[$i]}"; fi
done
exit $bad
