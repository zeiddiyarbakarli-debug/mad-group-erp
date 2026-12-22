import { priceExpired, roomMetrics } from "@/lib/studio";
import {
  checkPlan,
  countPoints,
  figures,
  POINT_KINDS,
  pointItemCode,
  type Plan,
  SURFACES,
} from "@/lib/engineer/plan";
import { fitoutLines, isPlanCode, openLayers, visibleLayer } from "@/lib/engineer/fitout";
import type {
  FsBoq,
  FsDrawing,
  FsProduct,
  FsProject,
  FsRoom,
  FsStep,
  FsVersion,
} from "@/lib/studio";

/**
 * The review engine of MAD ENGINEER. Pure and deterministic: it reads the project file and reports what is
 * known, what is missing and what conflicts. It never fills a gap with an assumed technical value.
 */
export const ENGINE_VERSION = "1.2.0";

export type Text = [ar: string, en: string];
export type AgentId =
  | "architect"
  | "civil"
  | "mep"
  | "interior"
  | "smart_home"
  | "products"
  | "quantities"
  | "bim"
  | "visualization"
  | "qa";
export type Severity = "blocker" | "warning" | "info";
/** Who can clear the point: the owner or client, an engineer, or someone approving. */
export type Needs = "data" | "engineer" | "approval";
export type Finding = {
  code: string;
  agent: AgentId;
  severity: Severity;
  needs: Needs;
  text: Text;
  tab: string;
};
export type StageStatus =
  | "completed"
  | "in_progress"
  | "waiting_data"
  | "waiting_engineer"
  | "waiting_approval"
  | "blocked"
  | "not_built";
export type StageResult = { id: string; status: StageStatus; reason: Text };
export type QuantityDraft = {
  code: string;
  room_id: string;
  trade: "floor_finish" | "wall_finish" | "ceiling_finish";
  description: Text;
  quantity: number;
  unit: "m2";
  formula: string;
  source: string;
  assumptions: Text | null;
  confidence: "low" | "medium" | "high";
};
export type Selection = {
  id: string;
  room_id: string;
  product_id: string;
  slot: string;
  role: string;
  tier: string | null;
};
export type Fact = {
  id: string;
  section: string;
  key: string;
  basis: "design" | "as_built";
  version: number;
  label: string;
  value: string;
  unit: string | null;
  source: string;
  source_date: string | null;
  calculation: string | null;
  assumptions: string | null;
  confidence: "low" | "medium" | "high";
  origin: "engine" | "person";
  state: "proposed" | "approved" | "rejected";
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
};
export type Check = {
  result: "open" | "pass" | "fail" | "withdrawn";
  criterion: string | null;
};
export type ProjectInput = {
  project: FsProject;
  rooms: FsRoom[];
  drawings: FsDrawing[];
  boq: FsBoq[];
  selections: Selection[];
  /** Products named by the selections or the BOQ. */
  products: FsProduct[];
  /** Steps of the assemblies used by the BOQ. */
  steps: FsStep[];
  schedule: { id: string; start_day: number; duration_days: number }[];
  visuals: { id: string; is_generated: boolean }[];
  versions: Pick<FsVersion, "status">[];
  facts: Pick<Fact, "state">[];
  /** The latest saved 2D plan, if the file has one. */
  plan?: { version: number; plan: Plan } | null;
  checks?: Check[];
};
export type Report = {
  engine: string;
  progress: { completed: number; total: number };
  stages: StageResult[];
  findings: Finding[];
  drafts: QuantityDraft[];
  questions: Text[];
};

const WET = new Set(["main_bathroom", "guest_bathroom", "laundry"]);
const APPROVED = new Set(["approved", "issued_for_construction", "as_built"]);
const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: number | null | undefined) => (v == null ? null : Number(v));
const roomName = (r: FsRoom): Text => [r.name_ar, r.name_en || r.name_ar];
const names = (rooms: FsRoom[]): Text => [
  rooms.map((r) => r.name_ar).join("، "),
  rooms.map((r) => r.name_en || r.name_ar).join(", "),
];

const SURFACE = {
  floor_finish: ["الأرضية", "floor"],
  wall_finish: ["الجدران", "wall"],
  ceiling_finish: ["السقف", "ceiling"],
} as const;

const SOURCE: Record<string, string> = {
  from_drawing: "Room schedule: from drawing",
  site_survey: "Room schedule: site survey",
  computed: "Room schedule: computed from entered dimensions",
  unverified: "Room schedule: unverified entry",
};

