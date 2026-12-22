---
name: architectural-drawing-analysis
description: Use when a drawing (PDF, scan or photo of a plan, section, elevation, electrical, plumbing or HVAC sheet) has to be read for rooms, dimensions, openings, symbols, revision or conflicts between sheets.
---

# Architectural drawing analysis

Read what the sheet states. A dimension that is not written on the drawing is not a dimension.

Keep client drawings in `work/` (ignored by git). The repository is public.

## Steps

1. Triage the file:
   `python3 .claude/skills/architectural-drawing-analysis/scripts/inspect_pdf.py FILE.pdf`
   It reports sheet size, extractable text, scans and printed scale notes. For DXF or IFC use the cad-bim-integration skill.
2. Render each sheet and look at it: `pdftoppm -r 150 -png FILE.pdf work/sheet`, then read the image. Crop and re-render at 300 dpi where text is small.
3. Record the title block: drawing number, title, discipline, revision, date, scale, prepared / checked / approved by. These match the columns of `fs_drawings`.
4. List rooms with the written length, width, height and openings. Copy figures exactly, then convert to metres in a separate column.
5. Check the figures: do partial dimensions add up to the overall one? Does the stated area equal length x width? Report differences; do not correct them.
6. With several sheets, compare the same room across them and list conflicts with both sheet numbers and revisions.

## Scaling from the image

Only when the user asks, and only if the sheet has a graphic scale bar or a written dimension to calibrate on. A printed "1:50" is not enough, because the PDF may have been resized. Mark the result `needs_confirmation` and state the calibration used.

## Result

Room table (name, L, W, H, openings, sheet and revision, status), title block table, conflicts, unreadable areas. For rooms, `measure_source` is `from_drawing`; use `site_survey` only for measurements taken on site.

An "approved" drawing needs a named approver. Never infer approval from a stamp you cannot read.
