import { ROUTE_KINDS } from "@/lib/agent/engines/types";
import { CATEGORIES } from "./cases";
import type { RunFile } from "./run";
import { suitability, summarize } from "./score";

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
const share = (v: number | null | undefined) => (v == null ? "-" : `${(v * 100).toFixed(0)} %`);

/** The newest run of every model, on the newest set of sheets only. */
export function report(runs: RunFile[]) {
  const sorted = [...runs].sort((a, b) => b.date.localeCompare(a.date));
  const dataset = sorted[0]?.dataset;
  const seen = new Set<string>();
  const use = sorted.filter((r) => {
    const key = `${r.engine}:${r.model}`;
    if (r.dataset !== dataset || seen.has(key)) return false;
    return !!seen.add(key);
  });
  if (!use.length) return "# Benchmark\n\nNo results yet.\n";
  const sums = use.map((r) => summarize(r.outcomes));
  const fits = use.map((r) => suitability(r.outcomes));
  const names = use.map((r) => r.model);
  const line = (label: string, f: (i: number) => string) => [label, ...use.map((_, i) => f(i))];
  const old = sorted.filter((r) => r.dataset !== dataset).length;
  return `# Benchmark

Sheets: ${dataset}. Invented drawings and documents with known answers. A good result here does not prove that a model reads real drawings; it only decides whether a trial with real ones is worth it.

## Runs

${table(
  ["", ...names],
  [
    line("Engine", (i) => `${use[i]!.engine}, ${use[i]!.place}`),
    line(
      "Answered by",
      (i) => [...new Set(use[i]!.outcomes.flatMap((o) => o.model ?? []))].join(", ") || "-",
    ),
    line("Date", (i) => use[i]!.date.slice(0, 16)),
    line("Most sensitive data allowed", (i) => use[i]!.allowedData),
    line("Answers / not run", (i) => `${use[i]!.outcomes.length} / ${use[i]!.skipped.length}`),
  ],
)}

## Scores

${table(
  ["Category", ...names],
  CATEGORIES.filter((c) => c !== "latency" && c !== "cost").map((c) =>
    line(c, (i) => share(sums[i]!.scores[c])),
  ),
)}

## Errors, time and cost

${table(
  ["", ...names],
  [
    line("Correct values", (i) => String(sums[i]!.tally.correct)),
    line("Wrong or extra (false positive)", (i) => String(sums[i]!.tally.wrong)),
    line("Missing (false negative)", (i) => String(sums[i]!.tally.missing)),
    line("Invented", (i) => String(sums[i]!.tally.invented)),
    line("Letter errors in Arabic and English text", (i) => share(sums[i]!.tally.letterErrors)),
    line("Latency: median / slowest", (i) =>
      [sums[i]!.medianMs, sums[i]!.slowestMs].map((v) => `${(v / 1000).toFixed(1)} s`).join(" / "),
    ),
    line("Memory: RAM / GPU", (i) => {
      const m = use[i]!.memory;
      return m ? `${m.ramGb.toFixed(1)} / ${m.gpuGb.toFixed(1)} GB` : "-";
    }),
    line("Tokens in / out", (i) => `${sums[i]!.tokensIn} / ${sums[i]!.tokensOut}`),
    line("Cost per task / total", (i) =>
      [sums[i]!.costPerCase, sums[i]!.cost].map((v) => `${v.toFixed(4)} USD`).join(" / "),
    ),
  ],
)}

## Suitable for

"Yes" means every needed category reached 90 % and nothing was invented. These limits are our own.

${table(
  ["Work", ...names],
  ROUTE_KINDS.map((k) =>
    line(k, (i) => {
      const v = fits[i]![k];
      return v.why ? `${v.fit} (${v.why})` : v.fit;
    }),
  ),
)}
${old ? `\n${old} older run(s) used other sheets and are left out.\n` : ""}`;
}
