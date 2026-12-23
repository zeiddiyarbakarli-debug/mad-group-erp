# Integrations

State on 2026-12-22, from a Claude Code cloud session. "Tested" means a real call succeeded. Repeat the test before relying on a line.

## Used by the application

| Service            | Purpose                           | State                                                                                                               |
| ------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Supabase           | Database, auth, storage           | In production                                                                                                       |
| Cloudflare Workers | Hosting, deploy on push to `main` | In production; last build check on `main` succeeded                                                                 |
| Lovable            | Editor, sync with GitHub          | Connected to the repository; screens only, not the database ([0002](../decisions/0002-database-source-of-truth.md)) |
| Lovable email      | Transactional email               | Code present, no template registered: sends nothing                                                                 |
| Supplier feed      | CSV or JSON product import        | Built, no supplier configured                                                                                       |

## Available to Claude Code

| Priority                                                  | Tool                          | State                                                                                                                      |
| --------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| GitHub                                                    | `gh api`                      | Tested: read. Issues, pull requests and checks reachable                                                                   |
| Filesystem                                                | Built in                      | Tested                                                                                                                     |
| Web search                                                | `WebSearch`                   | Tested                                                                                                                     |
| Reading web pages                                         | `web-fetch` agent             | Tested                                                                                                                     |
| Browser                                                   | Playwright with Chromium      | Tested on the local app                                                                                                    |
| Live site                                                 | `curl` or browser             | Tested: `madgroup.tech` and `app.madgroup.tech` answer. Both are allowed in the cloud environment                          |
| Database                                                  | Supabase connector            | Tested: schema, migrations, advisors, logs, read-only SQL, documentation search. Has write access to production: ask first |
| CAD/BIM files                                             | Local scripts for DXF and IFC | Tested with generated files, not yet with a real project file                                                              |
| Figma, Linear, Notion                                     | Connectors                    | Tested: identity or context read only                                                                                      |
| Asana, Slack, Canva, Mobbin, 21st, Better Design, Taskaid | Connectors                    | Listed as connected, not tested                                                                                            |

## Needs configuration

| Service                    | Why                                                         | What to do                                                                                                                                                                                   |
| -------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare                 | Read deploys, build variables, DNS and logs                 | Add the Cloudflare connector in Claude's connector settings and sign in                                                                                                                      |
| Library documentation      | Current docs for TanStack, Supabase and others              | Optional: add the Context7 connector                                                                                                                                                         |
| Autodesk Product Help      | Help articles only, no file access                          | Optional                                                                                                                                                                                     |
| Autodesk Platform Services | View or convert DWG and RVT                                 | Needs an account, credentials and a decision. No connector for it was found in the registry search                                                                                           |
| Rendering or image service | Photoreal visuals                                           | None chosen                                                                                                                                                                                  |
| AI providers in the app    | MAD ENGINEER gateway: Anthropic, Ollama, OpenRouter, OpenAI | None connected in the app. Ollama with Qwen3-VL was tried in the development container ([benchmark](../testing/benchmark.md)); the others have no key and were tested against stand-ins only |
| Intercom                   | -                                                           | Setup incomplete. Not needed by this project                                                                                                                                                 |

No `.mcp.json` is committed: connectors are set per user in Claude, and an untested server entry would only look like a working one.
