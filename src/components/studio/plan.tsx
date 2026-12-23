import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DoorOpen,
  Hexagon,
  Maximize,
  MousePointer2,
  Plug,
  Redo2,
  Ruler,
  Sofa,
  Spline,
  Square,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  fs,
  num,
  ROOM_KINDS,
  useStudio,
  type FsBoq,
  type FsProject,
  type FsRoom,
} from "@/lib/studio";
import { DXF_MAX_BYTES, readDxf } from "@/lib/engineer/dxf";
import {
  bounds,
  checkPlan,
  contains,
  countPoints,
  edgeOf,
  emptyPlan,
  figures,
  itemCorners,
  labelPoint,
  openingSegment,
  planFromOutlines,
  planToDxf,
  POINT_KINDS,
  pointItemCode,
  r2,
  rectSize,
  ROUTE_KINDS,
  type Item,
  type Opening,
  type Plan,
  type PlanPoint,
  type PlanRoom,
  type PointKind,
  type Route,
  type RouteKind,
  type XY,
} from "@/lib/engineer/plan";
import { ITEM_NAMES } from "@/lib/engineer/fitout";
import { cn } from "@/lib/utils";
import { LoadingState } from "@/components/erp";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FinishPanel,
  FitoutSync,
  ItemBar,
  ItemPanel,
  NumIn,
  RouteBar,
  RoutePanel,
  type ItemDraft,
} from "./fitout";
import { Empty, Pick, TextIn, useRun } from "./kit";

const Plan3D = lazy(() => import("./plan3d"));

export type SavedPlan = { version: number; plan: Plan; created_at: string; note: string | null };
/** The latest saved plan, or null when the file has none. */
export function usePlan(fsId: string) {
  return useQuery({
    queryKey: ["studio", "plan", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("me_plans")
        .select("version,plan,created_at,note")
        .eq("fs_project_id", fsId)
        .order("version", { ascending: false })
        .limit(1);
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as SavedPlan | null;
    },
  });
}

type Tool = "select" | "rect" | "poly" | "opening" | "point" | "item" | "route" | "measure";
type Work = { plan: Plan; past: Plan[]; next: Plan[]; base: number; dirty: boolean };
/** Unsaved work survives a change of tab, but not a reload of the page. */
const drafts = new Map<string, Work>();

const GRID = 0.05;
const snap = (v: number) => Math.round(v / GRID) * GRID;
const clean = (v: number) => Math.round(v * 1000) / 1000;
const uid = (): string => crypto.randomUUID();
const box = (x: number, y: number, w: number, h: number): XY[] =>
  (
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ] as XY[]
  ).map(([a, b]) => [clean(a), clean(b)]);
const SYSTEM_TONE: Record<string, string> = {
  electrical: "text-primary",
  plumbing: "text-info",
  hvac: "text-success",
  smart_home: "text-brass-deep",
};

export function PlanTab({
  project,
  rooms,
  boq,
  canWrite,
}: {
  project: FsProject;
  rooms: FsRoom[];
  boq: FsBoq[];
  canWrite: boolean;
}) {
  const { s } = useStudio();
  const q = usePlan(project.id);
  if (q.isError) return <Empty text={s("failed")} />;
  if (!q.data && q.isLoading) return <LoadingState />;
  return (
    <Editor
      key={project.id}
      project={project}
      rooms={rooms}
      boq={boq}
      saved={q.data ?? null}
      canWrite={canWrite && project.status !== "approved" && project.status !== "converted"}
    />
  );
}

