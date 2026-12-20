import { supabase } from "@/integrations/supabase/client";
import type { Assignee } from "@/components/stage-task-editors";
import type { StageWithTasks } from "@/components/workflow-stages";

function throwOnError(error: { message: string } | null) {
  if (error) throw error;
}

/** People who may be given tasks: active site engineers, contractors and craftsmen only. */
export async function getAssignees(): Promise<Assignee[]> {
  const { data, error } = await supabase.rpc("assignable_users");
  throwOnError(error);
  return data ?? [];
}

export async function getDevelopmentData() {
  const [projects, units, stages, links, profiles, assignees] = await Promise.all([
    supabase.from("projects").select("*").is("archived_at", null).order("code"),
    supabase.from("units").select("*").is("archived_at", null).order("unit_number"),
    supabase
      .from("stages")
      .select("*,tasks(*)")
      .eq("kind", "construction")
      .is("unit_id", null)
      .order("sort_order"),
    supabase.from("unit_clients").select("*"),
    supabase.from("profiles").select("id,full_name,full_name_ar"),
    getAssignees(),
  ]);
  [projects, units, stages, links, profiles].forEach((result) => throwOnError(result.error));
  return {
    projects: projects.data ?? [],
    units: units.data ?? [],
    stages: (stages.data ?? []) as StageWithTasks[],
    links: links.data ?? [],
    profiles: profiles.data ?? [],
    assignees,
  };
}

export async function getFinishingData() {
  const [units, stages, snags, blueprints, photos, assignees] = await Promise.all([
    supabase
      .from("units")
      .select("*,projects(*)")
      .eq("status", "sold")
      .is("archived_at", null)
      .order("unit_number"),
    supabase.from("stages").select("*,tasks(*)").eq("kind", "finishing").order("sort_order"),
    supabase
      .from("snag_items")
      .select("*")
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase.from("blueprints").select("*").order("created_at", { ascending: false }),
    supabase.from("site_photos").select("*").order("taken_at", { ascending: false }).limit(200),
    getAssignees(),
  ]);
  [units, stages, snags, blueprints, photos].forEach((result) => throwOnError(result.error));
  return {
    units: units.data ?? [],
    stages: (stages.data ?? []) as StageWithTasks[],
    snags: snags.data ?? [],
    blueprints: blueprints.data ?? [],
    photos: photos.data ?? [],
    assignees,
  };
}

/** Field users only ever receive the tasks assigned to them; the backend enforces the same rule. */
export async function getFieldData(userId: string) {
  const [tasks, snags, units, photos] = await Promise.all([
    supabase
      .from("tasks")
      .select("*,stages!inner(*,projects(name_ar,name_en))")
      .eq("assignee_id", userId)
      .order("due_date", { nullsFirst: false }),
    supabase
      .from("snag_items")
      .select("*")
      .eq("assignee_id", userId)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("units")
      .select("id,unit_number,project_id,status")
      .is("archived_at", null)
      .order("unit_number"),
    supabase
      .from("site_photos")
      .select("*")
      .eq("uploaded_by", userId)
      .order("taken_at", { ascending: false })
      .limit(24),
  ]);
  [tasks, snags, units, photos].forEach((result) => throwOnError(result.error));
  return {
    tasks: tasks.data ?? [],
    snags: snags.data ?? [],
    units: units.data ?? [],
    photos: photos.data ?? [],
  };
}

export async function getClientPortalData(clientId: string) {
  const link = await supabase
    .from("unit_clients")
    .select("*")
    .eq("client_id", clientId)
    .maybeSingle();
  throwOnError(link.error);
  if (!link.data) return null;
  const unitId = link.data.unit_id;
  const [unit, stages, payments, photos, blueprints, changes] = await Promise.all([
    supabase.from("units").select("*,projects(*)").eq("id", unitId).single(),
    supabase
      .from("stages")
      .select("*")
      .eq("unit_id", unitId)
      .eq("kind", "finishing")
      .order("sort_order"),
    supabase
      .from("payments_status")
      .select("*")
      .eq("unit_id", unitId)
      .neq("status", "cancelled")
      .order("due_date"),
    supabase
      .from("site_photos")
      .select("*")
      .eq("unit_id", unitId)
      .eq("is_client_visible", true)
      .order("taken_at", { ascending: false })
      .limit(60),
    supabase
      .from("blueprints")
      .select("*")
      .eq("unit_id", unitId)
      .order("created_at", { ascending: false }),
    supabase
      .from("change_orders")
      .select("*")
      .eq("unit_id", unitId)
      .order("created_at", { ascending: false }),
  ]);
  [unit, stages, payments, photos, blueprints, changes].forEach((result) =>
    throwOnError(result.error),
  );
  return {
    unit: unit.data,
    stages: stages.data ?? [],
    payments: payments.data ?? [],
    photos: photos.data ?? [],
    blueprints: blueprints.data ?? [],
    changes: changes.data ?? [],
  };
}
