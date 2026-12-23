# MAD ENGINEER

Six slices built on 2026-12-22 and 23 on branch `feature/mad-engineer`. It is not in production: neither the code nor the tables. Decisions: [0005](../decisions/0005-engineer-rules-first.md), [0006](../decisions/0006-agent-provider.md), [0007](../decisions/0007-ai-gateway.md).

What is real, partial or missing: [audit](mad-engineer-audit.md).

## What works

| Part               | Where                                                   | What it does                                                                                                                                                                                                                         |
| ------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Engineering review | Studio file, tab MAD ENGINEER                           | Reads the file, reports gaps by discipline, asks for missing data and shows 16 stages                                                                                                                                                |
| Quantity drafts    | same tab                                                | Net floor, wall and ceiling areas per room, with formula, source and confidence. No waste, price or product                                                                                                                          |
| QA audit           | same tab                                                | Recalculates independently: stale quantities, duplicates, currency, area totals, superseded drawings                                                                                                                                 |
| Master file        | same tab, table `me_facts`                              | Each fact has source, version, confidence and a decision. An approved fact changes only by adding a new version                                                                                                                      |
| Rooms from DXF     | Studio file, tab Rooms                                  | Reads closed outlines, names and units. A person reviews before saving. Without a unit no area is shown                                                                                                                              |
| Knowledge base     | `/engineer`, table `me_references`                      | Sourced references, full-text search, verify or withdraw with a note. It starts empty                                                                                                                                                |
| Tool registry      | `/engineer`, `src/lib/engineer/registry.ts`             | Each tool with its real state. Some run a self-test when the page opens                                                                                                                                                              |
| 2D plan editor     | Studio file, tab 2D plan, table `me_plans`              | Draws and edits rooms, doors, windows and service points in metres; undo, snapping, measuring, tracing over a scaled image; reads and writes DXF. Every save is a new version                                                        |
| 3D from the plan   | tabs 2D plan and 3D model                               | Floors, walls with real openings, ceilings, points, furniture and routes from the same plan, in the approximate colours of the chosen finishes; exploded layers of a room, sections, walk inside, night lighting; PNG and GLB export |
| Fit-out            | tab 2D plan, `fitout.tsx`, `src/lib/engineer/fitout.ts` | Layers of each floor, wall and ceiling with thickness, source and library product; furniture; pipe, cable and duct routes. Stored inside the plan version, so no new table                                                           |
| Fit-out to BOQ     | tab 2D plan                                             | Shows a before/after list and writes only after confirmation. A library price is used only if it has a source, a date and the file's currency, and the person ticks that it is per this unit                                         |
| Plan to quantities | tab 2D plan                                             | Writes areas to the room schedule after a before/after list and a stated measurement source, and point counts to the BOQ                                                                                                             |
| Quality plan       | tab Quality plan, table `me_checks`                     | Checks written by hand or from assembly steps. None can pass before its criterion and source are stated. Results keep their history                                                                                                  |
| As built           | tab MAD ENGINEER, master file                           | Records a built value next to the approved design value and shows the difference                                                                                                                                                     |

The reviewers in this table are rules in `src/lib/engineer/engine.ts`, not AI.

## The agent team

Studio file, tab MAD ENGINEER, code in `src/lib/agent/`. The user describes the apartment and adds drawings; the team does the rest and stops to ask. **It has only been run with a scripted stand-in for the model. How well a real model reads our drawings is not known.** Decision: [0007](../decisions/0007-ai-gateway.md).

| Member     | Changes in the file                               | Must have worked before "complete" | Needs before it starts |
| ---------- | ------------------------------------------------- | ---------------------------------- | ---------------------- |
| Lead       | Nothing. Assigns, reconciles, asks, reports       | -                                  | -                      |
| Architect  | Rooms, openings, room schedule                    | `save_plan`                        | -                      |
| Structural | Facts and inspection points                       | `read_project`                     | -                      |
| Electrical | Its own points and routes, with low current       | `read_project`                     | a saved plan           |
| Mechanical | Its own points and routes: water, drainage, air   | `read_project`                     | a saved plan           |
| Interior   | Layers, furniture, proposed products              | `propose_fitout`                   | a saved plan           |
| Products   | Proposed library products                         | `search_materials`                 | -                      |
| Quantities | Quantity drafts, calculated by the system         | `update_quantities`                | plan or room schedule  |
| Cost       | Nothing. Totals per currency, always with gaps    | `cost_summary`                     | BOQ items              |
| CAD        | Nothing. Geometry and clash check                 | `check_model`                      | a saved plan           |
| Quality    | Nothing. Independent review, added to every round | -                                  | -                      |

