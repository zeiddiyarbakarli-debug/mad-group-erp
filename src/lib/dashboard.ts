import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/auth";
import { todayIso } from "@/lib/format";

/** Each role only asks for what it may see; anything else would be refused by the backend anyway. */
export async function getDashboardData(role: AppRole, userId: string) {
  const today = todayIso();
  const manager = role === "super_admin" || role === "engineering_supervisor";
  const finance = role === "super_admin" || role === "accountant";
  const admin = role === "super_admin";
  const engineer = role === "site_engineer";
  let taskQuery = supabase
    .from("tasks")
    .select(
      "id,title_ar,title_en,assignee_id,status,due_date,stages!inner(unit_id,name_ar,name_en)",
    )
    .neq("status", "done")
    .order("due_date", { nullsFirst: false })
    .limit(500);
  if (engineer) taskQuery = taskQuery.eq("assignee_id", userId);
  const [
    projects,
    units,
    cashFlow,
    payments,
    snags,
    blueprints,
    changes,
    tasks,
    stages,
    people,
    users,
    clients,
    activity,
  ] = await Promise.all([
    supabase.from("projects").select("*").is("archived_at", null).order("code"),
    supabase
      .from("units")
      .select("id,project_id,unit_number,status,completion_percentage")
      .is("archived_at", null),
    finance || manager ? supabase.from("dashboard_cash_flow").select("*").order("month") : null,
    finance
      ? supabase
          .from("payments_status")
          .select("id,unit_id,label_ar,label_en,amount,currency,due_date,paid_at,computed_status")
          .neq("status", "cancelled")
          .order("due_date")
          .limit(1000)
      : null,
    manager || engineer
      ? supabase
          .from("snag_items")
          .select("id", { count: "exact", head: true })
          .eq("status", "open")
          .is("archived_at", null)
      : null,
    manager
      ? supabase
          .from("blueprints")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .eq("is_current", true)
      : null,
    manager
      ? supabase
          .from("change_orders")
          .select("id", { count: "exact", head: true })
          .eq("workflow_status", "sent")
      : null,
    manager || engineer ? taskQuery : null,
    manager
      ? supabase
          .from("stages")
          .select("id,name_ar,name_en,completion_percentage,kind,unit_id")
          .lt("completion_percentage", 100)
          .order("completion_percentage", { ascending: false })
          .limit(6)
      : null,
    manager ? supabase.rpc("assignable_users") : null,
    admin
      ? supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("active", true)
          .is("deleted_at", null)
      : null,
    admin ? supabase.from("unit_clients").select("id", { count: "exact", head: true }) : null,
    admin
      ? supabase
          .from("audit_logs")
          .select("id,entity_type,action,actor_id,created_at")
          .order("created_at", { ascending: false })
          .limit(8)
      : null,
  ]);
  const failed = [
    projects,
    units,
    cashFlow,
    payments,
    snags,
    blueprints,
    changes,
    tasks,
    stages,
    people,
    users,
    clients,
    activity,
  ].find((result) => result?.error);
  if (failed?.error) throw failed.error;
  return {
    today,
    projects: projects.data ?? [],
    units: units.data ?? [],
    cashFlow: cashFlow?.data ?? [],
    payments: payments?.data ?? [],
    openSnags: snags?.count ?? 0,
    pendingBlueprints: blueprints?.count ?? 0,
    pendingChanges: changes?.count ?? 0,
    tasks: tasks?.data ?? [],
    stages: stages?.data ?? [],
    people: people?.data ?? [],
    userCount: users?.count ?? 0,
    clientCount: clients?.count ?? 0,
    activity: activity?.data ?? [],
  };
}
