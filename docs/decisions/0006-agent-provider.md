# 0006: The agent runs on Claude, inside our own server

Date: 2026-12-22. Status: accepted by the owner, who also agreed to send drawings and apartment information to Anthropic, with a trial limit of 20 USD a month. Open: the provider's confirmation about users in Damascus.

## Context

The owner wants an agent that does the work from a drawing and a description. It needs a model that reads drawings and calls tools. `AGENTS.md` asks for Lovable's gateway, which ties the key, cost and limits to Lovable.

## Options considered

- **A. Lovable's gateway.** No new account, but limits and data handling are outside our control.
- **B. Anthropic's hosted agents.** Less code, but the conversation and tools run at the provider, and our database rules would need a bridge.
- **C. Anthropic's Messages API, called from our Worker.** We write the loop. Tools run with the signed-in user's rights, and the provider sits behind one file.

## Decision

Option C, with the official SDK and Claude Opus 5.6. This is an exception to the gateway rule in `AGENTS.md`.

- Without `ANTHROPIC_API_KEY` and `MAD_AGENT_MONTHLY_USD` the agent is off. `MAD_AGENT_RUN_USD` (default 5) limits one task.
- The trial runs on a Cloudflare preview with the development database. Its limit is in `scripts/dev/database-guard.ts`; only the key is entered by hand.
- The highest possible cost is reserved before each call ([0007](0007-ai-gateway.md)).
- The model receives drawings, the owner's text, measurements, budget and style. It does not receive the client's name, address, tower, file title or notes. A drawing is sent as it is, including its title block.
- This model requires the provider to keep requests for 30 days. If its safety filter declines a request, the provider answers with another Claude model.

## Consequences

- Adds `@anthropic-ai/sdk` (Apache-2.0), tables `me_agent_runs` and `me_agent_calls`, and running costs.
- Prices are written in `engines/anthropic.server.ts` and must be updated when the provider changes them.
- Rollback: remove the key to switch it off; revert the commit and run `database/rollback/mad_engineer_p3.sql` to remove it.
