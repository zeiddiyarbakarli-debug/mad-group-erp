import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Language = "ar" | "en";

const dictionary = {
  ar: {
    brand: "MAD Group", brandSub: "إدارة المشاريع والتشطيبات", location: "مدينة ماروتا · دمشق",
    signIn: "تسجيل الدخول", email: "البريد الإلكتروني", password: "كلمة المرور", signingIn: "جارٍ تسجيل الدخول…",
    welcome: "مرحباً بعودتك", loginHint: "استخدم الحساب الذي أنشأه لك مدير النظام.",
    setup: "إعداد أول مدير نظام", setupTitle: "ابدأ إدارة MAD Group", setupDescription: "أنشئ حساب مدير النظام الأول. تُغلق هذه الصفحة تلقائياً بعد الإعداد.",
    fullName: "الاسم الكامل", createAdmin: "إنشاء مدير النظام", backToLogin: "العودة لتسجيل الدخول",
    dashboard: "لوحة القيادة", development: "التطوير العقاري", finishing: "التشطيبات وسير العمل", field: "المهام الميدانية",
    portal: "بوابة العميل", users: "المستخدمون والأدوار", logout: "تسجيل الخروج", overview: "نظرة عامة",
    activeProjects: "مشاريع التشطيب النشطة", units: "الوحدات", available: "متاحة", reserved: "محجوزة", sold: "مباعة",
    cashIn: "الحركة الداخلة", cashOut: "الحركة الخارجة", overdue: "دفعات متأخرة", netProfit: "صافي الربح التقديري",
    cashFlow: "التدفق النقدي الشهري", alerts: "تنبيهات ذكية", viewAll: "عرض الكل", projects: "المشاريع",
    noAlerts: "لا توجد تنبيهات عاجلة", loading: "جارٍ تحميل البيانات…", error: "تعذّر تحميل البيانات. حاول مرة أخرى.",
    retry: "إعادة المحاولة", empty: "لا توجد بيانات للعرض", project: "المشروع", unit: "الوحدة", floor: "الطابق",
    area: "المساحة", orientation: "الاتجاه", price: "السعر", status: "الحالة", details: "تفاصيل الوحدة",
    constructionStages: "مراحل الإنشاء", finishingStages: "مراحل التشطيب", addStage: "إضافة مرحلة", addTask: "إضافة مهمة",
    taskNameAr: "اسم المهمة بالعربية", taskNameEn: "اسم المهمة بالإنجليزية", stageNameAr: "اسم المرحلة بالعربية", stageNameEn: "اسم المرحلة بالإنجليزية",
    cancel: "إلغاء", save: "حفظ", saving: "جارٍ الحفظ…", dueDate: "تاريخ الاستحقاق", assignee: "المسؤول",
    unassigned: "غير مُسنَد", pending: "قيد الانتظار", inProgress: "قيد التنفيذ", done: "منجزة", issue: "مشكلة",
    snags: "قائمة الملاحظات", addSnag: "إضافة ملاحظة", open: "مفتوحة", completed: "مكتملة", title: "العنوان",
    blueprints: "أرشيف المخططات", uploadBlueprint: "رفع مخطط", version: "الإصدار", discipline: "الاختصاص", file: "الملف",
    approved: "معتمد", rejected: "مرفوض", approve: "اعتماد", reject: "رفض", download: "فتح الملف",
    completion: "نسبة الإنجاز", payments: "كشف الدفعات", paid: "مدفوعة", remaining: "المتبقي", total: "الإجمالي",
    changeOrders: "أوامر التغيير", noUnitLinked: "لم تُربط وحدتك بعد", contactAdmin: "يرجى التواصل مع مدير النظام لربط حسابك بالوحدة.",
    sitePhotos: "صور الموقع", uploadPhoto: "رفع صورة موقع", noPhotos: "لا توجد صور منشورة بعد",
    addUser: "إضافة مستخدم", role: "الدور", createUser: "إنشاء المستخدم", temporaryPassword: "كلمة مرور مؤقتة",
    linkUnit: "ربط بوحدة", selectUnit: "اختر الوحدة", userCreated: "تم إنشاء المستخدم بنجاح", setupComplete: "تم إنشاء مدير النظام. يمكنك تسجيل الدخول الآن.",
    allTasks: "جميع المهام", myTasks: "مهامي", updateStatus: "تحديث الحالة", noTasks: "لا توجد مهام حالياً",
    clientComment: "تعليق العميل", commentPlaceholder: "اكتب ملاحظتك حول المخطط…", saveComment: "حفظ التعليق",
    sampleData: "بيانات أولية للمشروع", internal: "داخلي", quickActions: "إجراءات سريعة", viewProject: "فتح المشروع",
    language: "English", menu: "القائمة", close: "إغلاق", today: "اليوم", statement: "الكشف المالي",
    noFile: "لا يوجد ملف مرفق", upload: "رفع", paymentDate: "تاريخ الدفع", amount: "المبلغ", currency: "العملة",
    accessDenied: "ليست لديك صلاحية الوصول إلى هذه الصفحة.", noRole: "الحساب لا يملك دوراً. تواصل مع مدير النظام.",
    contentManagement: "إدارة المحتوى", adminPanel: "الإدارة", photosGallery: "معرض الصور", comments: "التعليقات",
    addComment: "إضافة تعليق", noComments: "لا توجد تعليقات بعد", internalComment: "تعليق داخلي (مخفي عن العميل)",
    cashBalance: "الرصيد النقدي", estimatedNetProfit: "صافي الربح التقديري (بعد المرحلة 2)",
    search: "بحث", actions: "إجراءات", edit: "تعديل", delete: "حذف", confirmDelete: "تأكيد الحذف",
    confirmDeleteDescription: "لا يمكن التراجع عن هذا الإجراء.", add: "إضافة", reorder: "إعادة الترتيب",
    bulkAddUnits: "إضافة وحدات بالجملة", csvImport: "استيراد CSV", applyTemplate: "تطبيق قالب",
    templates: "القوالب", linkClient: "ربط عميل", unlink: "إلغاء الربط", activate: "تنشيط", deactivate: "تعطيل",
    resetPassword: "إعادة تعيين كلمة المرور", softDelete: "حذف ناعم", archive: "أرشفة",
    settings: "الإعدادات", density: "الكثافة", comfortable: "مريحة", compact: "مضغوطة",
    commandPaletteHint: "اضغط ⌘K للبحث السريع", typeToSearch: "اكتب للبحث…",
    westernDigits: "أرقام غربية (0-9)", arabicIndicDigits: "أرقام عربية (٠-٩)", numberFormat: "تنسيق الأرقام",
    filePreview: "معاينة الملف", closePreview: "إغلاق المعاينة", openExternally: "فتح خارجياً",
    visibleToClient: "ظاهرة للعميل", hiddenFromClient: "مخفية عن العميل", caption: "التعليق التوضيحي",
    photoCaptionAr: "التعليق بالعربية", photoCaptionEn: "التعليق بالإنجليزية", takePhoto: "التقاط صورة",
    issueNote: "ملاحظة المشكلة (مطلوبة)", issueReported: "تم رفع المشكلة بنجاح",
    unitsExist: "لا يمكن حذف مشروع به وحدات. يمكنك أرشفته بدلاً من الحذف.",
    lastSuperAdmin: "لا يمكن حذف آخر مدير نظام.", fxRate: "سعر الصرف اليدوي", paidOn: "تاريخ الدفع",
    loading_: "جارٍ التحميل…", showMore: "عرض المزيد", showing: "عرض", of: "من",
    projects_: "المشاريع", units_: "الوحدات", stagesTasks: "المراحل والمهام", snags_: "الملاحظات",
    blueprints_: "المخططات", payments_: "الدفعات", links: "روابط العملاء", users_: "المستخدمون",
    photos_: "الصور", settings_: "الإعدادات", contentDesc: "إدارة كاملة لبيانات النظام دون الوصول لقاعدة البيانات.",
  },
  en: {
    brand: "MAD Group", brandSub: "Development & Finishing Operations", location: "Marota City · Damascus",
    signIn: "Sign in", email: "Email address", password: "Password", signingIn: "Signing in…",
    welcome: "Welcome back", loginHint: "Use the account created for you by the system administrator.",
    setup: "Set up the first Super Admin", setupTitle: "Start managing MAD Group", setupDescription: "Create the first Super Admin account. This page closes automatically after setup.",
    fullName: "Full name", createAdmin: "Create Super Admin", backToLogin: "Back to sign in",
    dashboard: "Executive Dashboard", development: "Real Estate Development", finishing: "Finishing & Workflows", field: "Field Tasks",
    portal: "Client Portal", users: "Users & Roles", logout: "Sign out", overview: "Overview",
    activeProjects: "Active finishing projects", units: "Units", available: "Available", reserved: "Reserved", sold: "Sold",
    cashIn: "Cash in", cashOut: "Cash out", overdue: "Overdue payments", netProfit: "Estimated net profit",
    cashFlow: "Monthly cash flow", alerts: "Smart alerts", viewAll: "View all", projects: "Projects",
    noAlerts: "No urgent alerts", loading: "Loading data…", error: "Data could not be loaded. Please try again.",
    retry: "Retry", empty: "No data to display", project: "Project", unit: "Unit", floor: "Floor",
    area: "Area", orientation: "Orientation", price: "Price", status: "Status", details: "Unit details",
    constructionStages: "Construction stages", finishingStages: "Finishing stages", addStage: "Add stage", addTask: "Add task",
    taskNameAr: "Task name in Arabic", taskNameEn: "Task name in English", stageNameAr: "Stage name in Arabic", stageNameEn: "Stage name in English",
    cancel: "Cancel", save: "Save", saving: "Saving…", dueDate: "Due date", assignee: "Assignee",
    unassigned: "Unassigned", pending: "Pending", inProgress: "In progress", done: "Done", issue: "Issue",
    snags: "Snag List", addSnag: "Add snag", open: "Open", completed: "Completed", title: "Title",
    blueprints: "Blueprints Vault", uploadBlueprint: "Upload blueprint", version: "Version", discipline: "Discipline", file: "File",
    approved: "Approved", rejected: "Rejected", approve: "Approve", reject: "Reject", download: "Open file",
    completion: "Completion", payments: "Payment statement", paid: "Paid", remaining: "Remaining", total: "Total",
    changeOrders: "Change Orders", noUnitLinked: "Your unit is not linked yet", contactAdmin: "Please contact the administrator to link your account to a unit.",
    sitePhotos: "Site photos", uploadPhoto: "Upload site photo", noPhotos: "No published photos yet",
    addUser: "Add user", role: "Role", createUser: "Create user", temporaryPassword: "Temporary password",
    linkUnit: "Link to unit", selectUnit: "Select unit", userCreated: "User created successfully", setupComplete: "Super Admin created. You can sign in now.",
    allTasks: "All tasks", myTasks: "My tasks", updateStatus: "Update status", noTasks: "No tasks right now",
    clientComment: "Client comment", commentPlaceholder: "Write your comment about this blueprint…", saveComment: "Save comment",
    sampleData: "Initial project records", internal: "Internal", quickActions: "Quick actions", viewProject: "Open project",
    language: "العربية", menu: "Menu", close: "Close", today: "Today", statement: "Statement",
    noFile: "No file attached", upload: "Upload", paymentDate: "Payment date", amount: "Amount", currency: "Currency",
    accessDenied: "You do not have permission to open this page.", noRole: "This account has no role. Contact the administrator.",
    contentManagement: "Content Management", adminPanel: "Admin", photosGallery: "Photo gallery", comments: "Comments",
    addComment: "Add comment", noComments: "No comments yet", internalComment: "Internal comment (hidden from client)",
    cashBalance: "Cash balance", estimatedNetProfit: "Estimated net profit (Phase 2)",
    search: "Search", actions: "Actions", edit: "Edit", delete: "Delete", confirmDelete: "Confirm delete",
    confirmDeleteDescription: "This action cannot be undone.", add: "Add", reorder: "Reorder",
    bulkAddUnits: "Bulk add units", csvImport: "CSV import", applyTemplate: "Apply template",
    templates: "Templates", linkClient: "Link client", unlink: "Unlink", activate: "Activate", deactivate: "Deactivate",
    resetPassword: "Reset password", softDelete: "Soft delete", archive: "Archive",
    settings: "Settings", density: "Density", comfortable: "Comfortable", compact: "Compact",
    commandPaletteHint: "Press ⌘K to search", typeToSearch: "Type to search…",
    westernDigits: "Western digits (0-9)", arabicIndicDigits: "Arabic-Indic digits (٠-٩)", numberFormat: "Number format",
    filePreview: "File preview", closePreview: "Close preview", openExternally: "Open externally",
    visibleToClient: "Visible to client", hiddenFromClient: "Hidden from client", caption: "Caption",
    photoCaptionAr: "Caption in Arabic", photoCaptionEn: "Caption in English", takePhoto: "Take photo",
    issueNote: "Issue note (required)", issueReported: "Issue reported successfully",
    unitsExist: "A project with units cannot be deleted. Archive it instead.",
    lastSuperAdmin: "Cannot remove the last Super Admin.", fxRate: "Manual FX rate", paidOn: "Paid on",
    loading_: "Loading…", showMore: "Show more", showing: "Showing", of: "of",
    projects_: "Projects", units_: "Units", stagesTasks: "Stages & Tasks", snags_: "Snag items",
    blueprints_: "Blueprints", payments_: "Payments", links: "Client links", users_: "Users",
    photos_: "Site photos", settings_: "Settings", contentDesc: "Full content management without touching the database.",
  },
} as const;

