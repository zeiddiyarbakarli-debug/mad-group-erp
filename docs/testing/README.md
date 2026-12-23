# Testing

| Check              | Command                               | Covers                                                                                                                          |
| ------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Everything routine | `bash scripts/dev/verify.sh`          | Types, unit tests, skill tools, lint on changed files                                                                           |
| Unit tests         | `bun run test`                        | Business rules, quotation math, headers, routing, studio quantities and totals                                                  |
| Access rules       | `bash scripts/dev/db-test.sh`         | Rebuilds the database in a throwaway Postgres and runs role-based probes                                                        |
| Skill tools        | `python3 .claude/tests/test_tools.py` | Quantity, BOQ, comparison, handoff, shell guard, definitions. CAD and PDF tests need `scripts/dev/requirements-engineering.txt` |
| Build              | `bun run build`                       | Production Worker bundle                                                                                                        |

`db-test.sh` needs Postgres server binaries on the machine and never connects to a hosted database. It also runs the development-database setup and checks that it gives the same schema.

AI engines are measured separately: [benchmark](benchmark.md) for one question at a time, [team evaluation](team-evaluation.md) for the whole team.

## Baseline on 2026-12-22

- Types and build pass. 34 unit tests pass (27 before this setup, 7 new for the Studio).
- Access suite: 464 pass, 15 warnings, 25 informational. The warnings are calls with random ids answered "not found" instead of "not allowed"; the calls are still refused.
- A stray comma had silently disabled 120 of these probes (management functions called by non-managers). It is fixed, and `db-test.sh` now fails on any SQL error so it cannot happen unnoticed again.
- `30_engineer.sql` adds 524 probes for the `fs_*` and `me_*` tables. All pass. The script also tests the reverse scripts of all `mad_engineer` files.
- `bun run lint` fails on the whole repository: 3,220 problems, of which 3,181 are formatting and most of those are in generated files. That is why `verify.sh` lints only changed files.

- `40_knowledge.sql` adds 145 probes for reading files in the background: queue, repeats, permissions, search and deletion. All pass. The same path was tried once with real uploads on the development project ([knowledge](../engineering/knowledge.md)).

- The team's worker was tried with the page closed and with the worker killed: [agent-worker.md](../engineering/agent-worker.md).

## Not covered

- No automated browser tests. The MAD ENGINEER screens were run once in a browser on 2026-12-22 as supervisor, accountant and client, against a local database behind a stand-in for the Supabase API. Other screens have not been checked as each role.
- `vite preview` returns an error with this build. Use `bun run dev` to look at screens.
