import { describe, expect, it } from "vitest";
import { readDxf } from "@/lib/engineer/dxf";
import { draftQuantities, factsFromFile, review, type ProjectInput } from "@/lib/engineer/engine";
import { ENGINEER_LABELS } from "@/lib/engineer/labels";
import type { Plan } from "@/lib/engineer/plan";
import { TOOLS } from "@/lib/engineer/registry";
import type { FsBoq, FsDrawing, FsProduct, FsProject, FsRoom } from "@/lib/studio";

const project = {
  code: "T-1",
  currency: "USD",
  scope: "full_finishing",
  gross_area_m2: 100,
} as FsProject;
const room = (o: Partial<FsRoom> = {}) =>
  ({
    id: "11111111-room",
    kind: "living",
    name_ar: "صالون",
    name_en: "Living",
    length_m: 5,
    width_m: 4,
    height_m: 3,
    openings_area_m2: 2,
    measure_source: "site_survey",
    ...o,
  }) as FsRoom;
const item = (o: Partial<FsBoq> = {}) =>
  ({
    item_code: "A1",
    description: "x",
    room_id: null,
    trade: null,
    quantity: 1,
    quantity_source: "survey",
    currency: "USD",
    selling_unit_price: 1,
    price_basis: "list",
    spec_status: "approved",
    ...o,
  }) as FsBoq;
const input = (o: Partial<ProjectInput> = {}): ProjectInput => ({
  project,
  rooms: [],
  drawings: [],
  boq: [],
  selections: [],
  products: [],
  steps: [],
  schedule: [],
  visuals: [],
  versions: [],
  facts: [],
  ...o,
});
const codes = (i: ProjectInput) => review(i).findings.map((f) => f.code);

describe("review of an empty file (the state of the pilot project)", () => {
  const r = review(input());
  it("completes nothing and invents nothing", () => {
    expect(r.progress).toEqual({ completed: 0, total: 16 });
    expect(r.drafts).toEqual([]);
    expect(r.findings.map((f) => f.code)).toEqual(
      expect.arrayContaining([
        "brief.missing",
        "drawing.architectural",
        "rooms.none",
        "drawing.electrical",
      ]),
    );
    expect(r.questions.length).toBeGreaterThan(0);
  });
});

describe("quantity drafts", () => {
  it("calculates net areas with formula, source and confidence", () => {
    const d = draftQuantities([room()], []);
    expect(d.map((x) => x.quantity)).toEqual([20, 52, 20]);
    expect(d[1]).toMatchObject({ formula: "2 × (5 + 4) × 3 − 2", confidence: "high" });
  });
  it("states the assumption when openings are unknown, and never guesses a height", () => {
    const d = draftQuantities([room({ openings_area_m2: null })], []);
    expect(d[1]).toMatchObject({ quantity: 54, confidence: "medium" });
    expect(d[1]!.assumptions).not.toBeNull();
    expect(draftQuantities([room({ height_m: null })], []).map((x) => x.trade)).toEqual([
      "floor_finish",
      "ceiling_finish",
    ]);
  });
  it("does not trust a stored area that contradicts the dimensions", () => {
    expect(draftQuantities([room({ floor_area_m2: 30 })], [])[0]).toMatchObject({
      quantity: 30,
      formula: "Stored area 30 m2",
      confidence: "low",
    });
  });
  it("does not repeat work already in the BOQ", () => {
    const d = draftQuantities(
      [room()],
      [item({ room_id: "11111111-room", trade: "floor_finish" })],
    );
    expect(d.map((x) => x.trade)).toEqual(["wall_finish", "ceiling_finish"]);
  });
});

