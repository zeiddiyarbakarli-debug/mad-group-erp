# Database

Postgres 17 on Supabase. 65 tables in `public`, all with RLS, and 237 policies. On 2026-12-22 a rebuild from the repository gave the same table and policy counts as production. Definitions were not compared line by line.

## Groups

| Group                     | Tables                                                                                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| People and access         | `profiles`, `user_roles`, `unit_clients`, `permission_overrides`                                                                                                                                    |
| Development and execution | `projects`, `units`, `stages`, `tasks`, `task_costs`, `task_activity`, `snag_items`, `blueprints`, `blueprint_comments`, `site_photos`, `stage_templates` and children                              |
| Money                     | `payments`, `ledger_entries`, `change_orders`, `quotations` and children, `boq_*`, `contractor_extracts` and items, `supplier_bills`, `labor_logs`, `petty_cash_logs`, `payment_schedule_templates` |
| Operations                | `leads`, `lead_activities`, `suppliers`, `materials`, `stock_movements`, `material_requests`, `legal_documents`, `file_attachments`                                                                 |
| System                    | `audit_logs`, `notifications`, `app_settings`, `config_snapshots`, `sample_records`, `file_cleanup_queue`                                                                                           |
| Finishing Studio          | 15 `fs_*` tables                                                                                                                                                                                    |
| Marketing site            | `site_content`, `site_items`, `site_inquiries`                                                                                                                                                      |

## Access model

- Helper functions (`has_role`, `is_finance`, `can_access_unit`, `fs_can_read`, ...) are used inside policies.
- Multi-step or financial changes go through functions that check the role themselves and write the audit trail.
- Triggers protect paid money, ledger entries, issued proposal versions and the BOQ of an approved file from edits. A drawing cannot be marked approved without a named approver.
- Anonymous visitors can read published site content, insert a site inquiry, and call `fs_public_proposal` and `fs_client_respond` with a 64-character token. Nothing else is intended.

## Storage buckets

| Bucket           | Public | Content                                                          |
| ---------------- | ------ | ---------------------------------------------------------------- |
| `project-files`  | no     | Blueprints, documents, studio drawings under `studio/<file id>/` |
| `site-photos`    | no     | Progress photos                                                  |
| `studio-catalog` | no     | Product images                                                   |
| `studio-visuals` | yes    | Client-facing visuals, unguessable paths                         |
| `site-media`     | yes    | Marketing site images                                            |

## Where the SQL lives

| Place                                                   | Role today                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------- |
| `drizzle/migrations/0000`-`0008`                        | Foundation to phase 3, written by Lovable                      |
| `database/security_followup.sql`                        | Hardening after the access review                              |
| `database/site_*.sql`, `database/finishing_studio*.sql` | Later features, applied to production as Supabase migrations   |
| `supabase/migrations/`                                  | Two files covering the foundation only. **Not** a full history |

`scripts/dev/db-test.sh` rebuilds everything in the right order and is the reference for a new environment.

Known differences: production also has migrations for storage buckets, explicit API-role grants and imported settings that are not saved as files here. Apply order and history exist only in production.

## Changing the schema

`AGENTS.md` says Lovable owns the schema, while recent changes were applied directly to the production Supabase project. The rule is an open decision: [0002](../decisions/0002-database-source-of-truth.md). Until it is settled:

1. Write the SQL as a new file in `database/`, with its reverse script.
2. Add probes to `database/tests/` and add the file to `scripts/dev/db-test.sh`. The suite must pass.
3. Ask the owner to approve that change, then apply it as a named migration.
4. Check the security advisors and update this page.

`src/integrations/supabase/types.ts` is generated and does not include the `fs_*` tables, so `src/lib/studio.ts` keeps its own types.