- **Order** (`roles.ts`): the lead names tasks; the system adds the dependencies that always hold (quantities after the plan, cost after quantities) and refuses circles. Tasks that do not depend on each other run side by side.
- **Handover** (`team.ts`): a result is structured data: status, outputs with source and basis, assumptions, missing, points for a licensed engineer, conflicts, confidence. Code refuses "complete" when the required tool did not work or something is missing. A specialist sees the results of the tasks before it, not their conversations.
- **Conflicts**: the system itself reports work that rests on an older plan and one value stated differently by two specialists. The lead can order up to three rounds per message from the owner, for the affected specialists only.
- **Blocked work**: a missing basis stops a task without a model call, and everything that rests on it. A specialist stops after 25 steps, the lead after 20.
- **Parallel saving**: disciplines save only their own part, on the newest plan. If the rooms changed meanwhile, the save is refused.
- **What people entered wins**: measured rooms, hand-drawn plan rooms, points, layers and furniture a person entered or edited, priced or corrected quantities stay. The team replaces or removes only its own drafts.
- **The page drives it**: `step.server.ts` makes one model call per request; the page repeats it, so work pauses when the file's page is closed.
- **Products**: only the company library. There is no internet search yet.
- **Limits**: 8 MB per viewed file, 12 MB together. A room drawn wrong but plausibly can pass all checks, so an engineer must compare the plan with the drawing.
- **Not tried**: processing time of large files on Cloudflare, and the cost of a full run.

## AI gateway

`src/lib/agent/gateway.server.ts` and `engines/`. State of each engine on `/engineer`, tab Tools. "Ready" there means the settings are complete, not that it was tried.

| Engine     | Settings that switch it on                                                                                      | May receive drawings                 | Tested                                                 |
| ---------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------ |
| Anthropic  | `ANTHROPIC_API_KEY`, `MAD_AGENT_MONTHLY_USD`                                                                    | Yes, approved by the owner           | Stand-in only                                          |
| Ollama     | `MAD_OLLAMA_URL` (private address), `MAD_OLLAMA_MODEL`, `MAD_OLLAMA_TASKS`                                      | Yes, it stays on our machine         | Yes, with Qwen3-VL: [results](../testing/benchmark.md) |
| OpenRouter | `OPENROUTER_API_KEY`, `MAD_OPENROUTER_MODEL`, `MAD_OPENROUTER_PRICE`, `MAD_OPENROUTER_TASKS`, the monthly limit | No, until named in the setting below | Format only, with a stand-in                           |
| OpenAI     | `OPENAI_API_KEY`, `MAD_OPENAI_MODEL`, `MAD_OPENAI_PRICE`, `MAD_OPENAI_TASKS`, the monthly limit                 | No, until named in the setting below | Format only, with a stand-in                           |

- `MAD_CONFIDENTIAL_ENGINES` lists the external engines that may receive drawings; without it only `anthropic`. Changing it is the owner's decision.
- Kinds of work: `extract`, `reasoning`, `vision`, `review`. `MAD_<ENGINE>_TASKS` approves an engine for some of them; do that after the [benchmark](../testing/benchmark.md). `MAD_ROUTE_<KIND>` changes the order.
- Price is `input/output` in USD per million tokens. `MAD_OPENAI_VISION=yes` or `MAD_OPENROUTER_VISION=yes` states that the model sees pictures. PDF is read only by Anthropic.
- Limits in USD: `MAD_AGENT_MONTHLY_USD`, optional `MAD_AGENT_DAILY_USD`, `MAD_AGENT_PROJECT_USD`, `MAD_AGENT_RUN_USD` (default 5), `MAD_<ENGINE>_MONTHLY_USD`.
- OpenRouter, read on 2026-12-23 from its own documentation and price list: 18 free models, whose daily number of requests is limited; Qwen3-VL 8B costs 0.25/0.75 USD per million tokens and has a zero-retention provider. Zero retention has one exception: requests are screened for child abuse material and flagged content may be kept. Whether endpoints that keep data for safety reasons count as zero retention is a setting of the account, so choose "ZDR only" there. A key can have its own spending cap.
- OpenAI: its data, price and country pages could not be read from here. Read them before a decision.
- A Cloudflare Worker cannot reach a private address. A local engine therefore works only when the server runs on the company's network, or through a protected tunnel that still has to be designed.
- Every call is recorded in `me_agent_calls`: who, engine, actual model, data class, tokens, cost, time and state.

## Files

Uploaded files are read in the background and can be searched by people and by the team: [knowledge.md](knowledge.md).

## Rules in the code

