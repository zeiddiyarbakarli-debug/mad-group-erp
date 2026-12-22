# 0002: The Supabase project is the source of truth for the database

Date: 2026-12-22. Status: accepted by the owner on 2026-12-22.

## Context

Production ran on the owner's Supabase project, while the committed `.env`, `supabase/config.toml` and `AGENTS.md` still pointed to Lovable Cloud. A change could reach the wrong database, and a deploy without build variables would have connected the live site to the old one.

## Options considered

- **A. Keep the Supabase project** and align the repository. Low risk: it is what production uses.
- **B. Return to Lovable Cloud.** Needs a data migration.

## Decision

Option A.

## Done

- `.env` and `supabase/config.toml` point to the Supabase project. `.env` holds publishable values only.
- `AGENTS.md`, `SECURITY.md` and `CLAUDE.md` state the rule.
- The missing SQL is saved: `platform_setup.sql`, `finishing_studio_seed.sql`, `finishing_studio_snapshot_arrays.sql` in `database/`.
- A rebuild from the repository matches production in every table, constraint, trigger name, function, policy and API grant (`scripts/dev/schema-fingerprint.sql`).

## Consequences

- Lovable can still be used for screens, not for schema, users or data. If a Lovable sync changes `.env`, restore it.
- `bun run dev` opened production data. [0004](0004-development-database.md) replaces that with a separate development database.
- One production migration, the import of catalog and settings data from Lovable, is not in the repository, because it is business data and the repository is public. A new database needs that data from a backup.
- The old Lovable database is unused. The owner decides when to delete it, after checking that nothing in it is still needed.
