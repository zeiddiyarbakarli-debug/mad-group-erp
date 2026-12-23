import { describe, expect, it } from "vitest";
import { agentStep } from "@/lib/agent/step.server";
import {
  EngineError,
  ROUTE_KINDS,
  type CallModel,
  type Engine,
  type ModelReply,
  type ModelRequest,
} from "@/lib/agent/engines/types";
import { DEFAULT_ROUTES } from "@/lib/agent/gateway.server";
import { LEAD_SYSTEM, specialistSystem } from "@/lib/agent/prompts";
import { planTasks, SPECIALISTS, type Specialist } from "@/lib/agent/roles";
import { findConflicts, TEAM, toolsOf, type TaskResult, type TeamTask } from "@/lib/agent/team";
import { planToDxf, type Plan } from "@/lib/engineer/plan";
import { AGENT_TOOLS, costSummary, toolDefinitions, type Db } from "@/lib/agent/tools";

/* An invented project, an in-memory database and a scripted model. No real model is called. */
const FS = "f0000000-0000-4000-8000-000000000001";
const DRAWING = "d0000000-0000-4000-8000-000000000001";
type Row = Record<string, unknown>;

type T = {
  id: string;
  key: string;
  agent: string;
  status: string;
  engine: string | null;
  lease: string | null;
  pending: string | null;
  messages: string[];
  depends_on: string[];
  result: TaskResult | null;
  plan_version: number | null;
  reported: boolean;
};

/** The rules of database/mad_engineer_p5.sql and p6 in short. The real functions are tested by db-test.sh. */
function fakeDb(over: Record<string, Row[]> = {}, limit: string | null = null) {
  const tables: Record<string, Row[]> = {
    fs_projects: [
      {
        id: FS,
        title: "SECRET-TITLE",
        client_name: "SECRET-CLIENT",
        address: "SECRET-ADDRESS",
        tower: "SECRET-TOWER",
        notes: "SECRET-NOTES",
        status: "intake",
        currency: "USD",
        scope: "full_finishing",
        profile: {},
      },
    ],
    fs_drawings: [
      {
        id: DRAWING,
        fs_project_id: FS,
        drawing_number: "A-1",
        revision: "A",
        status: "draft",
        discipline: "architectural",
        file_path: "x",
        mime_type: "image/png",
        file_size: 4,
      },
    ],
    ...over,
  };
  const run = {
    id: "run",
    fs_project_id: FS,
    status: "running",
    engine: null as string | null,
    acts_for: "owner",
    lease: null as string | null,
    pending: null as string | null,
    messages: [JSON.stringify({ role: "user", content: "5 × 4 m room" })],
    log: [{ k: "owner", at: "", text: "5 × 4 m room" }] as Row[],
  };
  const tasks: T[] = [];
  const charges: Row[] = [];
  const retries: Row[] = [];
  let leases = 0;
  const holder = (lease: unknown) => [run, ...tasks].find((x) => x.lease === lease);
  const query = (name: string) => {
    let rows = (tables[name] ??= []);
    let write: ((hit: Row[]) => void) | null = null;
    const q: Record<string, unknown> = {};
    const chain =
      (f: (...a: never[]) => void) =>
      (...a: never[]) => (f(...a), q);
    Object.assign(q, {
      select: chain(() => {}),
      textSearch: chain(() => {}),
      eq: chain((k: string, v: unknown) => (rows = rows.filter((r) => r[k] === v))),
      gte: chain(() => {}),
      in: chain((k: string, v: unknown[]) => (rows = rows.filter((r) => v.includes(r[k])))),
      order: chain((k: string, o?: { ascending: boolean }) => {
        rows = [...rows].sort((a, b) => Number(a[k] ?? 0) - Number(b[k] ?? 0));
        if (o?.ascending === false) rows.reverse();
      }),
      limit: chain((n: number) => (rows = rows.slice(0, n))),
      insert: chain((r: Row | Row[]) => {
        write = () =>
          void tables[name]!.push(...[r].flat().map((x) => ({ id: crypto.randomUUID(), ...x })));
      }),
      update: chain((r: Row) => (write = (hit) => hit.forEach((x) => Object.assign(x, r)))),
      delete: chain(
        () => (write = (hit) => (tables[name] = tables[name]!.filter((x) => !hit.includes(x)))),
      ),
      then: (ok: (v: unknown) => unknown) => {
        write?.(rows);
        return Promise.resolve({ data: structuredClone(rows), error: null }).then(ok);
      },
    });
    return q;
  };
  const rpc = async (name: string, a: Row) => {
    const no = (message: string) => ({ data: null, error: { message } });
    const yes = (data: unknown = null) => ({ data, error: null });
    if (name === "kn_search") return yes([]);
    if (name === "me_team_next") {
      if (run.status !== "running") return yes(null);
      const by = (k: string) => tasks.find((t) => t.key === k)!;
      for (const t of tasks)
        if (
          t.status === "planned" &&
          t.agent !== "quality" &&
          t.depends_on.some(
            (k) =>
              by(k).status === "blocked" &&
              (by(k).agent === "architect" || (by(k).agent === "quantities" && t.agent === "cost")),
          )
        )
          Object.assign(t, {
            status: "blocked",
            result: { status: "blocked", reason: "DEPENDENCY" },
          });
      const t = tasks.find(
        (x) =>
          ["planned", "running"].includes(x.status) &&
          x.depends_on.every((k) => ["done", "blocked"].includes(by(k).status)),
      );
      if (!t) {
        run.lease = `lease-${++leases}`;
        return yes(structuredClone({ unit: "lead", lease: run.lease, run, tasks }));
      }
      t.status = "running";
      t.lease = `lease-${++leases}`;
      return yes(
        structuredClone({
          unit: "task",
          lease: t.lease,
          run,
          task: t,
          inputs: t.depends_on.map((k) => by(k)),
        }),
      );
    }
    if (name === "me_lead_save") {
      if (run.lease !== a["_lease"]) return no("NOT_RUNNING");
      run.messages.push(...(a["_messages"] as string[]));
      run.log.push(...(a["_log"] as Row[]));
      run.engine ??= a["_engine"] as string | null;
      Object.assign(run, { status: a["_status"], lease: null, pending: null });
      for (const t of tasks) if ((a["_reported"] as string[]).includes(t.id)) t.reported = true;
      for (const t of a["_tasks"] as T[])
        tasks.push({
          ...t,
          id: `id-${t.key}`,
          status: "planned",
          engine: null,
          lease: null,
          pending: null,
          messages: [],
          result: null,
          plan_version: null,
          reported: false,
        });
      return yes();
    }
    if (name === "me_task_save") {
      const t = tasks.find((x) => x.lease === a["_lease"]);
      if (!t) return no("NOT_RUNNING");
      t.messages.push(...(a["_messages"] as string[]));
      run.log.push(...(a["_log"] as Row[]));
      Object.assign(t, {
        status: a["_status"],
        result: a["_result"],
        engine: t.engine ?? a["_engine"],
        plan_version: a["_plan_version"],
        lease: null,
        pending: null,
      });
      if (a["_run_status"]) run.status = a["_run_status"] as string;
      return yes(run.status);
    }
    if (name === "me_agent_reserve") {
      if (limit) return no(limit);
      const who = tasks.find((t) => t.lease === a["_lease"])?.agent ?? "lead";
      charges.push({ ...a, _agent: who, lease: a["_lease"], state: "reserved" });
      return yes(charges.length - 1);
    }
    if (name === "me_agent_settle" || name === "me_step_beat") {
      const call = charges[a["_call"] as number];
      if (call) Object.assign(call, a, { state: a["_ok"] ? "settled" : "failed" });
      const h = holder(call ? call["lease"] : a["_lease"]);
      if (h && a["_pending"]) h.pending = a["_pending"] as string;
      return yes(Boolean(h));
    }
    if (name === "me_step_retry") {
      const h = holder(a["_lease"]);
      if (!h) return no("NOT_RUNNING");
      h.lease = null;
      retries.push(a);
      run.log.push(...(a["_log"] as Row[]));
      return yes("running");
    }
    if (name === "me_save_plan") {
      const version = (a["_base"] as number) + 1;
      (tables["me_plans"] ??= []).push({
        fs_project_id: FS,
        version,
        plan: a["_plan"],
        note: a["_note"],
      });
      return yes(version);
    }
    return no(`unexpected ${name}`);
  };
  const content = (tables["fs_drawings"]?.[0]?.["text"] as string) ?? "abcd";
  const storage = {
    from: () => ({
      download: async () => ({
        data: { arrayBuffer: async () => new TextEncoder().encode(content).buffer },
        error: null,
      }),
    }),
  };
  return {
    db: { from: query, rpc, storage } as unknown as Db,
    tables,
    run,
    tasks,
    charges,
    retries,
  };
}