- Loads, cable sizes, breakers and pipe diameters are never calculated or suggested. The review only says that the drawing is missing.
- A stage is "completed" only when its data and decisions exist. "Not built" is a status of its own.
- Users cannot update or delete facts, saved reviews or references. Decisions go through `me_decide_fact` and `me_decide_reference`, new facts through `me_record_fact`.
- Reading: general manager, accountant, engineering supervisor. Writing: general manager and engineering supervisor.
- The plan editor saves through `me_save_plan`, which refuses to overwrite a colleague's newer version. Inspection results go through `me_set_criterion` and `me_inspect`.
- Room outlines are the inside wall faces. The model has no wall thickness, because nobody has stated one. A room without a height shows only its floor.
- An opening counts in both rooms only when their walls face each other closely.
- A layer thickness needs a source. A route has a horizontal length only: no diameter, cable size or vertical run.
- The last layer of a surface is the room's existing finish item in the BOQ, so it is not counted twice. A layer marked as existing is not counted.
- Changing the product removes the old product's price unless the new price is confirmed.
- An approval in the master file records a decision by an ERP user. It is not a licensed engineer's stamp.

## Capability matrix

| Capability                                   | State                   | Note                                                                                                                                                         |
| -------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Property file, rooms, BOQ, tiers, schedule   | Existing                | Finishing Studio                                                                                                                                             |
| Client proposal, PDF, share link             | Existing                | Finishing Studio                                                                                                                                             |
| Review, QA audit, master file, tool registry | Existing                | This slice                                                                                                                                                   |
| Knowledge base                               | Partially available     | The tool works; no references are entered                                                                                                                    |
| Drawings                                     | Partially available     | Files and revisions are stored, DXF rooms are read; no viewer for the original file                                                                          |
| 2D drafting                                  | Partially available     | Rooms, openings, points, furniture and service routes. No walls with thickness, dimensions on paper or sheets                                                |
| 3D                                           | Partially available     | Finish colours, layers, furniture as boxes, routes, sections, walk, night. No textures, photoreal rendering, before/after view, or 3D in the client proposal |
| Product discovery                            | Partially available     | Library and import; no automatic search                                                                                                                      |
| Design against as-built                      | Existing                | Per master-file fact; no as-built drawing                                                                                                                    |
| Quality plan                                 | Existing                | Criteria come from an engineer; none are built in                                                                                                            |
| IFC viewer                                   | Missing                 | Requires custom development                                                                                                                                  |
| Learning from finished projects              | Missing                 | The type "lesson" exists in the knowledge base; nothing fills it                                                                                             |
| Agent team and AI gateway                    | Requires external API   | Built and tested with a scripted model; needs the key, a limit and a real trial                                                                              |
| Scheduled research                           | Requires external API   | Also needs a scheduler                                                                                                                                       |
| DWG and RVT                                  | Requires license        | Autodesk account or export to DXF or IFC                                                                                                                     |
| Loads, cables, breakers, pipes               | Requires human approval | From an engineer's drawing or calculation                                                                                                                    |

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
- Screen colours are approximate and are not product samples. Furniture is drawn as boxes.
- In the exploded view the drawn gaps and thicknesses are for clarity; the stated thickness is on the label.
- Night lighting shows at most 12 light points and is not a lighting calculation.
- A run stores the review as it was; there is no screen that compares two runs.

## Development log

| Date       | Version            | Change                                                                                                                             | Checked with                                                                                                                                                |
| ---------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-22 | 1.0.0              | Review, drafts, QA, master file, DXF rooms, knowledge base, registry                                                               | Unit tests, 203 access probes, rollback test, browser run against a local copy with invented data                                                           |
| 2026-12-22 | 1.1.0              | 2D plan editor, 3D from the plan, points to BOQ, quality plan, as-built values                                                     | Unit tests, 266 access probes, rollback test, browser runs in Arabic and English with invented data, exported DXF checked with ezdxf                        |
| 2026-12-22 | agent 1.0.0        | The agent: loop, 11 tools, audit, limits, screen                                                                                   | Unit tests with a scripted model, 336 access probes, browser run through the real SDK against a local stand-in for the provider                             |
| 2026-12-22 | 1.2.0, agent 1.1.0 | Layers, materials, furniture, routes, their quantities, 3D modes, agent tool for the fit-out                                       | 91 unit tests (the agent with a scripted model), 336 access probes, browser run with invented data: drawing to BOQ to 3D, phone width, read-only accountant |
| 2026-12-22 | team 2.0.0         | Lead and ten specialists, task graph, structured results, conflict and clash check, AI gateway with four engines, reserved budgets | 115 unit tests (scripted model, stand-in services), 360 access probes, browser run of 15 tasks and 52 calls against a local stand-in, up to 2 at once       |
| 2026-12-23 | files 1.0.0        | Background reading and search of files, benchmark                                                                                  | 135 unit tests, 145 more access probes, real uploads on the development project, Qwen3-VL 2B, 4B and 8B measured                                            |
