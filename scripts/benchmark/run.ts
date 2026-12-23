/**
 * Measures AI engines on the invented sheets in data/.
 *
 *   bun scripts/benchmark/run.ts --list
 *   MAD_OLLAMA_URL=http://127.0.0.1:11434 MAD_OLLAMA_MODEL=qwen3-vl:4b bun scripts/benchmark/run.ts --engine ollama
 *   bun scripts/benchmark/run.ts --engine anthropic --max-usd 3     (a paid engine never runs without --max-usd, nor without MAD_PAID_APPROVED)
 *   bun scripts/benchmark/run.ts --engine ollama --gate      (four questions, ends at the first failure)
 *   bun scripts/benchmark/run.ts --report
 *
 * Results go to work/benchmark/, which git ignores. Settings are those of the gateway: docs/engineering/mad-engineer.md.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { engines, highestCost } from "@/lib/agent/gateway.server";
import { EngineError, type Engine, type ModelRequest } from "@/lib/agent/engines/types";
import { CASES, SYSTEM, type Case } from "./cases";
import { report } from "./report";
import { judge, LIMIT, readAnswer, type Outcome } from "./score";

const DATA = join(import.meta.dirname, "data");
const OUT = join(process.cwd(), "work", "benchmark");
/**
 * What the team cannot work without: openings, symbols, dimensions, finding an error. An engine that fails here fails
 * the evaluation of the whole team too, which takes hours.
 */
const GATE = ["plan-dimensions", "plan-openings", "services-count", "quotation-check"];
export type RunFile = {
  engine: string;
  model: string;
  place: "local" | "external";
  /** What the engine may receive in the application. The benchmark itself sends public data only. */
  allowedData: string;
  dataset: string;
  date: string;
  /** Not run, for example because the spending limit was reached. */
  skipped: string[];
  memory: { ramGb: number; gpuGb: number } | null;
  outcomes: Outcome[];
};

/** Changes with every sheet, question or expected answer, so results of different sets are never compared. */
export const datasetRevision = () => {
  const h = createHash("sha256").update(SYSTEM).update(JSON.stringify(CASES));
  for (const f of readdirSync(DATA).sort()) h.update(f).update(readFileSync(join(DATA, f)));
  return h.digest("hex").slice(0, 12);
};

export const requestOf = (c: Case): ModelRequest => ({
  system: SYSTEM,
  schema: c.schema,
  messages: [
    {
      role: "user",
      content: [
        ...(c.image
          ? [
              {
                type: "image" as const,
                source: {
                  type: "base64" as const,
                  media_type: "image/png" as const,
                  data: readFileSync(join(DATA, `${c.image}.png`)).toString("base64"),
                },
              },
            ]
          : []),
        {
          type: "text" as const,
          text: `${c.ask}\nAnswer with JSON only, with the fields ${Object.keys(c.expect).join(", ")}.`,
        },
      ],
    },
  ],
});

/** One call per case and repeat, no second tries. Stops before a call that could pass the spending limit. */
export async function measure(
  e: Engine,
  o: {
    maxUsd: number;
    repeat: number;
    cases?: Case[];
    least?: number;
    log?: (line: string) => void;
  },
) {
  const outcomes: Outcome[] = [];
  const skipped: string[] = [];
  let spent = 0;
  let broken: string | null = null;
  for (let run = 1; run <= o.repeat; run++)
    for (const c of o.cases ?? CASES) {
      const req = requestOf(c);
      const worst = highestCost(e, req);
      const why = broken
        ? broken
        : c.image && !e.can.vision
          ? "sees no pictures"
          : worst > 0 && spent + worst > o.maxUsd
            ? "spending limit"
            : null;
      if (why) {
        skipped.push(`${c.id} #${run}: ${why}`);
        continue;
      }
      const start = performance.now();
      let problem: string | null = null;
      let reply = null;
      try {
        reply = await e.call(req);
        spent += reply.cost;
      } catch (x) {
        const err = x instanceof EngineError ? x : new EngineError("internal", false);
        problem = err.problem;
        if (err.maybeBilled) spent += worst;
        // A wrong key or an empty account fails the same way every time.
        if (["key", "credit", "policy"].includes(err.problem)) broken = `stopped: ${err.problem}`;
      }
      const ms = Math.round(performance.now() - start);
      if (broken) {
        skipped.push(`${c.id} #${run}: ${broken}`);
        continue;
      }
      const answer = reply && readAnswer(c, reply);
      const { score, ...tally } = judge(c, answer);
      if (score < (o.least ?? 0)) broken = `stopped: ${c.id} below ${o.least}`;
      outcomes.push({
        case: c.id,
        category: c.category,
        run,
        valid: !!answer,
        problem: problem ?? (answer ? null : "unusable answer"),
        tally,
        score,
        answer,
        model: reply?.model ?? null,
        ms,
        tokensIn: reply ? reply.usage.input + reply.usage.cacheRead + reply.usage.cacheWrite : 0,
        tokensOut: reply?.usage.output ?? 0,
        cost: reply?.cost ?? 0,
      });
      o.log?.(
        `${c.id} #${run}  ${score.toFixed(2)}  ${(ms / 1000).toFixed(1)} s${problem ? `  ${problem}` : ""}`,
      );
    }
  return { outcomes, skipped };
}

