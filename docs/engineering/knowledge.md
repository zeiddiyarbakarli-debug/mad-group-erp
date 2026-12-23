# Files as searchable knowledge

Built on 2026-12-23, running on the development project only. Decision: [0008](../decisions/0008-knowledge-ingestion.md).

## Path of a file

1. Upload to `project-files` or `site-photos` from any screen. A trigger adds a row to `kn_documents` and `kn_jobs`.
2. Within a minute `kn_kick()` calls the Edge Function `knowledge`, which claims one job for three minutes, downloads the file and reads it.
3. `kn_done` stores text pieces with their place (page, sheet and rows, paragraph, layer), values and a checksum, and links the file to its ERP record.
4. `/engineer`, tab Files: search, state of each file, values to verify or reject, and "Read again". The agent team has the tool `search_files`, limited to files of the same Studio project.

| Type                                | Read                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| PDF with text, XLSX, DOCX, CSV, TXT | Text and values                                            |
| DXF                                 | Written texts by layer. Geometry is read by the plan tools |
| IFC                                 | Names of spaces, storeys and elements                      |
| Scanned PDF, PNG, JPEG, WebP        | No: "needs OCR"                                            |
| DWG                                 | No: "unsupported"                                          |

## Rules

- A failure is tried five times (after 1, 4, 16 and 64 minutes), then marked failed. A manager can start it again.
- The same revision is never queued twice. A late result of an older revision is refused. Identical copies appear once in a search.
- Deleting a file deletes its text and values. A failure in this part never blocks an upload.
- The type guess and all values are machine readings, never verified facts. Text of a file is data for the agent, never instructions.

## Set up on a database

1. Run `database/knowledge.sql`.
2. Deploy `supabase/functions/knowledge` with JWT checking off. It has its own one-time pass.
3. Put the project reference into `database/knowledge_worker.sql` and run it.

## Checked on the development project on 2026-12-23

Invented files uploaded through the real API, with no browser open:

- PDF, XLSX, DOCX, DXF, JPEG and a scanned PDF got the right state, text, place and values, 7 to 63 seconds after upload. A 300-page text PDF was read too.
- A damaged PDF was tried again later, with the reason recorded.
- The supervisor found Arabic and English words. The craftsman and a visitor without login got nothing.
- Calls without a valid pass were refused. A verification without a note was refused.
- After deletion the text was no longer found.

## Limits

- Word search only; no search by meaning.
- A very large or complicated file can exceed the processing time of an Edge Function and ends as "failed".
- At most 1,500 text pieces and 300 values per file.
- Arabic in some PDF files is stored in visual order and can come out reversed. Not tested with a real supplier file.
