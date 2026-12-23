# MAD ENGINEER: what is real

Audit of 2026-12-23 on `feature/mad-engineer`. Classes: 1 works and was checked, 2 partial, 3 screen only, 4 simulated, 5 needs an outside service, engine or licence, 6 missing, 7 blocked.

Nothing here is in production, and no real model has run in the product. "Checked" means tests, a local database and invented data, unless stated.

| Capability                                                   | Class         | Evidence                                                                                                                                                      |
| ------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engineering review, quantity drafts, QA audit                | 1             | `src/lib/engineer/engine.ts`, `src/test/engineer.test.ts`                                                                                                     |
| 2D plan with DXF in and out                                  | 1             | `plan.tsx`, `dxf.ts`; export read back with ezdxf                                                                                                             |
| 3D from the plan, layers, GLB                                | 1             | `src/lib/engineer/`, browser runs                                                                                                                             |
| Fit-out to BOQ with confirmation                             | 1             | `fitout.ts`, browser run                                                                                                                                      |
| Quality plan, master file, as built                          | 1             | `me_checks`, `me_facts`, 360 access probes                                                                                                                    |
| Access rules of all `me_*` and `kn_*` tables                 | 1             | `database/tests/30_engineer.sql`, `40_knowledge.sql`                                                                                                          |
| Reading files in the background, search with source          | 1             | Real uploads on the development project: [knowledge](knowledge.md)                                                                                            |
| Lead and ten specialists: order, handover, conflicts, limits | 2             | Real orchestration in code and database; every answer so far came from a script. `src/test/agent.test.ts`                                                     |
| Quality of the team's engineering work                       | 7             | Needs a provider key, then a pilot apartment                                                                                                                  |
| AI gateway: routing, data classes, budgets                   | 1             | `gateway.server.ts`, `src/test/gateway.test.ts`                                                                                                               |
| Ollama adapter                                               | 2             | Read pictures and gave structured answers with a real local model: [benchmark](../testing/benchmark.md). Its tool calls, which the team needs, were not tried |
| Anthropic, OpenRouter, OpenAI adapters                       | 5             | Format checked against stand-ins only; no key                                                                                                                 |
| Benchmark                                                    | 1             | `scripts/benchmark/`, `src/test/benchmark.test.ts`                                                                                                            |
| Reading scans and pictures                                   | 5             | Files are marked "no readable text"; needs an approved vision model                                                                                           |
| Search by meaning                                            | 6             | Needs an embedding model                                                                                                                                      |
| Knowledge base of standards                                  | 2             | Works and is empty                                                                                                                                            |
| Product research                                             | 2             | Company library only; no internet search in the product                                                                                                       |
| IFC                                                          | 2             | Names are searchable; no geometry and no viewer                                                                                                               |
| DWG, RVT                                                     | 5             | Autodesk account, or export to DXF or IFC                                                                                                                     |
| Rendering with materials and light                           | 6             | Colours and boxes only                                                                                                                                        |
| Loads, cables, breakers, pipes                               | 6, on purpose | Come from a licensed engineer                                                                                                                                 |
| Learning from finished projects                              | 6             | Nothing fills "lesson" references                                                                                                                             |
| Work that continues with the page closed                     | 2             | File reading does; the agent team pauses                                                                                                                      |

No capability was found that is only a screen, or that shows invented results as real. The simulated part is limited to tests.

## CAD, BIM and 3D tools

Licences and versions read from the package registries on 2026-12-23. None was added.

| Tool                                    | Licence       | Use here                      | Decision                                                  |
| --------------------------------------- | ------------- | ----------------------------- | --------------------------------------------------------- |
| three.js                                | MIT           | 3D view                       | In use                                                    |
| Own DXF reader and writer               | -             | Rooms, texts                  | Keep. `dxf-parser` 1.1.2 has had no release since 2021    |
| web-ifc 0.0.81 with That Open 3.6       | MPL-2.0, MIT  | IFC viewer in the browser     | First candidate, once a real IFC file exists              |
| IfcOpenShell 0.9                        | LGPL-3.0      | IFC work on a server          | Only if the browser is not enough; a Worker cannot run it |
| Open CASCADE (occt-import-js, replicad) | LGPL-2.1, MIT | STEP files, solid modelling   | Not needed for finishing work now                         |
| Speckle                                 | Apache-2.0    | Exchange between design tools | Needs its own server; no case yet                         |
| Autodesk Platform Services              | Paid service  | DWG, RVT                      | Needs an account and the owner's decision                 |
