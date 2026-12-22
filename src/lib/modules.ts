import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type AppRole } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";

/** Modules a Super Admin can hide from a role. The database enforces the same list. */
export const RESOURCES = [
  "ledger",
  "change_orders",
  "quotations",
  "finishing_studio",
  "payouts",
  "crm",
  "suppliers",
  "materials",
  "labor",
  "petty_cash",
  "legal",
  "costs",
] as const;
export type Resource = (typeof RESOURCES)[number];
export const OVERRIDABLE_ROLES: AppRole[] = [
  "accountant",
  "engineering_supervisor",
  "site_engineer",
  "contractor",
  "craftsman",
  "client",
];

export type OverrideRow = { role: AppRole; resource: string; action: string; allowed: boolean };

/** An override can only take a module away, and never from a Super Admin. */
export function resourceHidden(
  role: AppRole | null,
  resource: string | undefined,
  overrides: readonly OverrideRow[],
) {
  if (!resource || !role || role === "super_admin") return false;
  return overrides.some(
    (row) => row.role === role && row.resource === resource && row.action === "view" && !row.allowed,
  );
}

export function useOverrides() {
  const { role, user } = useAuth();
  const query = useQuery({
    queryKey: ["overrides", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("permission_overrides")
        .select("role,resource,action,allowed");
      if (error) throw error;
      return data as OverrideRow[];
    },
  });
  return {
    overrides: query.data ?? [],
    hidden: (resource: string | undefined) => resourceHidden(role, resource, query.data ?? []),
  };
}

const sharedKeys = ["admin", "dashboard", "portal", "field", "modules", "notifications"];

/** Runs a backend action, shows the outcome and refreshes every screen that may show the change. */
export function useRpc() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return async (name: string, args: Record<string, unknown>, quiet = false): Promise<unknown> => {
    const { data, error } = await supabase.rpc(name as never, args as never);
    if (error) {
      toast.error(t(errorKey(error)));
      throw error;
    }
    for (const key of sharedKeys) void queryClient.invalidateQueries({ queryKey: [key] });
    if (!quiet) toast.success(t("saved"));
    return data;
  };
}

/** Projects and units for pickers and labels. */
export function useLookups() {
  const { localize } = useLanguage();
  const query = useQuery({
    queryKey: ["modules", "lookups"],
    staleTime: 60_000,
    queryFn: async () => {
      const [projects, units] = await Promise.all([
        supabase.from("projects").select("id,code,name_ar,name_en").is("archived_at", null).order("code"),
        supabase
          .from("units")
          .select("id,project_id,unit_number,area_sqm")
          .is("archived_at", null)
          .order("unit_number"),
      ]);
      if (projects.error) throw projects.error;
      if (units.error) throw units.error;
      return { projects: projects.data, units: units.data };
    },
  });
  const projects = query.data?.projects ?? [];
  const units = query.data?.units ?? [];
  return {
    projects,
    units,
    projectOptions: projects.map((item) => ({
      value: item.id,
      label: `${item.code} · ${localize(item.name_ar, item.name_en)}`,
    })),
    unitOptions: units.map((item) => ({ value: item.id, label: item.unit_number })),
    projectLabel: (id: string | null | undefined) => {
      const item = projects.find((entry) => entry.id === id);
      return item ? localize(item.name_ar, item.name_en) : "—";
    },
    unitLabel: (id: string | null | undefined) =>
      units.find((entry) => entry.id === id)?.unit_number ?? "—",
  };
}

/** Names for a list of people, through the function that only returns display names. */
export async function loadNames(ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map<string, string>();
  const { data, error } = await supabase.rpc("display_names", { _ids: unique });
  if (error) throw error;
  return new Map((data ?? []).map((row) => [row.id, row.full_name]));
}
