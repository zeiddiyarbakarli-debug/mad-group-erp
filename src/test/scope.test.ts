import { describe, expect, it } from "vitest";
import { named, uncovered } from "@/lib/agent/scope";
import { LEAD_TOOLS } from "@/lib/agent/team";
import { runTool } from "@/lib/agent/tools";

/* The message and the list of the evaluation of 2026-12-23: the lead forgot the water points. */
const MESSAGE =
  "شقة تجريبية مخترعة. المطلوب: ارسموا المخطط من اللوحة A-01 بكل الغرف والأبواب والشبابيك، وأدخلوا نقاط الكهرباء والمياه الظاهرة في اللوحة E-01، واقترحوا طبقات التشطيب من مكتبة المواد إن وجدت، واحصروا الكميات، واجمعوا الكلفة من الأسعار الموثقة فقط.";
const GIVEN = ["architect", "electrical", "interior", "quantities", "cost"];
const who = (x: { by: string[] }[]) => x.map((y) => y.by[0]);

describe("disciplines the owner named", () => {
  it("notices the forgotten water points and nothing else", () => {
    expect(uncovered([MESSAGE], GIVEN)).toEqual([{ by: ["mechanical"], word: "مياه" }]);
    expect(uncovered([MESSAGE], [...GIVEN, "mechanical"])).toEqual([]);
  });
  it("ignores what the owner excludes and words that only look alike", () => {
    expect(who(named(["لا ترسموا شيئاً ولا تغيروا الكهرباء. دققوا الأبعاد"]))).toEqual([]);
    expect(who(named(["القيمة الصحيحة هي 4 م وسعر الصرف غير مطلوب"]))).toEqual([]);
    expect(who(named(["Do not draw anything. Check the water supply"]))).toEqual(["mechanical"]);
  });
  it("refuses the incomplete list, and accepts it with the specialist or with a stated reason", async () => {
    const send = async (agents: string[], not_needed?: unknown) => {
      const log: { k: string }[] = [];
      let assigned: string[] = [];
      const ctx = {
        ...{ tasks: [], roundsLeft: 3, owner: [MESSAGE] },
        log: (k: string) => log.push({ k }),
        assign: (t: { agent: string }[]) => (assigned = t.map((x) => x.agent)),
      };
      const tasks = agents.map((agent) => ({
        ...{ key: agent, agent, title_ar: "عمل", instructions: "Do the work asked for." },
        depends_on: [],
      }));
      const r = await runTool(ctx as never, LEAD_TOOLS, "assign_tasks", { tasks, not_needed });
      return { ...r, assigned, kinds: log.map((x) => x.k) };
    };
    const bad = await send(GIVEN);
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain('mechanical ("مياه")');
    expect(bad.assigned).toEqual([]);
    expect((await send([...GIVEN, "mechanical"])).assigned).toContain("mechanical");
    const left = await send(GIVEN, [{ agent: "mechanical", reason: "Done by another firm" }]);
    expect(left.isError).toBe(false);
    expect(left.kinds).toContain("left_out");
  });
});
