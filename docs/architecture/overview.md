# System overview

Checked against the code on 2026-12-22.

```
Browser ──► Cloudflare Worker (src/server.ts, TanStack Start SSR + server functions)
   │              │
   │              └─► Supabase with the user's token, or the service role for user management only
   └────────────────► Supabase directly (Postgres through RLS, Auth, Storage, Realtime)
```

Most screens talk to Supabase straight from the browser. The database decides what each person may read or write.

## Hosts

| Host                | Serves                                         |
| ------------------- | ---------------------------------------------- |
| `madgroup.tech`     | Marketing site (`/` redirects to `/site.html`) |
| `www.madgroup.tech` | 301 to the apex                                |
| `app.madgroup.tech` | ERP                                            |

The redirects are in `src/server.ts`. The Worker build comes from Nitro (`bun run build` writes `.output/`); there is no `wrangler` file in the repository. Cloudflare Workers Builds deploys on push to `main` (its check appears on the commits). It also builds other branches; the first such build, on 2026-12-22, failed and did not change the live site. The log is only in the Cloudflare dashboard. Build variables and domains are set in the Cloudflare dashboard, not in the code.

## Frontend

- 35 screens in `src/routes`: public (`index`, `setup`, `proposal.$token`), ERP modules in `_authenticated/`, and 13 admin files in `_authenticated/admin/`.
- `src/components/`: `ui/` (shadcn), `admin/` (shared CRUD: `AdminCrud`, `DataTable`, `EntityDrawer`, `ConfirmDrawer`), `studio/`, and shell and domain parts.
- `src/lib/`: domain logic (ledger, payments, quotations, stock, workflow), `i18n.tsx`, `auth.tsx`, `realtime.ts`.
- `src/integrations/supabase/` is generated. Do not edit.

## Server code

There is no separate API. Nine server functions exist:

| File                          | Functions                                                    | Guard                                                                              |
| ----------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `src/lib/users.functions.ts`  | List, create, update, activate, delete users, reset password | Signed in and `super_admin`; uses the service role                                 |
| same                          | First-admin setup and its status                             | `BOOTSTRAP_SETUP_TOKEN`, closed when unset                                         |
| `src/lib/studio.functions.ts` | `fetchCatalogFeed`                                           | `super_admin` or `engineering_supervisor`; public https only, size and time capped |

One server route, `/lovable/email/transactional/preview`, is protected by `LOVABLE_API_KEY`. `src/start.ts` adds CSRF protection to server functions. `src/lib/security-headers.ts` sets the headers; the full content policy is still report-only.

## Authentication and roles

Supabase Auth with email and password; no self sign-up by design. One role per user in `user_roles`.

| Role                      | Home         | Modules in the menu (`src/components/app-shell.tsx`)                                                                   |
| ------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `super_admin`             | `/dashboard` | Everything, including Admin                                                                                            |
| `accountant`              | `/dashboard` | Ledger, change orders, quotations, studio (read, prices), payouts, labor, petty cash, CRM, suppliers, materials, legal |
| `engineering_supervisor`  | `/dashboard` | Development, finishing, ledger, change orders, studio, labor, petty cash, CRM, suppliers, materials                    |
| `site_engineer`           | `/finishing` | Dashboard, finishing, field, petty cash, materials                                                                     |
| `contractor`, `craftsman` | `/field`     | Field, materials, payouts (own)                                                                                        |
| `client`                  | `/portal`    | Portal for linked units                                                                                                |

The menu only hides links. Enforcement is in RLS (see [database.md](database.md)). `permission_overrides` can remove a module from a role, never add one.

## AI

The application calls no AI provider. `LOVABLE_API_KEY` is used only by the email code, and no email template is registered, so the app sends no email. The agents in `.claude/` are development tools (see [agents.md](agents.md)).
