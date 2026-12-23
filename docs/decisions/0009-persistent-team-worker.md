# 0009: The agent team runs in a worker, not in the page

- Status: accepted for development; production needs the owner's approval
- Date: 2026-12-23

## Context

Until now the open page asked for one step after another, so work paused when it was closed. A run takes many model calls and can last hours with a local model. A lost connection could also have repeated a paid call.

## Decision

- The state of a run, its tasks, its steps and its calls is in the database only. A worker takes one step at a time on a lease of two minutes, which it renews while it works. The page reads and gives orders: start, answer, stop.
- Two workers share the same code (`src/lib/agent/worker.ts`): the Edge Function `team`, called by `pg_cron` with a one-time pass as in [0008](0008-knowledge-ingestion.md), and `scripts/team/worker.ts` on the company's own machine. The second one asks for work itself, so a local model needs no address that is open to the outside.
- An answer is stored in the same transaction as its cost. After a crash the next worker goes on from that answer.
- **A paid call whose end is unknown is never repeated by itself.** The run waits for a person and the call counts with its highest possible cost. Free and local calls are repeated after 1, 4, 16 and 64 minutes. After five tries a step is given up.
- Handing out steps, saving them and counting money are closed to every signed-in user. Before, the server functions called them with the user's rights.
- Tools still work with the rights of the person the run belongs to: the worker opens a real session for that person. If the person loses access, the run stops.
- Limits are rows in `me_limits` with a ceiling in the table definition: 20 USD a month, 5 USD a run. Settings of the worker can only lower them.

## Alternatives

- Cloudflare Queues or Workflows: a new paid product, and a privileged key for the site's Worker.
- Repeating every failed call: simpler, but it can charge twice.
- Letting tools use the worker's own rights: simpler, but an error in a tool could then reach other projects.

## Consequences

- The worker holds the project's secret key, which can open a session for any user. It belongs only in the Edge Function's settings or on a locked company machine.
- A model call must end within the life of an Edge Function: 150 seconds on the free plan. Slow local models use the company's own worker.
- A tool that saved something in the second before a crash can run again. Saving the plan is refused then, because its version has moved; other drafts can appear twice and are visible as drafts.
- Rollback: `select cron.unschedule('team')`, delete the function, run `database/rollback/mad_engineer_p5.sql`.
