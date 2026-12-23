import type { Engine, ModelReply } from "@/lib/agent/engines/types";
import type { Gateway } from "@/lib/agent/gateway.server";

/**
 * A stand-in for a paid AI provider: fixed answers, a set waiting time and a price, without calling anybody.
 * It proves that work survives a closed page and a lost worker, never that an answer is good.
 * Development only: `runForever` and `runTicket` take it as `gateway`, and nothing in the application uses it.
 */
/** Who is asked shows in the tools offered. Without imports, so the file also runs as part of an Edge Function. */
const personOf = (tools: { name: string }[] = []) => {
  const has = (name: string) => tools.some((t) => t.name === name);
  if (has("assign_tasks")) return "lead";
  if (has("submit_review")) return "quality";
  return has("save_plan") ? "architect" : "specialist";
};
const TEAM = ["architect", "structural", "quantities"];
const task = (agent: string) => ({
  key: agent,
  agent,
  title_ar: `تجربة ${agent}`,
  instructions: "Rehearsal.",
  depends_on: [],
  revises: null,
});
const corners = [
  [0, 0],
  [5, 0],
  [5, 4],
  [0, 4],
];
const room = {
  ...{ id: "rehearsal", name_ar: "غرفة تجربة", kind: "living", corners, height_m: null },
  ...{ dimension_basis: "estimated", evidence: "rehearsal" },
};
const common = { summary_ar: "تجربة تشغيل", confidence: "low" };
const result = {
  ...{ ...common, status: "partial", outputs: [], assumptions: [], missing: ["تجربة تشغيل فقط"] },
  ...{ needs_engineer: [], conflicts: [] },
};

function next(who: string, turn: number, base: number): [string, unknown] | string {
  if (turn === 0) return ["read_project", {}];
  if (who === "lead")
    return turn === 1 ? ["assign_tasks", { tasks: TEAM.map(task) }] : "تقرير تجربة التشغيل";
  if (who === "architect" && turn === 1)
    return ["save_plan", { base_version: base, rooms: [room], openings: [] }];
  if (who === "quality" && turn === 1)
    return ["read_sheet", { rooms: [], doors: null, windows: null }];
  if (who === "quality") return ["submit_review", { ...common, verdict: "pass", findings: [] }];
  return ["submit_result", result];
}

export function rehearsal(seconds: number, onCall?: (who: string, turn: number) => void): Gateway {
  const engine: Engine = {
    ...{ id: "openai", model: "rehearsal-no-ai", place: "external", monthUsd: null },
    ...{ free: false, dailyRequests: null },
    can: { vision: true, pdf: true, tools: true },
    price: { input: 0.01, cacheWrite: 0.01, cacheRead: 0.01, output: 0.01 },
    ...{ maxOutput: 1000, contextTokens: 1e6, data: "confidential" },
    approved: ["extract", "vision", "reasoning", "review"],
    call: async (req, signal): Promise<ModelReply> => {
      const who = personOf(req.tools as { name: string }[]);
      const turn = req.messages.filter((m) => m.role === "assistant").length;
      onCall?.(who, turn);
      await new Promise<void>((done, no) => {
        const t = setTimeout(done, seconds * 1000);
        signal?.addEventListener("abort", () => (clearTimeout(t), no(new Error("stopped"))));
      });
      const plan = /"version\\?":\s*(\d+)/.exec(JSON.stringify(req.messages));
      const x = next(who, turn, Number(plan?.[1] ?? 0));
      return {
        content:
          typeof x === "string"
            ? [{ type: "text", text: x }]
            : [{ type: "tool_use", id: crypto.randomUUID(), name: x[0], input: x[1] }],
        ...{ model: "rehearsal-no-ai", stop: typeof x === "string" ? "end_turn" : "tool_use" },
        usage: { input: 100, cacheWrite: 0, cacheRead: 0, output: 100 },
        cost: 0.000002,
      } as ModelReply;
    },
  };
  const only = ["openai" as const];
  return {
    engines: [engine],
    routes: { extract: only, vision: only, reasoning: only, review: only },
  };
}
