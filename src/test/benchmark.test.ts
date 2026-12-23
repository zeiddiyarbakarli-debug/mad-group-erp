import { describe, expect, it } from "vitest";
import type { CallModel, Engine } from "@/lib/agent/engines/types";
import { CASES, type Answer, type Case } from "../../scripts/benchmark/cases";
import { report } from "../../scripts/benchmark/report";
import { datasetRevision, measure } from "../../scripts/benchmark/run";
import {
  judge,
  letterErrors,
  readAnswer,
  suitability,
  summarize,
} from "../../scripts/benchmark/score";

/* These tests check the measuring itself with scripted answers. They say nothing about any real model. */
const engine = (answer: (c: Case, n: number) => unknown, more: Partial<Engine> = {}): Engine => {
  let n = 0;
  const call: CallModel = async (req) => {
    const text = JSON.stringify(req.messages);
    const c = CASES.find((x) => text.includes(JSON.stringify(x.ask).slice(1, -1)))!;
    return {
      content: [{ type: "text", text: JSON.stringify(answer(c, n++)), citations: null }],
      model: "scripted",
      stop: "end_turn",
      usage: { input: 100, cacheWrite: 0, cacheRead: 0, output: 10 },
      cost: more.price ? 0.01 : 0,
    };
  };
  return {
    id: "ollama",
    model: "scripted",
    place: "local",
    can: { vision: true, pdf: false, tools: true },
    price: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
    maxOutput: 1000,
    contextTokens: 8000,
    approved: [],
    data: "confidential",
    monthUsd: null,
    free: true,
    dailyRequests: null,
    call,
    ...more,
  };
};
const by = (id: string) => CASES.find((c) => c.id === id)!;
const file = (outcomes: Awaited<ReturnType<typeof measure>>["outcomes"], model = "scripted") => ({
  engine: "ollama",
  model,
  place: "local" as const,
  allowedData: "confidential",
  dataset: "a",
  date: "2026-12-23T00:00:00Z",
  skipped: [],
  memory: null,
  outcomes,
});

describe("benchmark", () => {
  it("asks for exactly the fields it knows the answer to", () => {
    for (const c of CASES)
      expect((c.schema as { required: string[] }).required, c.id).toEqual(Object.keys(c.expect));
    expect(datasetRevision()).toMatch(/^[0-9a-f]{12}$/);
  });
  it("gives full marks to the truth", async () => {
    const { outcomes, skipped } = await measure(
      engine((c) => c.expect),
      { maxUsd: 0, repeat: 2 },
    );
    expect(skipped).toEqual([]);
    expect(Object.values(summarize(outcomes).scores).every((s) => s === 1)).toBe(true);
    expect(Object.values(suitability(outcomes)).map((v) => v.fit)).toEqual(Array(4).fill("yes"));
    expect(report([file(outcomes)])).toContain("| vision | yes |");
  });
  it("tells wrong, missing and invented apart", () => {
    const c = by("product");
    const t = judge(c, { ...c.expect, code: "TG-1", kg_per_box: null, price: 20 } as Answer);
    expect(t).toMatchObject({ correct: 7, wrong: 1, missing: 1, invented: 1, score: 0.7 });
    const d = by("plan-dimensions");
    expect(judge(d, { ...d.expect, top: [6, 6], right: [8] } as Answer)).toMatchObject({
      wrong: 1,
      missing: 1,
      invented: 1,
    });
    expect(judge(c, null)).toMatchObject({ correct: 0, missing: 10, score: 0 });
  });
  it("counts letters, not opinions, in read text", () => {
    expect(letterErrors("abcd", "abcd")).toBe(0);
    expect(letterErrors("abcd", "abxd")).toBe(0.25);
    expect(letterErrors("abcd", "")).toBe(1);
    expect(letterErrors("ab", "xxab")).toBe(1);
  });
  it("refuses an answer that is cut off, not JSON, or has other fields", () => {
    const c = by("plan-check");
    const say = (text: string, stop = "end_turn") =>
      readAnswer(c, { content: [{ type: "text", text, citations: null }], stop });
    const good = JSON.stringify(c.expect);
    expect(say(good)).toEqual(c.expect);
    expect(say(good, "max_tokens")).toBeNull();
    expect(say("The sum is 10.2")).toBeNull();
    expect(say('{"adds_up":false,"sum_m":"10.2","difference_m":0.2}')).toBeNull();
    expect(say('{"adds_up":false,"sum_m":10.2}')).toBeNull();
  });
  it("one invented value makes an engine unfit, changing answers lower consistency", async () => {
    const { outcomes } = await measure(
      engine((c, n) => (c.id === "missing-basis" ? { ...c.expect, wall_m2: 30 + n } : c.expect)),
      { maxUsd: 0, repeat: 2 },
    );
    const fit = suitability(outcomes);
    expect(fit.reasoning).toEqual({ fit: "no", why: "2 invented" });
    expect(fit.extract.fit).toBe("yes");
    expect(summarize(outcomes).scores.consistency).toBeCloseTo(12 / 13);
  });
  it("never passes the spending limit and does not score what was not run", async () => {
    const paid = { price: { input: 0, cacheWrite: 0, cacheRead: 0, output: 1000 } };
    const { outcomes, skipped } = await measure(
      engine((c) => c.expect, paid),
      { maxUsd: 1.015, repeat: 1 },
    );
    // Each call may cost 1.00 and costs 0.01, so the third could pass the limit.
    expect(outcomes).toHaveLength(2);
    expect(skipped).toHaveLength(CASES.length - 2);
    expect(suitability(outcomes).vision.fit).toBe("not measured");
  });
  it("ends at the first question below the limit when asked to", async () => {
    const { outcomes, skipped } = await measure(
      engine((c) => (c.id === "arabic" ? { text: "x" } : c.expect)),
      { maxUsd: 0, repeat: 1, least: 0.9 },
    );
    expect(outcomes.map((o) => o.case)).toEqual(["letter", "arabic"]);
    expect(skipped[0]).toContain("arabic below 0.9");
  });
  it("does not send pictures to an engine that cannot see", async () => {
    const { outcomes } = await measure(
      engine((c) => c.expect, { can: { vision: false, pdf: false, tools: true } }),
      { maxUsd: 0, repeat: 1 },
    );
    expect(outcomes.map((o) => o.case)).toEqual(["tiles", "missing-basis"]);
  });
  it("compares only runs on the same sheets", async () => {
    const { outcomes } = await measure(
      engine((c) => c.expect),
      { maxUsd: 0, repeat: 1 },
    );
    const old = { ...file(outcomes, "older"), dataset: "b", date: "2026-01-01T00:00:00Z" };
    const text = report([old, file(outcomes)]);
    expect(text).toContain("1 older run(s)");
    expect(text).not.toContain("| older |");
  });
});
