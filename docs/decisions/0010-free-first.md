# 0010: Free AI first, paid use blocked by default

Date: 2026-12-23. Status: accepted by the owner in writing. Built in the gateway and the worker. Replaces the standing 20 USD budget of 0009 as permission to spend: the numbers stay in the database as an upper bound, but nothing may be spent without a new approval.

## Decision

- Free models, free tiers and our own hardware come first, also when a paid model is better, easier or faster.
- An external model opens only if it is free, or if `MAD_PAID_APPROVED` names exactly that engine and model after the owner approved it.
- Free means: at OpenRouter a model name ending in `:free` with the price `0/0`; at Gemini and Groq the price `0/0` and `MAD_<ENGINE>_ACCOUNT=no-billing`, because there the account decides. OpenAI and Anthropic have nothing free.
- Work begun on a free engine is never moved to a paid one. When the free allowance is used up, the run waits for a person.

## How it is held

| Layer      | What it does                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| Gateway    | Paid engines are off (`paid_blocked`)                                                                |
| Request    | OpenRouter is told `max_price: 0`, so it refuses a company that would charge                         |
| Database   | Without an approved model the worker sends limits of zero: `me_agent_reserve` refuses any cost above |
| Afterwards | A free call that reports a cost stops the run and that engine for the day                            |
| Account    | The OpenRouter account has no credit and no card                                                     |

## Consequences

- Free offers change and are often busy. A failed step is tried again after 1, 4, 16 and 64 minutes.
- Most free offers keep or train on requests. Real drawings do not go there: `MAD_TEST_DATA=invented` allows it for the invented flat on a test database only. **For real client drawings a free engine with private handling still has to be found.**
- Rollback: revert the commit.