const usage = { input: 1000, cacheWrite: 0, cacheRead: 0, output: 100 };
const say = (text: string, stop = "end_turn"): ModelReply =>
  ({ content: [{ type: "text", text }], model: "m", stop, usage, cost: 0.01 }) as never;
const calls = (...list: [string, unknown][]): ModelReply =>
  ({
    content: list.map(([name, input], i) => ({ type: "tool_use", id: `t${i}`, name, input })),
    model: "m",
    stop: "tool_use",
    usage,
    cost: 0.01,
  }) as never;

/** The scripted answers of one person on the team; who is asked is seen from the system prompt. */
type Script = Partial<Record<Specialist | "lead", ModelReply[]>>;
function script(replies: Script, over: Partial<Engine> = {}) {
  const seen: (ModelRequest & { who: string })[] = [];
  const prompts = new Map<string, string>([
    [LEAD_SYSTEM, "lead"],
    ...SPECIALISTS.map((a) => [specialistSystem(a), a] as [string, string]),
  ]);
  const call: CallModel = async (req) => {
    const who = prompts.get(req.system)!;
    seen.push({ ...structuredClone(req), who });
    const next = replies[who as Specialist]?.shift();
    if (!next) throw new Error(`the script of ${who} is over`);
    return next;
  };
  return { engine: { ...ENGINE, call, ...over } as Engine, seen };
}
const ENGINE: Omit<Engine, "call"> = {
  id: "anthropic",
  model: "m",
  place: "external",
  can: { vision: true, pdf: true, tools: true },
  price: { input: 1, cacheWrite: 1, cacheRead: 1, output: 1 },
  maxOutput: 1000,
  contextTokens: 1e6,
  approved: ROUTE_KINDS,
  data: "confidential",
  monthUsd: null,
  free: false,
  dailyRequests: null,
};
const work = (f: ReturnType<typeof fakeDb>, ...list: Engine[]) => ({
  ...{ service: f.db, actAs: async () => f.db, limits: {}, worker: "test" },
  gateway: { engines: list, routes: DEFAULT_ROUTES },
});
async function play(f: ReturnType<typeof fakeDb>, ...list: Engine[]) {
  let status = "running";
  for (let i = 0; i < 60 && status === "running"; i++)
    status = await agentStep(work(f, ...list), "run");
  return status;
}
const task = (agent: string, over: Row = {}) => ({
  key: agent,
  agent,
  title_ar: `عمل ${agent}`,
  instructions: "Do what the owner asked for.",
  depends_on: [],
  revises: null,
  ...over,
});
const assign = (...agents: (string | Row)[]) =>
  calls([
    "assign_tasks",
    { tasks: agents.map((a) => (typeof a === "string" ? task(a) : task(a["agent"] as string, a))) },
  ]);
const result = (over: Row = {}) =>
  calls([
    "submit_result",
    {
      status: "complete",
      summary_ar: "تم العمل",
      outputs: [],
      assumptions: [],
      missing: [],
      needs_engineer: [],
      conflicts: [],
      confidence: "medium",
      ...over,
    },
  ]);
const review = (...findings: Row[]) =>
  calls(
    ["read_sheet", { rooms: [], doors: null, windows: null }],
    [
      "submit_review",
      {
        verdict: findings.length ? "fail" : "pass",
        summary_ar: "تمت المقارنة",
        findings,
        confidence: "medium",
      },
    ],
  );
const output = (key: string, value: string) => ({
  key,
  label_ar: key,
  value,
  unit: "m",
  basis: "drawing",
  source: "A-1",
});
const plan = (over: Row = {}, room: Row = {}) => ({
  base_version: 0,
  rooms: [
    {
      id: "r1",
      name_ar: "صالون",
      kind: "living",
      corners: [
        [0, 0],
        [5, 0],
        [5, 4],
        [0, 4],
      ],
      height_m: null,
      dimension_basis: "written_on_drawing",
      evidence: "5.00 x 4.00",
      ...room,
    },
  ],
  openings: [],
  ...over,
});
const services = (over: Row = {}) => ({
  base_version: 1,
  points: [
    {
      kind: "socket",
      x: 1,
      y: 1,
      mounting_height_m: null,
      source_kind: "drawing",
      drawing_id: DRAWING,
      evidence: "socket symbol",
    },
  ],
  routes: [],
  ...over,
});
type Block = { content: unknown; is_error?: boolean };
/** The answers one person got to the tool calls of its nth step. */
const answers = (seen: ReturnType<typeof script>["seen"], who: string, n = 1) =>
  seen.filter((x) => x.who === who)[n]!.messages.at(-1)!.content as Block[];