/** Quantity surveyor: net finish areas from the room schedule. No product, price, waste or thickness is assumed. */
export function draftQuantities(rooms: FsRoom[], boq: FsBoq[]): QuantityDraft[] {
  const out: QuantityDraft[] = [];
  for (const r of rooms) {
    const m = roomMetrics(r);
    const measured = r.measure_source === "from_drawing" || r.measure_source === "site_survey";
    const dims = `${r.length_m} × ${r.width_m}`;
    const add = (
      trade: QuantityDraft["trade"],
      prefix: string,
      label: Text,
      stored: number | null,
      computed: number | null,
      formula: string,
      assumptions: Text | null = null,
    ) => {
      const quantity = n(stored) ?? computed;
      if (!quantity || boq.some((b) => b.room_id === r.id && b.trade === trade)) return;
      const [ar, en] = roomName(r);
      out.push({
        code: `ME-${prefix}-${r.id.slice(0, 8)}`,
        room_id: r.id,
        trade,
        description: [`${label[0]} - ${ar}`, `${label[1]} - ${en}`],
        quantity: r2(quantity),
        unit: "m2",
        // The dimensions explain the area only when they give the same result.
        formula:
          computed != null && Math.abs(quantity - computed) <= 0.02
            ? formula
            : `Stored area ${r2(quantity)} m2`,
        source: SOURCE[r.measure_source] ?? SOURCE["unverified"]!,
        assumptions,
        // A stored area that contradicts the dimensions cannot be trusted, whatever its source.
        confidence:
          !measured || (computed != null && Math.abs(quantity - computed) > 0.02)
            ? "low"
            : assumptions
              ? "medium"
              : "high",
      });
    };
    add("floor_finish", "FLR", ["تشطيب أرضية", "Floor finish"], r.floor_area_m2, m.floor, dims);
    add(
      "wall_finish",
      "WAL",
      ["تشطيب جدران", "Wall finish"],
      r.wall_area_m2,
      m.wall,
      `2 × (${r.length_m} + ${r.width_m}) × ${r.height_m} − ${r.openings_area_m2 ?? 0}`,
      r.openings_area_m2 == null
        ? [
            "لم تُخصم الفتحات لأن مساحتها غير مدخلة",
            "Openings not deducted: their area is not entered",
          ]
        : null,
    );
    add(
      "ceiling_finish",
      "CEI",
      ["تشطيب سقف", "Ceiling finish"],
      r.ceiling_area_m2,
      m.ceiling,
      dims,
    );
  }
  return out;
}

/**
 * Independent check. It does not reuse the other reviewers' results: areas are recomputed here from raw
 * dimensions, so an error in roomMetrics() or a stale BOQ line shows up as a conflict.
 */
