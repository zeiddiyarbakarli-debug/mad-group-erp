import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { useStudio, type FsRoom } from "@/lib/studio";
import { Empty } from "./kit";

function label(text: string) {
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
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}

/** Interactive volumes built only from stored room measurements; positions are a neutral grid, not a plan. */
export default function Model3D({ rooms }: { rooms: FsRoom[] }) {
  const { s, language } = useStudio();
  const host = useRef<HTMLDivElement>(null);
  const usable = rooms.filter((r) => r.length_m && r.width_m && r.height_m);

  useEffect(() => {
    const el = host.current;
    if (!el || usable.length === 0) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#F3F4F6");
    const camera = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 0.1, 500);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbbb, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(8, 14, 6);
    scene.add(sun);

    const perRow = Math.ceil(Math.sqrt(usable.length));
    let x = 0;
    let z = 0;
    let rowDepth = 0;
    let maxX = 0;
    usable.forEach((r, i) => {
      const L = Number(r.length_m);
      const W = Number(r.width_m);
      const H = Number(r.height_m);
      if (i > 0 && i % perRow === 0) {
        x = 0;
        z += rowDepth + 0.8;
        rowDepth = 0;
      }
      const geo = new THREE.BoxGeometry(L, H, W);
      const box = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.55 }),
      );
      box.position.set(x + L / 2, H / 2, z + W / 2);
      scene.add(box);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: "#1F2428" }),
      );
      edges.position.copy(box.position);
      scene.add(edges);
      const tag = label(language === "ar" ? r.name_ar : r.name_en || r.name_ar);
      tag.position.set(x + L / 2, H + 0.5, z + W / 2);
      scene.add(tag);
      x += L + 0.8;
      maxX = Math.max(maxX, x);
      rowDepth = Math.max(rowDepth, W);
    });
    const cx = maxX / 2;
    const cz = (z + rowDepth) / 2;
    const span = Math.max(maxX, z + rowDepth, 6);
    camera.position.set(cx + span * 0.7, span * 0.8, cz + span * 0.9);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(cx, 1, cz);
    controls.enableDamping = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.enableDamping = !reduce;

    let raf = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    const onResize = () => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [
    usable.map((r) => `${r.id}${r.length_m}${r.width_m}${r.height_m}${r.name_ar}`).join("|"),
    language,
  ]);

  if (usable.length === 0) return <Empty text={s("model3dEmpty")} />;
  return (
    <div className="grid gap-3">
      <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
        {s("model3dHint")}
      </p>
      <div ref={host} className="card-surface h-[60vh] min-h-80 w-full overflow-hidden" />
    </div>
  );
}