describe("the team", () => {
  it("divides the work, builds each task on the ones before it, and reports", async () => {
    const f = fakeDb();
    const { engine, seen } = script({
      lead: [
        calls(["read_project", {}]),
        // Given in the wrong order on purpose: the system sorts the dependencies out.
        assign("quantities", "structural", "electrical", "architect"),
        calls(["ask_owner", { questions: ["ما ارتفاع السقف؟"] }]),
        say("تقرير"),
      ],
      architect: [
        calls(["view_drawing", { drawing_id: DRAWING }]),
        calls(["save_plan", plan()]),
        result({ outputs: [output("living_width", "4.00")] }),
      ],
      structural: [
        calls(["read_project", {}]),
        result({ status: "partial", missing: ["المخطط الإنشائي"], needs_engineer: ["الجدار"] }),
      ],
      electrical: [
        calls(["read_project", {}], ["propose_services", services()]),
        result({ status: "partial", missing: ["الدارات"] }),
      ],
      quantities: [calls(["update_quantities", {}]), result()],
      quality: [calls(["read_project", {}]), review()],
    });
    expect(await play(f, engine)).toBe("waiting");
    expect(f.tasks.map((t) => [t.agent, t.status])).toEqual([
      ["quantities", "done"],
      ["structural", "done"],
      ["electrical", "done"],
      ["architect", "done"],
      ["quality", "done"],
    ]);
    expect(f.tasks[0]!.depends_on.sort()).toEqual(["architect", "electrical"]);
    expect(f.tables["fs_rooms"]).toMatchObject([
      { name_ar: "صالون", floor_area_m2: 20, wall_area_m2: null, measure_source: "from_drawing" },
    ]);
    expect(
      f.tables["fs_boq_items"]!.map((b) => [b["trade"], b["quantity"], b["spec_status"]]),
    ).toEqual([
      ["floor_finish", 20, "needs_confirmation"],
      ["ceiling_finish", 20, "needs_confirmation"],
      ["electrical", 1, "needs_confirmation"],
    ]);
    expect(f.tables["fs_boq_items"]!.every((b) => !("selling_unit_price" in b))).toBe(true);
    const first = (who: string) => JSON.stringify(seen.find((x) => x.who === who)!.messages);
    // The quantity surveyor receives the architect's structured result, not its conversation.
    expect(first("quantities")).toContain("living_width");
    expect(first("quantities")).not.toContain("view_drawing");
    // The auditor sees the drawing itself and what was entered.
    expect(first("quality")).toContain('"type":"image"');
    expect(first("quality")).toContain("صالون");
    // The lead gets every result.
    const back = JSON.stringify(seen.filter((x) => x.who === "lead")[2]!.messages.at(-1));
    for (const word of ["المخطط الإنشائي", "الدارات", "living_width"]) expect(back).toContain(word);
    // Client details never leave, and files are not stored in a conversation.
    expect(JSON.stringify(seen)).not.toContain("SECRET");
    expect(JSON.stringify([f.run.messages, f.tasks])).not.toContain("base64");
    // Every call is recorded with who made it, and settled.
    expect(f.charges).toHaveLength(seen.length);
    expect(f.charges.every((c) => c["state"] === "settled" && c["_class"] === "confidential")).toBe(
      true,
    );
    expect(new Set(f.charges.map((c) => c["_agent"]))).toEqual(
      new Set(["lead", "architect", "structural", "electrical", "quantities", "quality"]),
    );
    // What was sent before is sent again unchanged.
    for (const who of ["lead", "architect", "electrical"]) {
      const own = seen.filter((x) => x.who === who);
      for (let n = 1; n < own.length; n++)
        expect(own[n]!.messages.slice(0, own[n - 1]!.messages.length)).toEqual(
          own[n - 1]!.messages,
        );
    }
  });

  it("corrects what the audit found in a second round, by the affected specialists only", async () => {
    const f = fakeDb();
    const smaller = {
      corners: [
        [0, 0],
        [5, 0],
        [5, 3],
        [0, 3],
      ],
      id: "r2",
    };
    const { engine, seen } = script({
      lead: [
        assign("architect", "quantities"),
        assign(
          { agent: "architect", key: "architect-2", revises: "architect" },
          { agent: "quantities", key: "quantities-2", revises: "quantities" },
        ),
        say("تقرير مصحح"),
      ],
      architect: [
        calls(["save_plan", plan()]),
        result(),
        calls(["save_plan", plan({ base_version: 1 }, smaller)]),
        result(),
      ],
      quantities: [
        calls(["update_quantities", {}]),
        result(),
        calls(["update_quantities", {}]),
        result(),
      ],
      quality: [
        review({ severity: "error", agent: "architect", text: "العرض 3", evidence: "3.00" }),
        review(),
      ],
    });
    expect(await play(f, engine)).toBe("done");
    expect(JSON.stringify(seen.filter((x) => x.who === "lead")[1]!.messages.at(-1))).toContain(
      "العرض 3",
    );
    // The team's own earlier room is replaced, not counted twice.
    expect(f.tables["fs_rooms"]).toMatchObject([{ floor_area_m2: 15 }]);
    expect(f.tables["fs_boq_items"]!.map((b) => b["quantity"])).toEqual([15, 15]);
  });

  it("allows three rounds after each message of the owner", async () => {
    const f = fakeDb();
    const round = (n: number) => assign({ agent: "products", key: `p${n}` });
    const { engine, seen } = script({
      lead: [round(1), round(2), round(3), round(4), say("تقرير")],
      products: [1, 2, 3].flatMap(() => [calls(["search_materials", { words: "x" }]), result()]),
      quality: [review(), review(), review()],
    });
    expect(await play(f, engine)).toBe("done");
    expect(f.tasks.filter((t) => t.agent === "products")).toHaveLength(3);
    expect(answers(seen, "lead", 4)[0]!.is_error).toBe(true);
  });

  it("does not take a claim for the work", async () => {
    const f = fakeDb();
    const { engine, seen } = script({
      lead: [assign("architect"), say("تقرير")],
      architect: [
        result(),
        say("انتهيت"),
        result({ missing: ["المقياس"] }),
        result({ status: "partial", missing: ["المقياس"] }),
      ],
      quality: [
        calls([
          "submit_review",
          { verdict: "fail", summary_ar: "خطأ", findings: [], confidence: "low" },
        ]),
        review(),
      ],
    });
    expect(await play(f, engine)).toBe("done");
    // Complete without a saved plan is refused, and so is complete with something missing.
    expect(answers(seen, "architect", 1)[0]!.content).toContain("save_plan");
    expect(answers(seen, "architect", 3)[0]!.is_error).toBe(true);
    expect(answers(seen, "quality", 1)[0]!.is_error).toBe(true);
    expect(f.tasks[0]!.result!.status).toBe("partial");
  });

  it("blocks work without its basis before any model is called, and what rests on it", async () => {
    const f = fakeDb();
    const { engine, seen } = script({
      lead: [assign("interior", "cad", "quantities", "cost"), say("ينقص المخطط")],
      quality: [review()],
    });
    expect(await play(f, engine)).toBe("done");
    expect(f.tasks.map((t) => [t.agent, t.status, t.result?.reason])).toEqual([
      ["interior", "blocked", "PRECONDITION"],
      ["cad", "blocked", "PRECONDITION"],
      ["quantities", "blocked", "PRECONDITION"],
      ["cost", "blocked", "DEPENDENCY"],
      ["quality", "done", undefined],
    ]);
    expect(new Set(seen.map((x) => x.who))).toEqual(new Set(["lead", "quality"]));
  });

  it("returns mistakes to the specialist and saves nothing from them", async () => {
    const f = fakeDb();
    const crossed = {
      corners: [
        [0, 0],
        [5, 4],
        [5, 0],
        [0, 4],
      ],
    };
    const { engine, seen } = script({
      lead: [assign("architect"), say("لم نستطع")],
      architect: [
        calls(
          ["save_plan", { rooms: [] }],
          ["save_plan", plan({}, crossed)],
          ["save_plan", plan({ base_version: 7 })],
          ["approve_everything", {}],
          // A tool of another specialist is as unknown as one that does not exist.
          ["update_quantities", {}],
          ["view_drawing", { drawing_id: "d0000000-0000-4000-8000-000000000009" }],
        ),
        result({ status: "blocked", missing: ["القياسات"] }),
      ],
      quality: [review()],
    });
    expect(await play(f, engine)).toBe("done");
    expect(answers(seen, "architect").map((r) => r.is_error)).toEqual(Array(6).fill(true));
    expect(f.tables["me_plans"]).toEqual([]);
    expect(f.tasks[0]!.status).toBe("blocked");
  });

  it("ends a specialist's answer that was cut off or declined, and records its cost", async () => {
    for (const stop of ["max_tokens", "refusal", "schema_enforcement_failed"]) {
      const f = fakeDb();
      const { engine } = script({
        lead: [assign("architect"), say("توقف المعماري")],
        // A cut answer gets one more try, the others none.
        architect: Array(stop === "max_tokens" ? 2 : 1).fill({
          ...calls(["save_plan", plan()]),
          stop,
        }),
        quality: [review()],
      });
      expect(await play(f, engine)).toBe("done");
      expect(f.tables["me_plans"] ?? []).toEqual([]);
      expect(f.tasks[0]!.result!.reason).toBe(stop.toUpperCase());
      expect(f.charges.some((c) => c["_agent"] === "architect")).toBe(true);
    }
  });

  it("ends a specialist that never finishes", async () => {
    const f = fakeDb();
    const { engine } = script({
      lead: [assign("products"), say("تقرير")],
      products: Array.from({ length: 40 }, (_, i) =>
        calls(["search_knowledge", { words: `w${i}` }]),
      ),
      quality: [review()],
    });
    expect(await play(f, engine)).toBe("done");
    expect(f.tasks[0]!.result!.reason).toBe("TURN_LIMIT");
  });

  it("makes the auditor read the sheet blind and reports differences whatever it concludes", async () => {
    const entered = {
      ...{ id: "r1", fs_project_id: FS, name_ar: "غرفة نوم", kind: "bedroom" },
      ...{ width_m: 4.6, length_m: 5, floor_area_m2: 23, measure_source: "from_drawing" },
    };
    const passes = calls([
      "submit_review",
      { verdict: "pass", summary_ar: "مطابق", findings: [], confidence: "high" },
    ]);
    const { engine, seen } = script({
      lead: [assign("quality"), say("تقرير")],
      quality: [
        calls(["read_project", {}]),
        passes,
        calls([
          "read_sheet",
          { rooms: [{ room: "غرفة نوم", size_a_m: 5, size_b_m: 4 }], doors: 1, windows: null },
        ]),
        passes,
      ],
    });
    const f = fakeDb({ fs_rooms: [entered] });
    await play(f, engine);
    const quality = seen.filter((x) => x.who === "quality");
    expect(JSON.stringify(quality[1]!.messages)).not.toContain("4.6");
    expect(answers(seen, "quality", 2)[0]).toMatchObject({ is_error: true });
    expect(f.tasks[0]!.result).toMatchObject({
      verdict: "fail",
      findings: [{ severity: "error", evidence: "المدخل 4.60 × 5.00 م، والمقروء 5.00 × 4.00 م" }],
    });
  });
  it("does not attach the same drawing again and again", async () => {
    const look = () => calls(["view_drawing", { drawing_id: DRAWING }]);
    const { engine, seen } = script({
      lead: [assign("structural"), say("تقرير")],
      structural: [look(), look(), look(), look(), look()],
      quality: [review()],
    });
    const f = fakeDb();
    await play(f, engine);
    expect(f.tasks[0]!.result!.reason).toBe("REPEATED");
    const last = seen.filter((x) => x.who === "structural").at(-1)!;
    expect(JSON.stringify(last.messages).match(/"type":"image"/g)).toHaveLength(1);
  });
  it("ends a search that finds nothing, whatever the words", async () => {
    const { engine, seen } = script({
      lead: [assign("structural"), say("تقرير")],
      structural: Array.from({ length: 12 }, (_, i) => calls(["search_files", { words: `w${i}` }])),
      quality: [review()],
    });
    const f = fakeDb();
    await play(f, engine);
    expect(f.tasks[0]!.result!.reason).toBe("REPEATED");
    expect(seen.filter((x) => x.who === "structural")).toHaveLength(8);
    expect(answers(seen, "structural", 5)[0]!.is_error).toBeUndefined();
    expect(answers(seen, "structural", 6)[0]).toMatchObject({ is_error: true });
  });
  it("ends a specialist that sends the same refused work again and again", async () => {
    const wrong = () =>
      calls([
        "save_plan",
        plan(
          {},
          {
            corners: [
              [0, 0],
              [5, 4],
              [5, 0],
              [0, 4],
            ],
          },
        ),
      ]);
    const { engine, seen } = script({
      lead: [assign("architect"), say("تقرير")],
      architect: Array.from({ length: 9 }, wrong),
      quality: [review()],
    });
    const f = fakeDb();
    await play(f, engine);
    expect(f.tasks[0]!.result!.reason).toBe("REPEATED");
    expect(seen.filter((x) => x.who === "architect")).toHaveLength(3);
    expect(String(answers(seen, "architect", 1)[0]!.content)).toContain(
      "do not go around the room",
    );
    expect(String(answers(seen, "architect", 2)[0]!.content)).toContain(
      "already sent exactly this",
    );
  });
  it("blocks only the task whose files do not fit, and still reports", async () => {
    const { engine } = script(
      { lead: [assign("products"), say("تقرير")], products: [result({ status: "partial" })] },
      { contextTokens: 9000 },
    );
    const f = fakeDb();
    expect(await play(f, engine)).toBe("done");
    expect(f.tasks.map((t) => [t.agent, t.result!.reason])).toEqual([
      ["products", undefined],
      ["quality", "TOO_LARGE"],
    ]);
  });
  it("stops before the call when a limit is reached", async () => {
    const f = fakeDb({}, "LIMIT_day");
    const { engine, seen } = script({ lead: [say("x")] });
    expect(await play(f, engine)).toBe("waiting");
    expect(seen).toHaveLength(0);
    expect(f.run.log.at(-1)).toMatchObject({ k: "limit", which: "day" });
  });

  it("waits, without stopping, while other calls hold the budget", async () => {
    const f = fakeDb({}, "BUSY");
    const { engine, seen } = script({ lead: [say("x")] });
    await expect(play(f, engine)).rejects.toThrow("BUSY");
    expect(f.run.status).toBe("running");
    expect(f.retries).toMatchObject([{ _counts: false }]);
    expect(seen).toHaveLength(0);
  });
});

