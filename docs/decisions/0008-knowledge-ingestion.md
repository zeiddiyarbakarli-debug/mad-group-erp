# 0008: Files are read by the database's own queue and one Edge Function

- Status: accepted for development; production needs the owner's approval
- Date: 2026-12-23

## Context

Uploaded files must be read in the background, also after the browser is closed. The site runs on a Cloudflare Worker without a scheduler or a privileged database key, and it should stay that way.

## Decision

- A trigger on `storage.objects` queues every new file, whatever screen uploaded it.
- `pg_cron` runs `kn_kick()` each minute. It calls the Edge Function `knowledge` through `pg_net`, once per waiting file, at most five a minute.
- The function works only with a one-time pass that the database issues and that expires after five minutes. No shared secret is stored, and JWT checking is therefore off for it.
- Reading uses plain code (`unpdf`, `fflate`, our own DXF and IFC text reader). No AI and no outside service receives a file.
- Text is visible to whoever may open the file itself: the policies ask `storage.objects`, so access is stated in one place.
- Values found by pattern (price, size, date, power, IP rating, warranty) are "unverified" until a person decides with a note.

## Alternatives

- Reading in the browser: stops when the page closes, and the result could be forged.
- A queue on Cloudflare: needs a new paid product and a privileged key outside Supabase.
- `pgmq`: a table with a unique key already prevents duplicates and shows the state on screen.
- Embeddings: they need a model provider. Word search in Arabic and English comes first.

## Consequences

- Two extensions (`pg_cron`, `pg_net`) and one Edge Function become part of the system.
- Scans and pictures are marked "no readable text" until a vision model or OCR is approved. DWG needs a licence or a DXF export.
- Rollback: `select cron.unschedule('knowledge')`, delete the function, run `database/rollback/knowledge.sql`. Uploaded files stay. The wider list of allowed file types also stays.
