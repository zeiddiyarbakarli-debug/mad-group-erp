import { describe, expect, it } from "vitest";
import { agentStep } from "@/lib/agent/step.server";
import type { CallModel, ModelReply, ModelRequest } from "@/lib/agent/model.server";
import type { Plan } from "@/lib/engineer/plan";
import { AGENT_TOOLS, toolDefinitions, type Db } from "@/lib/agent/tools";

/* An invented project, an in-memory database and a scripted model. No real model is called. */
const FS = "f0000000-0000-4000-8000-000000000001";
const DRAWING = "d0000000-0000-4000-8000-000000000001";
type Row = Record<string, unknown>;

function fakeDb(over: Record<string, Row[]> = {}, spent = { month: 0, run: 0 }) {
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
    audit: "none",
    turn: 0,
    messages: [JSON.stringify({ role: "user", content: "5 × 4 m room" })],
    log: [{ k: "owner", at: "", text: "5 × 4 m room" }] as Row[],
  };
  const charges: Row[] = [];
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
    if (name === "me_agent_claim")
      return run.status === "running" ? yes(structuredClone(run)) : no("NOT_RUNNING");
    if (name === "me_agent_save") {
      if (run.status !== "running" || run.turn !== a["_turn"]) return no("NOT_RUNNING");
      run.messages.push(...(a["_messages"] as string[]));
      run.log.push(...(a["_log"] as Row[]));
      Object.assign(run, { status: a["_status"], audit: a["_audit"], turn: run.turn + 1 });
      return yes();
    }
    if (name === "me_agent_spent") return yes(spent);
    if (name === "me_agent_charge") return (charges.push(a), yes());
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
  const storage = {
    from: () => ({
      download: async () => ({
        data: { arrayBuffer: async () => new TextEncoder().encode("abcd").buffer },
        error: null,
      }),
    }),
  };
  return { db: { from: query, rpc, storage } as unknown as Db, tables, run, charges };
}

const usage = { input: 1000, cacheWrite: 0, cacheRead: 0, output: 100 };
const say = (text: string, stop = "end_turn"): ModelReply =>
  ({ content: [{ type: "text", text }], model: "m", stop, usage, cost: 0.01 }) as never;
const use = (...calls: [string, unknown][]): ModelReply =>
  ({
    content: calls.map(([name, input], i) => ({ type: "tool_use", id: `t${i}`, name, input })),
    model: "m",
    stop: "tool_use",
    usage,
    cost: 0.01,
  }) as never;

function script(...replies: ModelReply[]) {
  const seen: ModelRequest[] = [];
  const call: CallModel = async (req) => {
    seen.push(structuredClone(req));
    const next = replies.shift();
    if (!next) throw new Error("the script is over");
    return next;
  };
  return { call, seen };
}
const LIMITS = { monthUsd: 50, runUsd: 5 };
async function play(f: ReturnType<typeof fakeDb>, call: CallModel, limits = LIMITS) {
  let status = "running";
  for (let i = 0; i < 20 && status === "running"; i++)
    status = await agentStep(f.db, call, "run", limits);
  return status;
}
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
  points: [{ kind: "socket", x: 1, y: 1, mounting_height_m: null }],
  ...over,
});
const lastResults = (r: ModelRequest) =>
  r.messages.at(-1)!.content as { content: unknown; is_error?: boolean }[];

