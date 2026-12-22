import type { FsBoq, FsProduct } from "@/lib/studio";
import {
  figures,
  r2,
  ROUTE_KINDS,
  routeLength,
  SURFACES,
  type ItemKind,
  type Layer,
  type Plan,
  type PlanRoom,
  type RouteKind,
  type Surface,
} from "./plan";

/** Layer names only, from the structure to the visible face. Thickness and product are always entered. */
export const LAYER_NAMES: Record<Surface, [string, string, boolean?][]> = {
  floor: [
    ["بلاطة إنشائية", "Structural slab", true],
    ["طبقة ميول وتسوية", "Screed"],
    ["عزل", "Waterproofing"],
    ["لاصق", "Adhesive"],
    ["بلاط", "Tiles"],
    ["ترويبة", "Grout"],
    ["باركيه", "Wood flooring"],
  ],
  wall: [
    ["جدار قائم", "Existing wall", true],
    ["تجهيز السطح", "Preparation"],
    ["لياسة", "Plaster"],
    ["عزل", "Waterproofing"],
    ["لاصق", "Adhesive"],
    ["بلاط جدران", "Wall tiles"],
    ["معجون", "Putty"],
    ["أساس", "Primer"],
    ["دهان", "Paint"],
    ["تشطيب ديكوري", "Decorative finish"],
  ],
  ceiling: [
    ["بلاطة إنشائية", "Structural slab", true],
    ["هيكل معدني", "Metal framing"],
    ["ألواح جبس", "Gypsum boards"],
    ["معجون", "Putty"],
    ["أساس", "Primer"],
    ["دهان", "Paint"],
  ],
};
export const ITEM_NAMES: Record<ItemKind, [string, string]> = {
  sofa: ["كنبة", "Sofa"],
  bed: ["سرير", "Bed"],
  table: ["طاولة", "Table"],
  chair: ["كرسي", "Chair"],
  wardrobe: ["خزانة ملابس", "Wardrobe"],
  cabinet: ["خزانة", "Cabinet"],
  kitchen_unit: ["وحدة مطبخ", "Kitchen unit"],
  appliance: ["جهاز", "Appliance"],
  wc: ["كرسي حمام", "WC"],
  basin: ["مغسلة", "Basin"],
  shower: ["دوش", "Shower"],
  bathtub: ["بانيو", "Bathtub"],
  curtain: ["ستارة", "Curtain"],
  other: ["عنصر آخر", "Other"],
};
export const ROUTE_NAMES: Record<RouteKind, [string, string]> = {
  conduit: ["مسار كهرباء", "Electrical conduit"],
  data_cable: ["مسار شبكة", "Data cable"],
  water_cold: ["مسار مياه باردة", "Cold water pipe"],
  water_hot: ["مسار مياه ساخنة", "Hot water pipe"],
  drain: ["مسار صرف", "Drain pipe"],
  ac_pipe: ["مسار تكييف", "AC pipe"],
  duct: ["مجرى هواء", "Air duct"],
};

const FINISH: Record<Surface, { prefix: string; trade: string; label: string }> = {
  floor: { prefix: "FLR", trade: "floor_finish", label: "أرضية" },
  wall: { prefix: "WAL", trade: "wall_finish", label: "جدران" },
  ceiling: { prefix: "CEI", trade: "ceiling_finish", label: "سقف" },
};
/** The layer people see: its colour is the colour of the surface in 3D. */
export const visibleLayer = (room: PlanRoom, s: Surface): Layer | undefined =>
  room.finish?.[s]?.at(-1);
/** A counted layer is open until its thickness has a source and, for the visible one, a product is chosen. */
export const openLayers = (plan: Plan) =>
  plan.rooms.reduce(
    (sum, r) =>
      sum +
      SURFACES.reduce(
        (a, s) =>
          a +
          (r.finish?.[s] ?? []).filter((l) => !l.existing && (l.mm === null || !l.source.trim()))
            .length,
        0,
      ),
    0,
  );

export type FitLine = {
  code: string;
  room_id: string | null;
  trade: string;
  description: string;
  unit: "m2" | "m" | "pcs";
  quantity: number;
  formula: string;
  product_id: string | null;
};
/** Only these codes belong to the plan alone. The visible layer uses the room's own finish item instead. */
export const isPlanCode = (code: string) => /^ME-(LY|IT|RT)-/.test(code);