describe("a worker that disappears", () => {
  const one = () =>
    script({
      lead: [assign("architect"), say("تقرير")],
      architect: [
        calls(["read_project", {}], ["save_plan", plan()], ["read_project", {}]),
        result(),
      ],
      quality: [review()],
    });

  it("is replaced without paying for the same answer again or saving the same work twice", async () => {
    const f = fakeDb();
    const { engine, seen } = one();
    await agentStep(work(f, engine), "run");
    // The connection to the database breaks after the second of three tools.
    const { rpc } = f.db;
    let beats = 0;
    const dying = {
      ...f.db,
      rpc: async (name: string, a: Row) => {
        if (name === "me_step_beat" && ++beats > 2) throw new Error("gone");
        if (name === "me_step_retry") throw new Error("gone");
        return rpc(name, a as never);
      },
    } as never as Db;
    await expect(agentStep({ ...work(f, engine), service: dying }, "run")).rejects.toThrow("gone");
    expect(f.tables["me_plans"]).toHaveLength(1);
    expect(JSON.parse(f.tasks[0]!.pending!).results).toHaveLength(2);
    const paid = f.charges.length;
    await agentStep(work(f, engine), "run");
    expect(f.charges).toHaveLength(paid);
    expect(f.tables["me_plans"]).toHaveLength(1);
    expect(f.tasks[0]!.pending).toBeNull();
    expect(await play(f, engine)).toBe("done");
    expect(seen.filter((x) => x.who === "architect")).toHaveLength(2);
    // The specialist was answered once per tool call, as if nothing had happened.
    expect(answers(seen, "architect")).toHaveLength(3);
    expect(f.run.log.filter((x) => x["k"] === "plan")).toHaveLength(1);
  });

  it("can save nothing once another worker holds the step", async () => {
    const f = fakeDb();
    const { engine } = one();
    const slow: Engine = {
      ...engine,
      call: async (req) => {
        f.run.lease = "somebody else";
        return engine.call(req);
      },
    };
    expect(await agentStep(work(f, slow), "run")).toBe("stopped");
    expect(f.tasks).toHaveLength(0);
    // What the call cost is recorded all the same.
    expect(f.charges[0]).toMatchObject({ state: "settled", _cost: 0.01 });
  });

  it("ends the model call when the owner stops the run", async () => {
    const f = fakeDb();
    const { engine } = one();
    const waits: Engine = {
      ...engine,
      call: (_, signal) =>
        new Promise((_ok, no) => {
          signal!.addEventListener("abort", () => no(new EngineError("provider", true, "x", true)));
          f.run.lease = null;
        }),
    };
    expect(await agentStep({ ...work(f, waits), beatMs: 5 }, "run")).toBe("stopped");
    expect(f.charges[0]!["state"]).toBe("failed");
    expect(Number(f.charges[0]!["_cost"])).toBeGreaterThan(0);
  });
});

