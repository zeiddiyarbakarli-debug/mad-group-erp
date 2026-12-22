# Development database

`bun run dev` and Cloudflare branch previews must never use the live database. Decision: [0004](../decisions/0004-development-database.md).

**State on 2026-12-22: prepared, but the development project does not exist yet.** Until it does, `bun run dev` and branch builds stop with "no development database is configured".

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

## Create it once

1. In Supabase, create a new project named `mad-group-erp-dev` in the same region. Never reuse the live project's password.
2. Put its project id, URL and **publishable** key in `.env.development`, then run `python3 scripts/build-site.py`.
3. Build the schema and invented data. The address is under Connect > Session pooler. It holds the database password, so keep it out of files and chat.

   ```bash
   read -rs DEV_DATABASE_URL && export DEV_DATABASE_URL
   ```

   ```bash
   bash scripts/dev/setup-dev-db.sh
   ```

   The script refuses the live project, any address that does not match `.env.development`, and any database that already has tables.

4. In the new project, turn off public sign-ups. Create test users such as `admin@dev.example` (full list in `database/dev/test_roles.sql`), then run that file in the SQL editor.
5. Compare the schema: run `scripts/dev/schema-fingerprint.sql` there and compare it with `bash scripts/dev/db-test.sh --fingerprint`.

Creating users from inside the app needs the development project's secret key. Put it in `.env.development.local`, which git ignores. Never put the live key there.

## Keep it in step

Changes move one way: SQL file in `database/`, `scripts/dev/schema-files.sh`, `db-test.sh`, development, owner's approval, production. Never copy live data into development: it holds client and money records. To start again, delete the development project or its schema and repeat step 3.
