import type { Text } from "./engine";
import { ENGINE_VERSION, draftQuantities, review } from "./engine";
import { clashes } from "./clash";
import { readDxf } from "./dxf";
import { fitoutLines } from "./fitout";
import { checkPlan, figures, planToDxf, type Plan } from "./plan";
import type { FsProject, FsRoom } from "@/lib/studio";

export type ToolStatus = "working" | "partial" | "missing" | "needs_account";
export type Tool = {
  id: string;
  name: Text;
  purpose: Text;
  category:
    "engine" | "cad_bim" | "knowledge" | "products" | "3d" | "documents" | "ai" | "automation";
  status: ToolStatus;
  version: string;
  dependencies: string;
  license: string;
  /** Who may use it. The database enforces it. */
  permissions: string;
  credentials: string;
  cost: string;
  documentation: string;
  fallback: Text;
  /** A real check that runs in the browser. Tools without one are not reported as healthy. */
  selfTest?: () => boolean;
};

const room = (over: Partial<FsRoom>) =>
  ({
    id: "00000000-self-test",
    name_ar: "x",
    kind: "living",
    length_m: 5,
    width_m: 4,
    height_m: 3,
    openings_area_m2: 2,
    measure_source: "site_survey",
    ...over,
  }) as FsRoom;

const SQUARE = [
  ..."0 SECTION 2 HEADER 9 $INSUNITS 70 4 0 ENDSEC 0 SECTION 2 ENTITIES 0 LWPOLYLINE 5 1 8 ROOMS 90 4 70 1 10 0 20 0 10 4000 20 0 10 4000 20 3000 10 0 20 3000 0 ENDSEC 0 EOF".split(
    " ",
  ),
].join("\n");

const SAMPLE: Plan = {
  v: 1,
  rooms: [
    {
      id: "a",
      name: "A",
      kind: "custom",
      height: 3,
      pts: [
        [0, 0],
        [5, 0],
        [5, 4],
        [0, 4],
      ],
    },
  ],
  openings: [{ id: "o", room: "a", edge: 0, at: 1, kind: "door", width: 1, height: 2, sill: null }],
  points: [],
};

const READ = "super_admin, accountant, engineering_supervisor";
const WRITE = "super_admin, engineering_supervisor";
const DOC = "docs/engineering/mad-engineer.md";

