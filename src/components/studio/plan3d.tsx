import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { useStudio } from "@/lib/studio";
import {
  bounds,
  contains,
  edgeOf,
  labelPoint,
  openingsOn,
  POINT_KINDS,
  ROUTE_KINDS,
  signedArea,
  SURFACES,
  type Plan,
  type PlanRoom,
  type Surface,
} from "@/lib/engineer/plan";
import { visibleLayer } from "@/lib/engineer/fitout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, Pick } from "./kit";

const LAYERS = [
  "floor",
  "walls",
  "ceiling",
  "openings",
  "items",
  "routes",
  "points",
  "names",
] as const;
type Layer = (typeof LAYERS)[number];
const SYSTEM_COLOR: Record<string, string> = {
  electrical: "#C2410C",
  plumbing: "#1D4ED8",
  hvac: "#15803D",
  smart_home: "#7E22CE",
};

function tag(text: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(255,255,255,0.92)";
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#1F2428";
  g.font = "bold 44px Cairo, Inter, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 64, 490);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }),
  );
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

const NEUTRAL: Record<Surface, string> = { floor: "#A39B8F", wall: "#FFFFFF", ceiling: "#FFFFFF" };
const colorOf = (r: PlanRoom, s: Surface) => visibleLayer(r, s)?.color ?? NEUTRAL[s];
const EYE_M = 1.6;

/** One wall seen from inside: its outline with the openings cut out, and where it stands. */
function wallShape(plan: Plan, r: PlanRoom, i: number, H: number) {
  const e = edgeOf(r.pts, i);
  // Walls face the inside of the room, so from outside the near walls do not hide it.
  const forward = signedArea(r.pts) > 0;
  const start = forward ? e.a : e.b;
  const dx = forward ? e.dx : -e.dx;
  const dz = forward ? e.dy : -e.dy;
  const place = new THREE.Matrix4()
    .makeBasis(
      new THREE.Vector3(dx, 0, dz),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(-dz, 0, dx),
    )
    .setPosition(start[0], 0, start[1]);
  const shape = new THREE.Shape([
    new THREE.Vector2(0, 0),
    new THREE.Vector2(e.len, 0),
    new THREE.Vector2(e.len, H),
    new THREE.Vector2(0, H),
  ]);
  const holes: THREE.Vector2[][] = [];
  for (const { opening: o, at } of openingsOn(plan, r).filter(
    (x) => x.edge === i && x.opening.height,
  )) {
    // A hole must stay a hair inside the wall to be cut correctly.
    const gap = 0.002;
    const x0 = Math.max(gap, forward ? at : e.len - at - o.width);
    const x1 = Math.min(e.len - gap, x0 + o.width);
    const y0 = Math.max(gap, o.sill ?? 0);
    const y1 = Math.min(H - gap, (o.sill ?? 0) + o.height!);
    if (x1 <= x0 || y1 <= y0) continue;
    const pts = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    shape.holes.push(new THREE.Path(pts));
    holes.push(pts);
  }
  return { shape, place, holes, len: e.len };
}

/**
 * The build-up of one room pulled apart: floor layers downwards, ceiling layers upwards and the longest wall
 * outwards. Plates and gaps have one drawing size; the real thickness is on the label.
 */
function buildLayers(plan: Plan, r: PlanRoom, unknown: string) {
  const root = new THREE.Group();
  const edge = new THREE.LineBasicMaterial({ color: "#1F2428" });
  const PLATE = 0.04;
  const GAP = 0.4;
  const H = r.height;
  for (const s of SURFACES) {
    const list = [...(r.finish?.[s] ?? [])].reverse();
    if (s !== "floor" && !H) continue;
    const longest = r.pts
      .map((_, i) => ({ i, len: edgeOf(r.pts, i).len }))
      .sort((a, b) => b.len - a.len)[0]!.i;
    const wall = s === "wall" ? wallShape(plan, r, longest, H!) : null;
    list.forEach((l, k) => {
      const geo = new THREE.ExtrudeGeometry(
        wall?.shape ?? new THREE.Shape(r.pts.map(([x, y]) => new THREE.Vector2(x, y))),
        { depth: PLATE, bevelEnabled: false },
      );
      if (wall) geo.translate(0, 0, -PLATE - k * GAP).applyMatrix4(wall.place);
      else {
        geo.rotateX(Math.PI / 2);
        geo.translate(0, s === "floor" ? -k * GAP : H! + PLATE + k * GAP, 0);
      }
      const shade = new THREE.Color("#FFFFFF").lerp(new THREE.Color("#6B645B"), Math.min(1, k / 6));
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: l.color ?? shade, side: THREE.DoubleSide }),
      );
      root.add(mesh, new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge));
      const name = tag(
        // Isolated, so the number and its unit keep their order inside Arabic text.
        `${l.name} · ${l.mm === null ? unknown : `\u2066${l.mm} mm\u2069`}`,
      );
      geo.computeBoundingBox();
      const b = geo.boundingBox!;
      if (wall) {
        const c = b.getCenter(new THREE.Vector3());
        // Stepped, so the names of parallel plates do not cover each other.
        name.position.set(c.x, H! * (0.85 - 0.13 * (k % 6)), c.z);
      } else name.position.set(b.max.x + 0.9, (b.min.y + b.max.y) / 2, b.max.z - k * 0.8);
      root.add(name);
    });
  }
  return root;
}

