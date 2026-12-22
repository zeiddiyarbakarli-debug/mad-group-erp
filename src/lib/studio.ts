import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/lib/i18n";
import { ENGINEER_LABELS } from "@/lib/engineer/labels";

/** The studio tables are newer than the generated types, so this module talks to them untyped. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const fs = supabase as unknown as SupabaseClient<any, "public", any>;

export const STAGES = [
  "property",
  "design",
  "engineering",
  "products",
  "specs",
  "boq",
  "visuals",
  "proposal",
] as const;
export type Stage = (typeof STAGES)[number];
export const SCOPES = [
  "basic_finishing",
  "full_finishing",
  "luxury_finishing",
  "design_only",
  "finishing_and_furnishing",
  "finishing_and_smart",
  "specific_works",
] as const;
export const ROOM_KINDS = [
  "entrance",
  "living",
  "dining",
  "master_bedroom",
  "bedroom",
  "kitchen",
  "main_bathroom",
  "guest_bathroom",
  "corridor",
  "balcony",
  "laundry",
  "storage",
  "custom",
] as const;
export const DISCIPLINES = [
  "architectural",
  "electrical",
  "plumbing",
  "waterproofing",
  "hvac",
  "smart_home",
  "structural",
  "survey",
  "other",
] as const;
export const DRAWING_STATUS = [
  "draft",
  "under_review",
  "approved",
  "issued_for_construction",
  "as_built",
] as const;
export const AVAILABILITY = [
  "global_reference",
  "unknown",
  "supplier_confirmed",
  "price_confirmed",
  "lead_time_confirmed",
  "approved_for_project",
  "discontinued",
] as const;
export const UNITS = ["m", "m2", "m3", "pcs", "set", "kg", "liter", "hour", "lot"] as const;
export const TIERS = ["essential", "premium", "signature"] as const;

export type FsProject = {
  id: string;
  code: string;
  title: string;
  project_id: string | null;
  unit_id: string | null;
  client_name: string | null;
  tower: string | null;
  address: string | null;
  floor_label: string | null;
  gross_area_m2: number | null;
  net_area_m2: number | null;
  survey_date: string | null;
  engineer_id: string | null;
  designer_id: string | null;
  pricing_id: string | null;
  scope: string;
  client_budget: number | null;
  currency: "USD" | "SYP";
  fx_rate: number | null;
  fx_rate_date: string | null;
  style_notes: string | null;
  notes: string | null;
  profile: Record<string, unknown>;
  quotation_id: string | null;
  stage: Stage;
  status: string;
  duration_days: number | null;
  source_ref: string | null;
  source_note: string | null;
  converted_stage_id: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
};
export type FsRoom = {
  id: string;
  fs_project_id: string;
  kind: string;
  name_ar: string;
  name_en: string | null;
  length_m: number | null;
  width_m: number | null;
  height_m: number | null;
  floor_area_m2: number | null;
  wall_area_m2: number | null;
  ceiling_area_m2: number | null;
  openings_area_m2: number | null;
  measure_source: string;
  measure_note: string | null;
  notes: string | null;
  sort_order: number;
};
export type FsDrawing = {
  id: string;
  fs_project_id: string;
  drawing_number: string;
  title: string;
  discipline: string;
  drawing_type: string | null;
  revision: string;
  drawing_date: string | null;
  scale: string | null;
  prepared_by: string | null;
  checked_by: string | null;
  approved_by: string | null;
  status: string;
  file_path: string | null;
  file_name: string | null;
  mime_type: string | null;
  file_size: number | null;
  supersedes_id: string | null;
  created_at: string;
};
export type FsCategory = {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  field_schema: { key: string; label_ar: string; label_en: string }[];
  sort_order: number;
  active: boolean;
};
export type FsProduct = {
  id: string;
  category_id: string;
  name_ar: string | null;
  name_en: string | null;
  manufacturer: string | null;
  brand: string | null;
  model: string | null;
  sku: string | null;
  material: string | null;
  dimensions: string | null;
  color: string | null;
  finish: string | null;
  specs: Record<string, string>;
  supplier_id: string | null;
  availability: string;
  lead_time_days: number | null;
  purchase_price: number | null;
  selling_price: number | null;
  currency: "USD" | "SYP";
  price_source: string | null;
  price_date: string | null;
  price_valid_until: string | null;
  source_name: string | null;
  source_url: string | null;
  datasheet_url: string | null;
  manufacturer_url: string | null;
  image_url: string | null;
  image_rights: string | null;
  active: boolean;
};
export type FsAssembly = {
  id: string;
  code: string;
  trade: string;
  name_ar: string;
  name_en: string;
  description: string | null;
  status: string;
  approved_by: string | null;
};
export type FsStep = {
  id: string;
  assembly_id: string;
  seq: number;
  title_ar: string;
  title_en: string;
  specification: string | null;
  spec_source: string | null;
  needs_confirmation: boolean;
  confirmed_by: string | null;
};
export type FsBoq = {
  id: string;
  fs_project_id: string;
  room_id: string | null;
  assembly_id: string | null;
  product_id: string | null;
  drawing_id: string | null;
  room_product_id: string | null;
  item_code: string;
  category: string | null;
  trade: string | null;
  description: string;
  specification: string | null;
  unit: string;
  quantity: number;
  quantity_formula: string | null;
  quantity_source: string | null;
  quantity_changed_reason: string | null;
  waste_pct: number;
  material_cost: number;
  labor_cost: number;
  equipment_cost: number;
  transport_cost: number;
  selling_unit_price: number;
  currency: "USD" | "SYP";
  price_basis: string | null;
  tier: string | null;
  spec_status: string;
  client_status: string;
  sort_order: number;
  net_quantity: number;
  unit_cost: number;
  total_cost: number;
  total_price: number;
};
export type FsVersion = {
  id: string;
  fs_project_id: string;
  revision: number;
  status: string;
  snapshot: ProposalSnapshot;
  note: string | null;
  issued_at: string | null;
  created_at: string;
};
export type ProposalSnapshot = {
  project: FsProject;
  rooms: FsRoom[];
  drawings: FsDrawing[];
  boq: FsBoq[];
  totals: { cost: number; price: number; currency: "USD" | "SYP" };
  /** Full total (base items + that tier's items) for each tier present. Absent on older versions. */
  tiers?: Record<string, number>;
  open_flags: string[];
  generated_at: string;
};

