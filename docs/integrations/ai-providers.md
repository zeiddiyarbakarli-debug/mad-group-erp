# AI providers

Checked on 2026-12-23. Adapters: `src/lib/agent/engines/`; choice and rules: `src/lib/agent/gateway.server.ts`. No provider has a key, so **no external model has answered a request from this project**. Only Ollama has.

"Official" below means the provider's own page, price list, program library or answer. "Second hand" means other sites, so read the provider's page before a decision.

| Provider      | Adapter | Example of an exact model name | USD per million tokens, in / out                      | Pictures, tools, fixed JSON      | Smoke test                                          |
| ------------- | ------- | ------------------------------ | ----------------------------------------------------- | -------------------------------- | --------------------------------------------------- |
| Ollama        | ready   | `qwen3-vl:4b-instruct`         | 0                                                     | yes, yes, yes                    | **Passed**, real answers                            |
| OpenRouter    | ready   | `qwen/qwen3-vl-8b-instruct`    | 0.25 / 0.75 (official)                                | yes, yes, yes                    | Address answers, refuses without a key              |
| Google Gemini | ready   | `gemini-3.8-flash`             | 0.75 / 3.75, twice that from 2027-01-01 (second hand) | yes, yes, yes                    | Address answers, refuses a wrong key                |
| OpenAI        | ready   | `gpt-6.2-sol`                  | 2 / 10 (OpenRouter's list)                            | yes, yes, yes                    | Address answers, refuses a wrong key                |
| Groq          | ready   | `qwen/qwen3.6-27b`             | not found; needs confirmation                         | said for this model, second hand | Not possible: the address is closed to this session |
| Anthropic     | ready   | `claude-opus-5-6`              | 4 / 20                                                | yes, yes, yes                    | None, on purpose: see eligibility                   |

Model names for OpenAI, Gemini and Groq are from their current official program libraries (openai 7.82.1, @google/genai 3.12.0, groq-sdk 1.6.0). Abilities of OpenAI and Gemini models are from OpenRouter's official list.

## Eligibility

An engine stays off until `MAD_ELIGIBLE_ENGINES` names it, whatever keys exist. Enter a name only after the owner has confirmed that the provider serves the company, its owners and the place it is used from. Do not use a VPN or incomplete account details.

| Provider   | What is known                                                                                                                                                                                                                              | Open                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Ollama     | Runs on our machine; no account                                                                                                                                                                                                            | Nothing                                            |
| Anthropic  | Official page, in force since 2026-11-12: Syria is not listed, and companies "majority-owned or controlled, directly or indirectly, by persons or entities in unsupported regions" are excluded, also when they are in a supported country | Written confirmation from Anthropic. No key before |
| OpenRouter | Official terms of 2026-08-31: no list of countries for the service itself, but models are closed to users where their makers do not allow them, and VPNs are forbidden for that                                                            | Which models it opens from Damascus                |
| Gemini     | Second hand: the official list seems to go from Switzerland to Taiwan without Syria                                                                                                                                                        | Read ai.google.dev, "available regions"            |
| OpenAI     | Its list could not be read from here                                                                                                                                                                                                       | Read "supported countries" on its site             |
| Groq       | Nothing found about countries                                                                                                                                                                                                              | Read its terms or ask                              |

## Data and limits

| Provider   | Keeping and training                                                                                                                        | What our adapter does                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Ollama     | Nothing leaves the machine                                                                                                                  | Accepts private addresses only                                                              |
| OpenRouter | Depends on the company behind each model. Its official list names those with zero retention, among them one for `qwen/qwen3-vl-8b-instruct` | Asks for zero retention and no training on every request; without such a company it refuses |
| Gemini     | Second hand: free use may improve Google's products and be read by people. Rules of paid use not read                                       | Never use a free key with real drawings                                                     |
| OpenAI     | Second hand: no training by default, kept up to 30 days against abuse, zero retention on request                                            | Sends `store: false`                                                                        |
| Groq       | Second hand, from its trust page: may be kept 30 days unless zero retention is switched on in the account                                   | Switch it on in the account first                                                           |
| Anthropic  | The default model needs 30 days of keeping                                                                                                  | -                                                                                           |

- Request limits per minute belong to each account and were not measured. A refusal for that reason costs nothing: the next engine is asked or the step waits.
- Drawings go only to engines in `MAD_CONFIDENTIAL_ENGINES`, which is the owner's decision.
- A server error after a request was sent counts as possibly charged. It is not repeated without a person.

## Settings per engine

`GEMINI_API_KEY`, `MAD_GEMINI_MODEL`, `MAD_GEMINI_PRICE` (`in/out`), `MAD_GEMINI_TASKS`, `MAD_GEMINI_VISION=yes`; the same with `GROQ`, `OPENAI` and `OPENROUTER`. They belong to the worker: [agent-worker.md](../engineering/agent-worker.md). Names that change their model, such as `…-latest`, are refused.

Anthropic also offers sign-in without a stored key from some clouds (Workload Identity Federation). Look at it only after eligibility is confirmed.
