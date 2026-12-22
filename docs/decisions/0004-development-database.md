# 0004: A separate Supabase project for development

Date: 2026-12-22. Status: direction chosen by the owner; the project is not created yet.

## Context

After [0002](0002-database-source-of-truth.md) `bun run dev` used the live database, and a Cloudflare branch preview would have opened it on a public link.

## Options considered

- **A. Separate Supabase project.** Works for local, cloud and preview use. One more project to keep in step.
- **B. Supabase on each computer with Docker.** Free, but previews cannot reach it.
- **C. Supabase branches.** Needs a paid plan.
- **D. A second schema in the live project.** Shares users, files and keys, so it is not isolation.

## Decision

Option A, with invented data only. The app refuses to run outside a production build on the live database.

`.env` keeps the live public values: production builds need them, and Lovable may rewrite that file. `.env.development` overrides it, and the guard stops the run if that ever fails.

## Consequences

- Until the project exists, `bun run dev`, Cloudflare branch builds and Lovable's own preview stop with a clear message. **Create it before merging to `main`.**
- `site.html` on the live Worker's `workers.dev` address no longer reads live texts or sends enquiries. The domains are unaffected.
- Rollback: revert the commit. No database is involved.