export const num = (v: unknown) =>
  v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null;
export const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function roomMetrics(
  r: Pick<FsRoom, "length_m" | "width_m" | "height_m" | "openings_area_m2">,
) {
  const { length_m: l, width_m: w, height_m: h } = r;
  if (!l || !w) return { floor: null, ceiling: null, wall: null };
  const floor = Math.round(l * w * 100) / 100;
  const wall = h
    ? Math.max(0, Math.round((2 * (l + w) * h - (r.openings_area_m2 ?? 0)) * 100) / 100)
    : null;
  return { floor, ceiling: floor, wall };
}

export function boqTotals(items: FsBoq[]) {
  const cost = items.reduce((a, i) => a + Number(i.total_cost), 0);
  const price = items.reduce((a, i) => a + Number(i.total_price), 0);
  return { cost, price, margin: price > 0 ? ((price - cost) / price) * 100 : null };
}

/** Items without a tier are common to every option; each tier's total is common items + that tier's items. */
export function tierTotals(items: FsBoq[]) {
  const sum = (list: FsBoq[], k: "total_price" | "total_cost") =>
    list.reduce((a, i) => a + Number(i[k]), 0);
  const base = items.filter((i) => !i.tier);
  const tiers: Record<string, number> = {};
  for (const tier of TIERS) {
    const own = items.filter((i) => i.tier === tier);
    if (own.length > 0) tiers[tier] = sum(base, "total_price") + sum(own, "total_price");
  }
  return {
    basePrice: sum(base, "total_price"),
    baseCost: sum(base, "total_cost"),
    tiers,
    hasTiers: Object.keys(tiers).length > 0,
  };
}

export function boqFlags(items: FsBoq[]) {
  return {
    noPrice: items.filter((i) => Number(i.selling_unit_price) <= 0).length,
    noSource: items.filter((i) => !i.quantity_source).length,
    unconfirmed: items.filter((i) => i.spec_status !== "approved").length,
  };
}

export function priceExpired(p: Pick<FsProduct, "price_valid_until">) {
  return !!p.price_valid_until && p.price_valid_until < new Date().toISOString().slice(0, 10);
}

