# Roadmap

Proposed on 2026-12-22 and not yet approved by the owner. Phases are in order; each ends in something usable. The older `roadmap.md` in the root covers ERP phases 2 and 3; its open items are included here.

## 0. Safe ground

1. ~~Decide [0002](../decisions/0002-database-source-of-truth.md)~~ Done on 2026-12-22.
2. Protect `main`; add CI that runs `verify.sh --build --db` on pull requests.
3. Separate development database: done, with one test user per role ([guide](../engineering/development-database.md)).
4. Access probes for the `fs_*` tables: done on `feature/mad-engineer`. The two public functions are still open.
5. One test account per role, then open every screen as each role.

Done when: a change can be tested without production and cannot go live by accident.

## 1. Finish the ERP

1. Attachments in ledger and petty cash.
2. Admin: snapshots, configuration import, sample-data removal.
3. CRM board, timeline, lead-to-client conversion.
4. Browser tests for sign-in, payment, quotation and proposal.

## 2. One real project through the Studio

Take one real apartment from drawings to an issued proposal with the agents and the Studio. Record every place where data was missing or typed twice.

Done when: the proposal was sent to a client, and the list of gaps exists. This decides phases 3 and 4.

## 3. Drawings into data

1. Import rooms with a review step before saving: DXF done on `feature/mad-engineer`, IFC open.
2. Drawing viewer with revisions.
3. Decide on the DWG and RVT route (cost, account).

## 4. MAD ENGINEER

The owner started this phase early on 2026-12-22. See [MAD ENGINEER](../engineering/mad-engineer.md).

1. Rules, quantity drafts, QA audit, master file, knowledge base, tool registry, 2D plan editor with 3D, quality plan and as-built values: built on a branch.
2. Trial with one real project: [procedure](../engineering/pilot.md). Needs a suitable engine, its plan and quotation.
3. The agent that uses these tools: built on a branch, runs in the background. The [evaluation](../testing/team-evaluation.md) with a small local model is done and not passed. Needed next: an engine that passes and that MAD Group may use, consent to send drawings, then the trial above.
4. Uploaded files read in the background and searchable: built and tried on the development project. Open: scans (OCR or vision model), DWG, search by meaning.
5. Drawing and IFC viewer, chosen by a practical test.
6. 3D with construction layers and materials: built on the branch. Open: 3D in the client proposal, IFC viewer, product search, scheduled research, lessons from finished projects.
