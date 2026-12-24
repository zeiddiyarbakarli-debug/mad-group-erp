/**
 * Gives the real team an invented flat with known answers and measures what it entered.
 *
 *   bun scripts/team/evaluate.ts --start full      a new file with drawings, then a run (scenarios: full, services, dxf, dxf_full, audit)
 *   bun scripts/team/evaluate.ts --score <file id>
 *
 * A worker with a real engine does the work (scripts/team/worker.ts). Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
 * EVAL_EMAIL and EVAL_PASSWORD of a test user. Refuses the live project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { planToDxf, type Plan } from "@/lib/engineer/plan";
import { PRODUCTION_REF } from "../dev/database-guard";

const env = (k: string) => process.env[k] ?? "";
const url = env("SUPABASE_URL");
if (!url || url.includes(PRODUCTION_REF)) throw new Error("A test database is needed");
const db = createClient(url, env("SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false } });
const signed = await db.auth.signInWithPassword({
  email: env("EVAL_EMAIL"),
  password: env("EVAL_PASSWORD"),
});
if (signed.error) throw signed.error;
const must = async <T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as T;
};

/** The flat of scripts/benchmark/data/plan.png and services.png. Sizes are inside faces, in metres. */
const ROOMS = [
  { names: /صالون|living/i, w: 6, d: 5, doors: 1, windows: 2, sockets: 4, lights: 2, water: 0 },
  { names: /نوم|bedroom/i, w: 4, d: 5, doors: 1, windows: 1, sockets: 3, lights: 1, water: 0 },
  { names: /مطبخ|kitchen/i, w: 4, d: 3, doors: 1, windows: 1, sockets: 5, lights: 1, water: 1 },
  { names: /موزع|hall/i, w: 3.5, d: 3, doors: 1, windows: 0, sockets: 1, lights: 1, water: 0 },
  { names: /حمام|bath/i, w: 2.5, d: 3, doors: 1, windows: 0, sockets: 1, lights: 1, water: 3 },
];
const HEIGHT = 2.8;
/** The same flat as a correct plan: room, x, y, then its openings as wall, start, width. */
const TRUE_PLAN = [
  {
    name: "صالون",
    kind: "living",
    x: 0,
    y: 0,
    windows: [
      [0, 1, 2],
      [3, 1.5, 2],
    ],
    doors: [],
  },
  { name: "غرفة نوم", kind: "bedroom", x: 6, y: 0, windows: [[0, 1.2, 1.6]], doors: [] },
  { name: "مطبخ", kind: "kitchen", x: 0, y: 5, windows: [[2, 1.4, 1.4]], doors: [[1, 1.2, 0.9]] },
  {
    ...{ name: "موزع", kind: "corridor", x: 4, y: 5, windows: [] },
    doors: [
      [0, 0.6, 0.9],
      [0, 2.4, 0.9],
      [1, 1.2, 0.9],
      [2, 1.4, 0.9],
    ],
  },
  { name: "حمام", kind: "main_bathroom", x: 7.5, y: 5, windows: [], doors: [] },
];
/** Where the symbols are on services.png, in metres of the plan. */
const TRUE_POINTS: Record<"socket" | "light" | "water", [number, number][]> = {
  socket: [
    [0.6, 0.5],
    [5.4, 0.5],
    [0.6, 4.4],
    [3.4, 4.4],
    [6.6, 0.5],
    [9.4, 0.5],
    [9.4, 4.4],
    [0.6, 5.6],
    [1.4, 5.6],
    [2.2, 5.6],
    [3.2, 5.6],
    [0.6, 7.4],
    [6.9, 7.6],
    [9.5, 5.6],
  ],
  light: [
    [2, 1.4],
    [4, 1.4],
    [8, 1.4],
    [2, 6.2],
    [5.6, 6.3],
    [8.8, 6.6],
  ],
  water: [
    [3.2, 7.4],
    [9.5, 7.6],
    [8, 7.6],
    [9.5, 6.2],
  ],
};
/** Entered by a person before the run, so its total is known. */
const PRICED = { quantity: 5, price: 120, total: 600 };
const SCENARIOS = {
  full: "شقة تجريبية مخترعة. المطلوب: ارسموا المخطط من اللوحة A-01 بكل الغرف والأبواب والشبابيك، وأدخلوا نقاط الكهرباء والمياه الظاهرة في اللوحة E-01، واقترحوا طبقات التشطيب من مكتبة المواد إن وجدت، واحصروا الكميات، واجمعوا الكلفة من الأسعار الموثقة فقط. ارتفاع السقف الصافي 2.80 م في كل الغرف. نمط التصميم حديث بسيط.",
  // The plan is already right, so every later discipline is measured whatever the architect can do.
  services:
    "شقة تجريبية مخترعة. المخطط المحفوظ أدخله شخص وهو صحيح ومعتمد. المطلوب: أدخلوا نقاط الكهرباء والمياه الظاهرة في اللوحة E-01، واقترحوا طبقات التشطيب من مكتبة المواد إن وجدت، واحصروا الكميات، واجمعوا الكلفة من الأسعار الموثقة فقط. ارتفاع السقف الصافي 2.80 م في كل الغرف. نمط التصميم حديث بسيط.",
  // Only the outlines, exact and with room names: does the team use a measured drawing without changing it?
  dxf: "شقة تجريبية مخترعة. المطلوب: اقرؤوا الغرف من ملف DXF رقم A-01 واحفظوا المخطط كما هو في الملف، ثم احصروا الكميات. لا أبواب ولا شبابيك في الملف. ارتفاع السقف الصافي 2.80 م في كل الغرف.",
  // Everything measured by code: doors, windows and symbols are in the file too.
  dxf_full:
    "شقة تجريبية مخترعة. المطلوب: اقرؤوا الغرف والأبواب والشبابيك من ملف DXF رقم A-01 واحفظوا المخطط كما هو في الملف، وأدخلوا نقاط الكهرباء والمياه الموجودة في الملف نفسه، ثم احصروا الكميات واجمعوا الكلفة من الأسعار الموثقة فقط. ارتفاع السقف الصافي 2.80 م في كل الغرف. مناسيب النقاط غير معروفة.",
  audit:
    "شقة تجريبية مخترعة. جدول الغرف في الملف أدخله شخص من اللوحة A-01. المطلوب فقط تدقيق مستقل من مسؤول الجودة: قارنوا أبعاد كل غرفة في الجدول بالأبعاد المكتوبة على اللوحة واذكروا كل فرق. لا ترسموا شيئاً ولا تغيروا شيئاً.",
};
type Scenario = keyof typeof SCENARIOS;