/** Pairs are [Arabic, English]. Nothing here states a technical value; labels only. */
const D: Record<string, [string, string]> = {
  title: ["استوديو تصميم مشاريع الإكساء", "MAD Finishing Studio"],
  subtitle: [
    "نظام متكامل للتصميم الداخلي والهندسة وعروض الإكساء",
    "Integrated interior design, engineering and finishing proposals",
  ],
  navStudio: ["استوديو الإكساء", "Finishing Studio"],
  newFile: ["ملف جديد", "New file"],
  noFiles: [
    "لا توجد ملفات بعد. أنشئ أول ملف عقار.",
    "No files yet. Create the first property file.",
  ],
  code: ["الرقم", "No."],
  fileTitle: ["عنوان الملف", "File title"],
  project: ["المشروع", "Project"],
  unit: ["الوحدة", "Unit"],
  client: ["العميل", "Client"],
  tower: ["البرج", "Tower"],
  floor: ["الطابق", "Floor"],
  address: ["العنوان", "Address"],
  grossArea: ["المساحة الإجمالية م²", "Gross area m²"],
  netArea: ["المساحة الصافية م²", "Net area m²"],
  surveyDate: ["تاريخ المسح", "Survey date"],
  engineer: ["المهندس المسؤول", "Responsible engineer"],
  designer: ["المصمم", "Designer"],
  pricer: ["مسؤول التسعير", "Pricing owner"],
  scope: ["نطاق العمل", "Scope"],
  budget: ["ميزانية العميل", "Client budget"],
  currency: ["العملة", "Currency"],
  fxRate: ["سعر الصرف", "FX rate"],
  fxDate: ["تاريخ سعر الصرف", "FX rate date"],
  style: ["ملاحظات الستايل", "Style notes"],
  notes: ["ملاحظات", "Notes"],
  duration: ["المدة (أيام)", "Duration (days)"],
  stage: ["المرحلة", "Stage"],
  status: ["الحالة", "Status"],
  save: ["حفظ", "Save"],
  cancel: ["إلغاء", "Cancel"],
  delete: ["حذف", "Delete"],
  edit: ["تعديل", "Edit"],
  add: ["إضافة", "Add"],
  saved: ["تم الحفظ", "Saved"],
  failed: [
    "تعذر الحفظ. تحقق من الحقول والصلاحيات.",
    "Could not save. Check the fields and your permissions.",
  ],
  back: ["العودة للقائمة", "Back to list"],
  // stages
  st_property: ["العقار", "Property"],
  st_design: ["التصميم", "Design"],
  st_engineering: ["الهندسة", "Engineering"],
  st_products: ["المنتجات", "Products"],
  st_specs: ["المواصفات", "Specifications"],
  st_boq: ["جدول الكميات", "BOQ"],
  st_visuals: ["المرئيات", "Visuals"],
  st_proposal: ["العرض", "Proposal"],
  tabProperty: ["العقار", "Property"],
  tabRooms: ["الغرف", "Rooms"],
  tabDrawings: ["المخططات", "Drawings"],
  tabLibrary: ["مكتبة المنتجات", "Product library"],
  tabAssemblies: ["التجميعات الفنية", "Assemblies"],
  tabBoq: ["جدول الكميات والتسعير", "BOQ & pricing"],
  tabProposal: ["العرض والنسخ", "Proposal & versions"],
  // scopes
  sc_basic_finishing: ["إكساء أساسي", "Basic finishing"],
  sc_full_finishing: ["إكساء كامل", "Full finishing"],
  sc_luxury_finishing: ["إكساء فاخر", "Luxury finishing"],
  sc_design_only: ["تصميم فقط", "Design only"],
  sc_finishing_and_furnishing: ["إكساء وفرش كامل", "Finishing and full furnishing"],
  sc_finishing_and_smart: ["إكساء ومنزل ذكي", "Finishing and smart home"],
  sc_specific_works: ["أعمال محددة", "Specific works"],
  // statuses
  stat_intake: ["استقبال", "Intake"],
  stat_in_progress: ["قيد العمل", "In progress"],
  stat_proposal_issued: ["عرض صادر", "Proposal issued"],
  stat_approved: ["معتمد", "Approved"],
  stat_converted: ["محوّل لتنفيذ", "Converted"],
  stat_cancelled: ["ملغى", "Cancelled"],
  // rooms
  addRoom: ["إضافة غرفة", "Add room"],
  stdRooms: ["إضافة الغرف القياسية (بدون أبعاد)", "Add standard rooms (no dimensions)"],
  roomName: ["اسم الغرفة", "Room name"],
  roomNameEn: ["الاسم بالإنكليزية", "Name in English"],
  length: ["الطول م", "Length m"],
  width: ["العرض م", "Width m"],
  height: ["الارتفاع م", "Height m"],
  openings: ["مساحة الفتحات م²", "Openings m²"],
  floorArea: ["مساحة الأرضية م²", "Floor m²"],
  wallArea: ["مساحة الجدران م²", "Walls m²"],
  ceilingArea: ["مساحة السقف م²", "Ceiling m²"],
  measureSource: ["مصدر القياس", "Measurement source"],
  ms_unverified: ["غير مؤكد", "Unverified"],
  ms_from_drawing: ["من المخطط", "From drawing"],
  ms_site_survey: ["مسح موقعي", "Site survey"],
  ms_computed: ["محسوب", "Computed"],
  roomsHint: [
    "الأبعاد تُدخل من المخطط أو المسح الموقعي فقط. لا توجد أبعاد افتراضية.",
    "Dimensions come from drawings or the site survey only. There are no default sizes.",
  ],
  kind_entrance: ["مدخل", "Entrance"],
  kind_living: ["صالون", "Living room"],
  kind_dining: ["سفرة", "Dining"],
  kind_master_bedroom: ["غرفة نوم ماستر", "Master bedroom"],
  kind_bedroom: ["غرفة نوم", "Bedroom"],
  kind_kitchen: ["مطبخ", "Kitchen"],
  kind_main_bathroom: ["حمام رئيسي", "Main bathroom"],
  kind_guest_bathroom: ["حمام ضيوف", "Guest bathroom"],
  kind_corridor: ["ممر", "Corridor"],
  kind_balcony: ["شرفة", "Balcony"],
  kind_laundry: ["غسيل", "Laundry"],
  kind_storage: ["مستودع", "Storage"],
  kind_custom: ["مخصص", "Custom"],
  total: ["الإجمالي", "Total"],
  // drawings
  addDrawing: ["إضافة مخطط", "Add drawing"],
  drawingNo: ["رقم المخطط", "Drawing no."],
  drawingTitle: ["العنوان", "Title"],
  discipline: ["الاختصاص", "Discipline"],
  revision: ["المراجعة", "Revision"],
  drawingDate: ["التاريخ", "Date"],
  scale: ["المقياس", "Scale"],
  preparedBy: ["إعداد", "Prepared by"],
  checkedBy: ["تدقيق", "Checked by"],
  approvedBy: ["اعتماد", "Approved by"],
  file: ["الملف", "File"],
  fileHint: ["PDF أو DWG أو DXF أو صورة (حتى 25 MB)", "PDF, DWG, DXF or image (up to 25 MB)"],
  open: ["فتح", "Open"],
  newRevision: ["مراجعة جديدة", "New revision"],
  approverRequired: [
    "اسم المعتمد مطلوب لهذه الحالة",
    "An approver name is required for this status",
  ],
  badFile: ["نوع الملف غير مقبول أو الحجم كبير", "File type not accepted or too large"],
  noFile: ["بدون ملف", "No file"],
  d_architectural: ["معماري", "Architectural"],
  d_electrical: ["كهرباء", "Electrical"],
  d_plumbing: ["صحي", "Plumbing"],
  d_waterproofing: ["عزل", "Waterproofing"],
  d_hvac: ["تكييف", "HVAC"],
  d_smart_home: ["منزل ذكي", "Smart home"],
  d_structural: ["إنشائي", "Structural"],
  d_survey: ["مسح", "Survey"],
  d_other: ["أخرى", "Other"],
  ds_draft: ["مسودة", "Draft"],
  ds_under_review: ["قيد المراجعة", "Under review"],
  ds_approved: ["معتمد", "Approved"],
  ds_issued_for_construction: ["صادر للتنفيذ", "Issued for construction"],
  ds_as_built: ["كما نُفّذ", "As built"],
  // library
  categories: ["الفئات", "Categories"],
  addCategory: ["إضافة فئة", "Add category"],
  catCode: ["رمز الفئة", "Category code"],
  catNameAr: ["اسم الفئة بالعربية", "Category name (AR)"],
  catNameEn: ["اسم الفئة بالإنكليزية", "Category name (EN)"],
  catFields: ["حقول فنية مخصصة (مفصولة بفاصلة)", "Custom technical fields (comma separated)"],
  addProduct: ["إضافة منتج", "Add product"],
  allCategories: ["كل الفئات", "All categories"],
  searchProducts: ["بحث بالاسم أو الرمز", "Search name or SKU"],
  allBrands: ["كل العلامات", "All brands"],
  noSelling: ["بدون سعر بيع", "No selling price"],
  pageOf: ["صفحة", "Page"],
  prev: ["السابق", "Previous"],
  next: ["التالي", "Next"],
  resultsCount: ["منتج", "products"],
  applyMargin: ["تطبيق هامش ربح", "Apply margin"],
  marginPct: ["هامش الربح %", "Margin %"],
  marginHint: [
    "يُحسب سعر البيع = سعر الشراء × (1 + الهامش) للمنتجات المعروضة حالياً التي لها سعر شراء ولا سعر بيع لها، وبنفس العملة. يُسجَّل الهامش في مصدر السعر.",
    "Selling price = purchase price × (1 + margin) for the products currently listed that have a purchase price and no selling price. The margin is recorded in the price source.",
  ],
  marginAffects: ["منتج سيتأثر", "products affected"],
  marginDone: ["تم تحديث الأسعار", "Prices updated"],
  marginNote: ["هامش", "margin"],
  category: ["الفئة", "Category"],
  nameAr: ["الاسم بالعربية", "Name (AR)"],
  nameEn: ["الاسم بالإنكليزية", "Name (EN)"],
  manufacturer: ["المصنّع", "Manufacturer"],
  brand: ["العلامة", "Brand"],
  model: ["الموديل", "Model"],
  sku: ["SKU", "SKU"],
  dimensions: ["الأبعاد", "Dimensions"],
  color: ["اللون", "Color"],
  finish: ["اللمسة", "Finish"],
  supplier: ["المورّد", "Supplier"],
  availability: ["التوفّر", "Availability"],
  leadTime: ["مدة التوريد (أيام)", "Lead time (days)"],
  purchasePrice: ["سعر الشراء", "Purchase price"],
  sellingPrice: ["سعر البيع", "Selling price"],
  priceSource: ["مصدر السعر", "Price source"],
  priceDate: ["تاريخ السعر", "Price date"],
  validUntil: ["صالح حتى", "Valid until"],
  sourceName: ["اسم المصدر", "Source name"],
  sourceUrl: ["رابط المصدر", "Source URL"],
  datasheetUrl: ["رابط الداتاشيت", "Datasheet URL"],
  imageUrl: ["رابط الصورة", "Image URL"],
  imageRights: ["حقوق الصورة", "Image rights"],
  priceNeedsSource: ["السعر لا يُحفظ بدون مصدر وتاريخ", "A price needs a source and a date"],
  priceExpired: ["السعر منتهي", "Price expired"],
  noPriceYet: ["بدون سعر", "No price"],
  noProducts: [
    "لا توجد منتجات. لا تُضاف أي منتجات أو أسعار تلقائياً.",
    "No products yet. Nothing is added automatically: every product and price is entered with its source.",
  ],
  av_global_reference: ["مرجع عالمي", "Global catalog reference"],
  av_unknown: ["التوفر المحلي غير معروف", "Local availability unknown"],
  av_supplier_confirmed: ["مؤكد من المورّد", "Supplier confirmed"],
  av_price_confirmed: ["السعر مؤكد", "Price confirmed"],
  av_lead_time_confirmed: ["مدة التوريد مؤكدة", "Lead time confirmed"],
  av_approved_for_project: ["معتمد للمشروع", "Approved for project"],
  av_discontinued: ["متوقف", "Discontinued"],
  ir_own: ["ملكنا", "Own"],
  ir_licensed: ["مرخّصة", "Licensed"],
  ir_manufacturer_permitted: ["مسموحة من المصنّع", "Manufacturer permitted"],
  ir_unknown: ["غير معروفة", "Unknown"],
  // assemblies
  asmHint: [
    "قوالب خطوات فقط. لا تحوي نسب خلط أو أقطار أو مقاطع أو سماكات: تُدخل لكل مشروع وتُؤكَّد هندسياً.",
    "Step templates only. They carry no mix ratios, diameters, cable sizes or thicknesses: those are entered per project and confirmed by an engineer.",
  ],
  spec: ["المواصفة", "Specification"],
  specSource: ["مصدر المواصفة", "Specification source"],
  needsConfirm: ["بحاجة لتأكيد", "Needs confirmation"],
  confirmedBy: ["أكّدها", "Confirmed by"],
  confirm: ["تأكيد", "Confirm"],
  confirmNeedsSpec: [
    "أدخل المواصفة واسم المؤكِّد أولاً",
    "Enter the specification and the confirmer first",
  ],
  steps: ["الخطوات", "Steps"],
  template: ["قالب", "Template"],
  trade: ["الحرفة", "Trade"],
  roomsSection: ["مساحات الغرف", "Room areas"],
  // boq
  addItem: ["إضافة بند", "Add item"],
  itemCode: ["رمز البند", "Item code"],
  description: ["الوصف", "Description"],
  room: ["الغرفة", "Room"],
  assembly: ["التجميع", "Assembly"],
  product: ["المنتج", "Product"],
  unitLabel: ["الوحدة", "Unit"],
  quantity: ["الكمية", "Quantity"],
  formula: ["صيغة الكمية", "Quantity formula"],
  qtySource: ["مصدر القياس", "Measurement source"],
  qtyReason: ["سبب تعديل الكمية", "Reason for quantity change"],
  fromRoom: ["من قياس غرفة", "From a room measurement"],
  waste: ["الهدر %", "Waste %"],
  netQty: ["الكمية الصافية", "Net quantity"],
  materialCost: ["تكلفة المواد", "Material cost"],
  laborCost: ["تكلفة العمالة", "Labor cost"],
  equipmentCost: ["تكلفة المعدات", "Equipment cost"],
  transportCost: ["تكلفة النقل", "Transport cost"],
  unitCost: ["تكلفة الوحدة", "Unit cost"],
  totalCost: ["التكلفة الكلية", "Total cost"],
  unitPrice: ["سعر بيع الوحدة", "Selling unit price"],
  totalPrice: ["سعر البيع الكلي", "Total price"],
  margin: ["الهامش", "Margin"],
  priceBasis: ["أساس السعر", "Price basis"],
  tier: ["الفئة", "Tier"],
  specStatus: ["حالة المواصفة", "Spec status"],
  ss_proposed: ["مقترحة", "Proposed"],
  ss_needs_confirmation: ["بحاجة لتأكيد", "Needs confirmation"],
  ss_approved: ["معتمدة", "Approved"],
  tier_essential: ["أساسية", "Essential"],
  tier_premium: ["مميزة", "Premium"],
  tier_signature: ["سيغنتشر", "Signature"],
  currencyFixed: [
    "عملة البنود هي عملة الملف فقط؛ لا يُخلط الدولار بالليرة.",
    "Items use the file currency only: USD and SYP are never mixed.",
  ],
  boqLocked: [
    "العرض معتمد: أنشئ مراجعة جديدة لتعديل الكميات.",
    "The proposal is approved: create a new revision to edit the BOQ.",
  ],
  flagNoPrice: ["بنود بدون سعر بيع", "Items without a selling price"],
  flagNoSource: ["بنود بدون مصدر قياس", "Items without a measurement source"],
  flagUnconfirmed: ["بنود مواصفاتها غير معتمدة", "Items with an unapproved specification"],
  noItems: [
    "لا توجد بنود. تُضاف البنود يدوياً من القياسات الحقيقية.",
    "No items. Add items by hand from real measurements.",
  ],
  // proposal
  readiness: ["جاهزية العرض", "Proposal readiness"],
  generateVersion: ["إنشاء نسخة", "Generate version"],
  issueVersion: ["إصدار", "Issue"],
  approveVersion: ["اعتماد العرض", "Mark approved"],
  newRevisionFromApproved: ["مراجعة جديدة", "New revision"],
  printPdf: ["طباعة / حفظ PDF", "Print / Save PDF"],
  versions: ["النسخ", "Versions"],
  versionNote: ["ملاحظة النسخة", "Version note"],
  immutable: ["النسخ الصادرة لا تتغير.", "Issued versions never change."],
  noVersions: ["لا توجد نسخ بعد.", "No versions yet."],
  phase5: [
    "التحويل إلى مشروع تنفيذ، الرابط الإلكتروني للعميل واختيارات العميل: ضمن المراحل القادمة وغير مفعّلة بعد.",
    "Convert to execution project, client web link and client selections: later phases, not enabled yet.",
  ],
  proposalFor: ["عرض إكساء وتصميم لـ", "Finishing & design proposal for"],
  scopeOfWork: ["نطاق العمل", "Scope of work"],
  boqSection: ["جدول الكميات", "Bill of quantities"],
  drawingsSection: ["المخططات", "Drawings"],
  openFlags: ["نقاط مفتوحة تحتاج تأكيداً", "Open points needing confirmation"],
  illustrationNote: [
    "أي صور توليدية في هذا العرض هي توضيحية وليست صور منتجات حقيقية ولا مخططات تنفيذ.",
    "Any generated images in this proposal are illustrative: not real product photos or construction drawings.",
  ],
  r_property: ["بيانات العقار (عنوان، وحدة، عميل)", "Property data (title, unit, client)"],
  r_rooms: ["غرف مع أبعاد", "Rooms with dimensions"],
  r_drawings: ["مخطط واحد على الأقل", "At least one drawing"],
  r_boq: ["بنود جدول كميات", "BOQ items"],
  r_prices: ["كل البنود مسعّرة", "All items priced"],
  r_sources: ["كل الكميات لها مصدر", "All quantities have a source"],
  r_specs: ["كل المواصفات معتمدة", "All specifications approved"],
  needsInput: ["بيانات ناقصة", "Missing data"],
  confirmDelete: ["تأكيد الحذف", "Confirm delete"],

  // phases 2-5
  tabVisuals: ["المرئيات", "Visuals"],
  tabSchedule: ["الجدول الزمني", "Schedule"],
  tabSelections: ["اختيارات الغرف", "Room selections"],
  addVisual: ["إضافة صورة", "Add image"],
  visualTitle: ["العنوان", "Title"],
  caption: ["وصف", "Caption"],
  visualKind: ["النوع", "Kind"],
  vk_mood_board: ["لوحة مزاج", "Mood board"],
  vk_reference: ["مرجع", "Reference"],
  vk_render: ["تصور", "Render"],
  vk_material_sample: ["عينة مادة", "Material sample"],
  vk_photo: ["صورة", "Photo"],
  isGenerated: ["صورة مولّدة بالذكاء الاصطناعي (توضيحية)", "AI-generated image (illustrative)"],
  illustrative: ["توضيحي", "Illustrative"],
  clientVisible: ["تظهر للعميل", "Visible to the client"],
  visualsHint: [
    "الصور المولّدة تُعرض دائماً كتوضيحية، وليست صور منتجات حقيقية ولا مخططات تنفيذ.",
    "Generated images are always labelled illustrative: they are not real product photos or construction drawings.",
  ],
  noVisuals: ["لا توجد صور بعد.", "No images yet."],
  badImage: [
    "الصورة يجب أن تكون JPG أو PNG أو WebP حتى 10 MB",
    "The image must be JPG, PNG or WebP up to 10 MB",
  ],
  addTask: ["إضافة نشاط", "Add activity"],
  startDay: ["يوم البداية", "Start day"],
  durationDays: ["المدة بالأيام", "Duration (days)"],
  scheduleSpan: ["مجموع الجدول", "Schedule span"],
  days: ["يوم", "days"],
  scheduleOver: [
    "الجدول أطول من المدة المعلنة للملف",
    "The schedule is longer than the file duration",
  ],
  scheduleHint: [
    "الأيام نسبية من بداية التنفيذ. لا توجد مدد افتراضية: أدخلها من خبرتك أو من المقاول.",
    "Days are relative to the execution start. There are no default durations: enter them from experience or from the contractor.",
  ],
  noSchedule: ["لا توجد أنشطة بعد.", "No activities yet."],
  slot: ["البند (أرضية، جدار...)", "Slot (floor, wall...)"],
  roleSel: ["الدور", "Role"],
  role_selected: ["مختار", "Selected"],
  role_alternative: ["بديل", "Alternative"],
  addSelection: ["إضافة اختيار", "Add selection"],
  noSelections: ["لا توجد اختيارات بعد.", "No selections yet."],
  compare: ["مقارنة", "Comparison"],
  share: ["رابط العميل", "Client link"],
  createLink: ["إنشاء رابط", "Create link"],
  copyLink: ["نسخ الرابط", "Copy link"],
  linkCopied: ["تم نسخ الرابط", "Link copied"],
  revoke: ["إلغاء الرابط", "Revoke"],
  revoked: ["ملغى", "Revoked"],
  responses: ["ردود العميل", "Client responses"],
  noResponses: ["لا توجد ردود بعد.", "No responses yet."],
  dec_approved: ["موافق", "Approved"],
  dec_rejected: ["مرفوض", "Rejected"],
  dec_alternative_requested: ["يطلب بديلاً", "Alternative requested"],
  shareHint: [
    "الرابط يعرض نسخة صادرة فقط، بأسعار البيع دون أي تكاليف داخلية. من يملك الرابط يستطيع الرد.",
    "The link shows an issued version only, with selling prices and no internal costs. Anyone with the link can respond.",
  ],
  convert: ["تحويل إلى مشروع تنفيذ", "Convert to execution project"],
  converted: ["تم التحويل إلى مرحلة تنفيذ", "Converted to an execution stage"],
  convertHint: [
    "ينشئ مرحلة إكساء للوحدة بمهمة لكل حرفة في جدول الكميات.",
    "Creates a finishing stage for the unit with one task per trade in the BOQ.",
  ],
  convertNeeds: [
    "يتطلب عرضاً معتمداً وربط الملف بمشروع ووحدة",
    "Needs an approved proposal and a linked project and unit",
  ],
  importCsv: ["استيراد CSV", "Import CSV"],
  csvTemplate: ["قالب CSV", "CSV template"],
  csvHint: [
    "كل صف يحتاج رمز فئة موجود؛ الأسعار تُقبل فقط مع مصدر وتاريخ.",
    "Each row needs an existing category code; prices are accepted only with a source and a date.",
  ],
  csvResult: ["تم استيراد", "Imported"],
  csvSkipped: ["صفوف مرفوضة", "Rows skipped"],
  print: ["طباعة", "Print"],
  yourDecision: ["قرارك", "Your decision"],
  yourName: ["اسمك", "Your name"],
  yourComment: ["ملاحظة", "Comment"],
  approveAll: ["الموافقة على العرض كاملاً", "Approve the whole proposal"],
  sent: ["تم إرسال ردك", "Your response was sent"],
  linkInvalid: ["هذا الرابط غير صالح أو منتهي.", "This link is invalid or expired."],
  readOnly: ["هذه النسخة لم تعد تستقبل ردوداً.", "This version no longer accepts responses."],
  publicNote: [
    "المبالغ بالأسعار المعروضة في هذه النسخة. أي صور توليدية توضيحية فقط.",
    "Amounts are as priced in this version. Any generated images are illustrative only.",
  ],
  newAssembly: ["تجميع جديد", "New assembly"],
  stepTitleAr: ["عنوان الخطوة بالعربية", "Step title (AR)"],
  stepTitleEn: ["عنوان الخطوة بالإنكليزية", "Step title (EN)"],
  addStep: ["إضافة خطوة", "Add step"],
  variants: ["المتغيرات", "Variants"],
  addVariant: ["إضافة متغير", "Add variant"],
  variantLabel: ["اسم المتغير (مقاس/لون…)", "Variant label (size/colour…)"],
  variantAttrs: ["الخصائص (مفتاح=قيمة، سطر لكل خاصية)", "Attributes (key=value, one per line)"],
  noVariants: ["لا متغيرات لهذا المنتج.", "No variants for this product."],
  addToBoq: ["إضافة إلى جدول الكميات", "Add to BOQ"],
  inBoq: ["في جدول الكميات", "In BOQ"],
  boqFromSelection: ["بند من الاختيار", "BOQ item from selection"],
  qtyHint: [
    "الكمية والمصدر تُدخلهما أنت؛ لا يُقدَّر شيء تلقائياً. السعر يُنقل فقط إذا كان له مصدر وتاريخ وبنفس عملة الملف.",
    "You enter the quantity and its source; nothing is estimated. The price is copied only if it has a source and date and matches the file currency.",
  ],
  tierCompare: ["مقارنة الفئات", "Tier comparison"],
  tierBase: ["بنود مشتركة بين الفئات", "Items common to all tiers"],
  tierTotalLabel: ["إجمالي الفئة (مشترك + بنود الفئة)", "Tier total (common + tier items)"],
  chooseTier: ["اختيار هذه الفئة", "Choose this tier"],
  chosenTier: ["الفئة المختارة", "Chosen tier"],
  scanToOpen: ["امسح الرمز لفتح العرض الإلكتروني", "Scan to open the online proposal"],
  fxIndicative: ["مكافئ تقريبي بسعر الصرف المسجّل", "Indicative equivalent at the stored rate"],
  history: ["سجل التعديلات", "Change history"],
  noHistory: ["لا توجد تعديلات مسجّلة.", "No recorded changes."],
  historyOnly: ["السجل متاح للمدير العام فقط.", "History is visible to the super admin only."],
  quotation: ["عرض السعر المرتبط", "Linked quotation"],
  unitProfile: ["بيانات الوحدة", "Unit profile"],
  pf_bedrooms: ["غرف النوم", "Bedrooms"],
  pf_bathrooms: ["الحمامات", "Bathrooms"],
  pf_ceiling: ["ارتفاع السقف (م)", "Ceiling height (m)"],
  pf_finish_level: ["مستوى التشطيب الحالي", "Current finish level"],
  pf_orientation: ["الاتجاه", "Orientation"],
  pf_notes: ["ملاحظات الوحدة", "Unit notes"],
  feedUrl: ["رابط ملف المورّد", "Supplier feed address"],
  importFeed: ["استيراد من الرابط", "Import from address"],
  feedHint: [
    "رابط https عام لملف CSV أو JSON بنفس أعمدة القالب. تُطبَّق نفس القواعد: فئة موجودة، وسعر بمصدر وتاريخ.",
    "A public https address to a CSV or JSON file using the template columns. Same rules apply: existing category, price with source and date.",
  ],
  downloadPdf: ["تنزيل PDF", "Download PDF"],
  pdfFailed: ["تعذّر إنشاء ملف PDF", "The PDF could not be created"],
  tab3d: ["نموذج 3D", "3D model"],
  model3dHint: [
    "أحجام الغرف من قياساتها المخزّنة (طول × عرض × ارتفاع)، مرتّبة جنباً إلى جنب للمعاينة فقط. ليست مخططاً ولا يعكس مواضع الغرف الحقيقية. اسحب للتدوير، وعجلة الفأرة للتقريب.",
    "Room volumes from their stored measurements (length x width x height), laid side by side for preview only. Not a plan and not the real room positions. Drag to rotate, wheel to zoom.",
  ],
  model3dEmpty: [
    "أضف غرفاً بطول وعرض وارتفاع لعرض النموذج.",
    "Add rooms with length, width and height to see the model.",
  ],
  uploadImages: ["رفع صور المنتجات", "Upload product images"],
  imagesUploaded: ["صور مرفوعة", "Images uploaded"],
  imagesHint: [
    "اسم كل ملف = SKU المنتج. تُضغط تلقائياً (WebP، 800 بكسل) وتُحفظ في مخزن خاص.",
    "Each file is named after the product SKU. Compressed automatically (WebP, 800 px) and kept in a private bucket.",
  ],
  ...ENGINEER_LABELS,
  deleteHint: ["لا يمكن التراجع عن الحذف.", "This cannot be undone."],
};
export type StudioKey = keyof typeof D;