describe("the engines", () => {
  const fails =
    (problem: "rate" | "provider" | "key", billed = false): CallModel =>
    async () => {
      throw new EngineError(problem, problem !== "key", problem, billed);
    };

  it("uses the next allowed engine, then stays with it", async () => {
    const f = fakeDb();
    const broken = { ...script({}).engine, call: fails("rate") };
    const { engine, seen } = script(
      { lead: [calls(["read_project", {}]), say("تقرير")] },
      { id: "openai", model: "other" },
    );
    expect(await play(f, broken, engine)).toBe("done");
    expect(seen).toHaveLength(2);
    expect(f.run.engine).toBe("openai:other");
    // The broken one is not asked again, and a refused call costs nothing.
    expect(f.charges.map((c) => c["_provider"])).toEqual(["anthropic", "openai", "openai"]);
    expect(f.charges[0]).toMatchObject({ state: "failed", _cost: 0 });
  });

  it("asks nobody again after a call that may have been charged", async () => {
    const f = fakeDb();
    const broken = { ...script({}).engine, call: fails("provider", true) };
    const { engine, seen } = script({ lead: [say("x")] }, { id: "openai", model: "other" });
    expect(await play(f, broken, engine)).toBe("waiting");
    expect(seen).toHaveLength(0);
    expect(f.charges).toHaveLength(1);
    expect(Number(f.charges[0]!["_cost"])).toBeGreaterThan(0);
    expect(f.run.log.at(-1)).toMatchObject({ k: "interrupted" });
  });

  it("repeats a free call that broke off, later", async () => {
    const f = fakeDb();
    const free = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    const local = { ...script({}).engine, price: free, call: fails("provider", true) };
    expect(await agentStep(work(f, local), "run")).toBe("running");
    expect(f.retries).toMatchObject([{ _why: "provider", _counts: true }]);
  });

  it("never sends a confidential file to an engine that may not have it", async () => {
    const f = fakeDb();
    const { engine, seen } = script({ lead: [say("x")] }, { id: "openrouter", data: "internal" });
    const broken = { ...script({}).engine, call: fails("rate") };
    await agentStep(work(f, broken, engine), "run");
    expect(f.retries).toMatchObject([{ _why: "rate" }]);
    const refused = { ...script({}).engine, call: fails("key") };
    expect(await play(f, refused, engine)).toBe("failed");
    expect(f.run.log.at(-1)).toMatchObject({ k: "failed", why: "key" });
    const only = fakeDb();
    expect(await play(only, engine)).toBe("failed");
    expect(only.run.log.at(-1)).toMatchObject({ why: "policy" });
    expect(seen).toHaveLength(0);
  });

  it("has the audit done by another engine when there is one", async () => {
    const f = fakeDb();
    const a = script({
      lead: [assign("products"), say("تقرير")],
      products: [calls(["search_materials", { words: "" }]), result()],
    });
    const b = script(
      { quality: [review()] },
      { id: "openai", model: "other", approved: ["review"] },
    );
    expect(await play(f, a.engine, b.engine)).toBe("done");
    expect(b.seen.map((x) => x.who)).toEqual(["quality"]);
  });
});