/** Builds the model from the plan alone. A room without a height shows only its floor. */
function build(plan: Plan) {
  const root = new THREE.Group();
  const layer = Object.fromEntries(
    LAYERS.map((l) => {
      const g = new THREE.Group();
      g.name = l;
      root.add(g);
      return [l, g];
    }),
  ) as Record<Layer, THREE.Group>;
  const line = new THREE.LineBasicMaterial({ color: "#1F2428" });
  const frame = new THREE.LineBasicMaterial({ color: "#E86A28" });
  for (const r of plan.rooms) {
    const flat = new THREE.ShapeGeometry(
      new THREE.Shape(r.pts.map(([x, y]) => new THREE.Vector2(x, y))),
    );
    flat.rotateX(Math.PI / 2);
    const floor = new THREE.Mesh(
      flat,
      new THREE.MeshStandardMaterial({ color: colorOf(r, "floor"), side: THREE.DoubleSide }),
    );
    floor.name = r.name;
    floor.userData["id"] = r.id;
    floor.userData["color"] = colorOf(r, "floor");
    layer.floor.add(floor);
    const name = tag(r.name || "?");
    const [lx, ly] = labelPoint(r.pts);
    name.position.set(lx, 0.3, ly);
    layer.names.add(name);
    if (!r.height) continue;
    const H = r.height;
    const ceiling = new THREE.Mesh(
      flat.clone().translate(0, H, 0),
      new THREE.MeshStandardMaterial({ color: colorOf(r, "ceiling"), side: THREE.DoubleSide }),
    );
    layer.ceiling.add(ceiling);
    r.pts.forEach((_, i) => {
      if (!edgeOf(r.pts, i).len) return;
      const { shape, place, holes } = wallShape(plan, r, i, H);
      for (const pts of holes) {
        const outline = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(
            pts.map((p) => new THREE.Vector3(p.x, p.y, 0.005)),
          ),
          frame,
        );
        outline.applyMatrix4(place);
        layer.openings.add(outline);
      }
      const geo = new THREE.ShapeGeometry(shape).applyMatrix4(place);
      const wall = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: colorOf(r, "wall") }),
      );
      wall.userData["id"] = r.id;
      layer.walls.add(wall, new THREE.LineSegments(new THREE.EdgesGeometry(geo), line));
    });
  }
  for (const t of plan.items ?? []) {
    // Without a stated height only the footprint is shown.
    const h = t.h ?? 0.02;
    const geo = new THREE.BoxGeometry(t.w, h, t.d);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: t.color ?? "#D6CFC4" }));
    m.position.set(t.x, t.z + h / 2, t.y);
    m.rotation.y = (-t.rot * Math.PI) / 180;
    m.name = t.name;
    m.userData["id"] = t.id;
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), line));
    layer.items.add(m);
  }
  for (const t of plan.routes ?? []) {
    const pts = t.pts.map(([x, y]) => new THREE.Vector3(x, t.z ?? 0.02, y));
    const paint = new THREE.MeshStandardMaterial({ color: SYSTEM_COLOR[ROUTE_KINDS[t.kind]]! });
    // The tube has one drawing size: a diameter is never shown, because the plan holds none.
    pts.slice(1).forEach((q, i) => {
      const path = new THREE.LineCurve3(pts[i]!, q);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(path, 1, 0.025, 8), paint);
      tube.name = t.kind;
      tube.userData["id"] = t.id;
      layer.routes.add(tube);
    });
  }
  for (const p of plan.points) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 8),
      new THREE.MeshStandardMaterial({ color: SYSTEM_COLOR[POINT_KINDS[p.kind].system]! }),
    );
    dot.name = p.kind;
    dot.userData["id"] = p.id;
    dot.position.set(p.x, p.z ?? 0.02, p.y);
    layer.points.add(dot);
  }
  return { root, layer };
}

