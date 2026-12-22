import { DXF_METRES } from "./dxf-unit";

/**
 * The 2D plan of a Studio file. Coordinates are metres, x to the right and y down, and every room outline
 * is the clear inside face of its walls. The 3D view, the areas and the DXF export all come from this data.
 */
export type XY = [x: number, y: number];
export type PlanRoom = {
  /** Same id as the row in the room schedule once the plan is applied. */
  id: string;
  name: string;
  kind: string;
  pts: XY[];
  height: number | null;
};
export type Opening = {
  id: string;
  room: string;
  edge: number;
  /** Distance from the start of the edge to the opening. */
  at: number;
  kind: "door" | "window" | "passage";
  width: number;
  height: number | null;
  sill: number | null;
};
export type PlanPoint = {
  id: string;
  kind: PointKind;
  x: number;
  y: number;
  /** Mounting height above the floor; null until somebody states it. */
  z: number | null;
  note: string;
};
export type Plan = { v: 1; rooms: PlanRoom[]; openings: Opening[]; points: PlanPoint[] };

export const POINT_KINDS = {
  socket: { system: "electrical", code: "S" },
  switch: { system: "electrical", code: "SW" },
  light: { system: "electrical", code: "L" },
  data: { system: "electrical", code: "D" },
  panel: { system: "electrical", code: "DB" },
  water_cold: { system: "plumbing", code: "CW" },
  water_hot: { system: "plumbing", code: "HW" },
  drain: { system: "plumbing", code: "DR" },
  floor_drain: { system: "plumbing", code: "FD" },
  ac_indoor: { system: "hvac", code: "AC" },
  ac_outdoor: { system: "hvac", code: "OU" },
  sensor: { system: "smart_home", code: "SE" },
  camera: { system: "smart_home", code: "CA" },
  thermostat: { system: "smart_home", code: "TH" },
} as const;
export type PointKind = keyof typeof POINT_KINDS;

export const emptyPlan = (): Plan => ({ v: 1, rooms: [], openings: [], points: [] });
export const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A wall between two rooms is found up to this thickness; the plan never states a thickness itself. */
const MAX_WALL_M = 0.6;

export const signedArea = (p: XY[]) =>
  p.reduce((a, [x, y], i) => {
    const [u, v] = p[(i + 1) % p.length]!;
    return a + (x * v - u * y) / 2;
  }, 0);
export const edgeOf = (pts: XY[], i: number) => {
  const a = pts[i]!;
  const b = pts[(i + 1) % pts.length]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { a, b, len, dx: len ? (b[0] - a[0]) / len : 0, dy: len ? (b[1] - a[1]) / len : 0 };
};
export const openingSegment = (room: PlanRoom, o: Opening): [XY, XY] => {
  const e = edgeOf(room.pts, o.edge);
  const p = (t: number): XY => [e.a[0] + e.dx * t, e.a[1] + e.dy * t];
  return [p(o.at), p(o.at + o.width)];
};

/** Length and width, only for a true rectangle. */
export function rectSize(pts: XY[]): [number, number] | null {
  if (pts.length !== 4) return null;
  const e = [0, 1, 2, 3].map((i) => edgeOf(pts, i));
  const square = e.every((a, i) => {
    const b = e[(i + 1) % 4]!;
    return a.len > 0 && Math.abs(a.dx * b.dx + a.dy * b.dy) < 0.005;
  });
  return square ? [r2(Math.max(e[0]!.len, e[1]!.len)), r2(Math.min(e[0]!.len, e[1]!.len))] : null;
}

export type OnWall = { opening: Opening; edge: number; at: number };
/** Openings that cut this room's walls: its own, and those a neighbour placed in the shared wall. */
export function openingsOn(plan: Plan, room: PlanRoom): OnWall[] {
  const out: OnWall[] = [];
  const mine = Math.sign(signedArea(room.pts));
  for (const o of plan.openings) {
    if (o.room === room.id) {
      out.push({ opening: o, edge: o.edge, at: o.at });
      continue;
    }
    const owner = plan.rooms.find((r) => r.id === o.room);
    if (!owner || o.edge >= owner.pts.length) continue;
    const s = Math.sign(signedArea(owner.pts));
    const w = edgeOf(owner.pts, o.edge);
    const [p, q] = openingSegment(owner, o);
    // Outward direction of the owner's wall.
    const nx = w.dy * s;
    const ny = -w.dx * s;
    for (let i = 0; i < room.pts.length; i++) {
      const e = edgeOf(room.pts, i);
      // The neighbour's face looks the other way, parallel, and lies just outside the owner's wall.
      if ((e.dx * w.dx + e.dy * w.dy) * s * mine > -0.9999) continue;
      const gap = (e.a[0] - w.a[0]) * nx + (e.a[1] - w.a[1]) * ny;
      if (gap < -0.02 || gap > MAX_WALL_M) continue;
      const t = [p, q].map(([x, y]) => (x - e.a[0]) * e.dx + (y - e.a[1]) * e.dy);
      const at = Math.min(t[0]!, t[1]!);
      if (at < -0.01 || at + o.width > e.len + 0.01) continue;
      out.push({ opening: o, edge: i, at: Math.max(0, at) });
      break;
    }
  }
  return out;
}