describe("tools on the file", () => {
  /** Runs calls of one specialist, step by step, and returns what it was answered. */
  async function as(
    agent: Specialist,
    f: ReturnType<typeof fakeDb>,
    ...steps: [string, unknown][][]
  ) {
    const { engine, seen } = script({
      lead: [assign(agent), say("تقرير")],
      [agent]: [...steps.map((s) => calls(...s)), result({ status: "partial" })],
      quality: [review()],
    });
    await play(f, engine);
    return steps.map((_, n) => answers(seen, agent, n + 1));
  }
  const room = "a0000000-0000-4000-8000-000000000001";
  const saved = (over: Row = {}, extra: Row = {}, note: string | null = "MAD ENGINEER agent") => [
    {
      fs_project_id: FS,
      version: 1,
      note,
      plan: {
        v: 1,
        rooms: [
          {
            id: room,
            name: "صالون",
            kind: "living",
            height: 3,
            pts: [
              [0, 0],
              [5, 0],
              [5, 4],
              [0, 4],
            ],
            ...over,
          },
        ],
        openings: [],
        points: [],
        ...extra,
      },
    },
  ];

  it("keeps measurements and rooms that a person entered", async () => {
    const f = fakeDb({
      fs_rooms: [
        { id: room, fs_project_id: FS, name_ar: "غرفتي", floor_area_m2: 33, measure_note: null },
      ],
      me_plans: saved({ name: "غرفتي" }, {}, null),
    });
    const [first] = await as(
      "architect",
      f,
      [["save_plan", plan({ base_version: 1 })]],
      [["save_plan", plan({ base_version: 1 }, { id: room })]],
    );
    expect(first![0]!.content).toContain("غرفتي");
    expect(f.tables["fs_rooms"]).toMatchObject([{ name_ar: "غرفتي", floor_area_m2: 33 }]);
  });

  it("proposes layers and furniture, and keeps those a person entered", async () => {
    const own = { id: "person01", name: "دهان", existing: false, product: null, color: null };
    const f = fakeDb({
      me_plans: saved({ finish: { wall: [{ ...own, mm: 1, source: "معاينة" }] } }),
      fs_rooms: [{ id: room, fs_project_id: FS, name_ar: "صالون", floor_area_m2: 20 }],
    });
    const layer = (name_ar: string, over: Row = {}) => ({
      name_ar,
      already_on_site: false,
      product_id: null,
      thickness_mm: null,
      thickness_source: null,
      screen_color: null,
      ...over,
    });
    const fitout = (over: Row = {}, floor = [layer("تسوية"), layer("بلاط")]) => ({
      base_version: 1,
      surfaces: [
        { room_id: room, surface: "floor", layers: floor },
        { room_id: room, surface: "wall", layers: [layer("ورق جدران")] },
      ],
      furniture: [
        {
          kind: "sofa",
          name_ar: "كنبة",
          center_x: 1.5,
          center_y: 0.5,
          width_m: 2,
          depth_m: 0.9,
          height_m: null,
          above_floor_m: 0,
          rotation_deg: 0,
          product_id: null,
          screen_color: null,
        },
      ],
      ...over,
    });
    const [first] = await as("interior", f, [
      ["propose_fitout", fitout({}, [layer("تسوية", { thickness_mm: 50 })])],
      ["propose_fitout", fitout({}, [layer("بلاط", { product_id: room })])],
      ["propose_fitout", fitout()],
    ]);
    expect(first!.map((r) => Boolean(r.is_error))).toEqual([true, true, false]);
    expect(first![2]!.content).toContain("صالون: wall");
    const g = fakeDb(f.tables);
    await as("quantities", g, [["update_quantities", {}]]);
    const rows = g.tables["fs_boq_items"]!;
    expect(rows.map((b) => [b["trade"], b["quantity"]])).toContainEqual(["floor_layer", 20]);
    expect(rows.map((b) => [b["trade"], b["quantity"]])).toContainEqual(["furniture", 1]);
    expect(rows.every((b) => !("selling_unit_price" in b) && !("product_id" in b))).toBe(true);
    // A later plan does not lose the fit-out, and a second proposal replaces the first.
    const h = fakeDb(g.tables);
    await as("architect", h, [["save_plan", plan({ base_version: 2 }, { id: room, height_m: 3 })]]);
    const k = fakeDb(h.tables);
    await as("interior", k, [["propose_fitout", fitout({ base_version: 3, furniture: [] })]]);
    const plans = k.tables["me_plans"]!.map((x) => x["plan"] as Plan);
    expect(plans[2]!.items).toHaveLength(1);
    expect(plans[2]!.rooms[0]!.finish!.floor!.map((l) => l.name)).toEqual(["تسوية", "بلاط"]);
    expect(plans[3]!.items).toEqual([]);
    expect(plans[3]!.rooms[0]!.finish!.wall).toEqual([{ ...own, mm: 1, source: "معاينة" }]);
  });

  it("accepts a result without its empty lists and with capitals in a key", async () => {
    const f = fakeDb();
    const output = {
      label_ar: "أرضية",
      value: "30",
      unit: "m2",
      basis: "calculated",
      source: "BOQ",
    };
    const { engine } = script({
      lead: [assign("architect"), say("انتهى")],
      architect: [
        result({
          ...{ status: "partial", conflicts: undefined, missing: undefined },
          outputs: [{ key: "ME-FLR-1", ...output }],
        }),
      ],
      quality: [review()],
    });
    expect(await play(f, engine)).toBe("done");
    expect(f.tasks[0]!.result).toMatchObject({ conflicts: [], missing: [], status: "partial" });
    expect(f.tasks[0]!.result!.outputs![0]!.key).toBe("me-flr-1");
  });
  it("finds a DXF layer whatever its case, and names the layers when there is none", async () => {
    const pts = [
      [0, 0],
      [5, 0],
      [5, 4],
      [0, 4],
    ];
    const flat = { v: 1, openings: [], points: [], rooms: [{ id: "r1", name: "A", pts }] };
    const sheet = { id: DRAWING, fs_project_id: FS, drawing_number: "A-01", file_path: "a.dxf" };
    const text = planToDxf(flat as never);
    const f = fakeDb({ fs_drawings: [{ ...sheet, mime_type: "image/vnd.dxf", text }] });
    const read = (layer: string | null) => [
      "read_dxf",
      { drawing_id: DRAWING, layer, metres_per_unit: null },
    ];
    const [r] = await as("architect", f, [read("rooms"), read("walls")] as [string, unknown][]);
    expect(JSON.parse(r![0]!.content as string)).toMatchObject({ total_area_m2: 20 });
    expect(r![1]).toMatchObject({ is_error: true });
    expect(r![1]!.content).toContain("ROOMS (1)");
  });
  it("gives the symbols of a layer without outlines, and says what the saved plan lacks", async () => {
    const pts = [
      [0, 0],
      [5, 0],
      [5, 4],
      [0, 4],
    ];
    const rooms = [{ id: "r1", name: "A", kind: "living", height: null, pts }];
    const point = (kind: string, x: number) => ({ id: kind, kind, x, y: 1, z: null, note: "" });
    const flat = { v: 1, openings: [], rooms, points: [point("socket", 1), point("drain", 2)] };
    const sheet = { id: DRAWING, fs_project_id: FS, drawing_number: "A-01", file_path: "a.dxf" };
    const text = planToDxf(flat as never);
    const plan = { ...flat, points: [point("socket", 1)] };
    const f = fakeDb({
      fs_drawings: [{ ...sheet, mime_type: "image/vnd.dxf", text }],
      me_plans: [{ fs_project_id: FS, version: 1, plan, note: "" }],
    });
    const read = (layer: string) => [
      "read_dxf",
      { drawing_id: DRAWING, layer, metres_per_unit: null },
    ];
    const [r] = await as("mechanical", f, [read("plumbing"), read("None")] as [string, unknown][]);
    const [one, all] = r!.map((x) => JSON.parse(x.content as string));
    expect(one.symbols).toEqual([{ layer: "PLUMBING", code: "DR", kind: "drain", x: 2, y: 1 }]);
    expect(one.differences_from_saved_plan).toEqual(["drain points: 1 in the file, 0 in the plan"]);
    expect(all.symbols).toHaveLength(2);
  });
  it("keeps the layers of other rooms when the work goes room by room", async () => {
    const [a, b] = [
      "r0000000-0000-4000-8000-00000000000a",
      "r0000000-0000-4000-8000-00000000000b",
    ].map((x) => x.replace("r", "a")) as [string, string];
    const one = (id: string, x: number) => ({
      ...{ id, name: id.slice(-1), kind: "living", height: 3 },
      pts: [
        [x, 0],
        [x + 4, 0],
        [x + 4, 4],
        [x, 4],
      ],
    });
    const p = { v: 1, rooms: [one(a, 0), one(b, 4)], openings: [], points: [] };
    const f = fakeDb({ me_plans: [{ fs_project_id: FS, version: 1, plan: p, note: "" }] });
    const floor = (room_id: string, base_version: number) => ({
      base_version,
      surfaces: [
        {
          ...{ room_id, surface: "floor" },
          layers: [{ name_ar: "بلاط", already_on_site: false }],
        },
      ],
      furniture: [],
    });
    const [r] = await as("interior", f, [
      ["propose_fitout", floor(a, 1)],
      ["propose_fitout", floor(b, 2)],
    ]);
    expect(r!.map((x) => Boolean(x.is_error))).toEqual([false, false]);
    const last = f.tables["me_plans"]!.at(-1)!["plan"] as Plan;
    expect(last.rooms.map((x) => x.finish?.floor?.length)).toEqual([1, 1]);
  });
  it("lets a discipline change its own points only, on the newest plan", async () => {
    const point = (kind: string, by?: string) => ({
      id: `${kind}${by}`,
      kind,
      x: 2,
      y: 2,
      z: null,
      note: "",
      ...(by ? { by } : {}),
    });
    const points = [point("socket"), point("light", "agent"), point("drain", "agent")];
    const plans = saved({}, { points });
    // Somebody saved another version meanwhile, with the same rooms.
    const f = fakeDb({ me_plans: [...plans, { ...plans[0]!, version: 2 }] });
    const [r] = await as("electrical", f, [
      ["propose_services", services({ points: [{ ...services().points[0], kind: "drain" }] })],
      ["propose_services", services({ points: [{ ...services().points[0], drawing_id: null }] })],
      ["propose_services", services({ points: [{ ...services().points[0], x: 350, y: 700 }] })],
      ["propose_services", services()],
    ]);
    expect(r!.map((x) => Boolean(x.is_error))).toEqual([true, true, true, false]);
    expect(r![2]!.content).toContain("outside every room: 350, 700");
    const last = f.tables["me_plans"]!.at(-1)!;
    expect(last["version"]).toBe(3);
    // The person's socket and the other discipline's drain stay; the own earlier light is replaced.
    expect((last["plan"] as Plan).points.map((p) => p.kind)).toEqual(["socket", "drain", "socket"]);
    // Once the rooms are different, positions read from the old ones are refused.
    const moved = saved({ height: 2.8 })[0]!;
    const g = fakeDb({ me_plans: [plans[0]!, { ...moved, version: 2 }] });
    expect((await as("electrical", g, [["propose_services", services()]]))[0]![0]!.is_error).toBe(
      true,
    );
  });

  it("does not touch a priced or hand-corrected quantity", async () => {
    const base = { fs_project_id: FS, spec_status: "needs_confirmation", unit: "pcs" };
    const f = fakeDb({
      me_plans: saved({}, { points: [{ id: "p", kind: "socket", x: 1, y: 1, z: null, note: "" }] }),
      fs_boq_items: [
        {
          ...base,
          id: "1",
          item_code: "ME-PT-SOCKET",
          quantity: 9,
          quantity_changed_reason: "survey",
        },
        { ...base, id: "2", item_code: "ME-FLR-old", quantity: 7, selling_unit_price: 5 },
        { ...base, id: "3", item_code: "ME-CEI-old", quantity: 7 },
      ],
    });
    await as("quantities", f, [["update_quantities", {}]]);
    const codes = f.tables["fs_boq_items"]!.map((b) => `${b["item_code"]}=${b["quantity"]}`);
    expect(codes).toEqual(expect.arrayContaining(["ME-PT-SOCKET=9", "ME-FLR-old=7"]));
    expect(codes).not.toContain("ME-CEI-old=7");
    expect(codes.filter((c) => c.startsWith("ME-PT-SOCKET"))).toHaveLength(1);
  });

  it("does nothing on an approved project", async () => {
    const f = fakeDb({ me_plans: saved() });
    f.tables["fs_projects"]![0]!["status"] = "approved";
    const [a] = await as("architect", f, [["save_plan", plan({ base_version: 1 })]]);
    expect(a![0]!.is_error).toBe(true);
    expect(f.tables["me_plans"]).toHaveLength(1);
  });

  it("records a technical value only from a drawing or the owner, and no second value silently", async () => {
    const fact = {
      section: "mep",
      key: "breaker",
      label_ar: "قاطع",
      value: "32 A",
      unit: null,
      source_kind: "design_proposal",
      drawing_id: null,
      evidence: "typical",
      replaces_existing: false,
    };
    const f = fakeDb({
      me_plans: saved(),
      me_facts: [
        { fs_project_id: FS, section: "mep", key: "agent:breaker", version: 1, value: "25 A" },
      ],
    });
    const [r] = await as("electrical", f, [
      ["record_fact", { ...fact, key: "other" }],
      ["record_fact", { ...fact, source_kind: "owner" }],
    ]);
    expect(r!.map((x) => x.is_error)).toEqual([true, true]);
    expect(r![1]!.content).toContain("25 A");
    expect(f.run.log.some((x) => x["k"] === "conflict")).toBe(true);
  });

  it("offers nothing that approves or prices, and gives each specialist only its tools", () => {
    expect(Object.keys(AGENT_TOOLS).filter((n) => /approve|price|delete|decide/.test(n))).toEqual(
      [],
    );
    for (const a of SPECIALISTS)
      for (const t of toolDefinitions(toolsOf(a))) expect(t.input_schema.type).toBe("object");
    const holders = (t: string) => SPECIALISTS.filter((a) => t in toolsOf(a));
    expect(holders("save_plan")).toEqual(["architect"]);
    expect(holders("update_quantities")).toEqual(["quantities"]);
    expect(holders("propose_services")).toEqual(["electrical", "mechanical"]);
    // The auditor can change nothing.
    expect(Object.keys(toolsOf("quality")).sort()).toEqual(
      [...TEAM.quality.tools, "read_sheet", "submit_review"].sort(),
    );
    expect(Object.keys(toolsOf("quality")).join()).not.toMatch(/save|propose|update|record|add/);
  });

  it("adds up prices per currency and says why a total is not final", () => {
    const row = (over: Row) =>
      ({ item_code: "x", spec_status: "approved", tier: null, currency: "USD", ...over }) as never;
    const r = costSummary(
      [
        row({ item_code: "a", selling_unit_price: 2, total_price: 20 }),
        row({ item_code: "b", selling_unit_price: 5, total_price: 5, currency: "SYP" }),
        row({ item_code: "c", selling_unit_price: 0, total_price: 0 }),
      ],
      [],
    );
    expect(r).toMatchObject({
      final: false,
      total_of_priced_items: { USD: 20, SYP: 5 },
      items_without_price: ["c"],
    });
    expect(
      costSummary([row({ item_code: "a", selling_unit_price: 2, total_price: 20 })], []).final,
    ).toBe(true);
  });
});

