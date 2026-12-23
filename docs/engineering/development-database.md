# Development database

`bun run dev` and Cloudflare branch previews must never use the live database. Decision: [0004](../decisions/0004-development-database.md).

**State on 2026-12-22:** the project `mad-group-erp-dev` (`ztmtxuiwmosyqtqzcfij`, eu-west-1, Free plan) exists and `.env.development` points to it. Setup is complete: the schema matches the repository and production, sign-ups are off, and one test user per role exists. A Free project pauses after about a week without use; resume it in the Supabase dashboard.

## How it works

| Run                                  | Database                                                          |
| ------------------------------------ | ----------------------------------------------------------------- |
| `bun run dev`                        | `.env.development`; stops if empty or if it is the live one       |
| Cloudflare build of any other branch | `.env.development`, even if Cloudflare holds live build values    |
| Cloudflare build of `main`           | Live                                                              |
| `bun run build` on your computer     | Live values from `.env`: use it to check the build only           |
| Unit tests                           | None (a dead local address)                                       |
| `site.html` on `madgroup.tech`       | Live                                                              |
| `site.html` on any other address     | Development; if empty, built-in texts and the form shows an error |

The check is `scripts/dev/database-guard.ts`, called by `vite.config.ts` and tested in `src/test/database-guard.test.ts`. The `workers.dev` address of the live Worker counts as "any other address" for `site.html`.

## Cloudflare previews

A push to any branch other than `main` runs `npx wrangler preview` in Cloudflare. That command needs a `previews` block, which `vite.config.ts` adds only to those builds: the live Worker's settings do not change. The block holds the three public development values and the agent's trial limit (20 USD a month). Previews inherit no variables or secrets from the live Worker.

The agent needs one secret, `ANTHROPIC_API_KEY`: in Cloudflare open the Worker, Settings, Variables and secrets, switch to **Previews Base** and add it as a secret. Only previews created after that receive it, so an existing branch needs a new branch name.

Preview links are public by default. Creating users inside a preview does not work, because it has no secret key.

## Create it once

1. Done. In Supabase, create a new project named `mad-group-erp-dev` in the same region. Never reuse the live project's password.
2. Done. Put its project id, URL and **publishable** key in `.env.development`, then run `python3 scripts/build-site.py`.
3. Done. Build the schema and invented data. Easiest, without a password: write one file, then paste it into the SQL editor of `mad-group-erp-dev` and run it. It worked only if the result says `SETUP COMPLETE` with 72 tables.

   ```bash
   mkdir -p work && bash scripts/dev/setup-dev-db.sh --print > work/dev-setup.sql
   ```

   Or from a terminal with `psql`. The address is under Connect > Session pooler. It holds the database password, so keep it out of files and chat.

   ```bash
   read -rs DEV_DATABASE_URL && export DEV_DATABASE_URL
   ```

   ```bash
   bash scripts/dev/setup-dev-db.sh
   ```

   Both ways refuse a database that already has tables. The script also refuses the live project and any address that does not match `.env.development`.

4. Done. In the new project, turn off public sign-ups. Create test users such as `admin@dev.example` (full list in `database/dev/test_roles.sql`), then run that file in the SQL editor.
5. Reading files in the background needs one more file with the project's address: [knowledge](knowledge.md). Done on this project.
6. Done. Compare the schema: run `scripts/dev/schema-fingerprint.sql` there and compare it with `bash scripts/dev/db-test.sh --fingerprint`.

Creating users from inside the app needs the development project's secret key. Put it in `.env.development.local`, which git ignores. Never put the live key there.

## Keep it in step

Changes move one way: SQL file in `database/`, `scripts/dev/schema-files.sh`, `db-test.sh`, development, owner's approval, production. Never copy live data into development: it holds client and money records. To start again, delete the development project or its schema and repeat step 3.
