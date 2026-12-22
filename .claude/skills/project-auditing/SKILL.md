---
name: project-auditing
description: Use when asked for the state of the project, before planning a new phase, when documentation may be outdated, or when picking up the repository after a long break or a sync from Lovable.
---

# Project auditing

Measure first, then compare with the documents.

## Steps

1. `bash .claude/skills/project-auditing/scripts/audit.sh` prints counts, unused components, uncalled backend functions and files that look like they contain secrets.
2. `bash scripts/dev/verify.sh --build --db` for the health of types, tests, build and access rules.
3. `git log --oneline -20 origin/main` for work done elsewhere. Lovable also commits to `main`.
4. If the Supabase connector is available, compare live and repository schema with read-only calls: table count, policy count, migrations list, security advisors. Never write during an audit.
5. Test each integration with a harmless read before calling it working.
6. Update `docs/roadmap/STATUS.md`: correct wrong lines, move finished work, set the date.

## Reading the result

- A screen that compiles is not a verified screen. Say which were opened and as which role.
- A function or table in the database is not a feature until a screen uses it.
- Report a mismatch between documents and code in both directions.
- Weaknesses that are not fixed yet go to the owner directly, not into this public repository.
