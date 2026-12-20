import { z } from "zod";

const id = z.string().uuid();
const rows = <T extends z.ZodRawShape>(shape: T) => z.array(z.object(shape).passthrough());

/** Shape of an exported configuration file. Anything else is refused before it reaches the database. */
export const configSchema = z.object({
  version: z.literal(1),
  created_at: z.string().optional(),
  settings: rows({ key: z.string().min(1), value: z.unknown(), is_public: z.boolean() }).optional(),
  stage_templates: rows({
    id,
    name_ar: z.string().min(1),
    name_en: z.string().min(1),
    kind: z.enum(["construction", "finishing"]),
  }).optional(),
  stage_template_stages: rows({ id, template_id: id, name_ar: z.string(), name_en: z.string() }).optional(),
  stage_template_tasks: rows({ id, template_stage_id: id, title_ar: z.string(), title_en: z.string() }).optional(),
  boq_categories: rows({ id, name_ar: z.string().min(1), name_en: z.string().min(1) }).optional(),
  boq_options: rows({ id, category_id: id, name_ar: z.string().min(1), name_en: z.string().min(1) }).optional(),
  boq_option_costs: rows({
    option_id: id,
    cost_usd: z.number().nonnegative().nullable(),
    cost_syp: z.number().nonnegative().nullable(),
  }).optional(),
  payment_schedule_templates: rows({
    id,
    name_ar: z.string().min(1),
    name_en: z.string().min(1),
    milestones: z.array(z.object({ percent: z.number() }).passthrough()),
  }).optional(),
  permission_overrides: rows({
    role: z.enum(["accountant", "engineering_supervisor", "site_engineer", "contractor", "craftsman", "client"]),
    resource: z.string().min(1),
    action: z.string().min(1),
    allowed: z.boolean(),
  }).optional(),
});
export type ConfigDocument = z.infer<typeof configSchema>;

export const CONFIG_SECTIONS = [
  "settings",
  "stage_templates",
  "stage_template_stages",
  "stage_template_tasks",
  "boq_categories",
  "boq_options",
  "boq_option_costs",
  "payment_schedule_templates",
  "permission_overrides",
] as const;
export type ConfigSection = (typeof CONFIG_SECTIONS)[number];
export type SectionDiff = { section: ConfigSection; added: number; changed: number; removed: number; same: number };

const keyOf = (section: ConfigSection, row: Record<string, unknown>) =>
  section === "settings"
    ? String(row["key"])
    : section === "boq_option_costs"
      ? String(row["option_id"])
      : section === "permission_overrides"
        ? `${String(row["role"])}|${String(row["resource"])}|${String(row["action"])}`
        : String(row["id"]);

const stable = (value: unknown): string =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? `{${Object.keys(value as object)
        .sort()
        .map((key) => `${key}:${stable((value as Record<string, unknown>)[key])}`)
        .join(",")}}`
    : Array.isArray(value)
      ? `[${value.map(stable).join(",")}]`
      : JSON.stringify(value ?? null);

/** Dry run: what applying a configuration file would add, change or switch off, without touching anything. Sections missing from the file are left alone. */
export function diffConfig(current: ConfigDocument, incoming: ConfigDocument): SectionDiff[] {
  const result: SectionDiff[] = [];
  for (const section of CONFIG_SECTIONS) {
    const next = incoming[section] as Record<string, unknown>[] | undefined;
    if (!next) continue;
    const now = new Map(
      ((current[section] ?? []) as Record<string, unknown>[]).map((row) => [keyOf(section, row), stable(row)]),
    );
    const diff: SectionDiff = { section, added: 0, changed: 0, removed: 0, same: 0 };
    const seen = new Set<string>();
    for (const row of next) {
      const key = keyOf(section, row);
      seen.add(key);
      const before = now.get(key);
      if (before === undefined) diff.added += 1;
      else if (before === stable(row)) diff.same += 1;
      else diff.changed += 1;
    }
    // Settings and costs are never removed by a restore; other sections switch off what the file does not list.
    if (section !== "settings" && section !== "boq_option_costs")
      for (const key of now.keys()) if (!seen.has(key)) diff.removed += 1;
    result.push(diff);
  }
  return result;
}
