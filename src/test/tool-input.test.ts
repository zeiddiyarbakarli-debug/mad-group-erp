import { describe, expect, it } from "vitest";
import { LEAD_TOOLS } from "@/lib/agent/team";
import { AGENT_TOOLS, runTool } from "@/lib/agent/tools";

/* A small model really sent this shape: capitals in the keys and no "revises". */
const task = (over: Record<string, unknown> = {}) => ({
  key: "Plan_A01",
  agent: "architect",
  title_ar: "رسم المخطط",
  instructions: "Draw the plan from A-01",
  depends_on: [],
  ...over,
});
const ctx = () => {
  const given: { key: string; brief: { revises: string | null }; depends_on: string[] }[] = [];
  return {
    given,
    tasks: [],
    roundsLeft: 1,
    log: () => {},
    assign: (t: typeof given) => given.push(...t),
  };
};
const run = (c: ReturnType<typeof ctx>, tasks: unknown[]) =>
  runTool(c as never, LEAD_TOOLS, "assign_tasks", { tasks });

describe("input of small models", () => {
  it("reads a left-out field as unknown and keys without regard to capitals", async () => {
    const c = ctx();
    const r = await run(c, [
      task(),
      task({ key: "Points", agent: "electrical", depends_on: ["PLAN_A01"] }),
    ]);
    expect(r.isError).toBe(false);
    expect(c.given[0]).toMatchObject({ key: "plan_a01", brief: { revises: null } });
    expect(c.given[1]!.depends_on).toContain("plan_a01");
  });
  it("still refuses a missing field that is needed", async () => {
    const r = await run(ctx(), [task({ instructions: undefined })]);
    expect(r.isError).toBe(true);
    expect(r.content).toContain("instructions");
  });
  it("finds a drawing by the number on the sheet, and by id among several revisions", async () => {
    const id = "d0000000-0000-4000-8000-000000000001";
    const row = { id, file_path: "x.png", mime_type: "image/png", file_size: 10 };
    const asked: string[] = [];
    const db = (rows: unknown[]) => {
      const q = {
        select: () => q,
        eq: (column: string) => (asked.push(column), q),
        then: (ok: (v: unknown) => void) => ok({ data: rows, error: null }),
      };
      return { from: () => q };
    };
    const view = (rows: unknown[], drawing_id: string) =>
      runTool({ ...ctx(), db: db(rows), fsId: "f" } as never, AGENT_TOOLS, "view_drawing", {
        drawing_id,
      });
    expect((await view([row], "A-01")).content).toEqual([{ type: "mad_drawing", id }]);
    expect(asked[0]).toBe("drawing_number");
    expect((await view([row, row], "A-01")).content).toContain("use the id");
    await view([row], id);
    expect(asked).toContain("id");
  });
  it("does not turn a wrong value into an unknown one", async () => {
    const r = await runTool(ctx() as never, AGENT_TOOLS, "view_drawing", { drawing_id: 7 });
    expect(r.isError).toBe(true);
  });
});