describe("agent run", () => {
  it("drafts plan, rooms and quantities, is audited, and waits for its question", async () => {
    const f = fakeDb();
    const { call, seen } = script(
      use(["read_project", {}], ["view_drawing", { drawing_id: DRAWING }]),
      use(["save_plan", plan()]),
      use(["update_quantities", {}], ["ask_owner", { questions: ["ما ارتفاع السقف؟"] }]),
      say("تقرير"),
      say('{"findings":[]}'),
    );
    expect(await play(f, call)).toBe("waiting");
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
    expect(f.charges).toHaveLength(5);
    // The auditor starts without the engineer's conversation, but with the drawing.
    expect(seen[4]!.messages).toHaveLength(1);
    expect(seen[4]!.tools).toBeUndefined();
    expect(JSON.stringify(seen[4]!.messages)).toContain('"type":"image"');
    // Client details never leave, and files are not stored in the conversation.
    expect(JSON.stringify(seen)).not.toContain("SECRET");
    expect(f.run.messages.join()).not.toContain("base64");
    // What was sent before is sent again unchanged.
    for (const n of [1, 2, 3])
      expect(seen[n]!.messages.slice(0, seen[n - 1]!.messages.length)).toEqual(
        seen[n - 1]!.messages,
      );
  });

  it("hands the auditor's findings back once and then finishes", async () => {
    const f = fakeDb();
    const { call, seen } = script(
      use(["save_plan", plan()]),
      say("تقرير"),
      say('{"findings":[{"severity":"error","text":"العرض 3","evidence":"3.00"}]}'),
      use([
        "save_plan",
        plan(
          { base_version: 1 },
          {
            corners: [
              [0, 0],
              [5, 0],
              [5, 3],
              [0, 3],
            ],
            id: "r2",
          },
        ),
      ]),
      use(["update_quantities", {}]),
      say("تقرير مصحح"),
    );
    expect(await play(f, call)).toBe("done");
    expect(JSON.stringify(seen[3]!.messages.at(-1))).toContain("العرض 3");
    // The agent's own earlier room is replaced, not counted twice.
    expect(f.tables["fs_rooms"]).toMatchObject([{ floor_area_m2: 15 }]);
  });

  it("returns mistakes to the model and saves nothing from them", async () => {
    const f = fakeDb();
    const crossed = plan(
      {},
      {
        corners: [
          [0, 0],
          [5, 4],
          [5, 0],
          [0, 4],
        ],
      },
    );
    const { call, seen } = script(
      use(
        ["save_plan", { rooms: [] }],
        ["save_plan", crossed],
        ["save_plan", plan({ base_version: 7 })],
        ["approve_everything", {}],
        ["view_drawing", { drawing_id: "d0000000-0000-4000-8000-000000000009" }],
      ),
      say("لم أستطع"),
    );
    expect(await play(f, call)).toBe("done");
    expect(lastResults(seen[1]!).map((r) => r.is_error)).toEqual([true, true, true, true, true]);
    expect(f.tables["me_plans"]).toEqual([]);
  });

  it("keeps measurements and rooms that a person entered", async () => {
    const mine = "a0000000-0000-4000-8000-000000000001";
    const f = fakeDb({
      fs_rooms: [
        { id: mine, fs_project_id: FS, name_ar: "غرفتي", floor_area_m2: 33, measure_note: null },
      ],
      me_plans: [
        {
          fs_project_id: FS,
          version: 1,
          note: null,
          plan: {
            v: 1,
            rooms: [
              {
                id: mine,
                name: "غرفتي",
                kind: "living",
                pts: [
                  [0, 0],
                  [5, 0],
                  [5, 4],
                ],
                height: null,
              },
            ],
            openings: [],
            points: [],
          },
        },
      ],
    });
    const { call, seen } = script(
      use(["save_plan", plan({ base_version: 1 })]),
      use(["save_plan", plan({ base_version: 1 }, { id: mine })]),
      say("تم"),
      say('{"findings":[]}'),
    );
    expect(await play(f, call)).toBe("done");
    expect(lastResults(seen[1]!)[0]!.content).toContain("غرفتي");
    expect(f.tables["fs_rooms"]).toMatchObject([{ name_ar: "غرفتي", floor_area_m2: 33 }]);
  });

  it("proposes layers, furniture and routes, and keeps those a person entered", async () => {
    const mine = "a0000000-0000-4000-8000-000000000001";
    const own = { id: "person01", name: "دهان", existing: false, product: null, color: null };
    const f = fakeDb({
      me_plans: [
        {
          fs_project_id: FS,
          version: 1,
          note: "MAD ENGINEER agent",
          plan: {
            v: 1,
            rooms: [
              {
                id: mine,
                name: "صالون",
                kind: "living",
                height: 3,
                pts: [
                  [0, 0],
                  [5, 0],
                  [5, 4],
                  [0, 4],
                ],
                finish: { wall: [{ ...own, mm: 1, source: "معاينة" }] },
              },
            ],
            openings: [],
            points: [],
          },
        },
      ],
      fs_rooms: [{ id: mine, fs_project_id: FS, name_ar: "صالون", floor_area_m2: 20 }],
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
        { room_id: mine, surface: "floor", layers: floor },
        { room_id: mine, surface: "wall", layers: [layer("ورق جدران")] },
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
      routes: [],
      ...over,
    });
    const { call, seen } = script(
      use(
        ["propose_fitout", fitout({}, [layer("تسوية", { thickness_mm: 50 })])],
        ["propose_fitout", fitout({}, [layer("بلاط", { product_id: mine })])],
        ["propose_fitout", fitout()],
      ),
      use(["update_quantities", {}]),
      // A later plan does not lose the fit-out, and a second proposal replaces the first.
      use(["save_plan", plan({ base_version: 2 }, { id: mine, height_m: 3 })]),
      use(["propose_fitout", fitout({ base_version: 3, furniture: [] })]),
      say("تم"),
      say('{"findings":[]}'),
    );
    expect(await play(f, call)).toBe("done");
    expect(lastResults(seen[1]!).map((r) => Boolean(r.is_error))).toEqual([true, true, false]);
    expect(lastResults(seen[1]!)[2]!.content).toContain("صالون: wall");
    const saved = f.tables["me_plans"]!.map((x) => x["plan"] as Plan);
    expect(saved[2]!.items).toHaveLength(1);
    expect(saved[2]!.rooms[0]!.finish!.floor!.map((l) => l.name)).toEqual(["تسوية", "بلاط"]);
    expect(saved[3]!.items).toEqual([]);
    expect(saved[3]!.rooms[0]!.finish!.wall).toEqual([{ ...own, mm: 1, source: "معاينة" }]);
    const rows = f.tables["fs_boq_items"]!;
    expect(rows.map((b) => [b["trade"], b["quantity"]])).toContainEqual(["floor_layer", 20]);
    expect(rows.map((b) => [b["trade"], b["quantity"]])).toContainEqual(["furniture", 1]);
    expect(rows.every((b) => !("selling_unit_price" in b) && !("product_id" in b))).toBe(true);
  });

  it("does not touch a priced or hand-corrected quantity", async () => {
    const base = { fs_project_id: FS, spec_status: "needs_confirmation", unit: "pcs" };
    const f = fakeDb({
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
    const { call } = script(
      use(["save_plan", plan()]),
      use(["update_quantities", {}]),
      say("تم"),
      say('{"findings":[]}'),
    );
    await play(f, call);
    const codes = f.tables["fs_boq_items"]!.map((b) => `${b["item_code"]}=${b["quantity"]}`);
    expect(codes).toEqual(expect.arrayContaining(["ME-PT-SOCKET=9", "ME-FLR-old=7"]));
    expect(codes).not.toContain("ME-CEI-old=7");
    expect(codes.filter((c) => c.startsWith("ME-PT-SOCKET"))).toHaveLength(1);
  });

  it("stops before the call when a limit is reached", async () => {
    for (const spent of [
      { month: 50, run: 0 },
      { month: 6, run: 5 },
    ]) {
      const f = fakeDb({}, spent);
      const { call, seen } = script(say("x"));
      expect(await play(f, call)).toBe("waiting");
      expect(seen).toHaveLength(0);
    }
  });

  it("runs no tool from a cut-off or declined answer, and still records its cost", async () => {
    for (const stop of ["max_tokens", "refusal", "schema_enforcement_failed"]) {
      const f = fakeDb();
      const { call } = script({ ...use(["save_plan", plan()]), stop });
      expect(await play(f, call)).toBe("failed");
      expect(f.tables["me_plans"]).toBeUndefined();
      expect(f.run.messages).toHaveLength(1);
      expect(f.charges).toHaveLength(1);
    }
  });

  it("does nothing on an approved project", async () => {
    const f = fakeDb();
    f.tables["fs_projects"]![0]!["status"] = "approved";
    const { call, seen } = script(use(["save_plan", plan()], ["update_quantities", {}]), say("x"));
    await play(f, call);
    expect(lastResults(seen[1]!).every((r) => r.is_error)).toBe(true);
  });
});

describe("agent tools", () => {
  it("offers nothing that approves or prices", () => {
    expect(Object.keys(AGENT_TOOLS).filter((n) => /approve|price|delete|decide/.test(n))).toEqual(
      [],
    );
    for (const t of toolDefinitions()) expect(t.input_schema.type).toBe("object");
  });
  it("records a technical value only from a drawing or the owner", async () => {
    const f = fakeDb();
    const fact = {
      section: "mep",
      key: "breaker",
      label_ar: "قاطع",
      value: "32 A",
      unit: null,
      source_kind: "design_proposal",
      drawing_id: null,
      evidence: "typical",
    };
    const { call, seen } = script(use(["record_fact", fact]), say("x"));
    await play(f, call);
    expect(lastResults(seen[1]!)[0]!.is_error).toBe(true);
  });
});
