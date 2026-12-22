---
name: quality-assurance
description: Use when finishing any change before commit, reviewing an engineering deliverable (rooms, quantities, BOQ, product list, drawing review), or accepting work handed over by another agent.
---

# Quality assurance

Run the check, read the output, then report it. Do not report a check that was not run.

## Code

| Change | Command |
|---|---|
| Any | `bash scripts/dev/verify.sh` |
| Dependencies, routes, config | `bash scripts/dev/verify.sh --build` |
| Any SQL or access rule | `bash scripts/dev/verify.sh --db` |
| Screen | Open it with `bun run dev`: Arabic and English, 1280 px and 390 px |

`vite preview` does not work with this build (it looks for `dist/server/server.js`); use the dev server.

Then read the whole diff: no unrelated edits, no secrets, texts in both languages, logical `ms-`/`me-` utilities, no `alert()`.

New table or function: RLS on, `anon` revoked, a probe added to `database/tests/`.

## Engineering deliverables

1. Validate handoffs: `python3 .claude/skills/quality-assurance/scripts/check_handoff.py work/handoff.json`
2. Recalculate quantities with the quantity-calculation script; do not compare by eye.
3. Validate the BOQ with the boq-generation script, using the file's currency.
4. Open at least three sources, including the one behind the largest cost. The claim must be in the source.
5. Follow one room end to end: drawing, room, quantity, BOQ line, total.

## Result

PASS or FAIL first. Then each finding with location, evidence and severity: `blocker` (wrong money, quantity, access or safety), `fix` (breaks a rule), `note`. Then what was not checked.

The reviewer does not repair the work it reviews; it returns it to the author.
