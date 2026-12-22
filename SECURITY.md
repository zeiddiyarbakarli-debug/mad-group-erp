# Security

MAD Group is an internal ERP. Everything below is enforced in the database (Row Level Security), not in the browser.

## Reporting a problem

Do not open a public issue for a security problem. Contact the project owner directly.

## What the repository contains

- `.env` (live) and `.env.development` (development) hold only the **publishable** Supabase key and project URL. These are public by design: they ship in the browser bundle and grant nothing without a signed-in user and a matching RLS policy.
- No `service_role` key, password or token is committed. Server-only secrets (service role, `LOVABLE_API_KEY`, `LOVABLE_CRON_SECRET`) live in the hosting secrets (Cloudflare Worker), never in the repository.

## Settings that must be checked in the Supabase dashboard (they are not in the code)

The database is the project's own Supabase project since 2026-12-22 (`docs/decisions/0002-database-source-of-truth.md`), so the old Lovable Cloud settings no longer protect it.

1. **Sign-ups disabled.** Users are created only by a Super Admin.
2. **Leaked-password protection on**, and minimum password length 10 or more.
3. **Email confirmation on** for any self-service flow you enable later.
4. Confirm the `/setup` page reports "already complete" (a Super Admin exists).

## Automated checks

- `database/tests/run.sh` rebuilds a scratch Postgres from every migration and runs ~380 role-based probes (7 roles, a second client, a signed-in user with no role). Run it against a scratch database only, never production.
- `src/test/security-headers.test.ts` covers the HTTP security headers.

## Round 2 (Lovable scanner findings)

- **First-admin setup is closed by default.** `/setup` works only when the secret `BOOTSTRAP_SETUP_TOKEN` (16+ random characters) is set in the hosting secrets, and the setup key is typed on the page. Remove the secret once the first Super Admin exists.
- **Signed file/photo links** now last 2 minutes (they were 5-10).
- **Database:** run `database/security_followup.sql` again (it is safe to re-run). It limits role lookups to the caller (staff excepted), makes the `project-files` storage rule self-contained, stops deactivated users editing their profile, removes dynamic SQL from `attachment_access`, and makes petty-cash expenses wait for approval when no limit is configured.
- Still manual in the Supabase dashboard: turn off public sign-ups and turn on leaked-password protection.
