# First apartment pilot

One apartment, on the development system, with a drawing that is sanitized or that the owner has expressly allowed. No confidential client file. The state of the preparation is in [the evaluation](../testing/team-evaluation.md); this page is the procedure.

## What the owner supplies

| Input                          | Needed | If it is missing                                                                       |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------- |
| Architectural floor plan       | Yes    | No plan, quantities or 3D                                                              |
| Units and scale of the drawing | Yes    | Only written dimensions are used. Without them sizes are "estimated"; a DXF gives none |
| Net ceiling height, per room   | Yes    | No wall areas and no 3D walls                                                          |
| Scope: what is to be done      | Yes    | The lead asks                                                                          |
| Elevations and sections        | If any | Sill and door heights stay unknown                                                     |
| Electrical, water, AC drawings | If any | No points are entered; the report says so                                              |
| Finishing specification        | If any | Layers are proposals without thickness                                                 |
| Quotation, prices, budget      | If any | No total. A price needs a source, a date and a currency                                |

DXF is best, then PDF made from CAD, then a sharp scan. Files up to 8 MB. Remove client name, address, phone and title-block details first. Write down who allowed the use of the drawing and when.

## Conditions before the start

1. A backup of the production system was made and restored by the owner: [backup.md](backup.md). The pilot itself does not touch production.
2. An AI engine that passed the evaluation is connected. If it is outside the company, its provider has confirmed that MAD Group may use it: [ai-providers.md](../integrations/ai-providers.md).
3. The owner has allowed that engine to receive this drawing.
4. The limits are on: 5 USD per run, 20 USD per month.
5. An engineer is named who compares the result with the drawing. The answer key is written **before** the run: rooms, sizes, doors, windows and points counted by hand.

## The eleven steps

| #   | Step                        | In the system                                                       | Accepted when                                                                      |
| --- | --------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1   | Take in the documents       | New Studio file, drawings added in tab MAD ENGINEER                 | Every file opens and is listed with number and revision                            |
| 2   | Architectural analysis      | Architect saves the 2D plan                                         | All rooms, no invented one; every written dimension within 2 %; all doors, windows |
| 3   | Assign the specialists      | Lead gives out the tasks                                            | Only disciplines with a basis start; the others are "blocked" with a reason        |
| 4   | Coordinate                  | Dependencies, conflict check, further rounds                        | All results rest on the same plan version; open conflicts are listed               |
| 5   | Check drawing and geometry  | CAD specialist, `check_model`                                       | No blocking geometry problem                                                       |
| 6   | First 2D and 3D             | Tabs 2D plan and 3D model                                           | The engineer finds the same rooms and openings as on the drawing                   |
| 7   | Materials                   | Products specialist, company library only                           | Every product exists in the library; no technical value without a source           |
| 8   | Quantities                  | Calculated by the system from the plan                              | Areas agree with the hand calculation within 2 %                                   |
| 9   | Cost                        | Calculated by the system from documented prices                     | Every item without a price is named; currencies are never added together           |
| 10  | Independent quality review  | Quality specialist, a different engine where there is one           | Its findings are answered. It does not replace step 11                             |
| 11  | Unified report and a person | Button "Download the unified report", then decisions in master file | The engineer has checked each value and approved or rejected it                    |

## The unified report

An HTML file that opens in any browser and prints to PDF. It keeps apart: verified facts (only what a person approved in the master file), what AI read from drawings, what was calculated, AI proposals, assumptions, and points for a qualified engineer. Each value carries its method, source, specialist and state. An AI result is always "proposed, not approved".

## Stop the pilot when

- a value appears as fact without a source, or a room, price or technical value is invented;
- data goes to an engine that was not allowed;
- the cost shown differs from the provider's own bill.

## Afterwards

Fill in the table of [the evaluation](../testing/team-evaluation.md) with the answer key of step 5: right, wrong, missing and invented, time and cost. Decide about a second apartment from that, not from the impression of the report.
