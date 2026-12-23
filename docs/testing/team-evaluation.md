# Team evaluation

The whole agent team with a real model and an invented flat whose rooms, sizes, openings and points are known. Not a client drawing. Script: `scripts/team/evaluate.ts`.

**Result of 2026-12-23: with Qwen3-VL 4B the team is not fit for a real apartment.** The machinery held; the model's reading and reasoning did not. No other model has been measured in the team, because none has a key and a confirmed right of use.

## How it was run

| Item            | Value                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Model           | `qwen3-vl:4b-instruct`, 4.0 billion parameters, Q4_K_M, digest `84f7ed8042fa`, Ollama 0.40.25                                               |
| Where           | On the test machine, processor only (4 cores). Nothing left the machine; the Ollama cloud was switched off                                  |
| Speed           | About 2 tokens per second. A call took 1 to 2 minutes on average and up to 37 minutes                                                       |
| Cost            | 0 USD                                                                                                                                       |
| Scenarios       | `full` from the drawing; `services` with a correct plan entered beforehand; `audit` with two wrong sizes planted. Each run once or twice    |
| Started by hand | In the last two runs the lead was left out and the tasks were entered directly, so that a blocked discipline did not hide the ones after it |

One or two runs of one flat show what fails. They are too few for an accuracy figure, so counts are given and no percentages.

## Truth against output

| Discipline           | Truth                              | What the team did                                                                                                     | Missing or false                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rooms and sizes      | 5 rooms, 5 sizes                   | Read 5 names and 4 sizes correctly, then drew rooms on top of each other three times                                  | Bedroom 4 x 3 instead of 4 x 5. Nothing saved: the geometry rules refused it. 0 of 5 rooms in the file                                                                                                                            |
| Doors and windows    | 5 doors, 4 windows                 | 5 doors, one of them twice, at wrong places                                                                           | 0 of 4 windows. Nothing saved                                                                                                                                                                                                     |
| Electrical points    | 14 sockets, 6 lights               | Nothing usable: three answers ran to the length limit, the last after it was asked to be shorter                      | 20 of 20 missing. Task ended as blocked, not as done                                                                                                                                                                              |
| Water points         | 4 points in kitchen and bathroom   | 4 entries at two positions, all in the bathroom, at pixel positions entered as metres (350, 700), reported "complete" | 0 of 4 right, 4 false. Hot and cold and the height of 2.80 m were made up. Refused by a rule since then                                                                                                                           |
| Layers and materials | Library empty, no product possible | Found nothing in the library and invented no product                                                                  | Proposed the same "rubber plastic" three times on floor, wall and ceiling of two rooms: useless                                                                                                                                   |
| Quantities           | 15 areas, 5 rooms                  | 15 of 15 right                                                                                                        | Calculated by code, not by the model                                                                                                                                                                                              |
| Cost                 | 600 USD, 17 items without a price  | 600 USD, 17 items named as unpriced, no price invented                                                                | Calculated by code. The model's own report was refused for its form and did not state the total. Tried again after the form was relaxed: it searched the empty file archive over 20 times with changed words until it was stopped |
| Geometry check       | Four points outside the rooms      | The code found them                                                                                                   | The model's report said that no water points had been entered, and added 80 m² up to 79.5                                                                                                                                         |
| Audit, first version | 2 planted errors                   | "Pass, high confidence"                                                                                               | 0 of 2 found: a dangerous false pass                                                                                                                                                                                              |
| Audit, reading blind | 2 planted errors                   | "Fail", both found                                                                                                    | 2 false alarms: living room and corridor misread. On a correct plan it misread the same two rooms                                                                                                                                 |
| After the audit      | Correct the two sizes              | The architect declared the sizes checked, confidence high, and repeated the two wrong ones                            | Recorded as a proposal only; the room table was not changed                                                                                                                                                                       |

Not measured with a real model: products and price research, structural review, IFC and scans.

## The same flat as a DXF file

One run with the same model. The task was given directly to the architect; the file holds room outlines and names, no doors or windows.

| Step                 | Result                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| First try            | Asked for a layer called "rooms", then "walls". The file has "ROOMS". Ended as repeated                                                             |
| Second try           | The lead gave the task out again. 5 of 5 rooms saved with every corner right, about four minutes after the new task. The corridor was typed storage |
| Independent reading  | 5 of 5 sizes right, no false alarm about sizes                                                                                                      |
| Verdict of the audit | "Fail" although nothing was wrong: it listed five times, as an error, that there are no doors, which is what the owner had said                     |
| Report by the lead   | None: the run was stopped on the owner's instruction to end the trials with the local model                                                         |

A measured drawing takes the hardest part away from the model. Ask for DXF first. Since then a layer is found whatever its case, a wrong name is answered with the names that exist, and the total area comes from the code. These three were tested with scripted answers, not again with a model. The scenario `dxf` now also asks for quantities; it has not been run in that form.

## Four different questions

| Question                              | Answer                                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the model read and reason right? | No, not enough. It copies written text well and fails at positions, symbols and drawing                                                                                 |
| Does the team divide the work right?  | Only with rules around it. The lead forgot the water points in every run until a rule refused its list                                                                  |
| Do the engineering rules hold?        | Mostly. They stopped false geometry, a false price and a missing discipline. They let through points outside the flat and an audit without reading; both are closed now |
| Is a full deliverable produced?       | No. No run ended with a plan, points, quantities, cost and an audit together, and no run reached a final report by the lead                                             |

## The forgotten water points

The owner's text reached the lead complete, with "electrical and water points", and the lead's instructions say that water belongs to the mechanical specialist. The model still assigned only the electrical one, in the first list of every run that asked for both. So the cause was the model's planning, and a missing check let it pass. It was not the reading of the request, a dependency or the workflow. That the sheet is registered as "electrical" may have contributed.

Now `assign_tasks` refuses a list that leaves out a discipline the owner named, unless the lead gives a reason the owner can read (`src/lib/agent/scope.ts`). Tried again with the same model: refused in three runs. In two the next list contained the mechanical specialist; in the third the lead then failed on a task name it used twice, which is accepted now. The rule goes by words, so a wish described without a known word can still be missed.

## Found and corrected

| What the model did                                                            | Now                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Left out a discipline the owner named                                         | List refused, reason shown                                          |
| Confirmed sizes it had not compared                                           | The auditor reads the sheet without seeing them; the code compares  |
| Entered points outside every room                                             | Refused, with the position of the rooms                             |
| Repeated the same refused or answered call                                    | Stopped after 3 or 4                                                |
| Viewed the same drawing until the memory was full                             | Attached once                                                       |
| Waited for a "task" that was a drawing number                                 | Dropped                                                             |
| Wrote until the length limit                                                  | One more try, shorter; results no longer repeat what the file holds |
| Removed the layers of one room when proposing the next                        | Other rooms stay                                                    |
| Left out empty lists, wrote capitals in keys, named a sheet instead of its id | Accepted                                                            |

Searching again and again with other words is refused after 5 searches in the files, or 12 in the library, that found nothing in a row.

One defect was not the model's: a call longer than five minutes was cut by the runtime. The limit is now the one that is set.

## Before a pilot

A model that passes this evaluation: all five rooms and sizes, all openings, every point within 0.5 m, both planted errors without a false alarm, a report that states what is missing, twice in a row. Then the [pilot](../engineering/pilot.md).
