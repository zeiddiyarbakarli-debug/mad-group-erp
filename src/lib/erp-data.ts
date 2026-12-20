import { supabase } from "@/integrations/supabase/client";
import type { StageWithTasks } from "@/components/workflow-stages";

function throwOnError(error: { message: string } | null) { if (error) throw new Error(error.message); }

export async function getDevelopmentData() {
  const [projects, units, stages, links, profiles] = await Promise.all([
    supabase.from("projects").select("*").order("code"),
    supabase.from("units").select("*").order("unit_number"),
    supabase.from("stages").select("*,tasks(*)").eq("kind", "construction").order("sort_order"),
    supabase.from("unit_clients").select("*"),
    supabase.from("profiles").select("id,full_name,full_name_ar"),
  ]);
  [projects, units, stages, links, profiles].forEach((result) => throwOnError(result.error));
  return { projects: projects.data ?? [], units: units.data ?? [], stages: (stages.data ?? []) as StageWithTasks[], links: links.data ?? [], profiles: profiles.data ?? [] };
}

export async function getFinishingData() {
  const [units, stages, snags, blueprints, profiles] = await Promise.all([
    supabase.from("units").select("*,projects(*)").eq("status", "sold").order("unit_number"),
    supabase.from("stages").select("*,tasks(*)").eq("kind", "finishing").order("sort_order"),
    supabase.from("snag_items").select("*").order("created_at", { ascending: false }),
    supabase.from("blueprints").select("*").order("created_at", { ascending: false }),
    supabase.from("profiles").select("id,full_name,full_name_ar"),
  ]);
  [units, stages, snags, blueprints, profiles].forEach((result) => throwOnError(result.error));
  return { units: units.data ?? [], stages: (stages.data ?? []) as StageWithTasks[], snags: snags.data ?? [], blueprints: blueprints.data ?? [], profiles: profiles.data ?? [] };
}

export async function getFieldData(userId: string, officeAccess: boolean) {
  let taskQuery = supabase.from("tasks").select("*,stages!inner(*)").order("due_date");
  if (!officeAccess) taskQuery = taskQuery.eq("assignee_id", userId);
  const [tasks, units, photos] = await Promise.all([
    taskQuery,
    supabase.from("units").select("*,projects(*)").order("unit_number"),
    supabase.from("site_photos").select("*").order("taken_at", { ascending: false }),
  ]);
  [tasks, units, photos].forEach((result) => throwOnError(result.error));
  return { tasks: tasks.data ?? [], units: units.data ?? [], photos: photos.data ?? [] };
}

export async function getClientPortalData(clientId: string) {
  const link = await supabase.from("unit_clients").select("*").eq("client_id", clientId).maybeSingle();
  throwOnError(link.error);
  if (!link.data) return null;
  const unitId = link.data.unit_id;
  const [unit, stages, payments, photos, blueprints, changes] = await Promise.all([
    supabase.from("units").select("*,projects(*)").eq("id", unitId).single(),
    supabase.from("stages").select("*").eq("unit_id", unitId).eq("kind", "finishing").order("sort_order"),
    supabase.from("payments").select("*").eq("unit_id", unitId).order("due_date"),
    supabase.from("site_photos").select("*").eq("unit_id", unitId).eq("is_client_visible", true).order("taken_at", { ascending: false }),
    supabase.from("blueprints").select("*").eq("unit_id", unitId).order("created_at", { ascending: false }),
    supabase.from("change_orders").select("*").eq("unit_id", unitId).order("created_at", { ascending: false }),
  ]);
  [unit, stages, payments, photos, blueprints, changes].forEach((result) => throwOnError(result.error));
  return { unit: unit.data, stages: stages.data ?? [], payments: payments.data ?? [], photos: photos.data ?? [], blueprints: blueprints.data ?? [], changes: changes.data ?? [] };
}