export type Figures = {
  length: number | null;
  width: number | null;
  area: number;
  perimeter: number;
  openings: OnWall[];
  /** Null when an opening has no height, so the area cannot be known. */
  openingsArea: number | null;
  wall: number | null;
};
export function figures(plan: Plan, room: PlanRoom): Figures {
  const rect = rectSize(room.pts);
  const area = rect ? r2(rect[0] * rect[1]) : r2(Math.abs(signedArea(room.pts)));
  const perimeter = rect
    ? r2(2 * (rect[0] + rect[1]))
    : r2(room.pts.reduce((a, _, i) => a + edgeOf(room.pts, i).len, 0));
  const openings = openingsOn(plan, room);
  const openingsArea = openings.some((x) => !x.opening.height)
    ? null
    : r2(openings.reduce((a, x) => a + x.opening.width * x.opening.height!, 0));
  return {
    length: rect?.[0] ?? null,
    width: rect?.[1] ?? null,
    area,
    perimeter,
    openings,
    openingsArea,
    wall: room.height ? Math.max(0, r2(perimeter * room.height - (openingsArea ?? 0))) : null,
  };
}

/** Inside stretches of a polygon along the horizontal line y. */
function spans(pts: XY[], y: number): [number, number][] {
  const xs = pts
    .flatMap((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      return a[1] > y !== b[1] > y ? [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : [];
    })
    .sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i]!, xs[i + 1]!]);
  return out;
}
export function overlap(a: XY[], b: XY[]) {
  const ys = [...a, ...b].map((p) => p[1]).sort((p, q) => p - q);
  for (let i = 0; i + 1 < ys.length; i++) {
    if (ys[i + 1]! - ys[i]! < 0.01) continue;
    const y = (ys[i]! + ys[i + 1]!) / 2;
    for (const [p, q] of spans(a, y))
      for (const [u, v] of spans(b, y)) if (Math.min(q, v) - Math.max(p, u) > 0.01) return true;
  }
  return false;
}
export const contains = (pts: XY[], [x, y]: XY) => spans(pts, y).some(([p, q]) => x >= p && x <= q);

function crosses(pts: XY[]) {
  const side = (a: XY, b: XY, c: XY) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const e = edgeOf(pts, i);
      const f = edgeOf(pts, j);
      if (
        side(e.a, e.b, f.a) * side(e.a, e.b, f.b) < 0 &&
        side(f.a, f.b, e.a) * side(f.a, f.b, e.b) < 0
      )
        return true;
    }
  return false;
}

export type PlanIssue = {
  code:
    | "crossed"
    | "tiny"
    | "overlap"
    | "opening_outside"
    | "opening_overlap"
    | "opening_high"
    | "opening_height"
    | "no_height"
    | "unnamed"
    | "point_outside";
  /** Blocking issues make the figures wrong; the others are only missing information. */
  blocking: boolean;
  names: string[];
  target: string;
};
export function checkPlan(plan: Plan): PlanIssue[] {
  const out: PlanIssue[] = [];
  const add = (code: PlanIssue["code"], blocking: boolean, target: string, ...names: string[]) =>
    out.push({ code, blocking, target, names });
  plan.rooms.forEach((r, i) => {
    if (!r.name.trim()) add("unnamed", true, r.id);
    if (crosses(r.pts)) add("crossed", true, r.id, r.name);
    if (Math.abs(signedArea(r.pts)) < 0.1) add("tiny", true, r.id, r.name);
    if (!r.height) add("no_height", false, r.id, r.name);
    for (const o of plan.rooms.slice(i + 1))
      if (overlap(r.pts, o.pts)) add("overlap", true, r.id, r.name, o.name);
    const on = openingsOn(plan, r);
    on.forEach((x, k) => {
      const o = x.opening;
      const own = o.room === r.id;
      if (own && (o.at < -0.001 || o.at + o.width > edgeOf(r.pts, o.edge).len + 0.001))
        add("opening_outside", true, o.id, r.name);
      if (own && !o.height) add("opening_height", false, o.id, r.name);
      if (own && r.height && o.height && (o.sill ?? 0) + o.height > r.height + 0.001)
        add("opening_high", true, o.id, r.name);
      for (const y of on.slice(k + 1))
        if (
          y.edge === x.edge &&
          Math.min(x.at + o.width, y.at + y.opening.width) - Math.max(x.at, y.at) > 0.01
        )
          add("opening_overlap", true, o.id, r.name);
    });
  });
  for (const p of plan.points)
    if (p.kind !== "ac_outdoor" && !plan.rooms.some((r) => contains(r.pts, [p.x, p.y])))
      add("point_outside", false, p.id, POINT_KINDS[p.kind].code);
  return out;
}

