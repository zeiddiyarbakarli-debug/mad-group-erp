import DxfParser from "dxf-parser";
import { DXF_METRES } from "./dxf-unit";

/** Metres per drawing unit for the DXF $INSUNITS codes used in building drawings. */
const UNIT_M: Record<number, number> = {
  1: 0.0254,
  2: 0.3048,
  4: 0.001,
  5: 0.01,
  6: 1,
  14: 0.1,
};
export const DXF_MAX_BYTES = 25_000_000;

type Pt = { x: number; y: number; bulge?: number };
export type DxfRoom = {
  name: string | null;
  layer: string;
  area_m2: number;
  perimeter_m: number;
  /** Only for true rectangles; other shapes keep area and perimeter alone. */
  length_m: number | null;
  width_m: number | null;
  /** Corner points in metres, y up; arcs are divided into short straight pieces. */
  outline: [number, number][];
};
export type DxfResult = {
  metresPerUnit: number | null;
  unitStated: boolean;
  layers: { name: string; closed: number }[];
  rooms: DxfRoom[];
  warnings: ("no_unit" | "no_closed" | "nested" | "unnamed")[];
};

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** Exact area and perimeter of a closed polyline, including arc segments (DXF bulge). */
export function measure(pts: Pt[]) {
  let area = 0;
  let perimeter = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    area += (a.x * b.y - b.x * a.y) / 2;
    const chord = Math.hypot(b.x - a.x, b.y - a.y);
    const k = a.bulge ?? 0;
    if (k && chord) {
      const angle = 4 * Math.atan(k);
      const r = (chord * (1 + k * k)) / (4 * Math.abs(k));
      area += (r * r * (angle - Math.sin(angle))) / 2;
      perimeter += r * Math.abs(angle);
    } else perimeter += chord;
  });
  return { area: Math.abs(area), perimeter };
}

/** Corner points with every arc divided into steps of at most 5 degrees. */
export function flatten(pts: Pt[]): [number, number][] {
  return pts.flatMap((a, i): [number, number][] => {
    const b = pts[(i + 1) % pts.length]!;
    const k = a.bulge ?? 0;
    const angle = 4 * Math.atan(k);
    const steps = k ? Math.ceil(Math.abs(angle) / (Math.PI / 36)) : 1;
    if (steps < 2) return [[a.x, a.y]];
    // The centre lies on the chord's perpendicular; a positive bulge turns counter-clockwise.
    const c = (1 - k * k) / (4 * k);
    const cx = (a.x + b.x) / 2 - (b.y - a.y) * c;
    const cy = (a.y + b.y) / 2 + (b.x - a.x) * c;
    return Array.from({ length: steps }, (_, j) => {
      const t = (angle * j) / steps;
      const dx = a.x - cx;
      const dy = a.y - cy;
      return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)];
    });
  });
}

function inside(p: Pt, poly: Pt[]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      hit = !hit;
  }
  return hit;
}

function rectangle(pts: Pt[]): [number, number] | null {
  if (pts.length !== 4 || pts.some((p) => p.bulge)) return null;
  const v = pts.map((a, i) => {
    const b = pts[(i + 1) % 4]!;
    return { x: b.x - a.x, y: b.y - a.y, l: Math.hypot(b.x - a.x, b.y - a.y) };
  });
  const square = v.every((a, i) => {
    const b = v[(i + 1) % 4]!;
    return a.l > 0 && b.l > 0 && Math.abs((a.x * b.x + a.y * b.y) / (a.l * b.l)) < 0.005;
  });
  return square ? [Math.max(v[0]!.l, v[1]!.l), Math.min(v[0]!.l, v[1]!.l)] : null;
}

const clean = (t: string) =>
  t
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\P/g, " ")
    .replace(/\\[A-Za-z][^;\\]*;/g, "")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

/**
 * Reads room outlines (closed polylines) from a DXF drawing. Nothing is guessed: without a stated or
 * typed unit no room is returned, and a shape that is not a rectangle gets no length or width.
 */
export function readDxf(text: string, opts: { layer?: string; unitM?: number } = {}): DxfResult {
  const doc = new DxfParser().parseSync(text);
  if (!doc) throw new Error("DXF_UNREADABLE");
  const code = Number(doc.header?.["$INSUNITS"] ?? 0);
  const stated = UNIT_M[code] ?? (text.slice(0, 200).includes(DXF_METRES) ? 1 : null);
  const unit = opts.unitM ?? stated;
  const shapes: { layer: string; pts: Pt[]; area: number }[] = [];
  const labels: (Pt & { text: string })[] = [];
  for (const raw of doc.entities) {
    const e = raw as unknown as {
      type: string;
      layer: string;
      shape?: boolean;
      vertices?: Pt[];
      text?: string;
      startPoint?: Pt;
      position?: Pt;
    };
    if ((e.type === "LWPOLYLINE" || e.type === "POLYLINE") && e.shape && e.vertices?.length) {
      const pts = e.vertices.map((v) => ({ x: v.x, y: v.y, bulge: v.bulge ?? 0 }));
      // Some programs repeat the first point at the end of a closed outline.
      const first = pts[0]!;
      const last = pts[pts.length - 1]!;
      if (pts.length > 3 && first.x === last.x && first.y === last.y) pts.pop();
      const { area } = measure(pts);
      if (pts.length > 1 && area > 0) shapes.push({ layer: e.layer, pts, area });
    } else if ((e.type === "TEXT" || e.type === "MTEXT") && e.text) {
      const at = e.startPoint ?? e.position;
      const t = clean(e.text);
      if (at && t && /\p{L}/u.test(t)) labels.push({ x: at.x, y: at.y, text: t });
    }
  }
  const count = new Map<string, number>();
  shapes.forEach((s) => count.set(s.layer, (count.get(s.layer) ?? 0) + 1));
  const layers = [...count]
    .map(([name, closed]) => ({ name, closed }))
    .sort((a, b) => b.closed - a.closed);
  const chosen = shapes.filter((s) => !opts.layer || s.layer === opts.layer);
  const warnings: DxfResult["warnings"] = [];
  if (!unit) warnings.push("no_unit");
  if (chosen.length === 0) warnings.push("no_closed");
  if (
    chosen.some((a) => chosen.some((b) => a !== b && b.area > a.area && inside(a.pts[0]!, b.pts)))
  )
    warnings.push("nested");
  const rooms = !unit
    ? []
    : chosen
        .map((s) => {
          // A label belongs to the smallest outline around it.
          const own = labels.filter(
            (l) =>
              inside(l, s.pts) &&
              !chosen.some((o) => o !== s && o.area < s.area && inside(l, o.pts)),
          );
          const m = measure(s.pts);
          const rect = rectangle(s.pts);
          return {
            name: own[0]?.text ?? null,
            layer: s.layer,
            area_m2: round(m.area * unit * unit),
            perimeter_m: round(m.perimeter * unit),
            length_m: rect ? round(rect[0] * unit) : null,
            width_m: rect ? round(rect[1] * unit) : null,
            outline: flatten(s.pts).map(([x, y]): [number, number] => [x * unit, y * unit]),
          };
        })
        .filter((r) => r.area_m2 > 0)
        .sort((a, b) => b.area_m2 - a.area_m2);
  if (rooms.some((r) => !r.name)) warnings.push("unnamed");
  return { metresPerUnit: unit, unitStated: stated !== null, layers, rooms, warnings };
}
