import { supabase } from "@/integrations/supabase/client";

export async function getDashboardData() {
  const [projects, units, cashFlow, overdue, snags, changes] = await Promise.all([
    supabase.from("projects").select("*").order("code"),
    supabase.from("units").select("id,project_id,unit_number,status,completion_percentage"),
    supabase.from("dashboard_cash_flow").select("*").order("month"),
    supabase.from("payments").select("id,amount,currency", { count: "exact" }).eq("status", "overdue"),
    supabase.from("snag_items").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("change_orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const results = [projects, units, cashFlow, overdue, snags, changes];
  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;
  return {
    projects: projects.data ?? [], units: units.data ?? [], cashFlow: cashFlow.data ?? [],
    overdue: overdue.data ?? [], overdueCount: overdue.count ?? 0,
    openSnags: snags.count ?? 0, pendingChanges: changes.count ?? 0,
  };
}
