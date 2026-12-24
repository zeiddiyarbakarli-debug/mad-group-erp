# Changelog

Newest first. Add entries under Unreleased in the same commit as the change. Work before 2026-12-22 is in the git history and in `docs/engineering/finishing-studio.md`.

## Unreleased

### Added

- Paid AI is blocked by default, in the gateway, in each request and in the database ([0010](docs/decisions/0010-free-first.md)). A free engine is never replaced by a paid one; daily, per-run and charge checks make the run wait.
- `read_dxf` measures doors, windows and service symbols as well as rooms, and lists the differences from the saved plan. The electrical, mechanical and quality specialists can use it. The team evaluation has the scenario `dxf_full`.
- One blocked specialist no longer stops quantities and cost. Needs `database/mad_engineer_p6.sql`, not yet on development.
- First free model measured in the team, on an invented flat from a DXF file: rooms, openings, points, quantities and cost match the known answers; pictures not verified ([results](docs/testing/team-evaluation.md)). The auditor is told when two rooms share one door, which it had reported as entered twice.
- The agent team works in the background: a worker carries out runs with leases, retries and recovery, and the page only shows them (`docs/engineering/agent-worker.md`, [0009](docs/decisions/0009-persistent-team-worker.md)). A paid call with an unknown end is never repeated by itself. Limits of 20 USD a month and 5 USD a run are in the database. Needs `database/mad_engineer_p5.sql`, `mad_engineer_worker.sql` and the Edge Function `team`, on development only.
- Evaluation of the agent team with a real model and an invented flat with known answers (`scripts/team/evaluate.ts`, `docs/testing/team-evaluation.md`), the pilot procedure (`docs/engineering/pilot.md`) and a unified report to download. Fields that a small model leaves out are read as unknown instead of refused.
- The lead's list no longer fails on a drawing number given as a dependency or a key used in an earlier round, a call repeated with the same answer ends the task early, and a tool call Ollama cannot parse is asked again with other settings.
- DXF: a layer is found whatever its case, a wrong layer name is answered with the names that exist, and the total area comes from the code. The team evaluation has a DXF scenario.
- A worker restarted after a crash takes over the interrupted step before it begins new work.
- Searches that find nothing several times in a row are refused, then end the task.
- `scripts/benchmark/run.ts --gate`: a short test that ends at the first failure.
- Evaluation of the agent team with a real local model finished: not passed, no pilot. Results per discipline in `docs/testing/team-evaluation.md`.
- A result is no longer refused because an empty list was left out or a key has capitals.
- An answer cut at the length limit gets one more try with the request to be shorter; the task no longer ends at the first. Results no longer repeat quantities, points and layers the file already holds.
- Fixed: service points outside every room were saved and only counted. They are now refused with the reason and the position of the rooms. Found when the small model entered pixel positions as metres and reported "complete".
- Fixed: when the interior specialist worked room by room, each proposal silently removed the layers and furniture of the other rooms. It is now told which rooms still have no layers.
- A drawing that is already in the conversation is not attached again, which used to fill a small model.
- A task whose files do not fit the model is blocked alone instead of ending the whole run.
- The auditor first reads room sizes, doors and windows from the sheet without seeing what was entered; the system then compares and reports every difference itself, so a careless "pass" cannot hide one.
- A specialist that sends the same refused work three times is stopped instead of repeating it for 25 turns, and a refused plan now says what to change and where the rooms lie.
- `scripts/team/evaluate.ts --start services`: the later disciplines on a plan that is already right, with every symbol of the services sheet compared by position.
- The lead can no longer forget a discipline silently: when the owner's words name one that nobody was given, the plan is refused until it is assigned or left out with a reason the owner sees (`src/lib/agent/scope.ts`).
- Fixed: the worker lost every answer of a local model that took longer than five minutes.
- Adapters for Google Gemini and Groq, and a rule that keeps every external AI provider off until the owner confirms that it serves the company (`docs/integrations/ai-providers.md`).
- Backup and restore of a whole Supabase project, with a restore that compares definitions, rows, files, references and what each user may see (`docs/engineering/backup.md`). Rehearsed with the development data only; the live project still needs its own run.
- MAD ENGINEER, first slice: engineering review, quantity drafts, QA audit and versioned master file in each Studio file, rooms from DXF, and `/engineer` with a knowledge base and tool registry (`docs/engineering/mad-engineer.md`). Needs `database/mad_engineer.sql`, applied to development only. New dependency `dxf-parser`.
- MAD ENGINEER, second slice: 2D plan editor with DXF export, 3D model built from the plan with GLB export, room schedule and point counts from the plan, quality plan, and as-built values next to the approved design. Needs `database/mad_engineer_p2.sql`, applied to development only.
- MAD ENGINEER, third slice: the agent. From a description and drawings it drafts the plan, room schedule, quantities, inspection points and facts, asks for what is missing, and an independent audit compares the result with the drawings. Off until a provider key and a monthly limit are set. Needs `database/mad_engineer_p3.sql`. New dependency `@anthropic-ai/sdk`. Tested with a scripted model only.
- MAD ENGINEER, fourth slice: construction layers, materials, furniture and service routes on the plan, reviewed into the BOQ; 3D with finish colours, exploded layers, sections, walk and night lighting; the agent can propose all of it. No database change.
- MAD ENGINEER, fifth slice: a lead engineer who gives tasks to ten specialists with their own tools, structured results, automatic conflict and clash checks and an independent review; an AI gateway with adapters for Anthropic, Ollama, OpenRouter and OpenAI, data-class rules and budgets reserved before each call. Needs `database/mad_engineer_p4.sql`. Tested with a scripted model and stand-in services only.
- Uploaded files are read in the background and become searchable with their source: `/engineer`, tab Files, and the agent tool `search_files` (`docs/engineering/knowledge.md`). Needs `database/knowledge.sql`, `knowledge_worker.sql` and the Edge Function `knowledge`, on development only. New packages for development: `unpdf`, `fflate`.
- Benchmark for AI engines with invented sheets and known answers, spending limit and suitability table (`docs/testing/benchmark.md`). Qwen3-VL 2B, 4B and 8B measured locally: good at text, not at counting or finding errors.
- Audit of MAD ENGINEER: what works, what is partial and what is blocked (`docs/engineering/mad-engineer-audit.md`).
- Attachments accept Excel and Word files. Files without a preview offer a download.
- 360 access probes for the Studio and MAD ENGINEER tables, and a rollback test, in `db-test.sh`.
- Project documentation in `docs/`: architecture, database, agents, decisions, integrations, testing, status and roadmap.
- Nine engineering agents and eleven skills in `.claude/`, with tested scripts for quantities, BOQ checks, product comparison, DXF/IFC and PDF inspection, and agent handoffs.
- `scripts/dev/verify.sh` (routine checks) and `scripts/dev/db-test.sh` (access rules in a throwaway database).
- Project settings and a hook that asks before pushes to `main`, force pushes, direct deploys and schema pushes.
- Unit tests for Studio quantities and tier totals.
- Production SQL that was missing here: `platform_setup.sql`, `finishing_studio_seed.sql`, `finishing_studio_snapshot_arrays.sql`, plus a schema comparison (`scripts/dev/schema-fingerprint.sql`).
- Cloudflare branch previews get their own settings block with the development database, and none of the live settings.
- Separate development database (project `mad-group-erp-dev`): guard, setup script and invented data (`docs/engineering/development-database.md`).

### Changed

- `bun run dev` and Cloudflare branch builds stop instead of using the live database. `site.html` uses it only on `madgroup.tech`.
- The official database is the owner's Supabase project: `.env`, `supabase/config.toml`, `AGENTS.md` and `SECURITY.md` no longer point to Lovable Cloud.
- `CLAUDE.md` shortened; its detailed rules moved unchanged to `docs/engineering/`.
- `work/` is ignored by git, for client files.

### Fixed

- The `project-files` bucket refused DXF, DWG and WebP although the Studio offers them. Corrected by `database/knowledge.sql`; until it runs, a database keeps refusing them.
- Studio file pages no longer run off the side of the screen, and their tabs read right to left in Arabic.
- `database/tests/10_rls_tests.sql`: a stray comma had disabled 120 access probes. They run again and none fails.