/** What the plan asks for. A wall without a height has no area, so it is reported and not guessed. */
export function fitoutLines(plan: Plan): { lines: FitLine[]; skipped: string[] } {
  const lines: FitLine[] = [];
  const skipped: string[] = [];
  for (const r of plan.rooms) {
    const f = figures(plan, r);
    for (const s of SURFACES) {
      const layers = r.finish?.[s] ?? [];
      const top = layers.at(-1);
      if (!layers.some((l) => !l.existing)) continue;
      // An opening without a height would make the wall area too large.
      const area = s === "wall" ? (f.openingsArea === null ? null : f.wall) : f.area;
      if (!area) {
        skipped.push(`${r.name}: ${FINISH[s].label}`);
        continue;
      }
      for (const l of layers) {
        if (l.existing) continue;
        lines.push({
          code:
            l === top ? `ME-${FINISH[s].prefix}-${r.id.slice(0, 8)}` : `ME-LY-${l.id.slice(0, 8)}`,
          room_id: r.id,
          trade: l === top ? FINISH[s].trade : `${s}_layer`,
          description: `${l.name} - ${FINISH[s].label} ${r.name}`,
          unit: "m2",
          quantity: area,
          formula:
            s === "wall" ? `${f.perimeter} × ${r.height} − ${f.openingsArea}` : `Plan area ${area}`,
          product_id: l.product,
        });
      }
    }
  }
  for (const t of plan.items ?? [])
    lines.push({
      code: `ME-IT-${t.id.slice(0, 8)}`,
      room_id: null,
      trade: "furniture",
      description: `${t.name || ITEM_NAMES[t.kind][0]} ${t.w} × ${t.d}${t.h ? ` × ${t.h}` : ""} m`,
      unit: "pcs",
      quantity: 1,
      formula: "1 in the plan",
      product_id: t.product,
    });
  for (const kind of Object.keys(ROUTE_KINDS) as RouteKind[]) {
    const all = (plan.routes ?? []).filter((x) => x.kind === kind);
    if (!all.length) continue;
    lines.push({
      code: `ME-RT-${kind.toUpperCase()}`,
      room_id: null,
      trade: ROUTE_KINDS[kind],
      description: ROUTE_NAMES[kind][0],
      unit: "m",
      quantity: r2(all.reduce((a, x) => a + routeLength(x.pts), 0)),
      formula: `Horizontal length of ${all.length} routes, no vertical runs`,
      product_id: null,
    });
  }
  return { lines, skipped };
}

export type FitChange = { line: FitLine; old: FsBoq | null; newProduct: boolean };
/** Compares the plan with the BOQ. Several items for one surface are a person's decision, so they stay. */
export function fitoutDiff(plan: Plan, boq: FsBoq[]) {
  const { lines, skipped } = fitoutLines(plan);
  const changes: FitChange[] = [];
  const unclear: string[] = [];
  for (const line of lines) {
    const same = boq.filter((b) => b.item_code === line.code);
    const hits =
      same.length || isPlanCode(line.code)
        ? same
        : boq.filter((b) => b.room_id === line.room_id && b.trade === line.trade);
    if (hits.length > 1) {
      unclear.push(line.description);
      continue;
    }
    const old = hits[0] ?? null;
    // A product somebody chose in the BOQ is not removed because the plan names none.
    const newProduct = Boolean(line.product_id) && line.product_id !== (old?.product_id ?? null);
    if (
      !old ||
      newProduct ||
      Number(old.quantity) !== line.quantity ||
      (isPlanCode(line.code) && old.description !== line.description)
    )
      changes.push({ line, old, newProduct });
  }
  const codes = new Set(lines.map((l) => l.code));
  const gone = boq.filter((b) => isPlanCode(b.item_code) && !codes.has(b.item_code));
  return { changes, gone, unclear, skipped };
}

/** A library price counts only with a source, a date, the same currency and no expiry in the past. */
export const usablePrice = (
  p: FsProduct | undefined,
  currency: string,
  today = new Date().toISOString().slice(0, 10),
): p is FsProduct =>
  Boolean(
    p &&
    p.currency === currency &&
    p.price_source &&
    p.price_date &&
    (p.selling_price != null || p.purchase_price != null) &&
    !(p.price_valid_until && p.price_valid_until < today),
  );

/** The values to store. A new product without a confirmed price clears the old product's price. */
export function fitoutRow(
  { line, old, newProduct }: FitChange,
  product: FsProduct | undefined,
  usePrice: boolean,
  version: number,
) {
  const source = `MAD ENGINEER plan v${version}`;
  return {
    quantity: line.quantity,
    quantity_formula: line.formula,
    quantity_source: source,
    ...(!old || newProduct || isPlanCode(line.code) ? { description: line.description } : {}),
    ...(old && Number(old.quantity) !== line.quantity
      ? { quantity_changed_reason: `${source}: ${old.quantity} → ${line.quantity}` }
      : {}),
    ...(newProduct
      ? {
          product_id: line.product_id,
          room_product_id: null,
          material_cost: usePrice && product ? Number(product.purchase_price ?? 0) : 0,
          selling_unit_price: usePrice && product ? Number(product.selling_price ?? 0) : 0,
          price_basis:
            usePrice && product ? `${product.price_source} · ${product.price_date}` : null,
          spec_status: "needs_confirmation",
        }
      : {}),
  };
}