async function ollamaMemory(url: string, model: string) {
  const res = await fetch(new URL("/api/ps", url)).catch(() => null);
  const list = res?.ok
    ? ((await res.json()) as { models?: { name: string; size: number; size_vram: number }[] })
    : null;
  const m = list?.models?.find((x) => x.name === model || x.name === `${model}:latest`);
  if (!m) return null;
  return { ramGb: (m.size - m.size_vram) / 1e9, gpuGb: m.size_vram / 1e9 };
}

async function main() {
  const { values: a } = parseArgs({
    options: {
      engine: { type: "string" },
      "max-usd": { type: "string", default: "0" },
      repeat: { type: "string", default: "2" },
      gate: { type: "boolean" },
      list: { type: "boolean" },
      report: { type: "boolean" },
    },
  });
  if (a.report) {
    const files = readdirSync(OUT).filter((f) => f.endsWith(".json"));
    const runs = files.map((f) => JSON.parse(readFileSync(join(OUT, f), "utf8")) as RunFile);
    const target = join(OUT, "report.md");
    writeFileSync(target, report(runs));
    return console.log(target);
  }
  const maxUsd = Number(a["max-usd"]);
  const repeat = Number(a.repeat);
  if (!(maxUsd >= 0) || !Number.isInteger(repeat) || repeat < 1 || repeat > 5)
    throw new Error("--max-usd must be 0 or more, --repeat 1 to 5");
  const { ready, states } = engines(process.env);
  if (a.list || !a.engine) {
    for (const s of states)
      console.log(s.id.padEnd(12), s.ready ? `ready  ${s.model}` : `off    ${s.why}`);
    return;
  }
  const e = ready.find((x) => x.id === a.engine);
  if (!e) throw new Error(`${a.engine} is not set up. See --list.`);
  if (!e.free && !maxUsd)
    throw new Error("This engine costs money. State the limit with --max-usd.");
  if (a.gate) {
    const cases = GATE.map((id) => CASES.find((c) => c.id === id)!);
    const g = await measure(e, { maxUsd, repeat: 1, cases, least: LIMIT, log: console.log });
    const passed = !g.skipped.length && g.outcomes.every((x) => x.score >= LIMIT);
    console.log(passed ? "PASSED: go on with the whole benchmark" : "NOT PASSED: stop here");
    process.exitCode = passed ? 0 : 1;
    return;
  }
  const { outcomes, skipped } = await measure(e, { maxUsd, repeat, log: console.log });
  const date = new Date().toISOString();
  const file: RunFile = {
    engine: e.id,
    model: e.model,
    place: e.place,
    allowedData: e.data,
    dataset: datasetRevision(),
    date,
    skipped,
    memory: e.id === "ollama" ? await ollamaMemory(process.env["MAD_OLLAMA_URL"]!, e.model) : null,
    outcomes,
  };
  mkdirSync(OUT, { recursive: true });
  const name = `${e.id}-${e.model}-${date}`.replace(/[^\w.-]+/g, "_");
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(file, null, 1));
  if (skipped.length) console.log(`Not run:\n  ${skipped.join("\n  ")}`);
  console.log(join(OUT, `${name}.json`));
}
if (process.argv[1]?.endsWith("benchmark/run.ts"))
  main().catch((x: unknown) => {
    console.error(x instanceof Error ? x.message : x);
    process.exit(1);
  });