export function qaAudit(input: ProjectInput, drafts: QuantityDraft[]): Finding[] {
  const out: Finding[] = [];
  const add = (code: string, severity: Severity, needs: Needs, text: Text, tab: string) =>
    out.push({ code, agent: "qa", severity, needs, text, tab });
  const { project: p, rooms, boq, drawings } = input;
  const expected = (r: FsRoom, trade: string | null) => {
    const l = n(r.length_m);
    const w = n(r.width_m);
    const h = n(r.height_m);
    if (!l || !w) return null;
    if (trade === "floor_finish" || trade === "ceiling_finish") return l * w;
    if (trade === "wall_finish" && h) return (l + l + w + w) * h - (n(r.openings_area_m2) ?? 0);
    return null;
  };
  const differs = (a: number, b: number) => Math.abs(a - b) > Math.max(0.02, b * 0.01);

  for (const r of rooms)
    for (const [trade, stored] of [
      ["floor_finish", r.floor_area_m2],
      ["wall_finish", r.wall_area_m2],
      ["ceiling_finish", r.ceiling_area_m2],
    ] as const) {
      const e = expected(r, trade);
      if (stored != null && e != null && differs(Number(stored), e)) {
        const [ar, en] = roomName(r);
        add(
          `qa.area.${trade}.${r.id}`,
          "warning",
          "engineer",
          [
            `${ar}: مساحة ${SURFACE[trade][0]} المخزنة ${stored} م² لا تطابق الأبعاد (${r2(e)} م²)`,
            `${en}: stored ${SURFACE[trade][1]} area ${stored} m2 does not match the dimensions (${r2(e)} m2)`,
          ],
          "rooms",
        );
      }
    }
  for (const d of drafts) {
    const room = rooms.find((r) => r.id === d.room_id);
    const e = room ? expected(room, d.trade) : null;
    if (!room || (e != null && differs(d.quantity, e)))
      add(
        `qa.draft.${d.code}`,
        "warning",
        "engineer",
        [
          `مسودة ${d.code} لا تطابق إعادة الحساب المستقلة`,
          `Draft ${d.code} does not match the independent recalculation`,
        ],
        "rooms",
      );
  }
  const seen = new Map<string, string>();
  for (const b of boq) {
    const room = rooms.find((r) => r.id === b.room_id);
    const e = room ? expected(room, b.trade) : null;
    if (b.quantity_formula && e != null && differs(Number(b.quantity), e))
      add(
        `qa.stale.${b.item_code}`,
        "blocker",
        "engineer",
        [
          `البند ${b.item_code}: الكمية ${b.quantity} لا تطابق أبعاد الغرفة الحالية (${r2(e)})`,
          `Item ${b.item_code}: quantity ${b.quantity} does not match the current room (${r2(e)})`,
        ],
        "boq",
      );
    const key = [b.room_id, b.trade, b.tier, b.product_id, b.description.trim()].join("|");
    if (seen.has(key))
      add(
        `qa.duplicate.${b.item_code}`,
        "blocker",
        "engineer",
        [
          `البند ${b.item_code} مكرر مع ${seen.get(key)}`,
          `Item ${b.item_code} repeats ${seen.get(key)}`,
        ],
        "boq",
      );
    else seen.set(key, b.item_code);
    if (b.currency !== p.currency)
      add(
        `qa.currency.${b.item_code}`,
        "blocker",
        "engineer",
        [
          `البند ${b.item_code} بعملة تختلف عن عملة الملف`,
          `Item ${b.item_code} uses a different currency from the file`,
        ],
        "boq",
      );
  }
  const total = rooms.reduce(
    (a, r) => a + (n(r.floor_area_m2) ?? expected(r, "floor_finish") ?? 0),
    0,
  );
  const limit = n(p.net_area_m2) ?? n(p.gross_area_m2);
  if (limit && total > limit * 1.01)
    add(
      "qa.total_area",
      "blocker",
      "engineer",
      [
        `مجموع مساحات الغرف ${r2(total)} م² أكبر من مساحة الوحدة ${limit} م²`,
        `Rooms add up to ${r2(total)} m2, more than the unit's ${limit} m2`,
      ],
      "rooms",
    );
  const superseded = new Set(drawings.map((d) => d.supersedes_id).filter(Boolean));
  const old = boq.filter((b) => b.drawing_id && superseded.has(b.drawing_id));
  if (old.length)
    add(
      "qa.superseded",
      "blocker",
      "engineer",
      [
        `بنود تعتمد على مخطط مستبدل: ${old.map((b) => b.item_code).join("، ")}`,
        `Items based on a superseded drawing: ${old.map((b) => b.item_code).join(", ")}`,
      ],
      "boq",
    );
  // The saved plan, the room schedule and the BOQ must tell the same story.
  if (input.plan) {
    const { plan, version } = input.plan;
    for (const pr of plan.rooms) {
      const r = rooms.find((x) => x.id === pr.id);
      if (!r) {
        add(
          `qa.plan_room.${pr.id}`,
          "warning",
          "engineer",
          [
            `${pr.name}: مرسومة في المخطط وغير موجودة في جدول الغرف`,
            `${pr.name}: drawn in the plan but not in the room schedule`,
          ],
          "plan",
        );
        continue;
      }
      const drawn = figures(plan, pr).area;
      const listed = n(r.floor_area_m2);
      if (listed !== null && Math.abs(drawn - listed) > 0.05)
        add(
          `qa.plan_area.${pr.id}`,
          "blocker",
          "engineer",
          [
            `${pr.name}: المخطط (إصدار ${version}) ${drawn} م²، وجدول الغرف ${listed} م²`,
            `${pr.name}: plan (version ${version}) ${drawn} m2, room schedule ${listed} m2`,
          ],
          "plan",
        );
    }
    for (const kind of Object.keys(POINT_KINDS) as (keyof typeof POINT_KINDS)[]) {
      const code = pointItemCode(kind);
      const item = boq.find((b) => b.item_code === code);
      const count = plan.points.filter((x) => x.kind === kind).length;
      if (item && Number(item.quantity) !== count)
        add(
          `qa.points.${kind}`,
          "blocker",
          "engineer",
          [
            `البند ${code}: الكمية ${Number(item.quantity)} والمخطط (إصدار ${version}) فيه ${count}`,
            `Item ${code}: quantity ${Number(item.quantity)}, but the plan (version ${version}) has ${count}`,
          ],
          "boq",
        );
    }
    for (const line of fitoutLines(plan).lines) {
      const item = boq.find((b) => b.item_code === line.code);
      if (item && isPlanCode(line.code) && Math.abs(Number(item.quantity) - line.quantity) > 0.02)
        add(
          `qa.fitout.${line.code}`,
          "blocker",
          "engineer",
          [
            `البند ${line.code}: الكمية ${Number(item.quantity)} والمخطط (إصدار ${version}) فيه ${line.quantity}`,
            `Item ${line.code}: quantity ${Number(item.quantity)}, but the plan (version ${version}) has ${line.quantity}`,
          ],
          "boq",
        );
    }
  }
  return out;
}