export type TranslationKey = keyof (typeof dictionary)["en"];

type LanguageContextValue = {
  language: Language;
  dir: "rtl" | "ltr";
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
  setOverrides: (overrides: LabelOverrides) => void;
  localize: (ar: string | null | undefined, en: string | null | undefined) => string;
};

export type LabelOverrides = { ar?: Record<string, string>; en?: Record<string, string> };

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>("ar");
  const [hydrated, setHydrated] = useState(false);
  const [overrides, setOverrides] = useState<LabelOverrides>({});

  useEffect(() => {
    const saved = window.localStorage.getItem("mad-language");
    if (saved === "en" || saved === "ar") setLanguageState(saved);
    setHydrated(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.body.dataset["language"] = language;
  }, [language]);

  const value = useMemo<LanguageContextValue>(() => ({
    language,
    dir: language === "ar" ? "rtl" : "ltr",
    setLanguage: (next) => {
      setLanguageState(next);
      window.localStorage.setItem("mad-language", next);
    },
    toggleLanguage: () => {
      const next = language === "ar" ? "en" : "ar";
      setLanguageState(next);
      window.localStorage.setItem("mad-language", next);
    },
    t: (key) => { const custom = overrides[language]?.[key]; return typeof custom === "string" && custom.trim() ? custom : dictionary[language][key]; },
    setOverrides,
    localize: (ar, en) => (language === "ar" ? ar || en || "" : en || ar || ""),
  }), [language, overrides]);

  return <LanguageContext.Provider value={value}><div className={hydrated ? "min-h-screen" : "min-h-screen opacity-0"}>{children}</div></LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}

export const translationKeys = Object.keys(dictionary.en) as TranslationKey[];
export const defaultLabel = (language: Language, key: TranslationKey): string => dictionary[language][key];

export const roleLabels: Record<string, { ar: string; en: string }> = {
  super_admin: { ar: "مدير النظام", en: "Super Admin" },
  accountant: { ar: "محاسب", en: "Accountant" },
  engineering_supervisor: { ar: "مشرف هندسي", en: "Engineering Supervisor" },
  site_engineer: { ar: "مهندس موقع", en: "Site Engineer" },
  contractor: { ar: "مقاول", en: "Contractor" },
  craftsman: { ar: "فني", en: "Craftsman" },
  client: { ar: "عميل", en: "Client" },
};
