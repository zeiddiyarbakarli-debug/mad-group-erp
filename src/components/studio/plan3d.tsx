import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { useStudio } from "@/lib/studio";
import {
  bounds,
  edgeOf,
  labelPoint,
  openingsOn,
  POINT_KINDS,
  signedArea,
  type Plan,
} from "@/lib/engineer/plan";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty } from "./kit";

const LAYERS = ["floor", "walls", "ceiling", "openings", "points", "names"] as const;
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
      new THREE.MeshStandardMaterial({ color: "#A39B8F", side: THREE.DoubleSide }),
    );
    floor.name = r.name;
    floor.userData["room"] = r.id;
    layer.floor.add(floor);
    const name = tag(r.name || "?");
    const [lx, ly] = labelPoint(r.pts);
    name.position.set(lx, 0.3, ly);
    layer.names.add(name);
    if (!r.height) continue;
    const H = r.height;
    const ceiling = new THREE.Mesh(
      flat.clone().translate(0, H, 0),
      new THREE.MeshStandardMaterial({ color: "#FFFFFF", side: THREE.DoubleSide }),
    );
    layer.ceiling.add(ceiling);
    const on = openingsOn(plan, r);
    // Walls face the inside of the room, so from outside the near walls do not hide it.
    const forward = signedArea(r.pts) > 0;
    r.pts.forEach((_, i) => {
      const e = edgeOf(r.pts, i);
      if (!e.len) return;
      const start = forward ? e.a : e.b;
      const dx = forward ? e.dx : -e.dx;
      const dz = forward ? e.dy : -e.dy;
      const m = new THREE.Matrix4()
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
      for (const o of on.filter((x) => x.edge === i && x.opening.height)) {
        const w = o.opening.width;
        // A hole must stay a hair inside the wall to be cut correctly.
        const gap = 0.002;
        const x0 = Math.max(gap, forward ? o.at : e.len - o.at - w);
        const x1 = Math.min(e.len - gap, x0 + w);
        const y0 = Math.max(gap, o.opening.sill ?? 0);
        const y1 = Math.min(H - gap, (o.opening.sill ?? 0) + o.opening.height!);
        if (x1 <= x0 || y1 <= y0) continue;
        const pts = [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ].map(([x, y]) => new THREE.Vector2(x, y));
        shape.holes.push(new THREE.Path(pts));
        const outline = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(
            pts.map((p) => new THREE.Vector3(p.x, p.y, 0.005)),
          ),
          frame,
        );
        outline.applyMatrix4(m);
        layer.openings.add(outline);
      }
      const geo = new THREE.ShapeGeometry(shape).applyMatrix4(m);
      const wall = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: "#FFFFFF" }));
      wall.userData["room"] = r.id;
      layer.walls.add(wall, new THREE.LineSegments(new THREE.EdgesGeometry(geo), line));
    });
  }
  for (const p of plan.points) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 8),
      new THREE.MeshStandardMaterial({ color: SYSTEM_COLOR[POINT_KINDS[p.kind].system]! }),
    );
    dot.name = p.kind;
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
  onSelect?: (room: string) => void;
}) {
  const { s } = useStudio();
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    draw: () => void;
  } | null>(null);
  const model = useRef<ReturnType<typeof build> | null>(null);
  const pick = useRef(onSelect);
  pick.current = onSelect;
  const [on, setOn] = useState<Record<Layer, boolean>>({
    floor: true,
    walls: true,
    ceiling: false,
    openings: true,
    points: true,
    names: true,
  });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const empty = plan.rooms.length === 0;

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
    scene.add(new THREE.HemisphereLight(0xffffff, 0xdddddd, 2.4));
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
      const hit = ray.intersectObjects(
        [layer.floor, layer.walls].filter((g) => g.visible),
        true,
      )[0];
      const room = hit?.object.userData["room"] as string | undefined;
      if (room) pick.current?.(room);
    };
    renderer.domElement.addEventListener("pointerdown", press);
    renderer.domElement.addEventListener("pointerup", release);
    world.current = { scene, camera, renderer, controls, draw };
    setReady(true);
    return () => {
      size.disconnect();
      controls.dispose();
      if (model.current) free(model.current.root);
      model.current = null;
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
      const span = Math.max(b.w, b.h, 3);
      w.controls.target.set(b.x + b.w / 2, 0.5, b.y + b.h / 2);
      w.camera.position.set(b.x + b.w / 2 + span * 0.45, span * 1.15, b.y + b.h / 2 + span * 0.95);
      w.controls.update();
    }
  }, [plan, ready]);

  useEffect(() => {
    if (!ready || !model.current) return;
    for (const l of LAYERS) model.current.layer[l].visible = on[l];
    model.current.layer.floor.children.forEach((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
      m.color.set(c.userData["room"] === selected ? "#F2B48F" : "#A39B8F");
    });
    world.current?.draw();
  }, [on, selected, plan, ready]);

  if (empty) return <Empty text={s("planEmpty")} />;
  if (failed) return <Empty text={s("plan3dFail")} />;
  const flat = plan.rooms.filter((r) => !r.height).length;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {LAYERS.map((l) => (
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
        role="img"
        aria-label={s("tab3d")}
        className="card-surface h-[60vh] min-h-80 w-full overflow-hidden"
      />
      <p className="text-xs text-muted-foreground">
        {s("plan3dHint")}
        {flat > 0 && ` ${s("plan3dFlat")} ${flat}.`}
      </p>
    </div>
  );
}
