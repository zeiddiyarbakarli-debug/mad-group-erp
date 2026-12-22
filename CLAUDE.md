# MAD Group ERP

Internal ERP for MAD Group (real estate development and interior finishing, Marota City, Damascus), a Finishing Studio for design and proposals, and the public marketing site. One repository, one Cloudflare Worker, one Supabase project.

**Start here:** [docs/roadmap/STATUS.md](docs/roadmap/STATUS.md) says what works, what is missing and what comes next.

## Stack

TanStack Start (React 19, file routes in `src/routes`), Tailwind 4 with shadcn/Radix, TanStack Query, Supabase (Postgres with RLS, Auth, Storage), Cloudflare Workers through Nitro. Package manager: **bun** (`bun.lock`).

```bash
bun install --frozen-lockfile
bun run dev
bash scripts/dev/verify.sh            # types, tests, skill tools, lint on changed files
bash scripts/dev/verify.sh --build --db   # plus production build and the access-rule suite
```

## Workflow

1. Inspect before changing: read the code and the matching document below.
2. Work on a branch. Significant changes go through a pull request, opened when the owner asks for it.
3. **A push or merge to `main` deploys the live site.** Never do it without the owner's explicit approval.
4. Never rewrite pushed history: Lovable syncs with this repository (`AGENTS.md`).
5. Before committing run `verify.sh` (`--db` for SQL, `--build` for dependencies, routes or config) and read the whole diff.
6. In the same commit update `CHANGELOG.md` and the affected document. Costly choices get a record in `docs/decisions/`.
7. Run `npx prettier --write` only on files you changed, never on `src/integrations/**` (generated).
8. Rollback: revert the commit through a pull request. SQL needs its own reverse script, so write it before applying.

## Hard rules

- **The repository is public.** No secrets, client drawings, price lists, product images, client data or unfixed weaknesses in it. Working files go in `work/` (ignored by git).
- Never invent specs, prices, dimensions, brands, statistics or contact data. A price needs a source and a date. Unknown values stay "needs confirmation".
- USD and SYP are never mixed, summed or converted without a manually entered rate.
- Access is enforced in the database (RLS), not in the screen. Do not edit auth, permissions, RLS, `drizzle/` or `supabase/migrations/` from the app side (`AGENTS.md`, `SECURITY.md`). Never give `anon` a policy that calls `has_role`.
- The database is the Supabase project in `.env`, never Lovable Cloud ([0002](docs/decisions/0002-database-source-of-truth.md)). `bun run dev` uses only the development database in `.env.development` and stops otherwise; never bypass that check ([setup](docs/engineering/development-database.md)).
- Changing the production database needs the owner's approval for that specific change.
- Money, task status, client links and stage templates change only through their database functions (list in `AGENTS.md`).
- No `alert()` or `confirm()`. Every text has Arabic and English: `t()` in `src/lib/i18n.tsx`, or `s()` in `src/lib/studio.ts` for the Studio.
- Generated images are always labelled illustrative and never shown as real projects.
- The marketing site is generated: edit `scripts/site/*`, then run `python3 scripts/build-site.py`. Never edit `public/site.html` by hand.

## Interface essentials

- The name is **MAD Group**. Use `<BrandLogo>` / `<BrandMark>`; never redraw the logo.
- Tokens only (`src/styles.css`), no hard-coded palette colors. Orange `#E86A28` is for primary buttons and active states only.
- One card style (`card-surface`), no gradients, hover movement or heavy shadows. One primary action per page, in the header.
- Arabic RTL first: logical utilities (`ms-`, `pe-`, `start-`), never left/right. Numbers and codes stay `dir="ltr"`.

Full rules: [docs/engineering/ui-conventions.md](docs/engineering/ui-conventions.md).

## Where to read more

| Topic                                     | Document                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| System, modules, roles, deployment        | [docs/architecture/overview.md](docs/architecture/overview.md)                       |
| Database and how SQL reaches production   | [docs/architecture/database.md](docs/architecture/database.md)                       |
| Agents, skills and their handoff contract | [docs/architecture/agents.md](docs/architecture/agents.md)                           |
| Finishing Studio                          | [docs/engineering/finishing-studio.md](docs/engineering/finishing-studio.md)         |
| MAD ENGINEER                              | [docs/engineering/mad-engineer.md](docs/engineering/mad-engineer.md)                 |
| Development database                      | [docs/engineering/development-database.md](docs/engineering/development-database.md) |
| Marketing site and domains                | [docs/engineering/marketing-site.md](docs/engineering/marketing-site.md)             |
| Tests                                     | [docs/testing/README.md](docs/testing/README.md)                                     |
| External services and their tested state  | [docs/integrations/README.md](docs/integrations/README.md)                           |
| Decisions                                 | [docs/decisions/](docs/decisions/)                                                   |
| Roadmap                                   | [docs/roadmap/ROADMAP.md](docs/roadmap/ROADMAP.md)                                   |

Skills in `.claude/skills/` cover research, drawings, materials, comparison, quantities, BOQ, CAD/BIM, 3D, documentation, QA and auditing. Agents in `.claude/agents/` use them. Use an agent only when the owner asks for one or the task spans several disciplines.

## Keeping this file useful

Under 120 lines. Add a rule here only if every session needs it; details go in the documents above.