function free(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    const list = m.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(list) ? list : list ? [list] : []).forEach((x) => {
      (x as THREE.SpriteMaterial).map?.dispose();
      x.dispose();
    });
  });
}

function save(data: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Plan3D({
  plan,
  fileName,
  selected,
  onSelect,
}: {
  plan: Plan;
  fileName: string;
  selected?: string | null;
  /** Called with the id of the pressed room, item, route or point. */
  onSelect?: (id: string) => void;
}) {
  const { s } = useStudio();
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    draw: () => void;
    lights: { sky: THREE.HemisphereLight; sun: THREE.DirectionalLight; lamps: THREE.Group };
  } | null>(null);
  const model = useRef<ReturnType<typeof build> | null>(null);
  const apart = useRef<THREE.Group | null>(null);
  const home = useRef<{ from: THREE.Vector3; to: THREE.Vector3 } | null>(null);
  const pick = useRef(onSelect);
  pick.current = onSelect;
  const [on, setOn] = useState<Record<Layer, boolean>>({
    floor: true,
    walls: true,
    ceiling: false,
    openings: true,
    items: true,
    routes: true,
    points: true,
    names: true,
  });
  const [mode, setMode] = useState<"model" | "layers" | "walk">("model");
  const [night, setNight] = useState(false);
  const [cut, setCut] = useState({ axis: "none", at: 50 });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const empty = plan.rooms.length === 0;
  const picked = plan.rooms.find((r) => r.id === selected);
  // Layers and the walk need one room; without a selection the most useful one is taken.
  const focus =
    picked ??
    (mode === "layers"
      ? plan.rooms.find((r) => SURFACES.some((x) => r.finish?.[x]?.length))
      : null) ??
    plan.rooms[0];

  useEffect(() => {
    const el = host.current;
    if (!el || empty) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setFailed(true);
      return;
    }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#F3F4F6");
    const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1000);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const sky = new THREE.HemisphereLight(0xffffff, 0xdddddd, 2.4);
    const lamps = new THREE.Group();
    scene.add(sky, lamps);
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(6, 14, 9);
    scene.add(sun);
    const controls = new OrbitControls(camera, renderer.domElement);
    // Drawn on demand: nothing moves unless the user moves it.
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener("change", draw);
    const size = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      draw();
    });
    size.observe(el);
    let down: [number, number] = [0, 0];
    const press = (e: PointerEvent) => (down = [e.clientX, e.clientY]);
    const release = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !model.current) return;
      const b = renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - b.left) / b.width) * 2 - 1,
          1 - ((e.clientY - b.top) / b.height) * 2,
        ),
        camera,
      );
      const { layer } = model.current;
      const hit = ray
        .intersectObjects(
          [layer.floor, layer.walls, layer.items, layer.routes, layer.points].filter(
            (g) => g.visible && model.current?.root.visible,
          ),
          true,
        )
        .find((x) => x.object.userData["id"]);
      const id = hit?.object.userData["id"] as string | undefined;
      if (id) pick.current?.(id);
    };
    renderer.domElement.addEventListener("pointerdown", press);
    renderer.domElement.addEventListener("pointerup", release);
    world.current = { scene, camera, renderer, controls, draw, lights: { sky, sun, lamps } };
    setReady(true);
    return () => {
      size.disconnect();
      controls.dispose();
      if (model.current) free(model.current.root);
      if (apart.current) free(apart.current);
      model.current = null;
      apart.current = null;
      home.current = null;
      renderer.dispose();
      renderer.domElement.remove();
      world.current = null;
      setReady(false);
    };
  }, [empty]);

  useEffect(() => {
    const w = world.current;
    if (!ready || !w) return;
    const first = !model.current;
    if (model.current) {
      w.scene.remove(model.current.root);
      free(model.current.root);
    }
    model.current = build(plan);
    w.scene.add(model.current.root);
    if (first) {
      const b = bounds(plan);
      // A narrow view needs more distance to show the whole width.
      const span = Math.max(b.w, b.h, 3) * Math.max(1, 1.25 / w.camera.aspect);
      w.controls.target.set(b.x + b.w / 2, 0.5, b.y + b.h / 2);
      w.camera.position.set(b.x + b.w / 2 + span * 0.45, span * 1.15, b.y + b.h / 2 + span * 0.95);
      w.controls.update();
    }
  }, [plan, ready]);

  // The camera moves only when the way of looking changes, not when a value in the plan does.
  const focusId = mode === "model" ? "" : (focus?.id ?? "");
  useEffect(() => {
    const w = world.current;
    if (!ready || !w) return;
    const { camera, controls } = w;
    const r = plan.rooms.find((x) => x.id === focusId);
    if (mode === "model" || !r) {
      if (home.current) {
        camera.position.copy(home.current.from);
        controls.target.copy(home.current.to);
        home.current = null;
      }
    } else {
      home.current ??= { from: camera.position.clone(), to: controls.target.clone() };
      const [x, z] = labelPoint(r.pts);
      if (mode === "walk") {
        const far = r.pts.reduce((a, p) =>
          Math.hypot(p[0] - x, p[1] - z) > Math.hypot(a[0] - x, a[1] - z) ? p : a,
        );
        // Start near the farthest corner and look back across the room.
        const near: [number, number] = [x + (far[0] - x) * 0.75, z + (far[1] - z) * 0.75];
        const [cx, cz] = contains(r.pts, near) ? near : [x, z];
        const look = new THREE.Vector3(x - far[0], 0, z - far[1]).normalize().multiplyScalar(0.1);
        camera.position.set(cx, EYE_M, cz);
        controls.target.set(cx + look.x, EYE_M, cz + look.z);
      } else {
        const span =
          Math.max(3, ...r.pts.map((_, i) => edgeOf(r.pts, i).len)) *
          Math.max(1, 1.25 / camera.aspect);
        controls.target.set(x, (r.height ?? 0) / 2 - 0.4, z);
        camera.position.set(x + span * 0.9, (r.height ?? 2) + span * 0.75, z + span * 1.3);
      }
    }
    camera.fov = mode === "walk" ? 75 : 45;
    camera.updateProjectionMatrix();
    controls.enableZoom = controls.enablePan = mode !== "walk";
    controls.rotateSpeed = mode === "walk" ? -0.4 : 1;
    controls.update();
    w.draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, focusId, ready]);

  const step = (by: number) => {
    const w = world.current;
    if (!w) return;
    const go = w.controls.target.clone().sub(w.camera.position).setY(0).normalize();
    go.multiplyScalar(by);
    w.camera.position.add(go);
    w.controls.target.add(go);
    w.controls.update();
    w.draw();
  };

  useEffect(() => {
    if (!ready || !model.current) return;
    const w = world.current!;
    for (const l of LAYERS)
      model.current.layer[l].visible = on[l] || (mode === "walk" && l === "ceiling");
    model.current.root.visible = mode !== "layers";
    if (apart.current) {
      w.scene.remove(apart.current);
      free(apart.current);
      apart.current = null;
    }
    const shown = plan.rooms.find((r) => r.id === focusId);
    if (mode === "layers" && shown) {
      apart.current = buildLayers(plan, shown, s("fitNoMm"));
      w.scene.add(apart.current);
    }
    const dark = night && mode !== "layers";
    w.lights.sky.intensity = dark ? 0.25 : 2.4;
    w.lights.sun.intensity = dark ? 0 : 1.2;
    w.scene.background = new THREE.Color(dark ? "#1F2428" : "#F3F4F6");
    w.lights.lamps.clear();
    if (dark)
      // Many lamps would stop a weak phone, so only the first twelve shine.
      for (const p of plan.points.filter((x) => x.kind === "light").slice(0, 12)) {
        const room = plan.rooms.find((r) => contains(r.pts, [p.x, p.y]));
        const lamp = new THREE.PointLight("#FFE2B8", 14, 9, 2);
        lamp.position.set(p.x, p.z ?? (room?.height ? room.height - 0.2 : 2), p.y);
        w.lights.lamps.add(lamp);
      }
    const b = bounds(plan);
    const top = Math.max(1, ...plan.rooms.map((r) => r.height ?? 0));
    const t = cut.at / 100;
    const planes: Record<string, THREE.Plane> = {
      x: new THREE.Plane(new THREE.Vector3(-1, 0, 0), b.x + b.w * t),
      z: new THREE.Plane(new THREE.Vector3(0, 0, -1), b.y + b.h * t),
      y: new THREE.Plane(new THREE.Vector3(0, -1, 0), top * t + 0.01),
    };
    const plane = mode === "model" ? planes[cut.axis] : undefined;
    w.renderer.clippingPlanes = plane ? [plane] : [];
    model.current.layer.floor.children.forEach((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
      m.color.set(
        c.userData["id"] === selected && mode === "model"
          ? "#F2B48F"
          : (c.userData["color"] as string),
      );
    });
    for (const g of [model.current.layer.items, model.current.layer.routes])
      for (const c of g.children)
        ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.set(
          c.userData["id"] === selected ? "#7A3512" : "#000000",
        );
    w.draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, selected, plan, ready, mode, focusId, night, cut]);

  if (empty) return <Empty text={s("planEmpty")} />;
  if (failed) return <Empty text={s("plan3dFail")} />;
  const flat = plan.rooms.filter((r) => !r.height).length;
  return (
    <div className="grid min-w-0 content-start gap-3">
      <div className="flex flex-wrap items-end gap-2 text-sm">
        {(["model", "layers", "walk"] as const).map((v) => (
          <Button
            key={v}
            size="sm"
            variant={mode === v ? "secondary" : "ghost"}
            aria-pressed={mode === v}
            onClick={() => setMode(v)}
          >
            {s(`m3_${v}`)}
          </Button>
        ))}
        {mode !== "layers" && (
          <Button
            size="sm"
            variant={night ? "secondary" : "ghost"}
            aria-pressed={night}
            onClick={() => setNight((v) => !v)}
          >
            {s("m3_night")}
          </Button>
        )}
        {mode === "model" && (
          <Pick
            label={s("m3_cut")}
            value={cut.axis}
            onChange={(axis) => setCut({ ...cut, axis })}
            options={["none", "x", "z", "y"].map((v) => ({ value: v, label: s(`cut_${v}`) }))}
            className="w-36"
          />
        )}
        {mode === "model" && cut.axis !== "none" && (
          <input
            type="range"
            dir="ltr"
            min={0}
            max={100}
            value={cut.at}
            aria-label={s("m3_cut")}
            className="h-9 w-40 accent-primary"
            onChange={(e) => setCut({ ...cut, at: Number(e.target.value) })}
          />
        )}
        {mode === "walk" && (
          <>
            <Button size="sm" variant="outline" onClick={() => step(0.5)}>
              {s("m3_forward")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => step(-0.5)}>
              {s("m3_back")}
            </Button>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {(mode === "layers" ? [] : LAYERS).map((l) => (
          <label key={l} className="flex items-center gap-2">
            <Checkbox
              checked={on[l]}
              onCheckedChange={(v) => setOn((o) => ({ ...o, [l]: v === true }))}
            />
            {s(`pl3_${l}`)}
          </label>
        ))}
        <span className="ms-auto flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              world.current?.renderer.domElement.toBlob((b) => b && save(b, `${fileName}-3d.png`))
            }
          >
            PNG
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              // Name tags are sprites, which the format cannot hold.
              const solid = build(plan).root;
              solid.remove(solid.getObjectByName("names")!);
              void new GLTFExporter()
                .parseAsync(solid, { binary: true })
                .then((d) => save(new Blob([d as ArrayBuffer]), `${fileName}.glb`))
                .finally(() => free(solid));
            }}
          >
            GLB
          </Button>
        </span>
      </div>
      <div
        ref={host}
        role="application"
        tabIndex={0}
        aria-label={s("tab3d")}
        onKeyDown={(e) => {
          if (mode !== "walk" || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          step(e.key === "ArrowUp" ? 0.25 : -0.25);
        }}
        className="card-surface h-[60vh] min-h-80 w-full overflow-hidden"
      />
      <p className="text-xs text-muted-foreground">
        {mode === "layers" && focus
          ? `${focus.name}: ${s(SURFACES.some((x) => focus.finish?.[x]?.length) ? "m3_layersHint" : "m3_noLayers")}`
          : s(mode === "walk" ? "m3_walkHint" : "plan3dHint")}
        {flat > 0 && ` ${s("plan3dFlat")} ${flat}.`}
      </p>
    </div>
  );
}
