# 0002: Who owns the database schema

Date: 2026-12-22. Status: **proposed, needs the owner**.

## Context

- `AGENTS.md` (written by Lovable) says schema changes must be made in Lovable, and `SECURITY.md` describes settings in Lovable Cloud.
- Production runs on a separate Supabase project. Request logs show `app.madgroup.tech` using it, and `scripts/site/site.js` points to it.
- The committed `.env` and `supabase/config.toml` still point to the Lovable backend. A fresh checkout run with `bun run dev` therefore uses a different database from production. The live site's code contains the Supabase project, so its values must come from outside the repository, most likely Cloudflare build variables (not verified).
- Later SQL was applied straight to production, and some of those migrations are not saved in the repository.

The risk: a change made in Lovable goes to the wrong database, or a deploy without the build variables connects the live site to the old one.

## Options

|         | A. Supabase project is the source                                    | B. Return to Lovable Cloud  |
| ------- | -------------------------------------------------------------------- | --------------------------- |
| Work    | Export missing migrations, update `.env`, `AGENTS.md`, `SECURITY.md` | Move data and settings back |
| Lovable | Usable for screens, not for schema                                   | Fully usable                |
| Risk    | Low: matches production today                                        | High: data migration        |

## Recommendation

Option A, plus a separate Supabase project or branch for development, so that local work never touches production data.

## Until decided

Leave `.env` and `supabase/config.toml` as they are. Do not ask Lovable for schema changes. Follow `docs/architecture/database.md`.