describe("independent QA", () => {
  const line = { room_id: "11111111-room", trade: "floor_finish", quantity_formula: "5 × 4" };
  it("accepts matching work", () => {
    const found = codes(input({ rooms: [room()], boq: [item({ ...line, quantity: 20 })] }));
    expect(found.filter((c) => c.startsWith("qa."))).toEqual([]);
  });
  it("finds a stale quantity, a duplicate, a wrong currency and a wrong stored area", () => {
    const found = codes(
      input({
        rooms: [room({ length_m: 6, floor_area_m2: 20 })],
        boq: [
          item({ ...line, quantity: 20 }),
          item({ ...line, item_code: "A2", quantity: 20, currency: "SYP" }),
        ],
      }),
    );
    expect(found).toEqual(
      expect.arrayContaining([
        "qa.stale.A1",
        "qa.duplicate.A2",
        "qa.currency.A2",
        "qa.area.floor_finish.11111111-room",
      ]),
    );
  });
  it("finds rooms larger than the unit and items from a superseded drawing", () => {
    const found = codes(
      input({
        rooms: [room({ length_m: 30 })],
        drawings: [{ id: "d1" }, { id: "d2", supersedes_id: "d1" }] as FsDrawing[],
        boq: [item({ drawing_id: "d1" })],
      }),
    );
    expect(found).toEqual(expect.arrayContaining(["qa.total_area", "qa.superseded"]));
  });
  it("blocks the engineering review while a conflict is open", () => {
    const r = review(input({ rooms: [room({ length_m: 30 })], facts: [{ state: "approved" }] }));
    expect(r.stages.find((x) => x.id === "review")!.status).toBe("blocked");
  });
});

it("flags stopped, unpriced and expired products", () => {
  const p = (o: Partial<FsProduct>) =>
    ({
      active: true,
      availability: "supplier_confirmed",
      source_url: "https://x",
      ...o,
    }) as FsProduct;
  const found = codes(
    input({
      products: [
        p({ id: "1", availability: "discontinued", selling_price: 1 }),
        p({ id: "2" }),
        p({ id: "3", selling_price: 1, price_valid_until: "2020-01-01" }),
      ],
    }),
  );
  expect(found).toEqual(
    expect.arrayContaining(["product.stopped.1", "product.no_price.2", "product.expired.3"]),
  );
});

it("records only stated facts in the master file", () => {
  const facts = factsFromFile(input({ rooms: [room(), room({ id: "2", length_m: null })] }));
  expect(facts.map((f) => f.key)).toEqual(["gross_area", "scope", "room:11111111-room:floor_area"]);
  expect(facts.every((f) => f.source.length >= 3)).toBe(true);
});

/** Builds a small DXF: closed outlines with an optional bulge per point, and text labels. */
function dxf(
  unit: number,
  outlines: [string, number[][]][],
  texts: [string, number, number][] = [],
) {
  const pair = (c: number, v: string | number) => `${c}\n${v}\n`;
  return (
    pair(0, "SECTION") +
    pair(2, "HEADER") +
    (unit ? pair(9, "$INSUNITS") + pair(70, unit) : "") +
    pair(0, "ENDSEC") +
    pair(0, "SECTION") +
    pair(2, "ENTITIES") +
    outlines
      .map(
        ([layer, pts], i) =>
          pair(0, "LWPOLYLINE") +
          pair(5, `A${i}`) +
          pair(8, layer) +
          pair(90, pts.length) +
          pair(70, 1) +
          pts.map(([x, y, b]) => pair(10, x!) + pair(20, y!) + (b ? pair(42, b) : "")).join(""),
      )
      .join("") +
    texts
      .map(
        ([t, x, y], i) =>
          pair(0, "TEXT") +
          pair(5, `B${i}`) +
          pair(8, "T") +
          pair(10, x) +
          pair(20, y) +
          pair(40, 100) +
          pair(1, t),
      )
      .join("") +
    pair(0, "ENDSEC") +
    pair(0, "EOF")
  );
}
const box = (x: number, y: number, w: number, h: number) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

