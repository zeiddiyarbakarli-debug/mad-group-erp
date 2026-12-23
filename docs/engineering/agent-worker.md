# The worker of the agent team

Why it exists: [0009](../decisions/0009-persistent-team-worker.md). In development only.

## How a run moves

1. The page calls `me_agent_start`, `me_agent_say` or `me_agent_stop`. Nothing else in the page changes a run.
2. `me_kick()` runs each minute and after every order. For each step that can start it calls the Edge Function `team` with a pass that works once and expires after five minutes.
3. The worker takes the step (`me_team_next`), renews its lease every 30 seconds, sets the highest cost aside, calls the model, stores answer and cost together, runs the tools and saves.
4. Up to three steps of a run work side by side. Tasks wait for the tasks they depend on.
5. When a lease ends without a renewal, the next worker goes on: `me_agent_steps` records the lost step.

| What happens                    | What follows                                                              |
| ------------------------------- | ------------------------------------------------------------------------- |
| Page closed                     | Nothing changes                                                           |
| Worker ends during tools        | The next one continues with the same answer; no new call                  |
| Worker ends during a paid call  | The run waits for a person. The call counts with its highest cost         |
| Worker ends during a local call | Repeated                                                                  |
| Provider busy or refuses        | Next approved engine, otherwise tried again after 1, 4, 16 and 64 minutes |
| Budget reached                  | The run waits. Local calls go on                                          |
| Free requests of the day used   | The run waits for "Continue". No paid engine is asked                     |
| A specialist is blocked         | The others go on, except without a plan, or a cost without quantities     |
| Person presses Stop             | The step under way can save nothing more, and its model call ends         |
| Person loses write access       | The run stops                                                             |

## Set up the Edge Function

1. Run `database/mad_engineer_p5.sql` and `mad_engineer_p6.sql`.
2. `bash scripts/team/build.sh`, then deploy `supabase/functions/team` with JWT checking off: the pass replaces it.
3. Enter the settings of the engines as secrets of the function, in the Supabase dashboard. Never in a file or a chat.
4. On a paid plan set `MAD_WORKER_SECONDS=400`; without it the worker counts on 150.
5. Put the project reference in `database/mad_engineer_worker.sql` and run it.

`team.js` is generated. A test fails when it is older than the code.

## Set up a company machine

For a local model, or as the only worker:

```bash
bun scripts/team/worker.ts
```

It needs `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and the engine settings in its environment. `MAD_WORKER_HANDS` (1 to 3) is how many steps run at once: use 1 for a model on a normal computer. It opens no port and refuses the live project unless `MAD_WORKER_LIVE=yes`.

Use one kind of worker at a time: an Edge Function without engines leaves work alone, but the page shows the settings of whichever reported last.

`MAD_REHEARSAL=4` answers with fixed text after four seconds instead of asking an AI. It tests the machinery, never the quality.

## Free engines only

The rule: [0010](../decisions/0010-free-first.md). A free model of OpenRouter, for the invented flat on a test database:

```bash
MAD_ELIGIBLE_ENGINES=openrouter OPENROUTER_API_KEY=… \
MAD_OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free MAD_OPENROUTER_PRICE=0/0 MAD_OPENROUTER_VISION=yes \
MAD_OPENROUTER_TASKS=extract,vision,reasoning,review MAD_OPENROUTER_MAX_OUTPUT=16000 \
MAD_TEST_DATA=invented bun scripts/team/worker.ts
```

| Setting                       | Without it | Meaning                                                             |
| ----------------------------- | ---------- | ------------------------------------------------------------------- |
| `MAD_PAID_APPROVED`           | none       | Exact engine and model the owner approved, such as `openrouter:a/b` |
| `MAD_<ENGINE>_DAILY_REQUESTS` | 50         | Requests a day to a free engine. Then the run waits                 |
| `MAD_RUN_CALLS`               | 200        | Model calls in one run                                              |
| `MAD_<ENGINE>_MAX_OUTPUT`     | 8192       | Tokens of one answer                                                |
| `MAD_TEST_DATA`               | none       | `invented`: may go to companies that keep requests. Never live      |

Use per agent and project is in `me_agent_calls` (`agent`, `provider`, tokens, `cost_usd`; the project through `run_id`). `evaluate.ts --score` prints it per agent.

## Limits

`me_limits`, changed with SQL by the owner: month 20, day 20, project 20, run 5 USD. The table refuses more than 20 and 5; raising them means changing `database/mad_engineer_p5.sql` with the owner's approval. `MAD_AGENT_MONTHLY_USD`, `_DAILY_`, `_PROJECT_`, `_RUN_USD` and `MAD_<ENGINE>_MONTHLY_USD` of the worker can only lower them.

## Tried

2026-12-23, with fixed answers at an invented price in place of an AI, and a real browser that was closed right after the click.

| Where                                                    | What was done                                                                               | Result                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Development project, `pg_cron` and Edge Function         | Browser closed 0.2 s after the start                                                        | 11 steps by 11 different workers in the next three minutes, nobody connected                                                                  |
| Same                                                     | An answer that takes longer than the platform lets a worker live                            | The platform ended the worker after 150 s. The next one found it two minutes later: run waits, call counted at its highest cost, not repeated |
| Same                                                     | "Continue" pressed, browser closed again                                                    | Finished alone: 4 tasks, 12 steps saved, 1 lost, one plan version                                                                             |
| Own machine, local database                              | Worker killed with `SIGKILL` during a paid call                                             | Same as above; page shows "interrupted and taken over: 1"                                                                                     |
| Own machine, local database                              | Worker killed with `SIGKILL` during a real call to a local model (free)                     | Repeated by itself after the two-minute lease; the lost call costs nothing                                                                    |
| Own machine, real local model                            | "Stop" and "Continue" during a call                                                         | The model call ended in the same second, nothing more was saved; it went on after "Continue"                                                  |
| Own machine, real local model                            | Worker ended by hand, a new one started                                                     | The step was finished first, the next worker went on from it                                                                                  |
| Own machine, real local model, one step at a time        | Worker killed with `SIGKILL`, a new one started                                             | The lost step was found only after 46 minutes, when the one long call the new worker had begun was over. Then repeated by itself              |
| Own machine, fixed answers, two runs, one step at a time | The same after a correction: a new worker waits for the interrupted step and takes it first | Found after 2 minutes 9 seconds, before any new work. The step was a paid one, so its run waits for a person                                  |

The test data was removed from the development project afterwards. The function `team` and its schedule are still there, without any engine.
