import { describe, expect, it } from "vitest";
import type { FsBoq, FsProduct } from "@/lib/studio";
import { readDxf } from "@/lib/engineer/dxf";
import { fitoutDiff, fitoutLines, fitoutRow, openLayers, usablePrice } from "@/lib/engineer/fitout";
import { checkPlan, planToDxf, type Item, type Layer, type Plan } from "@/lib/engineer/plan";

/* An invented room of 5 × 4 × 3 m with one 1 × 2 m door. */
const layer = (id: string, over: Partial<Layer> = {}): Layer => ({
  id: `${id}-0000`,
  name: id,
  existing: false,
  product: null,
  mm: null,
  source: "",
  color: null,
  ...over,
});
const item = (over: Partial<Item> = {}): Item => ({
  id: "item0001",
  kind: "sofa",
  name: "S",
  x: 1,
  y: 1,
  w: 2,
  d: 1,
  h: 0.8,
  z: 0,
  rot: 0,
  product: null,
  color: null,
  ...over,
});
const plan = (over: Partial<Plan> = {}, height: number | null = 3): Plan => ({
  v: 1,
  rooms: [
    {
      id: "room0001-x",
      name: "A",
      kind: "living",
      height,
      pts: [
        [0, 0],
        [5, 0],
        [5, 4],
        [0, 4],
      ],
      finish: {
        floor: [
          layer("slab0001", { existing: true }),
          layer("scre0001", { mm: 50, source: "test" }),
          layer("tile0001", { product: "p1" }),
        ],
        wall: [layer("pain0001")],
      },
    },
  ],
  openings: [
    { id: "o", room: "room0001-x", edge: 0, at: 3, kind: "door", width: 1, height: 2, sill: null },
  ],
  points: [],
  ...over,
});
const product = {
  id: "p1",
  currency: "USD",
  price_source: "quote",
  price_date: "2026-01-01",
  price_valid_until: "2026-12-31",
  purchase_price: 10,
  selling_price: 15,
} as FsProduct;
const row = (over: Partial<FsBoq>) =>
  ({ id: "b", quantity: 20, product_id: null, description: "x", ...over }) as FsBoq;

describe("fit-out quantities", () => {
  it("counts new layers, uses the finish item for the visible one and skips what exists", () => {
    const { lines, skipped } = fitoutLines(plan());
    expect(lines.map((l) => [l.code, l.trade, l.quantity])).toEqual([
      ["ME-LY-scre0001", "floor_layer", 20],
      ["ME-FLR-room0001", "floor_finish", 20],
      ["ME-WAL-room0001", "wall_finish", 52],
    ]);
    expect(skipped).toEqual([]);
    expect(openLayers(plan())).toBe(2);
  });
  it("does not guess a wall area without a height", () => {
    const noHeight = fitoutLines(plan({}, null));
    expect(noHeight.lines.some((l) => l.trade === "wall_finish")).toBe(false);
    expect(noHeight.skipped).toHaveLength(1);
    const p = plan();
    p.openings[0]!.height = null;
    expect(fitoutLines(p).skipped).toHaveLength(1);
  });
  it("measures routes and counts furniture", () => {
    const { lines } = fitoutLines(
      plan({
        rooms: [],
        openings: [],
        items: [item()],
        routes: [
          {
            id: "r",
            kind: "drain",
            z: null,
            source: "",
            pts: [
              [0, 0],
              [3, 0],
              [3, 4],
            ],
          },
        ],
      }),
    );
    expect(lines.map((l) => [l.code, l.quantity, l.unit])).toEqual([
      ["ME-IT-item0001", 1, "pcs"],
      ["ME-RT-DRAIN", 7, "m"],
    ]);
  });
  it("changes the existing finish item instead of adding a second one", () => {
    const old = row({ item_code: "F-1", room_id: "room0001-x", trade: "floor_finish" });
    const { changes } = fitoutDiff(plan(), [old]);
    const floor = changes.find((c) => c.line.trade === "floor_finish")!;
    expect(floor.old).toBe(old);
    expect(floor.newProduct).toBe(true);
    const twice = fitoutDiff(plan(), [old, { ...old, id: "c", item_code: "F-2" }]);
    expect(twice.unclear).toHaveLength(1);
    expect(twice.changes.some((c) => c.line.trade === "floor_finish")).toBe(false);
  });
  it("is quiet when nothing changed, and never strips a product chosen in the BOQ", () => {
    const p = plan();
    const rows = fitoutLines(p).lines.map((l) =>
      row({
        item_code: l.code,
        quantity: l.quantity,
        product_id: "p1",
        description: l.description,
      }),
    );
    expect(fitoutDiff(p, rows).changes).toEqual([]);
    const gone = fitoutDiff(p, [...rows, row({ item_code: "ME-LY-old" })]).gone;
    expect(gone.map((b) => b.item_code)).toEqual(["ME-LY-old"]);
  });
  it("replaces the price only when it is usable and confirmed", () => {
    const old = row({ item_code: "ME-FLR-room0001", quantity: 18, product_id: "p0" });
    const c = fitoutDiff(plan(), [old]).changes.find((x) => x.old)!;
    expect(fitoutRow(c, product, false, 2)).toMatchObject({
      product_id: "p1",
      selling_unit_price: 0,
      price_basis: null,
      quantity: 20,
      quantity_changed_reason: "MAD ENGINEER plan v2: 18 → 20",
    });
    expect(fitoutRow(c, product, true, 2)).toMatchObject({
      material_cost: 10,
      selling_unit_price: 15,
      price_basis: "quote · 2026-01-01",
    });
    expect(usablePrice(product, "USD", "2026-06-01")).toBe(true);
    expect(usablePrice(product, "SYP", "2026-06-01")).toBe(false);
    expect(usablePrice(product, "USD", "2027-01-01")).toBe(false);
    expect(usablePrice({ ...product, price_source: null }, "USD", "2026-06-01")).toBe(false);
  });
});

describe("furniture checks", () => {
  const codes = (...items: Item[]) => checkPlan(plan({ items })).map((i) => i.code);
  it("accepts a unit against the wall, turned or not", () => {
    expect(codes(item({ y: 0.5 }))).toEqual([]);
    expect(codes(item({ x: 0.5, y: 2, rot: 90 }))).toEqual([]);
  });
  it("finds furniture through a wall, in another item or above the ceiling", () => {
    expect(codes(item({ x: 0.5 }))).toEqual(["item_outside"]);
    expect(codes(item(), item({ id: "2", x: 2 }))).toEqual(["item_overlap"]);
    expect(codes(item({ h: 0.5 }), item({ id: "2", z: 1.5 }))).toEqual([]);
    expect(codes(item({ h: 3.2 }))).toEqual(["item_high"]);
  });
  it("keeps the rooms readable in the exported DXF", () => {
    const back = readDxf(planToDxf(plan({ items: [item()] })), { layer: "ROOMS" });
    expect(back.rooms.map((r) => r.area_m2)).toEqual([20]);
  });
});
