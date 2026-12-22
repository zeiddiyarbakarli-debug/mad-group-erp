# Roadmap

Proposed on 2026-12-22 and not yet approved by the owner. Phases are in order; each ends in something usable. The older `roadmap.md` in the root covers ERP phases 2 and 3; its open items are included here.

## 0. Safe ground

1. ~~Decide [0002](../decisions/0002-database-source-of-truth.md)~~ Done on 2026-12-22.
2. Protect `main`; add CI that runs `verify.sh --build --db` on pull requests.
3. Separate development database: project created, schema loaded, test users still to do ([guide](../engineering/development-database.md)).
4. Access probes for the 15 `fs_*` tables and the two public functions.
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

1. Import rooms from DXF or IFC with a review step before saving.
2. Drawing viewer with revisions.
3. Decide on the DWG and RVT route (cost, account).

## 4. MAD ENGINEER

Only after phase 2. Decisions needed first: AI provider and monthly limit, which data may leave the system, who may use it, and who signs off its output. Start with one assistant that drafts a BOQ for review; add others when it has proved useful.
