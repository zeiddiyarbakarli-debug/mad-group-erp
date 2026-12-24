# AI providers

Checked on 2026-12-23. Adapters: `src/lib/agent/engines/`; choice and rules: `src/lib/agent/gateway.server.ts`. Ollama and free models of OpenRouter have answered requests from this project; the others have no key.

"Official" below means the provider's own page, price list, program library or answer. "Second hand" means other sites, so read the provider's page before a decision.

| Provider      | Adapter | Example of an exact model name | USD per million tokens, in / out                      | Pictures, tools, fixed JSON      | Smoke test                                          |
| ------------- | ------- | ------------------------------ | ----------------------------------------------------- | -------------------------------- | --------------------------------------------------- |
| Ollama        | ready   | `qwen3-vl:4b-instruct`         | 0                                                     | yes, yes, yes                    | **Passed**, real answers                            |
| OpenRouter    | ready   | `qwen/qwen3-vl-8b-instruct`    | 0.25 / 0.75 (official)                                | yes, yes, yes                    | **Passed** with a free model, real answers          |
| Google Gemini | ready   | `gemini-3.8-flash`             | 0.75 / 3.75, twice that from 2027-01-01 (second hand) | yes, yes, yes                    | Address answers, refuses a wrong key                |
| OpenAI        | ready   | `gpt-6.2-sol`                  | 2 / 10 (OpenRouter's list)                            | yes, yes, yes                    | Address answers, refuses a wrong key                |
| Groq          | ready   | `qwen/qwen3.6-27b`             | not found; needs confirmation                         | said for this model, second hand | Not possible: the address is closed to this session |
| Anthropic     | ready   | `claude-opus-5-6`              | 4 / 20                                                | yes, yes, yes                    | None, on purpose: see eligibility                   |

Model names for OpenAI, Gemini and Groq are from their current official program libraries (openai 7.82.1, @google/genai 3.12.0, groq-sdk 1.6.0). Abilities of OpenAI and Gemini models are from OpenRouter's official list.

## Switching on

`MAD_ELIGIBLE_ENGINES` names the engines the owner has switched on. By its published terms Anthropic is not available to this project (checked 2026-12-23); the others are judged by what their service really answers. No VPN and no incomplete account details.

Paid use is blocked: [0010](../decisions/0010-free-first.md).

## Free models tried

OpenRouter lists 14 free models (read from its model list on 2026-12-23), all with tools. The account has no credit. OpenRouter's key page states 50 free requests a day; 20 a minute was not measured.

| Model                                | Context / output    | Pictures | Fixed JSON | Tried on 2026-12-23                                                                                                                                                                        |
| ------------------------------------ | ------------------- | -------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `nvidia/nemotron-3.5-super-vl:free`  | 1,000,000 / 131,072 | stated   | stated     | Tools work, two team runs ([results](../testing/team-evaluation.md)). Picture with fixed JSON: refused three times (503, the safety check of the service was unavailable), so not verified |
| `particle-ai/particle-1:free`        | 1,048,576 / 943,718 | stated   | stated     | Refused both tries: busy (429)                                                                                                                                                             |
| `google/gemma-4-31b-it:free`         | 262,144 / 32,768    | stated   | no (404)   | Tools: busy (429). Fixed JSON: no company offers it                                                                                                                                        |
| `granite4:7b-a1b-h`, our own machine | 32,768 set by us    | no       | not tried  | Tools work, 16 tokens a second on 4 processor cores. Not fit: after 6 calls no plan saved, 11 points instead of 24 and a made-up height of 5 m, both refused by the rules                  |
| `lfm2.5:8b`, our own machine         | 16,384 set by us    | no       | not tried  | No tool call: used 1,500 tokens thinking                                                                                                                                                   |

## Data and limits

| Provider   | Keeping and training                                                                                                                        | What our adapter does                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Ollama     | Nothing leaves the machine                                                                                                                  | Accepts private addresses only                                                                                                             |
| OpenRouter | Depends on the company behind each model. Its official list names those with zero retention, among them one for `qwen/qwen3-vl-8b-instruct` | Asks for zero retention and no training on every request; without such a company it refuses. Only `MAD_TEST_DATA=invented` leaves this out |
| Gemini     | Second hand: free use may improve Google's products and be read by people. Rules of paid use not read                                       | Never use a free key with real drawings                                                                                                    |
| OpenAI     | Second hand: no training by default, kept up to 30 days against abuse, zero retention on request                                            | Sends `store: false`                                                                                                                       |
| Groq       | Second hand, from its trust page: may be kept 30 days unless zero retention is switched on in the account                                   | Switch it on in the account first                                                                                                          |
| Anthropic  | The default model needs 30 days of keeping                                                                                                  | -                                                                                                                                          |

- Request limits per minute belong to each account and were not measured. A refusal for that reason costs nothing: the next engine is asked or the step waits.
- Drawings go only to engines in `MAD_CONFIDENTIAL_ENGINES`, which is the owner's decision.
- A server error after a request was sent counts as possibly charged. It is not repeated without a person.

## Settings per engine

`GEMINI_API_KEY`, `MAD_GEMINI_MODEL`, `MAD_GEMINI_PRICE` (`in/out`), `MAD_GEMINI_TASKS`, `MAD_GEMINI_VISION=yes`; the same with `GROQ`, `OPENAI` and `OPENROUTER`. They belong to the worker: [agent-worker.md](../engineering/agent-worker.md). Names that change their model, such as `…-latest`, are refused.

Anthropic also offers sign-in without a stored key from some clouds (Workload Identity Federation). Not in use.
