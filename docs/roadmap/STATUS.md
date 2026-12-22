# Project status

Updated 2026-12-22. Measure again with `bash .claude/skills/project-auditing/scripts/audit.sh`.

## Current architecture

TanStack Start on one Cloudflare Worker, Supabase behind it with access rules in the database, a static marketing site served by the same Worker. Details: [overview](../architecture/overview.md), [database](../architecture/database.md).

## Existing capabilities

"Screen" means the code exists and compiles. Signed-in screens were not opened during this audit.

| Area                                                    | Screen | Notes                                                                                                |
| ------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| Sign-in, 7 roles, user management                       | yes    | Sign-in page opened in a browser: works                                                              |
| Dashboard, development, finishing, field, client portal | yes    | Stages, tasks, snags, blueprints, photos                                                             |
| Ledger, payments, change orders, payouts                | yes    | USD and SYP separate, entries reversed instead of edited                                             |
| Quotations and PDF                                      | yes    | `roadmap.md` still lists it as open; the code exists                                                 |
| CRM, suppliers, materials, labor, petty cash, legal     | yes    | CRM is a list only                                                                                   |
| Admin                                                   | yes    | Projects, units, stages, payments, photos, blueprints, snags, users, links, audit, settings, website |
| Finishing Studio                                        | yes    | Property file to client proposal, BOQ, tiers, share link, 3D volumes, PDF, product library           |
| Marketing site                                          | yes    | Editable content, contact form                                                                       |
| Development environment                                 | yes    | 9 agents, 11 skills, checks, guard hook                                                              |

## Missing capabilities

- Attachments panel: `src/components/attachments.tsx` exists, but no screen uses it.
- Admin screens for configuration snapshots, configuration import and sample-data removal (database functions ready).
- CRM board, timeline and lead-to-client conversion.
- CAD/BIM viewing or parsing in the app; it only stores the files.
- Photoreal rendering, supplier APIs with keys, designer and pricer roles.
- Any AI feature in the app. Any outgoing email.
- CI, browser tests, access probes for the Studio.

## Technical risks

| Risk                                                                                              | Level  | Action                                                        |
| ------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------- |
| Development database prepared but not created: `bun run dev` and branch builds stop               | high   | Create the project, fill in `.env.development` before merging |
| A Lovable sync could restore the old backend in `.env`                                            | medium | Check `.env` after each sync                                  |
| A push to `main` goes live with no protection or CI                                               | high   | Branch rule and CI                                            |
| Cloudflare build fails on branches, cause unknown (a clean local build and a dry-run deploy pass) | medium | Read the log in Cloudflare before the next merge              |
| Studio access rules have no probes                                                                | medium | Extend the access suite                                       |
| Public repository for an internal ERP                                                             | medium | Owner to confirm it should stay public                        |
| Studio code is not covered by generated types                                                     | medium | Regenerate `types.ts` from the Supabase project               |
| Full content security policy is report-only                                                       | low    | Review reports, then enforce                                  |
| Two BOQ systems (Studio and quotations)                                                           | low    | Decide whether to merge them before extending either          |
| Formatting backlog of about 3,200 lint problems                                                   | low    | One formatting-only pull request, leaving out generated files |

## Dependencies

- Lovable build preset (`@lovable.dev/vite-tanstack-config`) controls the build; pinned versions of Vite, TanStack and Nitro (beta) move together with it.
- Supabase and Cloudflare accounts belong to the owner.
- bun skips package versions younger than 24 hours (`bunfig.toml`).

## Active tasks

None. This setup is waiting for the owner's review.

## Completed

- 2026-12-22: development and previews can no longer use the live database ([0004](../decisions/0004-development-database.md)).
- 2026-12-22: the Supabase project became the official database; repository and production schema match.
- 2026-12-22: repository audit, documentation, agents, skills, checks, guard hook, repaired access suite.
- Earlier work: see `CHANGELOG.md` and git history.

## Next priorities

See [ROADMAP.md](ROADMAP.md). First: branch protection, CI, a separate development database.

## Integration status

See [integrations](../integrations/README.md). Working: GitHub, Supabase, browser, web research, DXF and IFC reading. Missing: Cloudflare access.
