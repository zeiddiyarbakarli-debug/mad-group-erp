---
name: engineering-documentation
description: Use when writing or updating project documentation, an architecture decision, the changelog, the status page, or a technical report or specification for a finishing project.
---

# Engineering documentation

Write down what is true now and how it was checked.

## Where things go

| Content | Place |
|---|---|
| Rule every session needs | `CLAUDE.md`, one or two lines and a link |
| How a module works, its rules | `docs/engineering/` |
| Structure of the system, database, agents | `docs/architecture/` |
| A choice that is costly to reverse | `docs/decisions/NNNN-title.md` |
| What works, risks, next steps | `docs/roadmap/STATUS.md` |
| External services | `docs/integrations/README.md` |
| User-visible or structural change | `CHANGELOG.md`, under Unreleased |

## Rules

- The repository is public. No keys, project references, client names, prices, user counts or unfixed security weaknesses. Tell the owner about those directly.
- State facts from the code, and name the file. If something was not checked, write "not verified".
- Change the document in the same commit as the code it describes.
- Replace outdated text instead of adding a correction below it.
- Keep `CLAUDE.md` under 120 lines.

## Decision record

Title, date, status (proposed, accepted, superseded by NNNN), context, options considered, decision, consequences. Only the owner turns "proposed" into "accepted" for decisions on data, money, access or hosting.

## Client documents

Arabic and English are written separately, not translated word for word. Numbers stay left to right. Every specification shows its source, or "needs confirmation".
