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
| Person presses Stop             | The step under way can save nothing more, and its model call ends         |
| Person loses write access       | The run stops                                                             |

## Set up the Edge Function

1. Run `database/mad_engineer_p5.sql`.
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

## Limits

`me_limits`, changed with SQL by the owner: month 20, day 20, project 20, run 5 USD. The table refuses more than 20 and 5; raising them means changing `database/mad_engineer_p5.sql` with the owner's approval. `MAD_AGENT_MONTHLY_USD`, `_DAILY_`, `_PROJECT_`, `_RUN_USD` and `MAD_<ENGINE>_MONTHLY_USD` of the worker can only lower them.
