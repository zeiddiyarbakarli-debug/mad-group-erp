# 0001: Agents are development tools, not ERP features

Date: 2026-12-22. Status: accepted (requested by the owner in the environment setup brief).

## Context

The owner asked for nine engineering agents and eleven skills, each with a real task. The ERP has no AI provider, no AI budget setting and no AI access rules.

## Decision

Build them as Claude Code agents and skills in `.claude/`. Repeatable calculations are scripts with tests; judgement stays in the instructions. Agents exchange files in `work/` and have no database tools.

## Consequences

- They work now, without changing the ERP or its cost.
- ERP users cannot use them. An in-app assistant would be a new decision covering provider, cost limits, data sent out and access rules.
- `roomMetrics()` exists in TypeScript and Python. Shared test cases keep both equal.
