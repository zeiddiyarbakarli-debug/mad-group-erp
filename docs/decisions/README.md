# Decisions

One file per choice that is costly to reverse. Only the owner accepts decisions about data, money, access or hosting.

| No.                                      | Title                                                            | Status                   |
| ---------------------------------------- | ---------------------------------------------------------------- | ------------------------ |
| [0001](0001-development-agents.md)       | Agents are development tools, not ERP features                   | accepted                 |
| [0002](0002-database-source-of-truth.md) | The Supabase project is the source of truth for the database     | accepted                 |
| [0003](0003-release-through-main.md)     | Release only through `main`, with approval                       | accepted                 |
| [0004](0004-development-database.md)     | A separate Supabase project for development                      | accepted                 |
| [0005](0005-engineer-rules-first.md)     | MAD ENGINEER starts with tested rules, without an AI model       | proposed                 |
| [0006](0006-agent-provider.md)           | The agent runs on Claude, inside our own server                  | accepted provisionally   |
| [0007](0007-ai-gateway.md)               | AI gateway and agent team                                        | accepted for development |
| [0008](0008-knowledge-ingestion.md)      | Files are read by the database's own queue and one Edge Function | accepted for development |
| [0009](0009-persistent-team-worker.md)   | The agent team runs in a worker, not in the page                 | accepted for development |
| [0010](0010-free-first.md)               | Free AI first, paid use blocked by default                       | accepted                 |

Earlier decisions are recorded in `docs/engineering/`.