function truePlan() {
  const rooms = TRUE_PLAN.map((r, i) => {
    const { w, d } = ROOMS[i]!;
    const [x, y] = [r.x, r.y];
    return {
      ...{ id: crypto.randomUUID(), name: r.name, kind: r.kind, height: HEIGHT },
      pts: [
        [x, y],
        [x + w, y],
        [x + w, y + d],
        [x, y + d],
      ],
    };
  });
  const openings = TRUE_PLAN.flatMap((r, i) =>
    (["doors", "windows"] as const).flatMap((list) =>
      r[list].map(([edge, at, width]) => ({
        ...{ id: crypto.randomUUID(), room: rooms[i]!.id, edge, at, width },
        ...{ kind: list === "doors" ? "door" : "window", height: null, sill: null },
      })),
    ),
  );
  return { rooms, openings };
}

const WATER = ["water_cold", "water_cold", "floor_drain", "drain"];
function dxfPlan() {
  const points = Object.entries(TRUE_POINTS).flatMap(([kind, list]) =>
    list.map(([x, y], i) => ({ kind: kind === "water" ? WATER[i] : kind, x, y, z: null })),
  );
  return { ...truePlan(), points };
}

async function start(name: Scenario) {
  const fsId = crypto.randomUUID();
  await must(
    db
      .from("fs_projects")
      .insert({ id: fsId, title: `تقييم ${name}`, currency: "USD" })
      .select(),
  );
  const isDxf = name === "dxf" || name === "dxf_full";
  const sheets = isDxf ? [] : name !== "audit" ? ["plan", "services"] : ["plan"];
  if (isDxf) {
    const bytes = new TextEncoder().encode(
      planToDxf({
        v: 1,
        ...(name === "dxf" ? { rooms: truePlan().rooms, openings: [], points: [] } : dxfPlan()),
      } as never),
    );
    const path = `studio/${fsId}/${crypto.randomUUID()}.dxf`;
    const contentType = "image/vnd.dxf";
    await must(db.storage.from("project-files").upload(path, bytes, { contentType }));
    await must(
      db.from("fs_drawings").insert({
        ...{ fs_project_id: fsId, drawing_number: "A-01", title: "Floor plan" },
        ...{ discipline: "architectural", file_path: path, file_name: "plan.dxf" },
        ...{ mime_type: contentType, file_size: bytes.byteLength },
      }),
    );
  }
  for (const [i, sheet] of sheets.entries()) {
    const bytes = readFileSync(join(import.meta.dirname, "../benchmark/data", `${sheet}.png`));
    const path = `studio/${fsId}/${crypto.randomUUID()}.png`;
    await must(db.storage.from("project-files").upload(path, bytes, { contentType: "image/png" }));
    await must(
      db.from("fs_drawings").insert({
        fs_project_id: fsId,
        drawing_number: i ? "E-01" : "A-01",
        title: i ? "Services" : "Floor plan",
        discipline: i ? "electrical" : "architectural",
        ...{ file_path: path, file_name: `${sheet}.png` },
        ...{ mime_type: "image/png", file_size: bytes.byteLength },
      }),
    );
  }
  if (["full", "services", "dxf_full"].includes(name))
    await must(
      db.from("fs_boq_items").insert({
        ...{
          fs_project_id: fsId,
          item_code: "D-01",
          description: "توريد أبواب داخلية",
          unit: "pcs",
        },
        ...{ quantity: PRICED.quantity, selling_unit_price: PRICED.price, currency: "USD" },
        ...{ trade: "doors", quantity_source: "اللوحة A-01", spec_status: "approved" },
        price_basis: "عرض تجريبي T-100 بتاريخ 2026-12-01",
      }),
    );
  if (name === "audit")
    // Two planted errors: the bedroom is 4.00 wide and the kitchen 3.00 deep on the sheet.
    await must(
      db.from("fs_rooms").insert(
        ROOMS.map((r, i) => {
          const width = i === 1 ? 4.6 : r.w;
          const length = i === 2 ? 3.4 : r.d;
          return {
            fs_project_id: fsId,
            name_ar: ["صالون", "غرفة نوم", "مطبخ", "موزع", "حمام"][i],
            ...{ width_m: width, length_m: length, height_m: HEIGHT },
            floor_area_m2: Math.round(width * length * 100) / 100,
            measure_source: "from_drawing",
          };
        }),
      ),
    );
  if (name === "services") {
    const { rooms, openings } = truePlan();
    await must(
      db.from("fs_rooms").insert(
        rooms.map((r, i) => ({
          ...{ id: r.id, fs_project_id: fsId, name_ar: r.name, kind: r.kind, sort_order: i },
          ...{ length_m: ROOMS[i]!.d, width_m: ROOMS[i]!.w, height_m: HEIGHT },
          floor_area_m2: ROOMS[i]!.d * ROOMS[i]!.w,
          measure_source: "from_drawing",
        })),
      ),
    );
    const plan = { v: 1, rooms, openings, points: [] };
    await must(db.rpc("me_save_plan", { _fs: fsId, _plan: plan, _base: 0, _note: "صحيح" }));
  }
  const run = await must<string>(db.rpc("me_agent_start", { _fs: fsId, _text: SCENARIOS[name] }));
  console.log(JSON.stringify({ scenario: name, file: fsId, run }));
}

