# Benchmark for AI engines

Decides whether an engine is worth a trial with real drawings, before `MAD_<ENGINE>_TASKS` approves it. Code: `scripts/benchmark/`. **No real model has been measured yet.** The measuring itself is tested with scripted answers.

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
bun scripts/benchmark/run.ts --engine anthropic --max-usd 3
bun scripts/benchmark/run.ts --report
```

- A paid engine does not run without `--max-usd`. A call is made only if its highest possible cost still fits.
- Results go to `work/benchmark/`, which git ignores. Each run records engine, answering model, set of sheets, date, tokens, time, cost and the most sensitive data the engine may receive.
- `node scripts/benchmark/draw.cjs` redraws the sheets. Any change gives the set a new number, and the report compares only runs on the same set.

## Limits

- Clean computer drawings are easier than scans and photos of real sheets. A high result is necessary, not sufficient.
- 13 questions show large differences between engines, not small ones.
