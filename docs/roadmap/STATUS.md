# Project status

Updated 2026-12-22. Measure again with `bash .claude/skills/project-auditing/scripts/audit.sh`.

## Current architecture

TanStack Start on one Cloudflare Worker, Supabase behind it with access rules in the database, a static marketing site served by the same Worker. Details: [overview](../architecture/overview.md), [database](../architecture/database.md).

## Existing capabilities

"Screen" means the code exists and compiles. Signed-in screens were not opened during this audit.

| Area                                                    | Screen | Notes                                                                                                                                                                                                               |
| ------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in, 7 roles, user management                       | yes    | Sign-in page opened in a browser: works                                                                                                                                                                             |
| Dashboard, development, finishing, field, client portal | yes    | Stages, tasks, snags, blueprints, photos                                                                                                                                                                            |
| Ledger, payments, change orders, payouts                | yes    | USD and SYP separate, entries reversed instead of edited                                                                                                                                                            |
| Quotations and PDF                                      | yes    | `roadmap.md` still lists it as open; the code exists                                                                                                                                                                |
| CRM, suppliers, materials, labor, petty cash, legal     | yes    | CRM is a list only                                                                                                                                                                                                  |
| Admin                                                   | yes    | Projects, units, stages, payments, photos, blueprints, snags, users, links, audit, settings, website                                                                                                                |
| Finishing Studio                                        | yes    | Property file to client proposal, BOQ, tiers, share link, 3D volumes, PDF, product library                                                                                                                          |
| MAD ENGINEER (branch only)                              | yes    | Agent team (off, runs in the background), review, 2D plan, layers, furniture, 3D, quality plan, master file, DXF, knowledge base, background reading and search of files: [details](../engineering/mad-engineer.md) |
| Marketing site                                          | yes    | Editable content, contact form                                                                                                                                                                                      |
| Development environment                                 | yes    | 9 agents, 11 skills, checks, guard hook                                                                                                                                                                             |

## Missing capabilities

- Attachments panel: `src/components/attachments.tsx` exists, but no screen uses it.
- Admin screens for configuration snapshots, configuration import and sample-data removal (database functions ready).
- CRM board, timeline and lead-to-client conversion.
- CAD/BIM viewing or editing in the app. It stores the files; the MAD ENGINEER branch draws room plans and reads and writes DXF, but opens no IFC or DWG.
- Photoreal rendering, supplier APIs with keys, designer and pricer roles.
- A real trial of the agent: it is built on the MAD ENGINEER branch. With a small local model and an invented flat it failed the [evaluation](../testing/team-evaluation.md); quantities, cost, recovery and backup held. With a free model and a measured DXF file, rooms, openings, points, quantities and cost were right; pictures are not verified and free use is not private, so no client drawings. It needs an engine with private handling that passes, then the [pilot](../engineering/pilot.md). Any outgoing email.
- CI and browser tests.

## Technical risks

| Risk                                                   | Level  | Action                                                        |
| ------------------------------------------------------ | ------ | ------------------------------------------------------------- |
| A Lovable sync could restore the old backend in `.env` | medium | Check `.env` after each sync                                  |
| A push to `main` goes live with no protection or CI    | high   | Branch rule and CI                                            |
| Public repository for an internal ERP                  | medium | Owner to confirm it should stay public                        |
| Studio code is not covered by generated types          | medium | Regenerate `types.ts` from the Supabase project               |
| Full content security policy is report-only            | low    | Review reports, then enforce                                  |
| Two BOQ systems (Studio and quotations)                | low    | Decide whether to merge them before extending either          |
| Formatting backlog of about 3,200 lint problems        | low    | One formatting-only pull request, leaving out generated files |

## Dependencies

- Lovable build preset (`@lovable.dev/vite-tanstack-config`) controls the build; pinned versions of Vite, TanStack and Nitro (beta) move together with it.
- Supabase and Cloudflare accounts belong to the owner.
- bun skips package versions younger than 24 hours (`bunfig.toml`).

## Active tasks

- The setup is in a pull request, waiting for the owner's approval.
- MAD ENGINEER, first six slices, including the agent team with its background worker, AI gateway and searchable files, on `feature/mad-engineer`.

## Completed

- 2026-12-22: development and previews can no longer use the live database ([0004](../decisions/0004-development-database.md)). The project `mad-group-erp-dev` has sample data and one test user per role.
- 2026-12-22: the Supabase project became the official database; repository and production schema match.
- 2026-12-22: repository audit, documentation, agents, skills, checks, guard hook, repaired access suite.
- Earlier work: see `CHANGELOG.md` and git history.

## Next priorities

See [ROADMAP.md](ROADMAP.md). First: branch protection, CI.

## Integration status

See [integrations](../integrations/README.md). Working: GitHub, Supabase, browser, web research, DXF and IFC reading. Missing: Cloudflare access.
