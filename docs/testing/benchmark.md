# Benchmark for AI engines

Decides whether an engine is worth a trial with real drawings, before `MAD_<ENGINE>_TASKS` approves it. Code: `scripts/benchmark/`. The measuring itself is tested with scripted answers.

## Contents

13 questions on 7 invented sheets with known answers: a floor plan, the same plan with a wrong dimension, a services plan with a legend, a product sheet, a quotation with an arithmetic error, Arabic and English text, and a letter.

| Category                          | Measured by                                                            |
| --------------------------------- | ---------------------------------------------------------------------- |
| text, ocr                         | Values from a letter; letters wrong in a mixed Arabic and English text |
| plan, rooms, openings, dimensions | The floor plan                                                         |
| symbols, legend                   | Counts per room; one symbol is missing from the legend on purpose      |
| product                           | Product sheet that states neither price nor warranty                   |
| errors                            | Wrong line and sum in the quotation; dimensions that do not add up     |
| reasoning                         | Tile and wall quantities; a question whose basis is missing            |
| json                              | Share of answers with exactly the asked fields and types, first try    |
| consistency                       | Share of repeats equal to the first answer                             |
| latency, cost                     | Median and slowest time, memory of a local model, tokens, USD per task |

Each value counts as correct, wrong, missing or **invented** (given although the sheet does not state it). One invented value makes an engine unfit for that work. Otherwise it needs 90 % in every category of that work. These limits are our own starting point.

## Use

```bash
bun scripts/benchmark/run.ts --list
MAD_OLLAMA_URL=http://127.0.0.1:11434 MAD_OLLAMA_MODEL=qwen3-vl:4b bun scripts/benchmark/run.ts --engine ollama
bun scripts/benchmark/run.ts --engine ollama --gate
bun scripts/benchmark/run.ts --engine anthropic --max-usd 3
bun scripts/benchmark/run.ts --report
```

- `--gate` asks the four questions the team cannot work without and ends at the first one below 90 %. Run it before the whole benchmark and before the [team evaluation](team-evaluation.md). The 4B model failed it after two minutes; the team evaluation had taken most of a day to show the same.
- A paid engine does not run without `--max-usd`. A call is made only if its highest possible cost still fits.
- Results go to `work/benchmark/`, which git ignores. Each run records engine, answering model, set of sheets, date, tokens, time, cost and the most sensitive data the engine may receive.
- `node scripts/benchmark/draw.cjs` redraws the sheets. Any change gives the set a new number, and the report compares only runs on the same set.

## Results of 2026-12-23

Qwen3-VL on Ollama 0.40.25, 4 processor cores, 15 GB memory, no graphics card, set of sheets `0a24479435d3`. Nothing left the machine.

|                         | 2B instruct | 4B instruct | 8B instruct  |
| ----------------------- | ----------- | ----------- | ------------ |
| Repeats                 | 2           | 2           | 1            |
| Letter (values)         | 100 %       | 67 %        | 83 %         |
| Arabic and English text | 100 %       | 100 %       | 100 %        |
| Product sheet           | 100 %       | 100 %       | 100 %        |
| Room names              | 54 %        | 100 %       | 100 %        |
| Dimensions              | 8 %         | 89 %        | 80 %         |
| Plan layout             | 38 %        | 63 %        | 88 %         |
| Legend                  | 50 %        | 75 %        | 75 %         |
| Doors and windows       | 33 %        | 0 %         | 33 %         |
| Counting symbols        | 7 %         | 40 %        | 47 %         |
| Finding errors          | 20 %        | 17 %        | 50 %         |
| Reasoning               | 33 %        | 71 %        | 71 %         |
| Usable JSON             | 100 %       | 100 %       | 100 %        |
| Same answer twice       | 100 %       | 92 %        | not measured |
| Invented values         | 8 of 180    | 2 of 164    | 2 of 83      |
| Median / slowest answer | 8 / 52 s    | 12 / 68 s   | 65 / 122 s   |
| Memory                  | 3.8 GB      | 6.0 GB      | 8.4 GB       |

- **Usable for a trial:** reading text and product sheets on our own machine. The report marks 2B as fit for `extract`, on three clean sheets only, so this is a reason for a trial with real scans, not an approval.
- **Not usable:** doors, windows, symbol counts, quantities and finding errors. All three sizes accepted the quotation's wrong line. 4B and 8B printed dimensions for the side that has none.
- No engine setting was changed because of this. Drawings stay with the approved engine, and people check its result.
- The default tags `qwen3-vl:2b` and so on reason at length first. The first question had no answer after 90 seconds at about 9 tokens a second, so the `-instruct` tags were used.
- The time of a repeat is shorter, because Ollama remembers the picture. The medians of 2B and 4B are therefore too favourable next to 8B.

## Limits

- Clean computer drawings are easier than scans and photos of real sheets. A high result is necessary, not sufficient.
- 13 questions show large differences between engines, not small ones.
