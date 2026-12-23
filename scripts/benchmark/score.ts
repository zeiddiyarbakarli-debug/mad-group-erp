import type { ModelReply } from "@/lib/agent/engines/types";
import type { RouteKind } from "@/lib/agent/engines/types";
import { CASES, type Answer, type Case, type Category } from "./cases";

export type Tally = {
  correct: number;
  /** Given but not true: a wrong value, or an extra entry in a list. */
  wrong: number;
  /** In the sheet but not given. */
  missing: number;
  /** Given although the sheet does not state it. The worst kind of error here. */
  invented: number;
  /** Letters wrong per letter, only for running text. */
  letterErrors: number | null;
};
export type Outcome = {
  case: string;
  category: Category;
  run: number;
  valid: boolean;
  problem: string | null;
  tally: Tally;
  score: number;
  answer: unknown;
  model: string | null;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
};

const plain = (v: string) =>
  v
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[\s_]+/g, " ")
    .trim();
const same = (a: unknown, b: unknown) =>
  typeof a === "number" && typeof b === "number"
    ? Math.abs(a - b) < 0.005
    : typeof a === "string" && typeof b === "string"
      ? plain(a) === plain(b)
      : a === b;

/** Letters to insert, delete or change, per letter of the original. */
export function letterErrors(truth: string, given: string) {
  const [a, b] = [[...plain(truth)], [...plain(given)]];
  let row = b.map((_, i) => i + 1);
  a.forEach((x, i) => {
    let left = i + 1;
    let corner = i;
    row = b.map((y, j) => {
      const best = Math.min(left + 1, row[j]! + 1, corner + (x === y ? 0 : 1));
      corner = row[j]!;
      left = best;
      return best;
    });
  });
  return (b.length ? row.at(-1)! : a.length) / a.length;
}

const empty = (): Tally => ({ correct: 0, wrong: 0, missing: 0, invented: 0, letterErrors: null });

/** Compares one answer with the truth. An unusable answer counts every value as missing. */
export function judge(c: Case, answer: Record<string, unknown> | null): Tally & { score: number } {
  const t = empty();
  for (const [key, truth] of Object.entries(c.expect)) {
    const given = answer?.[key];
    if (Array.isArray(truth)) {
      const left = Array.isArray(given) ? [...(given as unknown[])] : [];
      for (const x of truth) {
        const i = left.findIndex((g) => same(x, g));
        if (i < 0) t.missing++;
        else {
          t.correct++;
          left.splice(i, 1);
        }
      }
      // An entry in a list that should be empty comes from nowhere; elsewhere it is a misreading.
      if (truth.length) t.wrong += left.length;
      else t.invented += left.length;
      if (!truth.length && answer && Array.isArray(given) && !given.length) t.correct++;
    } else if (!answer || given === undefined) t.missing++;
    else if (c.prose?.includes(key)) {
      const rate = letterErrors(truth as string, typeof given === "string" ? given : "");
      t.letterErrors = rate;
      if (rate <= 0.02) t.correct++;
      else t.wrong++;
    } else if (truth === null) {
      if (given === null) t.correct++;
      else t.invented++;
    } else if (given === null) t.missing++;
    else if (same(truth, given)) t.correct++;
    else t.wrong++;
  }
  const all = t.correct + t.wrong + t.missing + t.invented;
  const score = t.letterErrors === null ? t.correct / all : Math.max(0, 1 - t.letterErrors);
  return { ...t, score };
}

type Shape = { required: string[]; properties: Record<string, { type: string | string[] }> };
/** The answer must be one JSON object with exactly the asked fields and types. */
export function readAnswer(c: Case, reply: Pick<ModelReply, "content" | "stop">): Answer | null {
  if (reply.stop !== "end_turn") return null;
  const text = reply.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const s = c.schema as Shape;
  const o = v as Record<string, unknown>;
  const typeOf = (x: unknown) => (x === null ? "null" : Array.isArray(x) ? "array" : typeof x);
  const ok =
    Object.keys(o).length === s.required.length &&
    s.required.every((k) => k in o && [s.properties[k]!.type].flat().includes(typeOf(o[k])));
  return ok ? (o as Answer) : null;
}

export type Summary = {
  scores: Partial<Record<Category, number>>;
  tally: Tally;
  medianMs: number;
  slowestMs: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  costPerCase: number;
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function summarize(outcomes: Outcome[]): Summary {
  const scores: Summary["scores"] = {};
  for (const c of new Set(outcomes.map((o) => o.category)))
    scores[c] = mean(outcomes.filter((o) => o.category === c).map((o) => o.score));
  if (outcomes.length) scores.json = mean(outcomes.map((o) => (o.valid ? 1 : 0)));
  // Consistency: how often a repeat gives the same answer as the first try. Being wrong twice counts as equal.
  const pairs = CASES.flatMap((c) => {
    const [first, ...rest] = outcomes.filter((o) => o.case === c.id);
    return rest.map((r) =>
      first!.valid && r.valid && JSON.stringify(r.answer) === JSON.stringify(first!.answer) ? 1 : 0,
    );
  });
  if (pairs.length) scores.consistency = mean(pairs);
  const total = (k: "correct" | "wrong" | "missing" | "invented") =>
    outcomes.reduce((n, o) => n + o.tally[k], 0);
  const letters = outcomes.flatMap((o) => o.tally.letterErrors ?? []);
  const ms = outcomes.map((o) => o.ms).sort((a, b) => a - b);
  const sum = (f: (o: Outcome) => number) => outcomes.reduce((n, o) => n + f(o), 0);
  const cost = sum((o) => o.cost);
  return {
    scores,
    tally: {
      correct: total("correct"),
      wrong: total("wrong"),
      missing: total("missing"),
      invented: total("invented"),
      letterErrors: letters.length ? mean(letters) : null,
    },
    medianMs: ms[Math.floor(ms.length / 2)] ?? 0,
    slowestMs: ms.at(-1) ?? 0,
    tokensIn: sum((o) => o.tokensIn),
    tokensOut: sum((o) => o.tokensOut),
    cost,
    costPerCase: outcomes.length ? cost / outcomes.length : 0,
  };
}

/** Our own starting limits, not a standard. An engine that invents values is not fit for anything. */
const NEEDS: Record<RouteKind, Category[]> = {
  extract: ["text", "ocr", "product", "json"],
  vision: ["plan", "rooms", "openings", "dimensions", "symbols", "legend", "json"],
  reasoning: ["reasoning", "errors", "json"],
  review: ["errors", "reasoning", "consistency", "json"],
};
export const LIMIT = 0.9;
export type Verdict = { fit: "yes" | "no" | "not measured"; why: string };
export function suitability(outcomes: Outcome[]): Record<RouteKind, Verdict> {
  const { scores } = summarize(outcomes);
  const verdict = (kind: RouteKind): Verdict => {
    const needs = NEEDS[kind];
    const open = needs.filter((c) => scores[c] === undefined);
    const low = needs.filter((c) => (scores[c] ?? 1) < LIMIT);
    const invented = outcomes
      .filter((o) => needs.includes(o.category))
      .reduce((n, o) => n + o.tally.invented, 0);
    if (invented) return { fit: "no", why: `${invented} invented` };
    if (low.length) return { fit: "no", why: `below ${LIMIT}: ${low.join(", ")}` };
    if (open.length) return { fit: "not measured", why: `no result: ${open.join(", ")}` };
    return { fit: "yes", why: "" };
  };
  return {
    extract: verdict("extract"),
    vision: verdict("vision"),
    reasoning: verdict("reasoning"),
    review: verdict("review"),
  };
}