export const TOOLS: Tool[] = [
  {
    id: "review",
    name: ["محرك مراجعة المشروع", "Project review engine"],
    purpose: [
      "يفحص الملف بتسعة اختصاصات ويحدد النواقص وحالة 16 مرحلة",
      "Checks the file across nine disciplines and reports gaps and the state of 16 stages",
    ],
    category: "engine",
    status: "working",
    version: ENGINE_VERSION,
    dependencies: "-",
    license: "MAD Group",
    permissions: READ,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["مراجعة يدوية", "Manual review"],
    selfTest: () => {
      const r = review({
        project: { code: "T", currency: "USD", scope: "full_finishing" } as FsProject,
        rooms: [],
        drawings: [],
        boq: [],
        selections: [],
        products: [],
        steps: [],
        schedule: [],
        visuals: [],
        versions: [],
        facts: [],
      });
      return r.stages.length === 16 && r.findings.some((f) => f.code === "rooms.none");
    },
  },
  {
    id: "quantities",
    name: ["حصر الكميات من الغرف", "Room quantity take-off"],
    purpose: [
      "يحسب صافي الأرضيات والجدران والأسقف مع المعادلة والمصدر",
      "Calculates net floor, wall and ceiling areas with formula and source",
    ],
    category: "engine",
    status: "working",
    version: ENGINE_VERSION,
    dependencies: "-",
    license: "MAD Group",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["إدخال البند يدوياً", "Enter the item by hand"],
    selfTest: () =>
      draftQuantities([room({})], [])
        .map((d) => d.quantity)
        .join() === "20,52,20",
  },
  {
    id: "dxf",
    name: ["قارئ غرف DXF", "DXF room reader"],
    purpose: [
      "يقرأ حدود الغرف المغلقة ومساحاتها من ملف DXF للمراجعة قبل الحفظ",
      "Reads closed room outlines and areas from a DXF file for review before saving",
    ],
    category: "cad_bim",
    status: "working",
    version: "1.0.0",
    dependencies: "dxf-parser 1.1.2",
    license: "MIT",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["إدخال الأبعاد يدوياً", "Enter the dimensions by hand"],
    selfTest: () => {
      const r = readDxf(SQUARE).rooms[0];
      return r?.area_m2 === 12 && r.length_m === 4 && r.width_m === 3;
    },
  },
  {
    id: "master_file",
    name: ["الملف الهندسي المرجعي", "Project master file"],
    purpose: [
      "معلومات المشروع بمصدر وإصدار واعتماد، دون حذف القديم",
      "Project facts with source, version and approval; old versions are kept",
    ],
    category: "knowledge",
    status: "working",
    version: "1.0.0",
    dependencies: "Supabase",
    license: "MAD Group",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["سجل التعديلات", "Audit history"],
  },
  {
    id: "knowledge",
    name: ["قاعدة المعرفة الهندسية", "Engineering knowledge base"],
    purpose: [
      "مراجع مصنفة بنوعها وسوقها وحالة التحقق منها، مع بحث نصي",
      "References classified by kind, market and verification state, with text search",
    ],
    category: "knowledge",
    status: "working",
    version: "1.0.0",
    dependencies: "Postgres full-text search",
    license: "MAD Group",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["لا يوجد", "None"],
  },
  {
    id: "products",
    name: ["مكتبة المنتجات", "Product library"],
    purpose: [
      "منتجات بأسعار لها مصدر وتاريخ. البحث الآلي لدى الموردين غير مبني",
      "Products whose prices carry source and date. Automatic supplier search is not built",
    ],
    category: "products",
    status: "partial",
    version: "-",
    dependencies: "Supabase",
    license: "MAD Group",
    permissions: READ,
    credentials: "-",
    cost: "0",
    documentation: "docs/engineering/finishing-studio.md",
    fallback: ["استيراد CSV أو JSON", "CSV or JSON import"],
  },
  {
    id: "model3d",
    name: ["العرض ثلاثي الأبعاد", "3D viewer"],
    purpose: [
      "المخطط نفسه مع ألوان الخامات والأثاث والمسارات، وتفكيك الطبقات والمقاطع والتجول والإضاءة الليلية، وتصدير GLB. الأثاث صناديق، ولا يوجد تصيير واقعي",
      "The plan itself with material colours, furniture and routes, exploded layers, sections, walk and night lighting, with GLB export. Furniture is boxes and there is no photoreal rendering",
    ],
    category: "3d",
    status: "partial",
    version: "0.188",
    dependencies: "three",
    license: "MIT",
    permissions: READ,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["المخطط ثنائي الأبعاد", "The 2D plan"],
  },
  {
    id: "quality_plan",
    name: ["خطة الجودة", "Quality plan"],
    purpose: [
      "فحوص بمعيار قبول ومصدر ونتيجة موثقة",
      "Checks with an acceptance criterion, its source and a recorded result",
    ],
    category: "engine",
    status: "working",
    version: "1.0.0",
    dependencies: "-",
    license: "MAD Group",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["نموذج فحص ورقي", "Paper checklist"],
  },
  {
    id: "proposal",
    name: ["مولّد العروض", "Proposal generator"],
    purpose: ["عرض PDF ورابط تفاعلي للعميل", "PDF proposal and an interactive client link"],
    category: "documents",
    status: "working",
    version: "-",
    dependencies: "jsPDF, html-to-image",
    license: "MIT",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: "docs/engineering/finishing-studio.md",
    fallback: ["الطباعة من المتصفح", "Browser print"],
  },
  {
    id: "assistant",
    name: ["فريق الأجينت", "The agent team"],
    purpose: [
      "مهندس رئيسي يوزع العمل على عشرة مختصين حسب الحاجة، ويجمع نتائجهم ويكشف التعارض، ثم مدقق مستقل. لا يعتمدون شيئاً. لم يُجرّب بعد مع نموذج حقيقي",
      "A lead engineer assigns ten specialists as needed, combines their results and finds conflicts, followed by an independent audit. They approve nothing. Not yet tried with a real model",
    ],
    category: "ai",
    status: "needs_account",
    version: "2.0.0",
    dependencies: "@anthropic-ai/sdk",
    license: "Apache-2.0",
    permissions: WRITE,
    credentials: "ANTHROPIC_API_KEY, MAD_AGENT_MONTHLY_USD (server only)",
    cost: "API usage",
    documentation: DOC,
    fallback: ["محرك المراجعة والإدخال اليدوي", "The review engine and manual entry"],
  },
  {
    id: "file_reading",
    name: ["قراءة الملفات والبحث فيها", "File reading and search"],
    purpose: [
      "يقرأ نص الملفات المرفوعة في الخلفية ويجعله قابلاً للبحث مع مصدره. لا يقرأ الصور ولا DWG",
      "Reads the text of uploaded files in the background and makes it searchable with its source. It reads neither pictures nor DWG",
    ],
    category: "knowledge",
    status: "working",
    version: "1.0.0",
    dependencies: "unpdf, fflate, pg_cron, pg_net",
    license: "MIT, MIT, PostgreSQL, Apache-2.0",
    permissions: READ,
    credentials: "-",
    cost: "0",
    documentation: "docs/engineering/knowledge.md",
    fallback: ["فتح الملف وقراءته", "Opening and reading the file"],
  },
  {
    id: "model_check",
    name: ["فحص تعارض المخطط", "Plan clash check"],
    purpose: [
      "يكشف عنصراً أمام باب أو يغطي نافذة أو مأخذاً. هندسة فقط، لا يحكم على الكودات",
      "Finds a unit in front of a door, or covering a window or a socket. Geometry only, it does not judge codes",
    ],
    category: "cad_bim",
    status: "working",
    version: "1.0.0",
    dependencies: "-",
    license: "-",
    permissions: READ,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["مراجعة بالعين على النموذج", "Checking the model by eye"],
    selfTest: () =>
      clashes({
        ...SAMPLE,
        items: [
          {
            id: "i",
            kind: "wardrobe",
            name: "x",
            x: 1.5,
            y: 0.3,
            w: 1,
            d: 0.6,
            h: 2,
            z: 0,
            rot: 0,
            product: null,
            color: null,
          },
        ],
      }).some((c) => c.code === "door_blocked"),
  },
  {
    id: "cad_editor",
    name: ["محرر المخطط 2D", "2D plan editor"],
    purpose: [
      "رسم الغرف والفتحات والأثاث ونقاط الخدمات ومساراتها وتعديلها، وتصدير DXF. ليس بديلاً كاملاً عن برنامج CAD",
      "Draws and edits rooms, openings, furniture, service points and routes, with DXF export. Not a full CAD program",
    ],
    category: "cad_bim",
    status: "partial",
    version: "1.1.0",
    dependencies: "dxf-parser 1.1.2",
    license: "MIT",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["التعديل في برنامج CAD ثم رفع DXF", "Edit in a CAD program, then upload DXF"],
    selfTest: () => {
      const back = readDxf(planToDxf(SAMPLE)).rooms;
      const f = figures(SAMPLE, SAMPLE.rooms[0]!);
      return !checkPlan(SAMPLE).length && back[0]?.area_m2 === 20 && f.wall === 52;
    },
  },
  {
    id: "fitout",
    name: ["طبقات الإكساء والأثاث", "Construction layers and furniture"],
    purpose: [
      "طبقات كل سطح بالسماكة ومصدرها والمنتج، والأثاث، ومسارات التمديدات، وكمياتها إلى الجدول بعد المراجعة",
      "Layers of each surface with thickness, source and product, furniture and service routes; quantities go to the BOQ after review",
    ],
    category: "engine",
    status: "working",
    version: "1.0.0",
    dependencies: "-",
    license: "MAD Group",
    permissions: WRITE,
    credentials: "-",
    cost: "0",
    documentation: DOC,
    fallback: ["إدخال البند يدوياً", "Enter the item by hand"],
    selfTest: () => {
      const layer = { existing: false, product: null, mm: null, source: "", color: null };
      const wall = [{ id: "layer-1", name: "x", ...layer }];
      const plan = { ...SAMPLE, rooms: [{ ...SAMPLE.rooms[0]!, finish: { wall } }] };
      return fitoutLines(plan).lines[0]?.quantity === 52;
    },
  },
  {
    id: "ifc",
    name: ["عارض IFC", "IFC viewer"],
    purpose: ["عرض نماذج BIM وخصائصها", "View BIM models and their properties"],
    category: "cad_bim",
    status: "missing",
    version: "-",
    dependencies: "-",
    license: "-",
    permissions: "-",
    credentials: "-",
    cost: "?",
    documentation: DOC,
    fallback: ["سكربت فحص IFC أثناء التطوير", "The IFC inspection script used in development"],
  },
  {
    id: "dwg",
    name: ["قراءة DWG وRVT", "DWG and RVT reading"],
    purpose: ["تحويل الملفات المغلقة", "Convert closed formats"],
    category: "cad_bim",
    status: "needs_account",
    version: "-",
    dependencies: "Autodesk Platform Services",
    license: "?",
    permissions: "-",
    credentials: "Autodesk account",
    cost: "?",
    documentation: "docs/integrations/README.md",
    fallback: ["تصدير DXF أو IFC", "Export DXF or IFC"],
  },
  {
    id: "scheduler",
    name: ["البحث المجدول", "Scheduled research"],
    purpose: ["متابعة الكتالوجات والأسعار دورياً", "Follow catalogues and prices on a schedule"],
    category: "automation",
    status: "missing",
    version: "-",
    dependencies: "-",
    license: "-",
    permissions: "-",
    credentials: "-",
    cost: "?",
    documentation: DOC,
    fallback: ["بحث يدوي", "Manual research"],
  },
];
