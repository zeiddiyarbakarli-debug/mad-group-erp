import { describe, expect, it } from "vitest";
import { roomFigures } from "@/lib/agent/tools";
import { readDxf } from "@/lib/engineer/dxf";
import {
  checkPlan,
  contains,
  countPoints,
  emptyPlan,
  figures,
  labelPoint,
  overlap,
  planFromOutlines,
  planToDxf,
  type Opening,
  type Plan,
  type PlanRoom,
  type XY,
} from "@/lib/engineer/plan";

const box = (x: number, y: number, w: number, h: number): XY[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const room = (id: string, pts: XY[], height: number | null = 3): PlanRoom => ({
  id,
  name: id,
  kind: "custom",
  pts,
  height,
});
const door = (o: Partial<Opening> = {}): Opening => ({
  id: "d",
  room: "A",
  edge: 1,
  at: 1,
  kind: "door",
  width: 0.9,
  height: 2.1,
  sill: null,
  ...o,
});
// A and B share a 0.2 m wall: A's right side and B's left side.
const two = (openings: Opening[] = [door()]): Plan => ({
  ...emptyPlan(),
  rooms: [room("A", box(0, 0, 5, 4)), room("B", box(5.2, 0, 3, 4))],
  openings,
});
const codes = (p: Plan) => checkPlan(p).map((i) => i.code);

describe("plan figures", () => {
  it("takes a shared door off the walls of both rooms", () => {
    const p = two();
    expect(figures(p, p.rooms[0]!)).toMatchObject({
      length: 5,
      width: 4,
      area: 20,
      perimeter: 18,
      openingsArea: 1.89,
      wall: 52.11,
    });
    expect(figures(p, p.rooms[1]!)).toMatchObject({ area: 12, openingsArea: 1.89, wall: 40.11 });
  });
  it("tells the agents that a shared door is one door, not two", () => {
    const p = two();
    expect(roomFigures(p, p.rooms[0]!).openings[0]).not.toHaveProperty("same_opening_as_in");
    expect(roomFigures(p, p.rooms[1]!).openings[0]).toMatchObject({ same_opening_as_in: "A" });
  });
  it("does so whichever way the outlines were drawn", () => {
    for (const flip of [[0], [1], [0, 1]]) {
      const p = two();
      for (const i of flip) p.rooms[i]!.pts.reverse();
      if (flip.includes(0)) p.openings[0]!.edge = 1;
      const e = p.rooms[0]!.pts.findIndex(
        (a, i) => a[0] === 5 && p.rooms[0]!.pts[(i + 1) % 4]![0] === 5,
      );
      p.openings[0]!.edge = e;
      expect(p.rooms.map((r) => figures(p, r).openingsArea)).toEqual([1.89, 1.89]);
    }
  });
  it("leaves the outer wall and a distant room alone", () => {
    const p = two([door({ edge: 3 })]);
    expect(figures(p, p.rooms[1]!).openings).toHaveLength(0);
    const far = two();
    far.rooms[1]!.pts = box(6, 0, 3, 4);
    expect(figures(far, far.rooms[1]!).openings).toHaveLength(0);
  });
  it("does not guess a missing height", () => {
    const p = two([door({ height: null })]);
    expect(figures(p, p.rooms[0]!)).toMatchObject({ openingsArea: null, wall: 54 });
    p.rooms[0]!.height = null;
    expect(figures(p, p.rooms[0]!).wall).toBeNull();
    expect(codes(p)).toEqual(expect.arrayContaining(["opening_height", "no_height"]));
  });
  it("gives an L-shaped room its area without length or width, and a label inside it", () => {
    const L: XY[] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]; // prettier-ignore
    const p = { ...emptyPlan(), rooms: [room("L", L)] };
    expect(figures(p, p.rooms[0]!)).toMatchObject({ area: 12, perimeter: 16, length: null });
    expect(contains(L, labelPoint(L))).toBe(true);
  });
});

