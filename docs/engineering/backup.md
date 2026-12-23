# Backup and restore

Two scripts in `scripts/backup/`, for a trusted computer with Python 3 and the PostgreSQL 17 tools. A backup counts only after a restore: `backup.py` alone never proves that the data can come back.

## What a backup holds

| Part                                                                                             | In the backup                                        |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Database: `public`, `auth` (users with their password hashes), `storage` records, migration list | `database/full.dump`                                 |
| Storage files, every bucket                                                                      | `storage/`, with sizes and checksums in the manifest |
| Server version, extensions, scheduled jobs, realtime tables, public sign-in settings             | `database/configuration.json`                        |
| What each user could see in each table, and a hash of every definition and table                 | `inventory.json`, used by the restore                |
| Secrets, API keys, Edge Function code and secrets, dashboard settings, Cloudflare                | **No.** Code is in the repository; the rest by hand  |

A backup contains personal data. Keep it encrypted, outside this repository, in two places.

## Make one

```bash
python3 scripts/backup/backup.py live
```

`dev` and `local` work the same way. It only reads. It asks for the session pooler string, the database password and a secret key, shows none of them and stores none of them. Continue only if the report says PASS.

## Restore it

1. Create a new, empty Supabase project, or start a local one with the Supabase CLI.
2. Run the command below. It asks for the new project's connection, never the old one's.
3. Continue only if it ends with `PASS`.
4. By hand: Edge Functions and their secrets, the scheduled jobs listed in `configuration.json`, sign-in settings, then the app's address and keys.

```bash
python3 scripts/backup/restore.py <backup folder>
```

It refuses the live and the development project, a target that has tables, users or files, and a backup with a changed byte. A failed restore can leave a half-filled target: delete that project and start again with a new one.

After loading it compares definitions, rows by content hash, file records, every file downloaded again, all references, and the number of rows each user may see.

## Rehearsal of 2026-12-23

Only the development project and two local Supabase stacks were used. The data is invented; five invented files were added first, because development had none.

| Step                                                                               | Result                                                                                     |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Hosted development project exported over HTTPS                                     | 1,732 definitions, 116 tables, 699 rows, 5 files; every file matched its recorded checksum |
| Its rows and files put into a separate local Supabase, schema from the repository  | PASS: 1,381 definitions, 111 tables, 5 files, 0 broken references, 213 permission counts   |
| `backup.py local` on that stack                                                    | PASS                                                                                       |
| `restore.py` into a second, empty Supabase                                         | PASS: 1,381 definitions, 113 tables, 5 files, 0 broken references, 213 permission counts   |
| Sign-in in the restored project                                                    | Supervisor and accountant open a private file; craftsman, client and a visitor are refused |
| One changed byte in the backup; a target that is not empty                         | Refused, nothing changed                                                                   |
| Damage on purpose after the restore: amount, deleted project, open table, one file | All four found                                                                             |

Repeated the same day after the restore script and the agent's tables had changed, with the invented evaluation data in the database and nothing writing to it:

| Step                                                                                   | Result                                                                                                 |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `backup.py local`                                                                      | PASS in 4 seconds: 122 tables, 1,187 rows, 17 files, every checksum right                              |
| `restore.py` into a new, empty Supabase                                                | PASS in 4 seconds: 1,430 definitions, 115 tables, 17 files, 0 broken references, 236 permission counts |
| The agent's runs, tasks, steps and calls                                               | All there; the worker's address is empty, so a copy starts nothing by itself                           |
| One changed byte in the dump, one in the inventory, one file missing, target not empty | All four refused; the target stayed empty after the damaged backups                                    |
| Damage after the restore: amount, deleted project, open table, one file                | All found, with the 3 broken references the deleted project left                                       |
| Sign-in and files                                                                      | Same as above                                                                                          |

This second rehearsal used the local database only. The hosted development project was not exported again.

**Not covered by the rehearsal**

- `backup.py dev` against the hosted project over its database port: that needs the database password, which was not available. The hosted export used a temporary function instead, now switched off.
- The live project. Its own backup and restore still have to be run by the owner.
- Large volumes. The live files are far more than five.
