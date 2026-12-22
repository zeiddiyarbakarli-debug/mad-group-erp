# MAD ENGINEER

Three slices built on 2026-12-22 on branch `feature/mad-engineer`. It is not in production: neither the code nor the tables. Decisions: [0005](../decisions/0005-engineer-rules-first.md), [0006](../decisions/0006-agent-provider.md).

## What works

| Part               | Where                                       | What it does                                                                                                                                                                  |
| ------------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engineering review | Studio file, tab MAD ENGINEER               | Reads the file, reports gaps by discipline, asks for missing data and shows 16 stages                                                                                         |
| Quantity drafts    | same tab                                    | Net floor, wall and ceiling areas per room, with formula, source and confidence. No waste, price or product                                                                   |
| QA audit           | same tab                                    | Recalculates independently: stale quantities, duplicates, currency, area totals, superseded drawings                                                                          |
| Master file        | same tab, table `me_facts`                  | Each fact has source, version, confidence and a decision. An approved fact changes only by adding a new version                                                               |
| Rooms from DXF     | Studio file, tab Rooms                      | Reads closed outlines, names and units. A person reviews before saving. Without a unit no area is shown                                                                       |
| Knowledge base     | `/engineer`, table `me_references`          | Sourced references, full-text search, verify or withdraw with a note. It starts empty                                                                                         |
| Tool registry      | `/engineer`, `src/lib/engineer/registry.ts` | Each tool with its real state. Some run a self-test when the page opens                                                                                                       |
| 2D plan editor     | Studio file, tab 2D plan, table `me_plans`  | Draws and edits rooms, doors, windows and service points in metres; undo, snapping, measuring, tracing over a scaled image; reads and writes DXF. Every save is a new version |
| 3D from the plan   | tabs 2D plan and 3D model                   | Floors, walls with real openings, ceilings and points, built from the same plan; layers on and off; PNG and GLB export                                                        |
| Plan to quantities | tab 2D plan                                 | Writes areas to the room schedule after a before/after list and a stated measurement source, and point counts to the BOQ                                                      |
| Quality plan       | tab Quality plan, table `me_checks`         | Checks written by hand or from assembly steps. None can pass before its criterion and source are stated. Results keep their history                                           |
| As built           | tab MAD ENGINEER, master file               | Records a built value next to the approved design value and shows the difference                                                                                              |

The reviewers in this table are rules in `src/lib/engineer/engine.ts`, not AI.

## The agent

Studio file, tab MAD ENGINEER, code in `src/lib/agent/`. The user describes the apartment and adds drawings; the agent does the rest and stops to ask. **It has only been run with a scripted stand-in for the model. How well a real model reads our drawings is not known.**

- **Loop**: `step.server.ts` makes one model call and runs the tools it asks for. The page repeats it, so work pauses when the file's page is closed and continues when it opens. A lease in the database stops two pages from working on one run.
- **Tools** (`tools.ts`): read the project, view PDF or image, measure DXF, save the plan and room schedule, calculate quantities, search the library and verified references, propose a material or fact, add inspection points, ask the owner. None approves, prices or sizes anything.
- **Audit**: after work was saved, a second call with its own instructions sees the drawings and the entered data, but not the first conversation. Its findings go back once for correction. It is the same model, so it can share the same blind spots.
- **What people entered wins**: measured rooms, hand-drawn plan rooms, priced or corrected quantities stay. The agent replaces or removes only its own drafts.
- **Estimates**: a dimension not written on the drawing is saved as unverified and named in the log.
- **Cost**: every call is recorded in `me_agent_calls` and checked against the task and monthly limits.
- **Settings** (hosting secrets): `ANTHROPIC_API_KEY`, `MAD_AGENT_MONTHLY_USD`, optional `MAD_AGENT_RUN_USD`.
- **Limits**: 8 MB per viewed file, 12 MB together. A room drawn wrong but plausibly can pass both the checks and the audit, so an engineer must compare the plan with the drawing.
- **Not tried**: processing time of large files on Cloudflare.

## Rules in the code