describe("plan checks", () => {
  it("accepts a correct plan", () => expect(checkPlan(two())).toEqual([]));
  it("finds overlaps, also between aligned or identical rooms, but not touching ones", () => {
    expect(overlap(box(0, 0, 4, 3), box(2, 0, 4, 3))).toBe(true);
    expect(overlap(box(0, 0, 4, 3), box(0, 0, 4, 3))).toBe(true);
    expect(overlap(box(0, 0, 4, 3), box(1, 1, 1, 1))).toBe(true);
    expect(overlap(box(0, 0, 4, 3), box(4, 0, 4, 3))).toBe(false);
    expect(overlap(box(0, 0, 4, 3), box(0, 3, 4, 3))).toBe(false);
  });
  it("finds crossed outlines, bad openings and stray points", () => {
    const bow: XY[] = [[0, 0], [4, 4], [4, 0], [0, 3]]; // prettier-ignore
    expect(codes({ ...emptyPlan(), rooms: [room("X", bow)] })).toContain("crossed");
    expect(codes(two([door({ at: 3.5 })]))).toContain("opening_outside");
    expect(codes(two([door({ height: 3.2 })]))).toContain("opening_high");
    // The same door drawn from both rooms would be deducted twice.
    expect(codes(two([door(), door({ id: "e", room: "B", edge: 3, at: 2 })]))).toContain(
      "opening_overlap",
    );
    const p = two();
    p.points = [{ id: "p", kind: "socket", x: 50, y: 50, z: null, note: "" }];
    expect(codes(p)).toEqual(["point_outside"]);
    expect(countPoints(p)).toEqual([{ kind: "socket", count: 1, system: "electrical" }]);
  });
});

describe("DXF export", () => {
  it("can be read back with the same names, areas and shape", () => {
    const p = two();
    p.rooms[0]!.name = "صالون";
    p.points = [{ id: "p", kind: "socket", x: 1, y: 1, z: null, note: "" }];
    const text = planToDxf(p);
    expect(/^[\x00-\x7f]*$/.test(text)).toBe(true); // eslint-disable-line no-control-regex
    const r = readDxf(text);
    expect(r).toMatchObject({ metresPerUnit: 1, unitStated: true, warnings: [] });
    expect(r.rooms.map((x) => [x.name, x.area_m2])).toEqual([
      ["صالون", 20],
      ["B", 12],
    ]);
    const back = planFromOutlines(r.rooms, () => "id");
    expect(back.map((x) => x.pts)).toEqual(p.rooms.map((x) => x.pts));
  });
  it("measures doors, windows and symbols back, and only counts what it cannot place", () => {
    const p = two([
      { id: "d", room: "A", edge: 1, at: 1.2, kind: "door", width: 0.9, height: null, sill: null },
      { id: "w", room: "A", edge: 0, at: 1, kind: "window", width: 2, height: null, sill: null },
    ]);
    p.points = [
      { id: "p", kind: "socket", x: 1, y: 1, z: null, note: "" },
      { id: "q", kind: "floor_drain", x: 2, y: 3, z: null, note: "" },
    ];
    // A door leaf stands away from the wall, so it is no opening of its own.
    const leaf = "0\nLINE\n8\nDOORS\n10\n2\n20\n-1\n30\n0\n11\n2\n21\n-1.9\n31\n0\n";
    const text = planToDxf(p);
    const end = text.lastIndexOf("0\r\nENDSEC");
    const r = readDxf(text.slice(0, end) + leaf + text.slice(end));
    const found = r.openings.map((o) => {
      const [x, y] = r.rooms[o.room]!.outline[o.wall]!;
      const [x2, y2] = r.rooms[o.room]!.outline[(o.wall + 1) % 4]!;
      const n = o.from_start_m / Math.hypot(x2 - x, y2 - y);
      return [o.kind, x + (x2 - x) * n, -(y + (y2 - y) * n), o.width_m];
    });
    expect(found).toEqual([
      ["door", 5, 1.2, 0.9],
      ["window", 1, expect.closeTo(0), 2],
    ]);
    // Rooms side by side are not rooms inside each other.
    expect(r.warnings).toEqual([]);
    expect(r.openingsNotPlaced).toEqual([{ layer: "DOORS", count: 1 }]);
    expect(r.symbols.map((x) => [x.code, x.x, x.y])).toEqual([
      ["S", 1, -1],
      ["FD", 2, -3],
    ]);
  });
  it("keeps the area of a curved outline", () => {
    const text = planToDxf(emptyPlan()).replace(
      "0\r\nENDSEC\r\n0\r\nEOF",
      "0\nLWPOLYLINE\n5\nA\n8\nR\n90\n2\n70\n1\n10\n0\n20\n0\n42\n1\n10\n2\n20\n0\n42\n1\n0\nENDSEC\n0\nEOF",
    );
    const [c] = planFromOutlines(readDxf(text).rooms, () => "id");
    expect(figures(emptyPlan(), c!).area).toBeCloseTo(Math.PI, 1);
  });
});