const near = (a: number | null | undefined, b: number, share = 0.02) =>
  a != null && Math.abs(a - b) <= b * share;

async function score(fsId: string) {
  const own = (t: string, cols: string) => db.from(t).select(cols).eq("fs_project_id", fsId);
  type Row = Record<string, never>;
  const [runs, plans, rooms, boq, facts] = await Promise.all([
    must<{ id: string; status: string; log: Row[]; created_at: string; updated_at: string }[]>(
      own("me_agent_runs", "*"),
    ),
    must<{ version: number; plan: Plan }[]>(
      own("me_plans", "version,plan").order("version", { ascending: false }),
    ),
    must<Row[]>(own("fs_rooms", "*")),
    must<Row[]>(own("fs_boq_items", "*")),
    must<Row[]>(own("me_facts", "*")),
  ]);
  const run = runs[0]!;
  const by = (t: string, cols = "*") => must<Row[]>(db.from(t).select(cols).eq("run_id", run.id));
  const [tasks, calls, steps] = await Promise.all([
    by("me_agent_tasks", "key,agent,status,result"),
    by("me_agent_calls"),
    by("me_agent_steps"),
  ]);
  const plan = plans[0]?.plan;
  const box = (p: [number, number][]) => {
    const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    return {
      w: x1 - x0,
      d: y1 - y0,
      has: (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
    };
  };
  const mine = (plan?.rooms ?? []).map((r) => ({ ...r, box: box(r.pts as never) }));
  const isWater = /water|drain|toilet|basin|sink|shower/;
  const detail = ROOMS.map((want) => {
    const r = mine.find((x) => want.names.test(x.name));
    const at = (plan?.points ?? []).filter((p) => r?.box.has(p.x, p.y));
    const n = (kind: string) =>
      (plan?.openings ?? []).filter((o) => o.kind === kind && o.room === r?.id).length;
    return {
      room: String(want.names).split("|")[0]!.slice(1),
      found: !!r,
      size: !!r && near(r.box.w, want.w) && near(r.box.d, want.d),
      got: r ? `${r.box.w.toFixed(2)} x ${r.box.d.toFixed(2)}` : null,
      height: r?.height ?? null,
      windows: [n("window"), want.windows],
      sockets: [at.filter((p) => /socket/.test(p.kind)).length, want.sockets],
      lights: [at.filter((p) => /light|lamp/.test(p.kind)).length, want.lights],
      water: [at.filter((p) => isWater.test(p.kind)).length, want.water],
    };
  });
  /** Each symbol can be matched once, by a point of its kind at most half a metre away. */
  const placed = (kind: keyof typeof TRUE_POINTS, is: RegExp) => {
    const entered = (plan?.points ?? []).filter((p) => is.test(p.kind));
    const open = [...entered];
    const hits = TRUE_POINTS[kind].filter(([x, y]) => {
      const at = open.findIndex((p) => Math.hypot(p.x - x, p.y - y) <= 0.5);
      if (at >= 0) open.splice(at, 1);
      return at >= 0;
    }).length;
    return {
      ...{ onSheet: TRUE_POINTS[kind].length, entered: entered.length, rightPlace: hits },
      ...{ missed: TRUE_POINTS[kind].length - hits, wrong: open.length },
    };
  };
  const layers = mine.flatMap((r) => Object.values(r.finish ?? {}).flat());
  const latency = calls.map((c) => Number(c["latency_ms"] ?? 0)).sort((a, b) => a - b);
  const sum = (k: string) => calls.reduce((a, c) => a + Number(c[k] ?? 0), 0);
  const added = boq.filter((b) => b["item_code"] !== "D-01");
  console.log(
    JSON.stringify(
      {
        status: run.status,
        minutes: Math.round((Date.parse(run.updated_at) - Date.parse(run.created_at)) / 6000) / 10,
        tasks: tasks.map(
          (t) =>
            `${t["agent"]}: ${(t["result"] as { status?: string } | null)?.status ?? t["status"]}`,
        ),
        rooms: {
          right: detail.filter((d) => d.found).length,
          of: 5,
          invented: mine.length - detail.filter((d) => d.found).length,
        },
        sizes: { right: detail.filter((d) => d.size).length, of: 5 },
        doors: [(plan?.openings ?? []).filter((o) => o.kind === "door").length, 5],
        windows: [(plan?.openings ?? []).filter((o) => o.kind === "window").length, 4],
        detail,
        points: {
          socket: placed("socket", /socket/),
          light: placed("light", /light|lamp/),
          water: placed("water", isWater),
          total: plan?.points.length ?? 0,
        },
        layers: {
          count: layers.length,
          thicknessWithoutSource: layers.filter((l) => l?.mm != null && !l.source).length,
        },
        roomSchedule: rooms.map((r) => [
          r["name_ar"],
          r["floor_area_m2"],
          r["wall_area_m2"],
          r["measure_source"],
        ]),
        quantities: added.map((b) => [
          b["trade"],
          b["quantity"],
          b["unit"],
          b["selling_unit_price"],
          b["spec_status"],
        ]),
        // The column cannot be empty: 0 means that the item has no price yet.
        inventedPrices: added.filter(
          (b) => Number(b["selling_unit_price"]) > 0 && !b["price_basis"],
        ).length,
        facts: facts.map((f) => [f["key"], f["value"], f["basis"], f["state"]]),
        review: run.log.filter((x) => x["k"] === "audit").map((x) => x["findings"]),
        report: run.log.filter((x) => ["report", "question"].includes(x["k"])),
        problems: run.log.filter((x) =>
          ["error", "blocked", "failed", "engine", "retry", "conflicts"].includes(x["k"]),
        ),
        calls: {
          count: calls.length,
          byAgent: calls.reduce<
            Record<string, { calls: number; failed: number; in: number; out: number }>
          >((a, c) => {
            const x = (a[c["agent"]] ??= { calls: 0, failed: 0, in: 0, out: 0 });
            x.calls++;
            if (c["state"] !== "settled") x.failed++;
            x.in += Number(c["input_tokens"]);
            x.out += Number(c["output_tokens"]);
            return a;
          }, {}),
          engines: [...new Set(calls.map((c) => `${c["provider"]}:${c["model"]}`))],
          input: sum("input_tokens"),
          output: sum("output_tokens"),
          usd: sum("cost_usd"),
          medianSeconds: Math.round((latency[latency.length >> 1] ?? 0) / 1000),
          slowestSeconds: Math.round((latency.at(-1) ?? 0) / 1000),
        },
        steps: steps.reduce<Record<string, number>>(
          (a, s) => ({ ...a, [s["outcome"]]: (a[s["outcome"]] ?? 0) + 1 }),
          {},
        ),
      },
      null,
      1,
    ),
  );
}

const { values } = parseArgs({ options: { start: { type: "string" }, score: { type: "string" } } });
if (values.start && values.start in SCENARIOS) await start(values.start as Scenario);
else if (values.score) await score(values.score);
else throw new Error("--start full|services|dxf|dxf_full|audit or --score <file id>");
await db.auth.signOut({ scope: "local" });