export function countPoints(plan: Plan) {
  const m = new Map<PointKind, number>();
  plan.points.forEach((p) => m.set(p.kind, (m.get(p.kind) ?? 0) + 1));
  return [...m].map(([kind, count]) => ({ kind, count, system: POINT_KINDS[kind].system }));
}
export const pointItemCode = (kind: PointKind) => `ME-PT-${kind.toUpperCase()}`;

export function bounds(plan: Plan) {
  const all = [...plan.rooms.flatMap((r) => r.pts), ...plan.points.map((p): XY => [p.x, p.y])];
  if (!all.length) return { x: 0, y: 0, w: 10, h: 8 };
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** A label position inside the room: the middle of the widest stretch near its centre. */
export function labelPoint(pts: XY[]): XY {
  const ys = pts.map((p) => p[1]);
  const y0 = Math.min(...ys);
  const h = Math.max(...ys) - y0;
  let best: { x: number; y: number; w: number } | null = null;
  for (const f of [0.5, 0.33, 0.67, 0.2, 0.8]) {
    const y = y0 + h * f + 1e-6;
    for (const [a, b] of spans(pts, y))
      if (!best || b - a > best.w * 1.2) best = { x: (a + b) / 2, y, w: b - a };
  }
  return best ? [best.x, best.y] : pts[0]!;
}

/** Outlines read from a DXF file (metres, y up) become a plan that starts at the origin. */
export function planFromOutlines(
  list: { name: string | null; outline: XY[] }[],
  id: () => string,
): PlanRoom[] {
  const all = list.flatMap((r) => r.outline);
  if (!all.length) return [];
  const x0 = Math.min(...all.map((p) => p[0]));
  const y1 = Math.max(...all.map((p) => p[1]));
  return list.map((r) => ({
    id: id(),
    name: r.name ?? "",
    kind: "custom",
    pts: r.outline.map(([x, y]): XY => [r3(x - x0), r3(y1 - y)]),
    height: null,
  }));
}

const ascii = (t: string) =>
  [...t.replace(/[\r\n]+/g, " ")]
    .map((c) => {
      const n = c.codePointAt(0)!;
      return n < 128
        ? c
        : n < 0x10000
          ? `\\U+${n.toString(16).toUpperCase().padStart(4, "0")}`
          : "?";
    })
    .join("");

/** DXF in metres. Rooms are closed polylines on ROOMS, so the file can be read back by readDxf(). */
export function planToDxf(plan: Plan): string {
  const out: string[] = [];
  const put = (...pairs: (string | number)[]) => {
    for (let i = 0; i < pairs.length; i += 2) out.push(String(pairs[i]), String(pairs[i + 1]));
  };
  const layers: [string, number][] = [
    ["ROOMS", 7],
    ["ROOM_NAMES", 7],
    ["DOORS", 30],
    ["WINDOWS", 5],
    ["ELECTRICAL", 1],
    ["PLUMBING", 4],
    ["HVAC", 3],
    ["SMART_HOME", 6],
  ];
  const at = ([x, y]: XY) => [10, r3(x), 20, r3(-y), 30, 0] as const;
  const text = (layer: string, p: XY, h: number, t: string) =>
    put(0, "TEXT", 8, layer, ...at(p), 40, h, 1, ascii(t));
  // This DXF version has no unit variable, so the unit is written as a comment that readDxf() knows.
  put(999, DXF_METRES);
  put(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 0, "ENDSEC");
  put(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, layers.length);
  layers.forEach(([n, c]) => put(0, "LAYER", 2, n, 70, 0, 62, c, 6, "CONTINUOUS"));
  put(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  for (const r of plan.rooms) {
    put(0, "POLYLINE", 8, "ROOMS", 66, 1, 10, 0, 20, 0, 30, 0, 70, 1);
    r.pts.forEach((p) => put(0, "VERTEX", 8, "ROOMS", ...at(p)));
    put(0, "SEQEND", 8, "ROOMS");
  }
  // Names come before the point codes: the first text inside an outline names the room.
  for (const r of plan.rooms) if (r.name) text("ROOM_NAMES", labelPoint(r.pts), 0.2, r.name);
  for (const o of plan.openings) {
    const room = plan.rooms.find((r) => r.id === o.room);
    if (!room) continue;
    const [p, q] = openingSegment(room, o);
    put(0, "LINE", 8, o.kind === "window" ? "WINDOWS" : "DOORS", ...at(p));
    put(11, r3(q[0]), 21, r3(-q[1]), 31, 0);
  }
  for (const p of plan.points) {
    const layer = POINT_KINDS[p.kind].system.toUpperCase();
    put(0, "CIRCLE", 8, layer, ...at([p.x, p.y]), 40, 0.08);
    text(layer, [p.x + 0.1, p.y], 0.12, POINT_KINDS[p.kind].code);
  }
  put(0, "ENDSEC", 0, "EOF");
  return out.join("\r\n") + "\r\n";
}
