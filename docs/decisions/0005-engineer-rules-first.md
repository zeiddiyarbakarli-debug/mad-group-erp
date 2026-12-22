# 0005: MAD ENGINEER starts with tested rules, without an AI model

Date: 2026-12-22. Status: proposed. The owner asked for the system to be built; this order of work is not yet confirmed.

## Context

The owner wants an engineering platform that acts on its own but never invents dimensions, loads or prices. No AI provider, key, monthly limit or data policy has been chosen.

## Options considered

- **A. AI conversation first.** Impressive early, but nothing exists yet that could check its answers, and client data would leave the system without a policy.
- **B. Rules, master file and tools first; the AI layer later uses them.** Useful without an account, repeatable and testable.

## Decision

Option B. Every number comes from a function with tests. A later AI layer calls the same functions with the user's rights and can only propose.

[0001](0001-development-agents.md) stays valid: the agents in `.claude/` are development tools and are not part of the app.

The AI layer followed in [0006](0006-agent-provider.md).

## Consequences

- Adds `dxf-parser` (MIT) and five tables, `me_runs`, `me_facts`, `me_references`, `me_plans` and `me_checks`.
- The tables exist only in the development database. Production needs the owner's approval for `database/mad_engineer.sql` and then `mad_engineer_p2.sql`. Until then the MAD ENGINEER screens cannot save there, so the code must not be released before the SQL.
- Rollback: revert the commit and run `database/rollback/mad_engineer_p2.sql`, then `mad_engineer.sql`. They delete the plans, checks, facts, reviews and references.
