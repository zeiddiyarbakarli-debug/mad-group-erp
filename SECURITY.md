# Security

MAD Group is an internal ERP. Everything below is enforced in the database (Row Level Security), not in the browser.

## Reporting a problem
Do not open a public issue for a security problem. Contact the project owner directly.

## What the repository contains
- `.env` holds only the **publishable** Supabase key and project URL. These are public by design: they ship in the browser bundle and grant nothing without a signed-in user and a matching RLS policy.
- No `service_role` key, password or token is committed. Server-only secrets (service role, `LOVABLE_API_KEY`, `LOVABLE_CRON_SECRET`) live in Lovable Cloud Secrets.

## Settings that must be checked in Lovable Cloud (they are not in the code)
1. **Sign-ups disabled.** Users are created only by a Super Admin.
2. **Leaked-password protection on**, and minimum password length 10 or more.
3. **Email confirmation on** for any self-service flow you enable later.
4. Confirm the `/setup` page reports "already complete" (a Super Admin exists).

## Automated checks
- `database/tests/run.sh` rebuilds a scratch Postgres from every migration and runs ~380 role-based probes (7 roles, a second client, a signed-in user with no role). Run it against a scratch database only, never production.
- `src/test/security-headers.test.ts` covers the HTTP security headers.
