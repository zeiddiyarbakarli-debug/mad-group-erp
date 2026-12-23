<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Exception to the Lovable block: the database

The owner decided on 2026-12-22 that the database is the project's own Supabase project, the one in `.env`, not Lovable Cloud (`docs/decisions/0002-database-source-of-truth.md`). This replaces the "Database" and "Secrets" points above:

- Do not change the schema, users or data through Lovable: it would reach the old database.
- Schema changes follow `docs/architecture/database.md`. `drizzle/` and `supabase/migrations/` stay unedited, as history.
- Do not let a Lovable sync change `.env` or `supabase/config.toml` back.

## Exception to the Lovable block: the MAD ENGINEER agent

The Studio's agent calls Anthropic directly with the owner's own key, not Lovable's gateway (`docs/decisions/0006-agent-provider.md`). Only `src/lib/agent/engines/` may talk to a provider, and only `gateway.server.ts` decides which one (`docs/decisions/0007-ai-gateway.md`). The key is a secret of the team's worker and never reaches browser code. Runs change only through `me_agent_start`, `me_agent_say` and `me_agent_stop`; the other `me_*` functions of the team belong to the worker (`docs/decisions/0009-persistent-team-worker.md`).

## Architecture

- Send app emails only from feature-owned server code through `src/lib/email-templates/send-email.ts`; Lovable manages delivery and unsubscribe state, so never add an email queue or a generic browser-callable send endpoint.

- Keep ERP domain access in `src/lib`, route-level screens in `src/routes`, and reusable shell/domain UI in `src/components`; all persistent business data goes through Supabase with RLS, never browser storage.
- Model USD and SYP as separate amounts with an explicit currency on every financial row; never derive or overwrite one currency from the other without a manually entered FX rate.
- Use the seven-role `user_roles` table for authorization decisions and keep sensitive internal costs separate from client-readable operational rows.

- Build Super Admin content screens under `src/routes/_authenticated/admin/` from the shared `src/components/admin` pieces (`AdminCrud`, `DataTable`, `EntityDrawer`, `ConfirmDrawer`); why: one list/form/confirm behaviour everywhere and no browser dialogs.
- Change paid money, task status, client links and stage templates only through their database functions (`record_payment`, `reverse_payment`, `update_task_status`, `link_client_to_unit`, `apply_stage_template`); why: the rules and audit trail live in the database, not the screen.
- Every interface string goes through `t()` with an Arabic and English entry in `src/lib/i18n.tsx`; why: labels are overridable from Settings and the app is bilingual.