- Loads, cable sizes, breakers and pipe diameters are never calculated or suggested. The review only says that the drawing is missing.
- A stage is "completed" only when its data and decisions exist. "Not built" is a status of its own.
- Users cannot update or delete facts, saved reviews or references. Decisions go through `me_decide_fact` and `me_decide_reference`, new facts through `me_record_fact`.
- Reading: general manager, accountant, engineering supervisor. Writing: general manager and engineering supervisor.
- The plan editor saves through `me_save_plan`, which refuses to overwrite a colleague's newer version. Inspection results go through `me_set_criterion` and `me_inspect`.
- Room outlines are the inside wall faces. The model has no wall thickness, because nobody has stated one. A room without a height shows only its floor.
- An opening counts in both rooms only when their walls face each other closely.
- An approval in the master file records a decision by an ERP user. It is not a licensed engineer's stamp.

## Capability matrix

| Capability                                   | State                   | Note                                                                                                            |
| -------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| Property file, rooms, BOQ, tiers, schedule   | Existing                | Finishing Studio                                                                                                |
| Client proposal, PDF, share link             | Existing                | Finishing Studio                                                                                                |
| Review, QA audit, master file, tool registry | Existing                | This slice                                                                                                      |
| Knowledge base                               | Partially available     | The tool works; no references are entered                                                                       |
| Drawings                                     | Partially available     | Files and revisions are stored, DXF rooms are read; no viewer for the original file                             |
| 2D drafting                                  | Partially available     | Rooms, openings and points. No walls with thickness, dimensions on paper, sheets or routes for pipes and cables |
| 3D                                           | Partially available     | From the plan, with openings and points; no materials, furniture or construction layers                         |
| Product discovery                            | Partially available     | Library and import; no automatic search                                                                         |
| Design against as-built                      | Existing                | Per master-file fact; no as-built drawing                                                                       |
| Quality plan                                 | Existing                | Criteria come from an engineer; none are built in                                                               |
| IFC viewer                                   | Missing                 | Requires custom development                                                                                     |
| Learning from finished projects              | Missing                 | The type "lesson" exists in the knowledge base; nothing fills it                                                |
| Agent                                        | Requires external API   | Built and tested with a scripted model; needs the key, a limit and a real trial                                 |
| Scheduled research                           | Requires external API   | Also needs a scheduler                                                                                          |
| DWG and RVT                                  | Requires license        | Autodesk account or export to DXF or IFC                                                                        |
| Loads, cables, breakers, pipes               | Requires human approval | From an engineer's drawing or calculation                                                                       |

## Target architecture

1. **Data**: Studio tables plus `me_*`. The only source of truth.
2. **Tools**: plain tested functions listed in the registry.
3. **AI layer**: a server function that calls the same tools with the signed-in user's rights. It may propose, never approve.
4. **People**: decisions in the master file.

Candidates for the viewer and CAD part (That Open Engine, web-ifc, Speckle, Autodesk Platform Services, Open CASCADE) have not been tested. The choice needs a practical test with a real project file.

## Pilot project

The trial project has not been run yet. A test with an empty file gives 0 of 16 stages and no invented quantity. A real trial needs the plan (DXF is best), ceiling height and the quotation.

## Known limits

- Labels stored with master-file facts contain both languages in one line.
- Stage and finding texts judge what is recorded, not whether the design is good.
- The DXF reader ignores blocks, open lines and hatches. Rooms must be closed polylines.
- Unsaved plan work survives a change of tab, not a reload. The page warns first.
- A tracing image is never stored. Curved walls become short straight pieces.
- A room deleted from the plan stays in the room schedule until someone deletes it there.
- A run stores the review as it was; there is no screen that compares two runs.

## Development log

| Date       | Version     | Change                                                                         | Checked with                                                                                                                         |
| ---------- | ----------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-22 | 1.0.0       | Review, drafts, QA, master file, DXF rooms, knowledge base, registry           | Unit tests, 203 access probes, rollback test, browser run against a local copy with invented data                                    |
| 2026-12-22 | 1.1.0       | 2D plan editor, 3D from the plan, points to BOQ, quality plan, as-built values | Unit tests, 266 access probes, rollback test, browser runs in Arabic and English with invented data, exported DXF checked with ezdxf |
| 2026-12-22 | agent 1.0.0 | The agent: loop, 11 tools, audit, limits, screen                               | Unit tests with a scripted model, 336 access probes, browser run through the real SDK against a local stand-in for the provider      |
