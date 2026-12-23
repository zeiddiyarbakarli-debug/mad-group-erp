# Team evaluation

The whole agent team with a real model and an invented flat whose rooms, sizes, openings and points are known. Not a client drawing. Script: `scripts/team/evaluate.ts`.

**State on 2026-12-23: the first run is under way with a small local model, Qwen3-VL 4B. There are no results yet, so nothing here says the team is ready for an apartment.**

## Found so far

| What the model did                                           | Consequence                                                             |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Left out optional fields and wrote capitals in task keys     | Its task list was refused. Left-out fields are now read as unknown      |
| Asked for a drawing by its sheet number instead of its id    | It lost two steps. The number on the sheet is now accepted              |
| Gave the water points of the services sheet to no specialist | A gap in the lead's plan. The first run goes on without that discipline |