export function review(input: ProjectInput): Report {
  const {
    project: p,
    rooms,
    drawings,
    boq,
    selections,
    products,
    steps,
    schedule,
    visuals,
  } = input;
  const findings: Finding[] = [];
  const questions: Text[] = [];
  const add = (
    agent: AgentId,
    code: string,
    severity: Severity,
    needs: Needs,
    text: Text,
    tab: string,
  ) => findings.push({ code, agent, severity, needs, text, tab });
  const drafts = draftQuantities(rooms, boq);

  // ---------- architect ----------
  const brief: [boolean, Text][] = [
    [!!(p.gross_area_m2 || p.net_area_m2), ["مساحة الوحدة", "unit area"]],
    [!!(p.unit_id || p.address), ["الوحدة أو العنوان", "unit or address"]],
    [!!p.client_name, ["اسم العميل", "client name"]],
    [!!p.style_notes, ["الطراز المطلوب", "preferred style"]],
    [p.client_budget != null, ["ميزانية العميل", "client budget"]],
  ];
  const briefGaps = brief.filter(([ok]) => !ok).map(([, t]) => t);
  if (briefGaps.length) {
    const list: Text = [
      briefGaps.map((t) => t[0]).join("، "),
      briefGaps.map((t) => t[1]).join(", "),
    ];
    add(
      "architect",
      "brief.missing",
      "warning",
      "data",
      [`بيانات ناقصة في ملف العقار: ${list[0]}`, `Missing in the property file: ${list[1]}`],
      "property",
    );
    questions.push([`ما ${list[0]}؟`, `What is the ${list[1]}?`]);
  }
  const current = drawings.filter((d) => !drawings.some((o) => o.supersedes_id === d.id));
  const byDiscipline = (d: string) => current.filter((x) => x.discipline === d);
  const arch = byDiscipline("architectural");
  if (!arch.length) {
    add(
      "architect",
      "drawing.architectural",
      "blocker",
      "data",
      ["لا يوجد مخطط معماري", "There is no architectural drawing"],
      "drawings",
    );
    questions.push([
      "هل يمكن رفع المخطط المعماري؟ ملف DXF يسمح بقراءة الغرف ومساحاتها مباشرة.",
      "Can you upload the architectural plan? A DXF file lets the rooms and areas be read directly.",
    ]);
  }
  if (!rooms.length)
    add(
      "architect",
      "rooms.none",
      "blocker",
      "data",
      [
        "لا توجد غرف في الملف، فلا يمكن حساب أي كمية",
        "No rooms in the file, so no quantity can be calculated",
      ],
      "rooms",
    );
  const noSize = rooms.filter((r) => !r.floor_area_m2 && !(r.length_m && r.width_m));
  if (noSize.length) {
    const t = names(noSize);
    add(
      "architect",
      "rooms.no_size",
      "blocker",
      "data",
      [`غرف بلا أبعاد: ${t[0]}`, `Rooms without dimensions: ${t[1]}`],
      "rooms",
    );
    questions.push([`ما أبعاد: ${t[0]}؟`, `What are the dimensions of: ${t[1]}?`]);
  }
  const noWalls = rooms.filter((r) => !noSize.includes(r) && !r.height_m && !r.wall_area_m2);
  if (noWalls.length) {
    const t = names(noWalls);
    add(
      "architect",
      "rooms.no_height",
      "warning",
      "data",
      [`ارتفاع السقف غير مدخل: ${t[0]}`, `Ceiling height not entered: ${t[1]}`],
      "rooms",
    );
    questions.push([
      `ما ارتفاع السقف الصافي في: ${t[0]}؟`,
      `What is the clear ceiling height in: ${t[1]}?`,
    ]);
  }
  const unmeasured = rooms.filter(
    (r) => !["from_drawing", "site_survey"].includes(r.measure_source),
  );
  if (unmeasured.length) {
    const t = names(unmeasured);
    add(
      "architect",
      "rooms.unverified",
      "warning",
      "engineer",
      [
        `أبعاد لم تؤخذ من مخطط أو رفع موقعي: ${t[0]}`,
        `Dimensions not taken from a drawing or site survey: ${t[1]}`,
      ],
      "rooms",
    );
  }

  // ---------- MEP and smart home ----------
  const fullScope = p.scope !== "design_only" && p.scope !== "specific_works";
  for (const [d, ar, en] of [
    ["electrical", "كهرباء", "electrical"],
    ["plumbing", "صحية", "plumbing"],
    ["hvac", "تكييف وتهوية", "HVAC"],
  ] as const) {
    const have = byDiscipline(d);
    if (!have.length && fullScope)
      add(
        "mep",
        `drawing.${d}`,
        d === "hvac" ? "warning" : "blocker",
        "data",
        [
          `لا يوجد مخطط ${ar}: الأحمال والمقاطع والأقطار تبقى دون قيمة`,
          `No ${en} drawing: loads, cable and pipe sizes stay without a value`,
        ],
        "drawings",
      );
    else if (have.length && !have.some((x) => APPROVED.has(x.status)))
      add(
        "mep",
        `drawing.${d}.unapproved`,
        "warning",
        "approval",
        [`مخطط ${ar} غير معتمد`, `The ${en} drawing is not approved`],
        "drawings",
      );
  }
  if (p.scope === "finishing_and_smart" && !byDiscipline("smart_home").length)
    add(
      "smart_home",
      "drawing.smart_home",
      "blocker",
      "data",
      [
        "النطاق يشمل المنزل الذكي ولا يوجد مخطط أو قائمة أجهزة",
        "The scope includes smart home but there is no plan or device list",
      ],
      "drawings",
    );

  // ---------- civil and finishing ----------
  const wet = rooms.filter((r) => WET.has(r.kind));
  const proofed = boq.some((b) => /waterproof|عزل/i.test(`${b.trade ?? ""} ${b.description}`));
  if (wet.length && !proofed) {
    const t = names(wet);
    add(
      "civil",
      "wet.waterproofing",
      "warning",
      "engineer",
      [
        `لا يوجد بند عزل مائي للغرف الرطبة: ${t[0]}`,
        `No waterproofing item for wet rooms: ${t[1]}`,
      ],
      "boq",
    );
  }
  const open = steps.filter((x) => x.needs_confirmation || !x.specification || !x.spec_source);
  if (open.length)
    add(
      "civil",
      "assemblies.unconfirmed",
      "blocker",
      "engineer",
      [
        `${open.length} من ${steps.length} خطوات تنفيذ بلا مواصفة مؤكدة ومصدر`,
        `${open.length} of ${steps.length} work steps lack a confirmed specification and source`,
      ],
      "assemblies",
    );

  // ---------- interior and products ----------
  const chosen = selections.filter((x) => x.role === "selected");
  const bare = rooms.filter((r) => !chosen.some((x) => x.room_id === r.id));
  if (bare.length) {
    const t = names(bare);
    add(
      "interior",
      "rooms.no_selection",
      "warning",
      "engineer",
      [`غرف بلا منتجات مختارة: ${t[0]}`, `Rooms without selected products: ${t[1]}`],
      "selections",
    );
  }
  for (const x of products) {
    const label = x.name_en || x.name_ar || x.sku || x.id;
    const say = (code: string, severity: Severity, needs: Needs, ar: string, en: string) =>
      add(
        "products",
        `${code}.${x.id}`,
        severity,
        needs,
        [`${label}: ${ar}`, `${label}: ${en}`],
        "library",
      );
    if (!x.active || x.availability === "discontinued")
      say(
        "product.stopped",
        "blocker",
        "engineer",
        "منتج متوقف، يلزم بديل",
        "discontinued, needs a replacement",
      );
    if (x.purchase_price == null && x.selling_price == null)
      say("product.no_price", "warning", "data", "بلا سعر موثق", "no documented price");
    else if (priceExpired(x))
      say("product.expired", "warning", "data", "انتهت صلاحية السعر", "price expired");
    if (["unknown", "global_reference"].includes(x.availability))
      say(
        "product.availability",
        "warning",
        "data",
        "التوفر المحلي غير مؤكد",
        "local availability not confirmed",
      );
    if (!x.datasheet_url && !x.manufacturer_url && !x.source_url)
      say("product.no_source", "warning", "data", "بلا مصدر فني", "no technical source");
  }

  // ---------- quantities and cost ----------
  if (drafts.length)
    add(
      "quantities",
      "boq.drafts",
      "info",
      "engineer",
      [
        `${drafts.length} كميات محسوبة من جدول الغرف جاهزة للمراجعة`,
        `${drafts.length} quantities calculated from the room schedule are ready for review`,
      ],
      "engineer",
    );
  const list = (items: FsBoq[]) => items.map((b) => b.item_code).join(", ");
  const noPrice = boq.filter((b) => Number(b.selling_unit_price) <= 0);
  if (noPrice.length)
    add(
      "quantities",
      "boq.no_price",
      "blocker",
      "data",
      [`بنود بلا سعر: ${list(noPrice)}`, `Items without a price: ${list(noPrice)}`],
      "boq",
    );
  const noBasis = boq.filter((b) => Number(b.selling_unit_price) > 0 && !b.price_basis);
  if (noBasis.length)
    add(
      "quantities",
      "boq.no_basis",
      "warning",
      "data",
      [`أسعار بلا مصدر: ${list(noBasis)}`, `Prices without a source: ${list(noBasis)}`],
      "boq",
    );
  const noSource = boq.filter((b) => !b.quantity_source);
  if (noSource.length)
    add(
      "quantities",
      "boq.no_source",
      "warning",
      "engineer",
      [`كميات بلا مصدر قياس: ${list(noSource)}`, `Quantities without a source: ${list(noSource)}`],
      "boq",
    );

  // ---------- CAD/BIM and 3D ----------
  const cad = current.filter((d) => /\.(dxf|dwg|ifc)$/i.test(d.file_name ?? ""));
  if (current.length && !cad.length)
    add(
      "bim",
      "drawing.no_cad",
      "info",
      "data",
      [
        "المخططات صور أو PDF فقط: القياس الآلي يحتاج ملف DXF",
        "Drawings are images or PDF only: automatic measuring needs a DXF file",
      ],
      "drawings",
    );
  const solid = rooms.filter((r) => r.length_m && r.width_m && r.height_m);
  if (!input.plan && rooms.length && solid.length < rooms.length)
    add(
      "visualization",
      "model.partial",
      "info",
      "data",
      [
        `يظهر في النموذج ${solid.length} من ${rooms.length} غرف`,
        `The model shows ${solid.length} of ${rooms.length} rooms`,
      ],
      "model3d",
    );

  const plan = input.plan?.plan;
  const checks = (input.checks ?? []).filter((c) => c.result !== "withdrawn");
  const failed = checks.filter((c) => c.result === "fail").length;
  const finished = plan?.rooms.some((r) => SURFACES.some((x) => visibleLayer(r, x)));
  if (plan) {
    const open = openLayers(plan);
    if (open)
      add(
        "civil",
        "plan.layers",
        "warning",
        "engineer",
        [
          `طبقات بلا سماكة أو مصدر: ${open}`,
          `Construction layers without a thickness or a source: ${open}`,
        ],
        "plan",
      );
    const issues = checkPlan(plan);
    const bad = issues.filter((i) => i.blocking).length;
    if (bad)
      add(
        "bim",
        "plan.errors",
        "blocker",
        "engineer",
        [`أخطاء في المخطط: ${bad}`, `Errors in the plan: ${bad}`],
        "plan",
      );
    if (issues.length > bad)
      add(
        "bim",
        "plan.gaps",
        "warning",
        "data",
        [
          `معلومات ناقصة في المخطط: ${issues.length - bad}`,
          `Information missing in the plan: ${issues.length - bad}`,
        ],
        "plan",
      );
  }
  if (failed)
    add(
      "civil",
      "quality.failed",
      "blocker",
      "engineer",
      [`فحوص غير ناجحة: ${failed}`, `Failed inspections: ${failed}`],
      "quality",
    );

  findings.push(...qaAudit(input, drafts));

  // ---------- stages ----------
  const has = (code: string) => findings.some((f) => f.code === code);
  const qaBlock = findings.some((f) => f.agent === "qa" && f.severity === "blocker");
  const issued = input.versions.some((v) => v.status === "issued");
  const approved = input.versions.some((v) => v.status === "approved");
  const pending = input.facts.filter((f) => f.state === "proposed").length;
  const factsOk = input.facts.length > 0 && !pending;
  const st = (id: string, status: StageStatus, ar: string, en: string): StageResult => ({
    id,
    status,
    reason: [ar, en],
  });
  const needRooms = (id: string) =>
    st(id, "blocked", "بانتظار جدول الغرف", "Needs the room schedule");
  const needBoq = (id: string) =>
    st(id, "blocked", "بانتظار جدول الكميات", "Needs the bill of quantities");
  const mepOpen = findings.filter((f) => f.agent === "mep");
  const share = `${rooms.length - bare.length}/${rooms.length}`;
  const stages: StageResult[] = [
    briefGaps.length
      ? st(
          "brief",
          "waiting_data",
          `${briefGaps.length} بيانات ناقصة`,
          `${briefGaps.length} items missing`,
        )
      : st("brief", "completed", "البيانات الأساسية مكتملة", "The basic information is complete"),
    !rooms.length || noSize.length || !arch.length
      ? st(
          "architecture",
          "waiting_data",
          "ينقص مخطط أو أبعاد غرف",
          "A drawing or room dimensions are missing",
        )
      : unmeasured.length || !arch.some((d) => APPROVED.has(d.status))
        ? st(
            "architecture",
            "waiting_engineer",
            "الأبعاد أو المخطط بانتظار التحقق",
            "Dimensions or drawing await checking",
          )
        : st(
            "architecture",
            "completed",
            "غرف مقاسة ومخطط معتمد",
            "Measured rooms and an approved drawing",
          ),
    mepOpen.some((f) => f.needs === "data")
      ? st("engineering", "waiting_data", "تنقص مخططات الأنظمة", "System drawings are missing")
      : mepOpen.length
        ? st(
            "engineering",
            "waiting_approval",
            "مخططات بانتظار الاعتماد",
            "Drawings await approval",
          )
        : fullScope
          ? st("engineering", "completed", "مخططات الأنظمة معتمدة", "System drawings are approved")
          : st(
              "engineering",
              "waiting_engineer",
              "يحدد المهندس الأنظمة المطلوبة",
              "An engineer decides which systems apply",
            ),
    !p.style_notes
      ? st("concept", "waiting_data", "الطراز غير محدد", "The style is not stated")
      : visuals.length
        ? st("concept", "waiting_approval", "تصورات بانتظار الاعتماد", "Concepts await approval")
        : st(
            "concept",
            "in_progress",
            "الطراز محدد ولا توجد تصورات",
            "Style stated, no concept images yet",
          ),
    !rooms.length
      ? needRooms("rooms")
      : bare.length
        ? st(
            "rooms",
            "in_progress",
            `غرف لها اختيارات: ${share}`,
            `Rooms with selections: ${share}`,
          )
        : st("rooms", "waiting_engineer", "كل الغرف لها اختيارات", "Every room has selections"),
    !products.length
      ? st(
          "materials",
          rooms.length ? "in_progress" : "blocked",
          "لم تُربط منتجات بالمشروع",
          "No products linked to the project",
        )
      : findings.some((f) => f.agent === "products")
        ? st(
            "materials",
            "waiting_data",
            "منتجات تنقصها بيانات",
            "Products with missing information",
          )
        : st("materials", "completed", "المنتجات موثقة", "Products are documented"),
    !boq.length
      ? needBoq("specs")
      : has("assemblies.unconfirmed") || boq.some((b) => b.spec_status !== "approved")
        ? st(
            "specs",
            "waiting_engineer",
            "مواصفات بانتظار التأكيد",
            "Specifications await confirmation",
          )
        : st("specs", "completed", "المواصفات معتمدة", "Specifications are approved"),
    plan?.rooms.length
      ? st(
          "model",
          "in_progress",
          `نموذج من المخطط (إصدار ${input.plan!.version})${finished ? "" : "، دون خامات أو طبقات"}`,
          `Model from the plan (version ${input.plan!.version})${finished ? "" : ", no materials or layers"}`,
        )
      : solid.length
        ? st(
            "model",
            "in_progress",
            "أحجام غرف فقط، دون عناصر أو خامات",
            "Room volumes only, no elements or materials",
          )
        : needRooms("model"),
    !rooms.length
      ? needRooms("quantities")
      : drafts.length || !boq.length
        ? st(
            "quantities",
            "in_progress",
            `${drafts.length} مسودات غير مضافة`,
            `${drafts.length} drafts not added`,
          )
        : qaBlock || noSource.length
          ? st("quantities", "waiting_engineer", "كميات تحتاج مراجعة", "Quantities need review")
          : st("quantities", "completed", "كل الكميات لها مصدر", "Every quantity has a source"),
    !boq.length
      ? needBoq("cost")
      : noPrice.length || noBasis.length
        ? st(
            "cost",
            "waiting_data",
            "أسعار ناقصة أو بلا مصدر",
            "Prices missing or without a source",
          )
        : st("cost", "completed", "كل البنود مسعرة بمصدر", "Every item has a sourced price"),
    selections.some((x) => x.role === "alternative") || boq.some((b) => b.tier)
      ? st(
          "alternatives",
          "waiting_approval",
          "بدائل بانتظار القرار",
          "Alternatives await a decision",
        )
      : st(
          "alternatives",
          rooms.length ? "in_progress" : "blocked",
          "لا توجد بدائل بعد",
          "No alternatives yet",
        ),
    schedule.length
      ? st("schedule", "waiting_engineer", "الجدول بانتظار المراجعة", "The schedule awaits review")
      : boq.length
        ? st("schedule", "waiting_data", "لا توجد مدد مدخلة", "No durations entered")
        : needBoq("schedule"),
    !checks.length
      ? boq.length
        ? st("quality", "in_progress", "لا توجد فحوص بعد", "No checks yet")
        : needBoq("quality")
      : failed
        ? st("quality", "blocked", `فحوص غير ناجحة: ${failed}`, `Failed inspections: ${failed}`)
        : checks.some((c) => !c.criterion)
          ? st(
              "quality",
              "waiting_engineer",
              "فحوص بلا معيار قبول",
              "Checks without an acceptance criterion",
            )
          : checks.some((c) => c.result === "open")
            ? st("quality", "in_progress", "فحوص لم تُنفذ بعد", "Checks not carried out yet")
            : st("quality", "completed", "كل الفحوص ناجحة", "Every check passed"),
    approved || issued
      ? st("presentation", "completed", "صدر عرض للعميل", "A proposal was issued")
      : boq.length
        ? st("presentation", "in_progress", "لم يصدر عرض بعد", "No proposal issued yet")
        : needBoq("presentation"),
    qaBlock
      ? st("review", "blocked", "تعارضات من مدقق الجودة", "Conflicts found by the QA audit")
      : !input.facts.length
        ? st("review", "in_progress", "لم تُحفظ مراجعة بعد", "No review saved yet")
        : factsOk
          ? st("review", "completed", "الملف المرجعي معتمد", "The master file is approved")
          : st(
              "review",
              "waiting_approval",
              `معلومات بانتظار القرار: ${pending}`,
              `Facts awaiting a decision: ${pending}`,
            ),
    approved
      ? st("proposal", "completed", "العرض معتمد", "The proposal is approved")
      : issued
        ? st(
            "proposal",
            "waiting_approval",
            "بانتظار موافقة العميل",
            "Awaiting the client's approval",
          )
        : boq.length
          ? st("proposal", "blocked", "لم يصدر عرض بعد", "No proposal issued yet")
          : needBoq("proposal"),
  ];
  const rank = { blocker: 0, warning: 1, info: 2 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return {
    engine: ENGINE_VERSION,
    progress: {
      completed: stages.filter((x) => x.status === "completed").length,
      total: stages.length,
    },
    stages,
    findings,
    drafts,
    questions,
  };
}

export type FactDraft = {
  section: string;
  key: string;
  label: string;
  value: string;
  unit?: string;
  source: string;
  source_date?: string;
  calculation?: string;
  assumptions?: string;
  confidence: "low" | "medium" | "high";
};

/** What the file already states, ready for the master file. Only stored values; nothing is inferred. */
export function factsFromFile({
  project: p,
  rooms,
  drawings,
  boq,
  plan,
}: ProjectInput): FactDraft[] {
  const out: FactDraft[] = [];
  const file = `Property file ${p.code}`;
  const area = (key: string, label: string, v: number | null) =>
    v != null &&
    out.push({
      section: "identity",
      key,
      label,
      value: String(v),
      unit: "m2",
      source: p.source_ref ? `${file}, ${p.source_ref}` : file,
      ...(p.survey_date ? { source_date: p.survey_date } : {}),
      confidence: p.survey_date ? "high" : "low",
    });
  area("gross_area", "المساحة الإجمالية / Gross area", p.gross_area_m2);
  area("net_area", "المساحة الصافية / Net area", p.net_area_m2);
  out.push({
    section: "identity",
    key: "scope",
    label: "نطاق العمل / Scope",
    value: p.scope,
    source: file,
    confidence: "medium",
  });
  for (const r of rooms) {
    const m = roomMetrics(r);
    const floor = n(r.floor_area_m2) ?? m.floor;
    if (floor == null) continue;
    const measured = r.measure_source === "from_drawing" || r.measure_source === "site_survey";
    out.push({
      section: "architecture",
      key: `room:${r.id}:floor_area`,
      label: `${r.name_ar}${r.name_en ? ` / ${r.name_en}` : ""}: مساحة الأرضية / floor area`,
      value: String(r2(floor)),
      unit: "m2",
      source: r.measure_note
        ? `${SOURCE[r.measure_source]}. ${r.measure_note}`.slice(0, 400)
        : (SOURCE[r.measure_source] ?? SOURCE["unverified"]!),
      ...(r.length_m && r.width_m ? { calculation: `${r.length_m} × ${r.width_m}` } : {}),
      confidence: measured ? "high" : "low",
    });
  }
  for (const d of drawings)
    out.push({
      section: "architecture",
      key: `drawing:${d.id}`,
      label: `${d.drawing_number} ${d.title}`.slice(0, 200),
      value: `Rev ${d.revision}, ${d.status}`,
      source: d.file_name ? `Drawing file ${d.file_name}`.slice(0, 400) : "Drawing register",
      ...(d.drawing_date ? { source_date: d.drawing_date } : {}),
      confidence: APPROVED.has(d.status) ? "high" : "low",
    });
  if (plan)
    for (const c of countPoints(plan.plan))
      out.push({
        section: c.system === "smart_home" ? "smart_home" : "mep",
        key: `plan:points:${c.kind}`,
        label: `عدد النقاط / Points: ${c.kind}`,
        value: String(c.count),
        unit: "pcs",
        source: `MAD ENGINEER plan v${plan.version}`,
        calculation: `Count of ${POINT_KINDS[c.kind].code}`,
        confidence: "medium",
      });
  for (const b of boq)
    if ((b.quantity_source?.trim().length ?? 0) >= 3 && Number(b.quantity) > 0)
      out.push({
        section: "quantities",
        key: `boq:${b.id}`,
        label: `${b.item_code} ${b.description}`.slice(0, 200),
        value: String(b.quantity),
        unit: b.unit,
        source: b.quantity_source!,
        ...(b.quantity_formula ? { calculation: b.quantity_formula } : {}),
        confidence: b.spec_status === "approved" ? "high" : "medium",
      });
  return out;
}