function Editor({
  project,
  rooms,
  boq,
  saved,
  canWrite,
}: {
  project: FsProject;
  rooms: FsRoom[];
  boq: FsBoq[];
  saved: SavedPlan | null;
  canWrite: boolean;
}) {
  const { s, language } = useStudio();
  const qc = useQueryClient();
  const run = useRun([
    ["studio", "rooms", project.id],
    ["studio", "boq", project.id],
  ]);
  const [work, setWork] = useState<Work>(
    () =>
      drafts.get(project.id) ?? {
        plan: saved?.plan ?? emptyPlan(),
        past: [],
        next: [],
        base: saved?.version ?? 0,
        dirty: false,
      },
  );
  const { plan } = work;
  useEffect(() => {
    if (work.dirty) drafts.set(project.id, work);
    else drafts.delete(project.id);
    if (!work.dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [work, project.id]);

  const [tool, setTool] = useState<Tool>("select");
  const [sel, setSel] = useState<string | null>(null);
  const [solid, setSolid] = useState(false);
  const [path, setPath] = useState<XY[]>([]);
  const [hover, setHover] = useState<XY | null>(null);
  const [ruler, setRuler] = useState<XY[]>([]);
  const [under, setUnder] = useState<{
    url: string;
    w: number;
    h: number;
    k: number;
    x: number;
    y: number;
  } | null>(null);
  const [trueLength, setTrueLength] = useState("");
  const [open, setOpen] = useState({ kind: "door", width: "", height: "", sill: "" });
  const [point, setPoint] = useState<PointKind>("socket");
  const [thing, setThing] = useState<ItemDraft>({ kind: "sofa", w: "", d: "", h: "" });
  const [way, setWay] = useState<RouteKind>("conduit");
  const [size, setSize] = useState({ name: "", l: "", w: "" });
  const [apply, setApply] = useState<{ source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ from: XY; move: (d: XY, p: XY) => Plan | null; start: Plan } | null>(null);

  const fit = (p: Plan) => {
    const b = bounds(p);
    const pad = Math.max(1, Math.max(b.w, b.h) * 0.12);
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  };
  const [view, setView] = useState(() => fit(plan));
  const zoom = (f: number, at?: XY) =>
    setView((v) => {
      const w = Math.min(500, Math.max(1, v.w * f));
      const h = (v.h * w) / v.w;
      const [cx, cy] = at ?? [v.x + v.w / 2, v.y + v.h / 2];
      return { x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * h) / v.h, w, h };
    });
  // One screen pixel in metres, for handles and texts that keep their size.
  const [dim, setDim] = useState({ w: 900, h: 560 });
  const px = Math.max(view.w / dim.w, view.h / dim.h);

  const edit = (next: Plan, from: Plan = plan) =>
    setWork((w) => ({
      ...w,
      plan: next,
      past: [...w.past.slice(-60), from],
      next: [],
      dirty: true,
    }));
  const undo = () =>
    setWork((w) =>
      w.past.length
        ? {
            ...w,
            plan: w.past.at(-1)!,
            past: w.past.slice(0, -1),
            next: [w.plan, ...w.next],
            dirty: true,
          }
        : w,
    );
  const redo = () =>
    setWork((w) =>
      w.next.length
        ? { ...w, plan: w.next[0]!, past: [...w.past, w.plan], next: w.next.slice(1), dirty: true }
        : w,
    );
  const patch = <K extends "rooms" | "openings" | "points">(
    k: K,
    id: string,
    v: Partial<Plan[K][number]>,
    from: Plan = plan,
  ): Plan => ({
    ...from,
    // Whatever a person edits is theirs from then on, so the agent no longer replaces it.
    [k]: from[k].map((x) => (x.id === id ? { ...x, ...v, by: undefined } : x)),
  });
  const patchItem = (id: string, v: Partial<Item>): Plan => ({
    ...plan,
    items: (plan.items ?? []).map(({ by, ...x }) =>
      x.id === id ? { ...x, ...v } : { ...x, ...(by ? { by } : {}) },
    ),
  });
  const patchRoute = (id: string, v: Partial<Route>): Plan => ({
    ...plan,
    routes: (plan.routes ?? []).map(({ by, ...x }) =>
      x.id === id ? { ...x, ...v } : { ...x, ...(by ? { by } : {}) },
    ),
  });
  const remove = (id: string) => {
    edit({
      ...plan,
      ...(plan.items ? { items: plan.items.filter((x) => x.id !== id) } : {}),
      ...(plan.routes ? { routes: plan.routes.filter((x) => x.id !== id) } : {}),
      rooms: plan.rooms.filter((r) => r.id !== id),
      openings: plan.openings.filter((o) => o.id !== id && o.room !== id),
      points: plan.points.filter((p) => p.id !== id),
    });
    setSel(null);
  };
  const choose = (t: Tool) => {
    setTool(t);
    setPath([]);
    setRuler([]);
  };

  const toPlan = (e: { clientX: number; clientY: number }): XY => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  /** Snaps to a corner, then to the last drawn point's axis, then to the 5 cm grid. */
  const snapTo = ([x, y]: XY, skip?: string): XY => {
    const near = 9 * px;
    let best: XY | null = null;
    let d = near;
    for (const r of plan.rooms)
      if (r.id !== skip)
        for (const p of r.pts) {
          const k = Math.hypot(p[0] - x, p[1] - y);
          if (k < d) [best, d] = [p, k];
        }
    if (best) return best;
    const last = path.at(-1);
    return [
      clean(last && Math.abs(last[0] - x) < near ? last[0] : snap(x)),
      clean(last && Math.abs(last[1] - y) < near ? last[1] : snap(y)),
    ];
  };

  const addRoom = (
    pts: XY[],
    name = "",
    id = uid(),
    height: number | null = null,
    kind = "custom",
  ) => {
    edit({ ...plan, rooms: [...plan.rooms, { id, name, kind, pts, height }] });
    setSel(id);
    setTool("select");
  };
  const closePath = () => {
    if (path.length > 2) addRoom(path);
    setPath([]);
  };
  const closeRoute = (pts = path) => {
    if (pts.length > 1) {
      const n: Route = { id: uid(), kind: way, pts, z: null, source: "" };
      edit({ ...plan, routes: [...(plan.routes ?? []), n] });
      setSel(n.id);
    }
    setPath([]);
  };
  const addItem = ([x, y]: XY) => {
    const [w, d, h] = [num(thing.w), num(thing.d), num(thing.h)];
    if (!w || !d || w <= 0 || d <= 0) return void toast.error(s("fitItemSize"));
    const n: Item = {
      id: uid(),
      kind: thing.kind,
      name: ITEM_NAMES[thing.kind][language === "ar" ? 0 : 1],
      x: clean(snap(x)),
      y: clean(snap(y)),
      w,
      d,
      h: h && h > 0 ? h : null,
      z: 0,
      rot: 0,
      product: null,
      color: null,
    };
    edit({ ...plan, items: [...(plan.items ?? []), n] });
    setSel(n.id);
  };
  const addOpening = (p: XY) => {
    const width = num(open.width);
    if (!width || width <= 0) return void toast.error(s("planOpenWidth"));
    let best: { room: PlanRoom; edge: number; t: number; d: number; len: number } | null = null;
    for (const room of plan.rooms)
      room.pts.forEach((_, edge) => {
        const e = edgeOf(room.pts, edge);
        const t = (p[0] - e.a[0]) * e.dx + (p[1] - e.a[1]) * e.dy;
        const d = Math.abs((p[0] - e.a[0]) * e.dy - (p[1] - e.a[1]) * e.dx);
        if (t >= 0 && t <= e.len && d < Math.max(0.35, 14 * px) && (!best || d < best.d))
          best = { room, edge, t, d, len: e.len };
      });
    const hit = best as { room: PlanRoom; edge: number; t: number; len: number } | null;
    if (!hit) return void toast.error(s("planOnWall"));
    if (width > hit.len) return void toast.error(s("planTooWide"));
    const o: Opening = {
      id: uid(),
      room: hit.room.id,
      edge: hit.edge,
      at: clean(Math.min(hit.len - width, Math.max(0, snap(hit.t - width / 2)))),
      kind: open.kind as Opening["kind"],
      width,
      height: num(open.height),
      sill: open.kind === "window" ? num(open.sill) : null,
    };
    edit({ ...plan, openings: [...plan.openings, o] });
    setSel(o.id);
  };

  const press = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    svg.current?.focus({ preventScroll: true });
    const raw = toPlan(e);
    const p = snapTo(raw);
    if (tool === "poly") {
      const first = path[0];
      if (first && path.length > 2 && Math.hypot(first[0] - raw[0], first[1] - raw[1]) < 12 * px)
        return closePath();
      return setPath((x) => [...x, p]);
    }
    if (tool === "route") {
      // A route starts and ends on a service point when one is near; pressing the last corner ends it.
      const at = plan.points.find((q) => Math.hypot(q.x - raw[0], q.y - raw[1]) < 12 * px);
      const last = path.at(-1);
      if (last && Math.hypot(last[0] - raw[0], last[1] - raw[1]) < 8 * px) return closeRoute();
      return setPath((x) => [...x, at ? [at.x, at.y] : p]);
    }
    if (tool === "item") return addItem(raw);
    if (tool === "measure") return setRuler((x) => (x.length === 2 ? [raw] : [...x, raw]));
    if (tool === "opening") return addOpening(raw);
    if (tool === "point") {
      const n: PlanPoint = {
        id: uid(),
        kind: point,
        x: clean(raw[0]),
        y: clean(raw[1]),
        z: null,
        note: "",
      };
      edit({ ...plan, points: [...plan.points, n] });
      return setSel(n.id);
    }
    if (tool === "rect") {
      setPath([p]);
      svg.current?.setPointerCapture(e.pointerId);
      return;
    }
    // Select: find what was pressed, then drag it, or drag the sheet.
    const target = (e.target as Element).closest("[data-id]");
    const id = target?.getAttribute("data-id") ?? null;
    setSel(id);
    svg.current?.setPointerCapture(e.pointerId);
    const room = plan.rooms.find((r) => r.id === id);
    const opening = plan.openings.find((o) => o.id === id);
    const pt = plan.points.find((o) => o.id === id);
    const thingAt = plan.items?.find((o) => o.id === id);
    const routeAt = plan.routes?.find((o) => o.id === id);
    const corner = target?.getAttribute("data-corner");
    let move: (d: XY, p: XY) => Plan | null = () => null;
    if (id && canWrite) {
      if (room && corner != null)
        move = (_, at) => {
          const to = snapTo(at, room.id);
          return patch("rooms", id, { pts: room.pts.map((q, i) => (i === +corner ? to : q)) });
        };
      else if (room)
        move = ([dx, dy]) => {
          // The first corner lands on the grid or on a neighbour's corner; the shape keeps its size.
          const a = room.pts[0]!;
          const to = snapTo([a[0] + dx, a[1] + dy], room.id);
          const by: XY = [to[0] - a[0], to[1] - a[1]];
          const inside = plan.points.filter((q) => contains(room.pts, [q.x, q.y]));
          const shift = ([a, b]: XY): XY =>
            contains(room.pts, [a, b]) ? [clean(a + by[0]), clean(b + by[1])] : [a, b];
          return {
            ...patch("rooms", id, {
              pts: room.pts.map((q): XY => [clean(q[0] + by[0]), clean(q[1] + by[1])]),
            }),
            points: plan.points.map((q) =>
              inside.includes(q) ? { ...q, x: clean(q.x + by[0]), y: clean(q.y + by[1]) } : q,
            ),
            ...(plan.items
              ? {
                  items: plan.items.map((q) => {
                    const [a, b] = shift([q.x, q.y]);
                    return { ...q, x: a, y: b };
                  }),
                }
              : {}),
            ...(plan.routes
              ? { routes: plan.routes.map((q) => ({ ...q, pts: q.pts.map(shift) })) }
              : {}),
          };
        };
      else if (opening) {
        const owner = plan.rooms.find((r) => r.id === opening.room)!;
        const w = edgeOf(owner.pts, opening.edge);
        move = ([dx, dy]) =>
          patch("openings", id, {
            at: clean(
              Math.max(
                0,
                Math.min(w.len - opening.width, snap(opening.at + dx * w.dx + dy * w.dy)),
              ),
            ),
          });
      } else if (pt)
        move = ([dx, dy]) => patch("points", id, { x: clean(pt.x + dx), y: clean(pt.y + dy) });
      else if (thingAt)
        move = ([dx, dy]) =>
          patchItem(id, { x: clean(snap(thingAt.x + dx)), y: clean(snap(thingAt.y + dy)) });
      else if (routeAt && corner != null)
        move = (_, at) =>
          patchRoute(id, {
            pts: routeAt.pts.map((q, i): XY => (i === +corner ? snapTo(at) : q)),
          });
    }
    if (id && canWrite) drag.current = { from: raw, move, start: plan };
    else pan.current = { v: view, at: [e.clientX, e.clientY] };
  };
  const pan = useRef<{ v: typeof view; at: XY } | null>(null);
  const moved = (e: ReactPointerEvent<SVGSVGElement>) => {
    const raw = toPlan(e);
    if (tool !== "select") return setHover(tool === "measure" ? raw : snapTo(raw));
    if (pan.current) {
      const { v, at } = pan.current;
      const k = svg.current?.getScreenCTM()?.a || 1;
      return setView({ ...v, x: v.x - (e.clientX - at[0]) / k, y: v.y - (e.clientY - at[1]) / k });
    }
    const d = drag.current;
    if (!d) return;
    const next = d.move([raw[0] - d.from[0], raw[1] - d.from[1]], raw);
    if (next && JSON.stringify(next) !== JSON.stringify(plan))
      setWork((w) => ({ ...w, plan: next, dirty: true }));
  };
  const release = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (tool === "rect" && path[0]) {
      const [a, b] = [path[0], snapTo(toPlan(e))];
      const w = Math.abs(a[0] - b[0]);
      const h = Math.abs(a[1] - b[1]);
      if (w >= 0.3 && h >= 0.3) addRoom(box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), w, h));
      setPath([]);
    }
    const d = drag.current;
    drag.current = null;
    pan.current = null;
    if (d && d.start !== plan) edit(plan, d.start);
  };
  const keys = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (canWrite) (e.shiftKey ? redo : undo)();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      if (canWrite) redo();
    } else if (e.key === "Escape") choose("select");
    else if (e.key === "Enter" && tool === "poly") closePath();
    else if (e.key === "Enter" && tool === "route") closeRoute();
    else if ((e.key === "Delete" || e.key === "Backspace") && sel && canWrite) {
      e.preventDefault();
      remove(sel);
    }
  };
  // React listens to the wheel passively, so zooming needs its own listener to keep the page still.
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    e.preventDefault();
    zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, toPlan(e));
  };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const f = (e: WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", f, { passive: false });
    const seen = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight) setDim({ w: el.clientWidth, h: el.clientHeight });
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      el.removeEventListener("wheel", f);
    };
  }, [solid]);

  const issues = checkPlan(plan);
  const blocking = issues.some((i) => i.blocking);
  const room = plan.rooms.find((r) => r.id === sel);
  const opening = plan.openings.find((o) => o.id === sel);
  const pt = plan.points.find((p) => p.id === sel);
  const item = plan.items?.find((x) => x.id === sel);
  const route = plan.routes?.find((x) => x.id === sel);
  const counts = countPoints(plan);
  const missing = rooms.filter((r) => !plan.rooms.some((p) => p.id === r.id));
  const stale = saved !== null && saved.version > work.base;
  const right = () => {
    const b = bounds(plan);
    return plan.rooms.length ? b.x + b.w + 0.5 : 0;
  };

  const save = async () => {
    setBusy(true);
    const { data, error } = await fs.rpc("me_save_plan", {
      _fs: project.id,
      _plan: plan,
      _base: work.base,
    });
    setBusy(false);
    if (error) {
      toast.error(s(/NEWER_VERSION/.test(error.message ?? "") ? "planConflict" : "failed"));
      void qc.invalidateQueries({ queryKey: ["studio", "plan", project.id] });
      return;
    }
    setWork((w) => ({ ...w, base: Number(data), dirty: w.plan !== plan }));
    void qc.invalidateQueries({ queryKey: ["studio", "plan", project.id] });
    toast.success(s("saved"));
  };

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (/\.dxf$/i.test(f.name)) {
        if (f.size > DXF_MAX_BYTES) throw new Error();
        const text = await f.text();
        const first = readDxf(text);
        if (first.warnings.includes("no_unit")) return void toast.error(s("planDxfUnit"));
        // A layer called ROOMS wins; otherwise the layer with the most closed outlines.
        const layer = (first.layers.find((l) => /room|space|غرف/i.test(l.name)) ?? first.layers[0])
          ?.name;
        const read = layer ? readDxf(text, { layer }).rooms : [];
        if (!read.length) return void toast.error(s("dxf_no_closed"));
        const x = right();
        const list = planFromOutlines(read, uid).map((r) => ({
          ...r,
          pts: r.pts.map(([a, b]): XY => [clean(a + x), b]),
        }));
        const next = { ...plan, rooms: [...plan.rooms, ...list] };
        edit(next);
        setView(fit(next));
        toast.success(`${s("planDxfRead")} ${list.length} (${layer})`);
      } else {
        const url = URL.createObjectURL(f);
        const img = new Image();
        img.src = url;
        await img.decode();
        const k = view.w / img.naturalWidth;
        if (under) URL.revokeObjectURL(under.url);
        setUnder({ url, w: img.naturalWidth, h: img.naturalHeight, k, x: view.x, y: view.y });
        choose("measure");
        toast.info(s("planCalibrate"));
      }
    } catch {
      toast.error(s("planBadFile"));
    }
  };
  const calibrate = () => {
    const [a, b] = ruler;
    const real = num(trueLength);
    if (!under || !a || !b || !real || real <= 0) return;
    const f = real / Math.hypot(b[0] - a[0], b[1] - a[1]);
    setUnder({
      ...under,
      k: under.k * f,
      x: a[0] + (under.x - a[0]) * f,
      y: a[1] + (under.y - a[1]) * f,
    });
    setRuler([]);
    setTrueLength("");
    choose("select");
  };
  const exportDxf = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([planToDxf(plan)], { type: "application/dxf" }));
    a.download = `${project.code}-plan-v${work.base}${work.dirty ? "-draft" : ""}-metres.dxf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  /** What the room schedule would become; nothing is written before the user confirms. */
  const changes = plan.rooms.map((r) => {
    const f = figures(plan, r);
    const old = rooms.find((x) => x.id === r.id);
    const row = {
      kind: r.kind,
      name_ar: r.name.trim().slice(0, 120),
      length_m: f.length,
      width_m: f.width,
      height_m: r.height,
      floor_area_m2: f.area,
      ceiling_area_m2: f.area,
      wall_area_m2: f.wall,
      openings_area_m2: f.openingsArea,
    };
    const same =
      old &&
      (Object.keys(row) as (keyof typeof row)[]).every((k) =>
        typeof row[k] === "number" ? Number(old[k]) === row[k] : (old[k] ?? null) === row[k],
      );
    return { r, f, old, row, same };
  });
  const todo = changes.filter((c) => !c.same);
  const applyRooms = async () => {
    if (!apply?.source) return;
    setBusy(true);
    const extra = {
      measure_source: apply.source,
      measure_note: `MAD ENGINEER plan v${work.base}`,
    };
    const add = todo.filter((c) => !c.old);
    let ok = true;
    if (add.length)
      ok = await run(
        () =>
          fs.from("fs_rooms").insert(
            add.map((c, i) => ({
              id: c.r.id,
              fs_project_id: project.id,
              ...c.row,
              ...extra,
              sort_order: rooms.length + i,
            })),
          ),
        false,
      );
    for (const c of todo.filter((x) => x.old))
      ok =
        ok &&
        (await run(
          () =>
            fs
              .from("fs_rooms")
              .update({ ...c.row, ...extra })
              .eq("id", c.r.id),
          false,
        ));
    setBusy(false);
    if (ok) {
      toast.success(s("saved"));
      setApply(null);
    }
  };
  const newCounts = counts.filter((c) => !boq.some((b) => b.item_code === pointItemCode(c.kind)));
  const addCounts = () =>
    run(() =>
      fs.from("fs_boq_items").insert(
        newCounts.map((c, i) => ({
          fs_project_id: project.id,
          item_code: pointItemCode(c.kind),
          trade: c.system,
          description: s(`pt_${c.kind}`),
          unit: "pcs",
          quantity: c.count,
          quantity_formula: `Count of ${POINT_KINDS[c.kind].code}`,
          quantity_source: `MAD ENGINEER plan v${work.base}`,
          currency: project.currency,
          spec_status: "needs_confirmation",
          sort_order: boq.length + i,
        })),
      ),
    );

  const tools: [Tool, typeof Square][] = [
    ["select", MousePointer2],
    ["rect", Square],
    ["poly", Hexagon],
    ["opening", DoorOpen],
    ["point", Plug],
    ["item", Sofa],
    ["route", Spline],
    ["measure", Ruler],
  ];
  const shown = canWrite ? tools : tools.filter(([t]) => t === "select" || t === "measure");
  const nameOf = (r: PlanRoom) => r.name || s("planNoName");
  const end = path[0] && hover ? hover : null;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {s("planHint")}{" "}
          <span className="font-semibold text-foreground">
            {work.base ? `${s("meVersion")} ${work.base}` : s("planNew")}
            {work.dirty && ` · ${s("planDirty")}`}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setSolid((v) => !v)}>
            {s(solid ? "plan2d" : "plan3d")}
          </Button>
          <Button size="sm" variant="outline" disabled={!plan.rooms.length} onClick={exportDxf}>
            {s("planExport")}
          </Button>
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || work.dirty || !work.base || blocking || !todo.length}
                title={work.dirty ? s("planSaveFirst") : undefined}
                onClick={() => setApply({ source: "" })}
              >
                {s("planApply")} <span className="numeric">({todo.length})</span>
              </Button>
              <Button size="sm" disabled={busy || !work.dirty || stale} onClick={() => void save()}>
                {s("planSave")}
              </Button>
            </>
          )}
        </div>
      </div>
      {stale && (
        <p role="alert" className="rounded-md border border-warning/60 p-3 text-sm">
          {s("planConflict")}{" "}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setWork({
                plan: saved.plan,
                past: [...work.past, plan],
                next: [],
                base: saved.version,
                dirty: false,
              })
            }
          >
            {s("planLoadNew")}
          </Button>
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {solid ? (
          <Suspense fallback={<LoadingState />}>
            <Plan3D plan={plan} fileName={project.code} selected={sel} onSelect={setSel} />
          </Suspense>
        ) : (
          <div className="card-surface min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center gap-1 border-b p-2" role="toolbar">
              {shown.map(([t, Icon]) => (
                <Button
                  key={t}
                  size="sm"
                  variant={tool === t ? "secondary" : "ghost"}
                  aria-pressed={tool === t}
                  onClick={() => choose(t)}
                >
                  <Icon className="size-4" aria-hidden /> {s(`tool_${t}`)}
                </Button>
              ))}
              <span className="ms-auto flex gap-1">
                {(
                  [
                    ...(canWrite
                      ? [
                          ["planUndo", Undo2, undo, !work.past.length],
                          ["planRedo", Redo2, redo, !work.next.length],
                        ]
                      : []),
                    ["planZoomIn", ZoomIn, () => zoom(1 / 1.3), false],
                    ["planZoomOut", ZoomOut, () => zoom(1.3), false],
                    ["planFit", Maximize, () => setView(fit(plan)), false],
                  ] as [string, typeof Undo2, () => void, boolean][]
                ).map(([k, Icon, f, off]) => (
                  <Button
                    key={k}
                    size="icon"
                    variant="ghost"
                    aria-label={s(k)}
                    title={s(k)}
                    disabled={off}
                    onClick={f}
                  >
                    <Icon className="size-4" />
                  </Button>
                ))}
              </span>
            </div>
            {tool === "opening" && (
              <div className="grid grid-cols-2 gap-2 border-b p-3 sm:grid-cols-4">
                <Pick
                  label={s("planOpening")}
                  value={open.kind}
                  onChange={(kind) => setOpen({ ...open, kind })}
                  options={["door", "window", "passage"].map((v) => ({
                    value: v,
                    label: s(`op_${v}`),
                  }))}
                />
                <TextIn
                  label={s("planWidthM")}
                  type="number"
                  value={open.width}
                  onChange={(width) => setOpen({ ...open, width })}
                />
                <TextIn
                  label={s("planHeightM")}
                  type="number"
                  value={open.height}
                  onChange={(height) => setOpen({ ...open, height })}
                />
                {open.kind === "window" && (
                  <TextIn
                    label={s("planSill")}
                    type="number"
                    value={open.sill}
                    onChange={(sill) => setOpen({ ...open, sill })}
                  />
                )}
              </div>
            )}
            {tool === "point" && (
              <div className="border-b p-3">
                <Pick
                  label={s("tool_point")}
                  value={point}
                  onChange={(v) => setPoint(v as PointKind)}
                  options={(Object.keys(POINT_KINDS) as PointKind[]).map((k) => ({
                    value: k,
                    label: `${s(`pt_${k}`)} (${POINT_KINDS[k].code})`,
                  }))}
                  className="max-w-xs"
                />
              </div>
            )}
            {tool === "item" && <ItemBar value={thing} onChange={setThing} />}
            {tool === "route" && (
              <RouteBar
                kind={way}
                onKind={setWay}
                points={path.length}
                onDone={() => closeRoute()}
              />
            )}
            {tool === "measure" && (
              <div className="flex flex-wrap items-end gap-3 border-b p-3 text-sm">
                <p>
                  {ruler.length === 2 ? (
                    <span className="numeric font-semibold" dir="ltr">
                      {r2(Math.hypot(ruler[1]![0] - ruler[0]![0], ruler[1]![1] - ruler[0]![1]))} m
                    </span>
                  ) : (
                    s("planMeasure")
                  )}
                </p>
                {under && ruler.length === 2 && (
                  <>
                    <TextIn
                      label={s("planTrue")}
                      type="number"
                      value={trueLength}
                      onChange={setTrueLength}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!num(trueLength)}
                      onClick={calibrate}
                    >
                      {s("planSetScale")}
                    </Button>
                  </>
                )}
              </div>
            )}
            <svg
              ref={svg}
              style={{ direction: "ltr" }}
              tabIndex={0}
              role="application"
              aria-label={s("tabPlan")}
              viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
              className={cn(
                "h-[56vh] min-h-80 w-full touch-none bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring",
                tool === "select" ? "cursor-default" : "cursor-crosshair",
              )}
              onPointerDown={press}
              onPointerMove={moved}
              onPointerUp={release}
              onPointerCancel={release}
              onPointerLeave={() => setHover(null)}
              onKeyDown={keys}
            >
              <defs>
                <pattern id="plan-grid" width={1} height={1} patternUnits="userSpaceOnUse">
                  <path
                    d="M1 0H0V1"
                    fill="none"
                    className="stroke-border"
                    strokeWidth={Math.min(px, 0.05)}
                  />
                </pattern>
              </defs>
              <rect
                x={view.x - view.w}
                y={view.y - view.h}
                width={view.w * 3}
                height={view.h * 3}
                fill="url(#plan-grid)"
              />
              {under && (
                <image
                  href={under.url}
                  x={under.x}
                  y={under.y}
                  width={under.w * under.k}
                  height={under.h * under.k}
                  opacity={0.5}
                  pointerEvents="none"
                />
              )}
              {plan.rooms.map((r) => {
                const [lx, ly] = labelPoint(r.pts);
                const on = r.id === sel;
                const f = figures(plan, r);
                return (
                  <g key={r.id} data-id={r.id}>
                    <polygon
                      points={r.pts.map((p) => p.join(",")).join(" ")}
                      className={cn(
                        on ? "fill-primary/15 stroke-primary" : "fill-muted/60 stroke-foreground",
                      )}
                      strokeWidth={2 * px}
                    />
                    <text
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                      fontSize={14 * px}
                      className="pointer-events-none select-none fill-foreground font-semibold"
                    >
                      {nameOf(r)}
                      <tspan x={lx} dy={16 * px} fontSize={12 * px} direction="ltr">
                        {f.area} m²
                      </tspan>
                    </text>
                  </g>
                );
              })}
              {plan.openings.map((o) => {
                const owner = plan.rooms.find((r) => r.id === o.room);
                if (!owner) return null;
                const [a, b] = openingSegment(owner, o);
                const line = { x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
                return (
                  <g key={o.id} data-id={o.id}>
                    <line {...line} className="stroke-card" strokeWidth={9 * px} />
                    <line
                      {...line}
                      strokeWidth={5 * px}
                      strokeDasharray={o.kind === "passage" ? `${5 * px}` : undefined}
                      className={cn(
                        o.id === sel
                          ? "stroke-primary"
                          : o.kind === "window"
                            ? "stroke-info"
                            : "stroke-brass-deep",
                      )}
                    />
                  </g>
                );
              })}
              {(plan.items ?? []).map((t) => (
                <g key={t.id} data-id={t.id}>
                  <polygon
                    points={itemCorners(t)
                      .map((p) => p.join(","))
                      .join(" ")}
                    className={cn(
                      "fill-card",
                      t.id === sel ? "stroke-primary" : "stroke-muted-foreground",
                    )}
                    strokeWidth={(t.id === sel ? 2.5 : 1.2) * px}
                  />
                  {Math.max(t.w, t.d) > 45 * px && (
                    <text
                      x={t.x}
                      y={t.y + 3 * px}
                      textAnchor="middle"
                      fontSize={10 * px}
                      className="pointer-events-none select-none fill-foreground"
                    >
                      {t.name}
                    </text>
                  )}
                </g>
              ))}
              {(plan.routes ?? []).map((t) => {
                const line = t.pts.map((p) => p.join(",")).join(" ");
                return (
                  <g key={t.id} data-id={t.id} className={SYSTEM_TONE[ROUTE_KINDS[t.kind]] ?? ""}>
                    {/* A wide invisible line makes the route easy to press. */}
                    <polyline
                      points={line}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14 * px}
                      pointerEvents="stroke"
                    />
                    <polyline
                      points={line}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={(t.id === sel ? 3.5 : 2) * px}
                      strokeDasharray={`${6 * px} ${3 * px}`}
                      className="pointer-events-none"
                    />
                    {t.id === sel &&
                      canWrite &&
                      tool === "select" &&
                      t.pts.map((p, i) => (
                        <circle
                          key={i}
                          data-id={t.id}
                          data-corner={i}
                          cx={p[0]}
                          cy={p[1]}
                          r={6 * px}
                          className="cursor-move fill-card stroke-primary"
                          strokeWidth={2 * px}
                        />
                      ))}
                  </g>
                );
              })}
              {plan.points.map((p) => (
                <g
                  key={p.id}
                  data-id={p.id}
                  className={SYSTEM_TONE[POINT_KINDS[p.kind].system] ?? ""}
                >
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={9 * px}
                    className="fill-card"
                    stroke="currentColor"
                    strokeWidth={(p.id === sel ? 3.5 : 1.5) * px}
                  />
                  <text
                    x={p.x}
                    y={p.y + 3 * px}
                    textAnchor="middle"
                    fontSize={8 * px}
                    fill="currentColor"
                    className="pointer-events-none select-none font-semibold"
                  >
                    {POINT_KINDS[p.kind].code}
                  </text>
                </g>
              ))}
              {room && (
                <g>
                  {room.pts.map((p, i) => {
                    const e = edgeOf(room.pts, i);
                    return (
                      <text
                        key={`t${i}`}
                        x={(e.a[0] + e.b[0]) / 2}
                        y={(e.a[1] + e.b[1]) / 2 - 5 * px}
                        textAnchor="middle"
                        fontSize={11 * px}
                        className="pointer-events-none select-none fill-primary font-semibold"
                      >
                        {room.pts.length <= 12 && r2(e.len)}
                      </text>
                    );
                  })}
                  {canWrite &&
                    tool === "select" &&
                    room.pts.map((p, i) => (
                      <circle
                        key={i}
                        data-id={room.id}
                        data-corner={i}
                        cx={p[0]}
                        cy={p[1]}
                        r={6 * px}
                        className="cursor-move fill-card stroke-primary"
                        strokeWidth={2 * px}
                      />
                    ))}
                </g>
              )}
              {(tool === "poly" || tool === "route") && path.length > 0 && (
                <polyline
                  points={[...path, ...(hover ? [hover] : [])].map((p) => p.join(",")).join(" ")}
                  className={cn(
                    "pointer-events-none stroke-primary",
                    tool === "poly" ? "fill-primary/10" : "fill-none",
                  )}
                  strokeWidth={2 * px}
                />
              )}
              {tool === "rect" && path[0] && end && (
                <g className="pointer-events-none">
                  <rect
                    x={Math.min(path[0][0], end[0])}
                    y={Math.min(path[0][1], end[1])}
                    width={Math.abs(end[0] - path[0][0])}
                    height={Math.abs(end[1] - path[0][1])}
                    className="fill-primary/10 stroke-primary"
                    strokeWidth={2 * px}
                  />
                  <text
                    x={end[0]}
                    y={end[1] - 8 * px}
                    fontSize={13 * px}
                    className="fill-primary font-semibold"
                  >
                    {r2(Math.abs(end[0] - path[0][0]))} × {r2(Math.abs(end[1] - path[0][1]))}
                  </text>
                </g>
              )}
              {tool === "measure" && ruler[0] && (ruler[1] ?? hover) && (
                <line
                  x1={ruler[0][0]}
                  y1={ruler[0][1]}
                  x2={(ruler[1] ?? hover!)[0]}
                  y2={(ruler[1] ?? hover!)[1]}
                  className="pointer-events-none stroke-destructive"
                  strokeWidth={2 * px}
                />
              )}
            </svg>
          </div>
        )}

        <aside className="grid content-start gap-4 text-sm">
          {room && (
            <RoomPanel
              key={room.id}
              room={room}
              plan={plan}
              canWrite={canWrite}
              onChange={(v) => edit(patch("rooms", room.id, v))}
              onRemove={() => remove(room.id)}
            />
          )}
          {room && (
            <FinishPanel
              key={`f${room.id}`}
              room={room}
              plan={plan}
              canWrite={canWrite}
              onRoom={(v) => edit(patch("rooms", room.id, v))}
              onPlan={(p) => edit(p)}
            />
          )}
          {item && (
            <ItemPanel
              key={item.id}
              item={item}
              canWrite={canWrite}
              onChange={(v) => edit(patchItem(item.id, v))}
              onRemove={() => remove(item.id)}
            />
          )}
          {route && (
            <RoutePanel
              key={route.id}
              route={route}
              canWrite={canWrite}
              onChange={(v) => edit(patchRoute(route.id, v))}
              onRemove={() => remove(route.id)}
            />
          )}
          {opening && (
            <section className="card-surface grid gap-3 p-4">
              <h3 className="font-semibold">{s(`op_${opening.kind}`)}</h3>
              {(
                [
                  ["planWidthM", "width"],
                  ["planHeightM", "height"],
                  ...(opening.kind === "window" ? [["planSill", "sill"]] : []),
                  ["planAt", "at"],
                ] as [string, "width" | "height" | "sill" | "at"][]
              ).map(([k, f]) => (
                <NumIn
                  key={opening.id + f}
                  label={s(k)}
                  value={opening[f]}
                  disabled={!canWrite}
                  optional={f === "height" || f === "sill"}
                  min={f === "at" || f === "sill" ? 0 : 0.01}
                  onChange={(v) => edit(patch("openings", opening.id, { [f]: v }))}
                />
              ))}
              {canWrite && <RemoveButton onClick={() => remove(opening.id)} />}
            </section>
          )}
          {pt && (
            <section className="card-surface grid gap-3 p-4">
              <h3 className="font-semibold">{s(`pt_${pt.kind}`)}</h3>
              <NumIn
                key={pt.id}
                label={s("planMount")}
                value={pt.z}
                optional
                min={0}
                disabled={!canWrite}
                onChange={(z) => edit(patch("points", pt.id, { z }))}
              />
              {canWrite && <RemoveButton onClick={() => remove(pt.id)} />}
            </section>
          )}
          {canWrite && (
            <FitoutSync
              project={project}
              plan={plan}
              version={work.base}
              boq={boq}
              ready={
                !busy &&
                !work.dirty &&
                work.base > 0 &&
                !blocking &&
                plan.rooms.every((r) => rooms.some((x) => x.id === r.id))
              }
            />
          )}
          {canWrite && !sel && !solid && (
            <section className="card-surface grid gap-3 p-4">
              <h3 className="font-semibold">{s("planBySize")}</h3>
              <TextIn
                label={s("roomName")}
                value={size.name}
                onChange={(name) => setSize({ ...size, name })}
              />
              <div className="grid grid-cols-2 gap-2">
                <TextIn
                  label={s("length")}
                  type="number"
                  value={size.l}
                  onChange={(l) => setSize({ ...size, l })}
                />
                <TextIn
                  label={s("width")}
                  type="number"
                  value={size.w}
                  onChange={(w) => setSize({ ...size, w })}
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  !size.name.trim() || !((num(size.l) ?? 0) > 0) || !((num(size.w) ?? 0) > 0)
                }
                onClick={() => {
                  addRoom(box(right(), 0, num(size.l)!, num(size.w)!), size.name.trim());
                  setSize({ name: "", l: "", w: "" });
                }}
              >
                {s("planAdd")}
              </Button>
              {missing.length > 0 && (
                <div className="border-t pt-3">
                  <p className="text-xs text-muted-foreground">{s("planMissing")}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {missing.map((r) => (
                      <Button
                        key={r.id}
                        size="sm"
                        variant="outline"
                        disabled={!r.length_m || !r.width_m}
                        title={!r.length_m || !r.width_m ? s("planNoSize") : undefined}
                        onClick={() =>
                          addRoom(
                            box(right(), 0, Number(r.length_m), Number(r.width_m)),
                            r.name_ar,
                            r.id,
                            r.height_m ? Number(r.height_m) : null,
                            r.kind,
                          )
                        }
                      >
                        {language === "ar" ? r.name_ar : r.name_en || r.name_ar}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Button size="sm" variant="outline" asChild>
                  <label className="cursor-pointer">
                    {s("planLoad")}
                    <input
                      type="file"
                      accept=".dxf,image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        void readFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </Button>
                {under && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      URL.revokeObjectURL(under.url);
                      setUnder(null);
                    }}
                  >
                    {s("planHideImage")}
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{s("planLoadHint")}</p>
            </section>
          )}
          {issues.length > 0 && (
            <section className="card-surface p-4">
              <h3 className="font-semibold">
                {s("meFindings")} <span className="numeric">({issues.length})</span>
              </h3>
              <ul className="mt-2 divide-y">
                {issues.slice(0, 30).map((i, k) => (
                  <li key={k}>
                    <button
                      type="button"
                      className={cn("w-full py-2 text-start", i.blocking && "text-destructive")}
                      onClick={() => {
                        choose("select");
                        setSel(i.target);
                      }}
                    >
                      {s(`pi_${i.code}`)}
                      {i.names.some(Boolean) && `: ${i.names.join(" / ")}`}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {counts.length > 0 && (
            <section className="card-surface p-4">
              <h3 className="font-semibold">{s("planCounts")}</h3>
              <ul className="mt-2 grid gap-1">
                {counts.map((c) => (
                  <li key={c.kind} className="flex justify-between">
                    <span>{s(`pt_${c.kind}`)}</span>
                    <span className="numeric font-semibold">{c.count}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">{s("planCountsHint")}</p>
              {canWrite && newCounts.length > 0 && (
                <Button
                  className="mt-3"
                  size="sm"
                  variant="outline"
                  disabled={busy || work.dirty || !work.base}
                  onClick={() => void addCounts()}
                >
                  {s("meAddDrafts")} <span className="numeric">({newCounts.length})</span>
                </Button>
              )}
            </section>
          )}
        </aside>
      </div>

      <Dialog open={!!apply} onOpenChange={(o) => !o && setApply(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{s("planApply")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{s("planApplyHint")}</p>
          <Pick
            label={s("measureSource")}
            value={apply?.source || null}
            none={s("planChoose")}
            onChange={(source) => setApply({ source })}
            options={["from_drawing", "site_survey", "unverified"].map((v) => ({
              value: v,
              label: s(`ms_${v}`),
            }))}
          />
          <ul className="divide-y text-sm">
            {todo.map((c) => (
              <li key={c.r.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {nameOf(c.r)}{" "}
                  <span className="text-xs text-muted-foreground">
                    {s(c.old ? "planUpdate" : "planInsert")}
                  </span>
                </span>
                <span className="numeric" dir="ltr">
                  {c.old && `${c.old.floor_area_m2 ?? "—"} / ${c.old.wall_area_m2 ?? "—"} → `}
                  {c.f.area} / {c.f.wall ?? "—"} m²
                </span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button disabled={busy || !apply?.source} onClick={() => void applyRooms()}>
              {s("planApply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  const { s } = useStudio();
  return (
    <Button size="sm" variant="ghost" className="justify-self-start" onClick={onClick}>
      <Trash2 className="size-4" /> {s("delete")}
    </Button>
  );
}

function RoomPanel({
  room,
  plan,
  canWrite,
  onChange,
  onRemove,
}: {
  room: PlanRoom;
  plan: Plan;
  canWrite: boolean;
  onChange: (v: Partial<PlanRoom>) => void;
  onRemove: () => void;
}) {
  const { s } = useStudio();
  const [name, setName] = useState(room.name);
  useEffect(() => setName(room.name), [room.name]);
  const f = figures(plan, room);
  const flat = rectSize(room.pts);
  // Only an upright rectangle can be resized by numbers; its first corner stays in place.
  const upright =
    flat &&
    Math.abs(edgeOf(room.pts, 0).dy) < 1e-6 &&
    edgeOf(room.pts, 0).dx > 0 &&
    edgeOf(room.pts, 1).dy > 0;
  const [x, y] = room.pts[0]!;
  const w = r2(edgeOf(room.pts, 0).len);
  const h = r2(edgeOf(room.pts, 1).len);
  return (
    <section className="card-surface grid gap-3 p-4">
      <fieldset
        disabled={!canWrite}
        className="grid min-w-0 gap-3"
        onBlur={() => name.trim() !== room.name && onChange({ name: name.trim() })}
      >
        <TextIn label={s("roomName")} value={name} onChange={setName} />
        <Pick
          label={s("room")}
          value={room.kind}
          onChange={(kind) => onChange({ kind })}
          options={ROOM_KINDS.map((k) => ({ value: k, label: s(`kind_${k}`) }))}
        />
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        {upright && (
          <>
            <NumIn
              label={s("planX")}
              value={w}
              min={0.1}
              disabled={!canWrite}
              onChange={(v) => onChange({ pts: box(x, y, v!, h) })}
            />
            <NumIn
              label={s("planY")}
              value={h}
              min={0.1}
              disabled={!canWrite}
              onChange={(v) => onChange({ pts: box(x, y, w, v!) })}
            />
          </>
        )}
        <NumIn
          label={s("height")}
          value={room.height}
          min={0.1}
          optional
          disabled={!canWrite}
          onChange={(height) => onChange({ height })}
        />
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-xs">
        {(
          [
            ["floorArea", f.area, "m²"],
            ["planPerimeter", f.perimeter, "m"],
            ["openings", f.openingsArea, "m²"],
            ["wallArea", f.wall, "m²"],
          ] as [string, number | null, string][]
        ).map(([k, v, u]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{s(k)}</dt>
            <dd className="numeric font-semibold" dir="ltr">
              {v == null ? "—" : `${v} ${u}`}
            </dd>
          </div>
        ))}
      </dl>
      {canWrite && <RemoveButton onClick={onRemove} />}
    </section>
  );
}