describe("DXF room reader", () => {
  it("reads named rooms in metres", () => {
    const r = readDxf(
      dxf(
        4,
        [
          ["ROOMS", box(0, 0, 5000, 4000)],
          ["ROOMS", box(5000, 0, 3000, 4000)],
        ],
        [
          ["صالون", 2500, 2000],
          ["Kitchen", 6000, 2000],
        ],
      ),
    );
    expect(r.rooms).toMatchObject([
      { name: "صالون", layer: "ROOMS", area_m2: 20, perimeter_m: 18, length_m: 5, width_m: 4 },
      { name: "Kitchen", layer: "ROOMS", area_m2: 12, perimeter_m: 14, length_m: 4, width_m: 3 },
    ]);
    expect(r.warnings).toEqual([]);
  });
  it("returns no areas until the unit is known", () => {
    const text = dxf(0, [["R", box(0, 0, 500, 400)]]);
    expect(readDxf(text)).toMatchObject({ rooms: [], unitStated: false });
    expect(readDxf(text).warnings).toContain("no_unit");
    expect(readDxf(text, { unitM: 0.01 }).rooms[0]!.area_m2).toBe(20);
  });
  it("gives an L-shaped room its area but no length or width", () => {
    const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]; // prettier-ignore
    expect(readDxf(dxf(6, [["R", L]])).rooms[0]).toMatchObject({
      area_m2: 12,
      perimeter_m: 16,
      length_m: null,
    });
  });
  it("measures curved walls", () => {
    // Two half circles: a full circle of radius 1.
    const r = readDxf(dxf(6, [["R", [[0, 0, 1], [2, 0, 1]]]])).rooms[0]; // prettier-ignore
    expect(r).toMatchObject({ area_m2: 3.14, perimeter_m: 6.28 });
  });
  it("warns about outlines inside others and filters by layer", () => {
    const text = dxf(6, [
      ["R", box(0, 0, 10, 10)],
      ["F", box(1, 1, 2, 2)],
    ]);
    expect(readDxf(text).warnings).toContain("nested");
    expect(readDxf(text, { layer: "R" }).rooms).toHaveLength(1);
  });
});

it("every tool that has a self-test passes it", () => {
  const tested = TOOLS.filter((t) => t.selfTest);
  expect(tested.length).toBeGreaterThan(2);
  for (const t of tested) expect(t.selfTest!(), t.id).toBe(true);
});

it("has a label for every stage, status and discipline the engine can report", () => {
  const r = review(input({ rooms: [room()] }));
  for (const x of r.stages) {
    expect(ENGINEER_LABELS[`me_${x.id}`], x.id).toBeDefined();
    expect(ENGINEER_LABELS[`meS_${x.status}`], x.status).toBeDefined();
  }
  for (const f of r.findings) expect(ENGINEER_LABELS[`meA_${f.agent}`], f.agent).toBeDefined();
});

describe("plan and quality in the review", () => {
  const pts: [number, number][] = [[0, 0], [5, 0], [5, 4], [0, 4]]; // prettier-ignore
  const plan = (o: Partial<Plan> = {}) => ({
    version: 3,
    plan: {
      v: 1 as const,
      rooms: [{ id: "11111111-room", name: "صالون", kind: "living", pts, height: 3 }],
      openings: [],
      points: [{ id: "p", kind: "socket" as const, x: 1, y: 1, z: null, note: "" }],
      ...o,
    },
  });
  const planCodes = (i: ProjectInput) => codes(i).filter((c) => /plan|points/.test(c));

  it("accepts a plan that matches the room schedule and the BOQ", () => {
    const i = input({
      rooms: [room({ floor_area_m2: 20 })],
      plan: plan(),
      boq: [item({ item_code: "ME-PT-SOCKET", quantity: 1 })],
    });
    expect(planCodes(i)).toEqual([]);
    expect(factsFromFile(i).find((f) => f.key === "plan:points:socket")).toMatchObject({
      section: "mep",
      value: "1",
      source: "MAD ENGINEER plan v3",
    });
  });
  it("reports a different area, a missing room and a different point count", () => {
    const found = planCodes(
      input({
        rooms: [room({ floor_area_m2: 25 })],
        plan: plan(),
        boq: [item({ item_code: "ME-PT-SOCKET", quantity: 4 })],
      }),
    );
    expect(found).toEqual(
      expect.arrayContaining(["qa.plan_area.11111111-room", "qa.points.socket"]),
    );
    expect(planCodes(input({ plan: plan() }))).toEqual(["qa.plan_room.11111111-room"]);
  });
  it("completes the quality stage only when every check has a criterion and passed", () => {
    const status = (checks: ProjectInput["checks"]) =>
      review(input({ boq: [item()], ...(checks ? { checks } : {}) })).stages.find(
        (x) => x.id === "quality",
      )!.status;
    const ok = { result: "pass" as const, criterion: "x" };
    expect(status(undefined)).toBe("in_progress");
    expect(status([ok, { result: "open", criterion: null }])).toBe("waiting_engineer");
    expect(status([ok, { result: "open", criterion: "x" }])).toBe("in_progress");
    expect(status([ok, { result: "fail", criterion: "x" }])).toBe("blocked");
    expect(status([ok, { result: "withdrawn", criterion: null }])).toBe("completed");
  });
});