describe("task graph and conflicts", () => {
  const t = (key: string, agent: Specialist, depends_on: string[] = [], revises = null) => ({
    key,
    agent,
    title: key,
    brief: { instructions: "", revises },
    depends_on,
  });
  it("refuses circles and two tasks for one specialist, and repairs keys", () => {
    expect(() => planTasks([t("a", "architect", ["q"]), t("q", "quantities")], [])).toThrow("wait");
    // A drawing number as a dependency, and a key of an earlier round: both seen from a real model.
    expect(planTasks([t("a", "electrical", ["e-01"])], [])[0]!.depends_on).toEqual([]);
    const again = planTasks(
      [t("a", "architect"), t("b", "cad", ["a"])],
      [{ key: "a", agent: "architect" }],
    );
    expect(again.map((x) => x.key).slice(0, 2)).toEqual(["a-2", "b"]);
    expect(again[1]!.depends_on).toEqual(["a-2"]);
    expect(() => planTasks([t("a", "cad"), t("b", "cad")], [])).toThrow("at most one");
  });
  it("sees old work and different values by itself", () => {
    const task = (agent: Specialist, plan_version: number, value?: string): TeamTask => ({
      id: agent,
      key: agent,
      agent,
      status: "done",
      reported: false,
      plan_version,
      result: value ? { outputs: [{ ...output("ceiling_height", value), basis: "drawing" }] } : {},
    });
    const found = findConflicts(
      [task("architect", 1, "3.00"), task("electrical", 1, "2.80"), task("quantities", 2)],
      { version: 3, geometry: 1 },
    );
    expect(found).toHaveLength(2);
    expect(found.join()).toContain("2.80");
    expect(
      findConflicts([task("architect", 3, "3.00"), task("electrical", 3, "3")], {
        version: 3,
        geometry: 3,
      }),
    ).toEqual([]);
  });
});

