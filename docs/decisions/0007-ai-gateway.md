# 0007: One gateway for every AI engine, and a team instead of one agent

Date: 2026-12-22. Status: built on `feature/mad-engineer`. The team and the gateway follow the owner's written request. Only Anthropic is approved for project drawings (0006); every other external engine still needs the owner's decision.

## Context

The owner asked for a lead engineer with ten specialists, and for local and cloud engines that can be exchanged without rewriting the application. Drawings are confidential and spending has a hard limit.

## Options considered

- **A. A ready gateway service or library** (LiteLLM, OpenRouter for everything). Less code, but another server or company would see every drawing, and our limits and approvals would sit outside our database.
- **B. Our own thin gateway in the Worker.** One internal format, one adapter per provider, rules in one file.
- **C. Keep one agent with one provider.** Cheapest, but one long conversation carries every discipline and only one party checks itself.

## Decision

Option B, with a team on top.

- `gateway.server.ts` decides which engine may do what. An engine is off until its key or address, model, price and approved kinds of work are all stated in the hosting settings.
- Data class is a hard limit. Studio work is always confidential. If no allowed engine is available the work stops; it is never sent to another one.
- A local engine (Ollama) is accepted only at a private address.
- OpenRouter requests demand no data collection and zero retention, and its automatic model choices are refused. OpenAI requests are sent with `store: false`.
- A conversation stays with the engine that began it. Another engine is tried only before the first answer. The audit prefers an engine that did not do the work.
- Before each call its highest possible cost is reserved in the database against five limits: task, project, day, month, provider. If a connection breaks after sending, the reservation counts as spent.
- Specialists have their own tools, conversation and acceptance rules. They share data only through the project file and structured results. The database hands out tasks in the order of their dependencies, at most three at once, 40 per run and three rounds after each message from the owner.

## Consequences

- A team makes several times more model calls than one agent, so a run costs more. The true cost is not known before a real trial.
- Adds `database/mad_engineer_p4.sql`, which replaces three functions of part 3. The code and that file must go to a database together.
- Rollback: revert the commit and run `database/rollback/mad_engineer_p4.sql`, which restores the functions of part 3.
