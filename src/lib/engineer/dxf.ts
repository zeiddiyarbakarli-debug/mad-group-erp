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
/** A line on a door or window layer that lies along a wall. `room` is the index in `rooms`, `wall` the index of its first corner. */
export type DxfOpening = {
  kind: "door" | "window";
  layer: string;
  room: number;
  wall: number;
  from_start_m: number;
  width_m: number;
};
/** A block, or a circle with the text beside it. Metres, y up. What it stands for is not guessed. */
export type DxfSymbol = { layer: string; code: string | null; x: number; y: number };
export type DxfResult = {
  metresPerUnit: number | null;
  unitStated: boolean;
  layers: { name: string; closed: number }[];
  rooms: DxfRoom[];
  openings: DxfOpening[];
  /** Drawn on a door or window layer, but not along a wall: a swing, a block, a detail. Somebody has to look. */
  openingsNotPlaced: { layer: string; count: number }[];
  symbols: DxfSymbol[];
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

const OPENING_LAYERS = [
  { kind: "door", name: /door|\bdr\b|باب|أبواب|ابواب/i },
  { kind: "window", name: /window|glaz|\bwin\b|شباك|شبابيك|نافذ|نوافذ/i },
] as const;
const openingKind = (layer: string) => OPENING_LAYERS.find((x) => x.name.test(layer))?.kind;

/** The wall a line lies along: parallel, at most a wall's thickness away and not longer than it. Metres. */
function wallOf(p: Pt, q: Pt, rooms: DxfRoom[]) {
  let best:
    (Pick<DxfOpening, "room" | "wall" | "from_start_m" | "width_m"> & { far: number }) | null =
    null;
  rooms.forEach((r, room) =>
    r.outline.forEach(([ax, ay], wall) => {
      const [bx, by] = r.outline[(wall + 1) % r.outline.length]!;
      const length = Math.hypot(bx - ax, by - ay);
      if (!length) return;
      const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
      const along = [p, q].map((t) => (t.x - ax) * ux + (t.y - ay) * uy);
      const away = [p, q].map((t) => (t.x - ax) * uy - (t.y - ay) * ux);
      const [from, to] = [Math.min(...along), Math.max(...along)];
      const far = Math.max(...away.map(Math.abs));
      if (Math.abs(away[0]! - away[1]!) > 0.02 || far > 0.35) return;
      if (from < -0.02 || to > length + 0.02 || to - from < 0.3) return;
      if (!best || far < best.far - 0.001)
        best = {
          room,
          wall,
          from_start_m: round(Math.max(0, from), 3),
          width_m: round(to - from, 3),
          far,
        };
    }),
  );
  return best as (Omit<DxfOpening, "kind" | "layer"> & { far: number }) | null;
}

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
  const texts: (Pt & { text: string; layer: string })[] = [];
  const lines: { layer: string; p: Pt; q: Pt }[] = [];
  const marks: (Pt & { layer: string; block: string | null })[] = [];
  for (const raw of doc.entities) {
    const e = raw as unknown as {
      type: string;
      layer: string;
      shape?: boolean;
      vertices?: Pt[];
      text?: string;
      startPoint?: Pt;
      position?: Pt;
      center?: Pt;
      name?: string;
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
      if (at && t) texts.push({ x: at.x, y: at.y, text: t, layer: e.layer });
      if (at && t && /\p{L}/u.test(t)) labels.push({ x: at.x, y: at.y, text: t });
    } else if (e.type === "LINE" && e.vertices?.length === 2)
      lines.push({ layer: e.layer, p: e.vertices[0]!, q: e.vertices[1]! });
    else if (e.type === "CIRCLE" && e.center)
      marks.push({ x: e.center.x, y: e.center.y, layer: e.layer, block: null });
    else if (e.type === "INSERT" && e.position)
      marks.push({ x: e.position.x, y: e.position.y, layer: e.layer, block: e.name ?? null });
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
  // Neighbours share corners, so every corner counts, moved a little towards the middle of its own outline.
  const within = (a: Pt[], b: Pt[]) => {
    const [cx, cy] = [a, a].map((l, k) => l.reduce((n, p) => n + (k ? p.y : p.x), 0) / a.length);
    return a.every((p) => inside({ x: p.x + (cx! - p.x) * 0.01, y: p.y + (cy! - p.y) * 0.01 }, b));
  };
  if (chosen.some((a) => chosen.some((b) => a !== b && b.area > a.area && within(a.pts, b.pts))))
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
  const openings: DxfOpening[] = [];
  const notPlaced = new Map<string, number>();
  const missed = (layer: string) => void notPlaced.set(layer, (notPlaced.get(layer) ?? 0) + 1);
  const symbols: DxfSymbol[] = [];
  if (unit) {
    const metres = (p: Pt): Pt => ({ x: p.x * unit, y: p.y * unit });
    for (const l of lines) {
      const kind = openingKind(l.layer);
      if (!kind) continue;
      const at = wallOf(metres(l.p), metres(l.q), rooms);
      if (!at) {
        missed(l.layer);
        continue;
      }
      const { far: _far, ...where } = at;
      // A window is often drawn as several parallel lines.
      const same = openings.some(
        (o) =>
          o.kind === kind &&
          o.room === where.room &&
          o.wall === where.wall &&
          Math.abs(o.from_start_m - where.from_start_m) < 0.05 &&
          Math.abs(o.width_m - where.width_m) < 0.05,
      );
      if (!same) openings.push({ kind, layer: l.layer, ...where });
    }
    for (const k of marks) {
      if (openingKind(k.layer)) {
        missed(k.layer);
        continue;
      }
      // The text that belongs to a circle stands right beside it, on the same layer.
      const near = texts
        .filter((t) => t.layer === k.layer)
        .map((t) => ({ t, d: Math.hypot(t.x - k.x, t.y - k.y) * unit }))
        .filter((x) => x.d <= 0.35)
        .sort((a, b) => a.d - b.d)[0];
      const at = metres(k);
      symbols.push({
        layer: k.layer,
        code: k.block ?? near?.t.text ?? null,
        x: round(at.x, 3),
        y: round(at.y, 3),
      });
    }
  }
  return {
    metresPerUnit: unit,
    unitStated: stated !== null,
    layers,
    rooms,
    openings,
    openingsNotPlaced: [...notPlaced].map(([layer, n]) => ({ layer, count: n })),
    symbols,
    warnings,
  };
}