describe("free engines", () => {
  const free = (over: Partial<Engine>) => script({}, { free: true, dailyRequests: 50, ...over });
  const calls = (n: number, cost = 0) => ({
    me_agent_calls: Array.from({ length: n }, () => ({
      ...{ run_id: "run", provider: "openrouter", cost_usd: cost, state: "settled" },
    })),
  });
  const busy = (problem: "rate" | "quota") => async () => {
    throw new EngineError(problem, problem === "rate");
  };
  const limits = (f: ReturnType<typeof fakeDb>) =>
    f.run.log.filter((x) => x["k"] === "limit").map((x) => x["which"]);

  it("never goes on to a paid engine when a free one is busy", async () => {
    const paid = script({});
    const f = fakeDb();
    const first = free({ id: "openrouter", call: busy("rate") }).engine;
    const w = work(f, paid.engine, first);
    w.gateway.routes = { ...DEFAULT_ROUTES, reasoning: ["openrouter", "anthropic"] };
    await agentStep(w, "run").catch(() => null);
    expect(paid.seen).toHaveLength(0);
    expect(f.charges.map((c) => c["_provider"])).toEqual(["openrouter"]);
  });
  it("waits for a person when the free requests of the day are used up", async () => {
    const told = fakeDb();
    expect(await play(told, free({ id: "openrouter", call: busy("quota") }).engine)).toBe(
      "waiting",
    );
    expect(limits(told)).toEqual(["requests"]);
    // Our own count stops before the provider has to.
    const counted = fakeDb(calls(50));
    expect(await play(counted, free({ id: "openrouter" }).engine)).toBe("waiting");
    expect(counted.charges).toHaveLength(0);
    expect(limits(counted)).toEqual(["requests"]);
  });
  it("stops when a free engine reports a cost, and when a run makes too many calls", async () => {
    const f = fakeDb(calls(3, 0.01));
    expect(await play(f, free({ id: "openrouter" }).engine)).toBe("waiting");
    expect(limits(f)).toEqual(["charged"]);
    const long = fakeDb(calls(7));
    const w = { ...work(long, free({ id: "openrouter" }).engine), maxCalls: 7 };
    expect(await agentStep(w, "run")).toBe("waiting");
    expect(limits(long)).toEqual(["calls"]);
  });
});