export function useStudio() {
  const { language } = useLanguage();
  const s = (key: string) => (D[key] ? D[key][language === "ar" ? 0 : 1] : key);
  return { s, language };
}

export const money = (v: number, currency: "USD" | "SYP", language: "ar" | "en") =>
  `${new Intl.NumberFormat(language === "ar" ? "ar-SY-u-nu-latn" : "en-US", { maximumFractionDigits: currency === "USD" ? 2 : 0 }).format(v)} ${currency}`;

/** DWG starts with "AC" + version digits; DXF is text that opens a SECTION. Everything else goes through the shared sniffing. */
export async function checkDrawingFile(file: File): Promise<string | null> {
  if (file.size === 0 || file.size > 25 * 1024 * 1024) return null;
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const asText = new TextDecoder().decode(head);
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".dwg")) return asText.startsWith("AC10") ? "application/acad" : null;
  if (lower.endsWith(".dxf")) return /^\s*0\s+SECTION/.test(asText) ? "image/vnd.dxf" : null;
  const { sniffMime } = await import("@/lib/files");
  const mime = sniffMime(head);
  return mime && ["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(mime)
    ? mime
    : null;
}

/** Opens the node in a clean window with the app's stylesheets and prints it, so the page chrome never leaks into the sheet. */
export function printNode(node: HTMLElement, language: "ar" | "en") {
  const win = window.open("", "_blank");
  if (!win) return false;
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((el) => el.outerHTML)
    .join("");
  win.document.write(
    `<!doctype html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>MAD Group</title>${styles}<style>@page{size:A4;margin:14mm}body{background:#fff}article{border:0!important;box-shadow:none!important;max-width:none!important;padding:0!important}</style></head><body>${node.outerHTML}</body></html>`,
  );
  win.document.close();
  win.onload = () => setTimeout(() => win.print(), 400);
  return true;
}

/** Renders a DOM node into a multi-page A4 PDF file (image based, so Arabic and brand layout are preserved). */
export async function downloadNodePdf(node: HTMLElement, filename: string) {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  const canvas = await toCanvas(node, {
    pixelRatio: 2,
    backgroundColor: "#ffffff",
    cacheBust: true,
  });
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const w = pageW - margin * 2;
  const h = pageH - margin * 2;
  const pxPerMm = canvas.width / w;
  const slice = Math.floor(h * pxPerMm);
  for (let y = 0, page = 0; y < canvas.height; y += slice, page++) {
    const part = document.createElement("canvas");
    part.width = canvas.width;
    part.height = Math.min(slice, canvas.height - y);
    part
      .getContext("2d")
      ?.drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height);
    if (page > 0) pdf.addPage();
    pdf.addImage(
      part.toDataURL("image/jpeg", 0.92),
      "JPEG",
      margin,
      margin,
      w,
      part.height / pxPerMm,
    );
  }
  pdf.save(filename);
}
