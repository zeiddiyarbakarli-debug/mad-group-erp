import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/auth";

const keysByTable: Record<string, readonly string[]> = {
  projects: ["dashboard", "development", "admin"],
  units: ["dashboard", "development", "finishing", "portal", "field", "admin"],
  stages: ["dashboard", "development", "finishing", "portal", "field", "admin"],
  tasks: ["dashboard", "development", "finishing", "portal", "field", "admin"],
  task_activity: ["task-activity"],
  payments: ["dashboard", "portal", "admin"],
  blueprints: ["dashboard", "finishing", "portal", "admin"],
  blueprint_comments: ["blueprint-comments"],
  change_orders: ["dashboard", "portal"],
  snag_items: ["dashboard", "finishing", "field", "admin"],
  site_photos: ["finishing", "portal", "field", "admin"],
  unit_clients: ["development", "portal", "admin"],
  notifications: ["notifications"],
};

export const queryKeysFor = (table: string): readonly string[] => keysByTable[table] ?? [];

/** Each role listens only to the tables its screens show. */
export function tablesFor(role: AppRole): string[] {
  if (role === "client")
    return [
      "units",
      "stages",
      "tasks",
      "payments",
      "blueprints",
      "blueprint_comments",
      "change_orders",
      "site_photos",
      "unit_clients",
      "notifications",
    ];
  if (role === "contractor" || role === "craftsman")
    return ["tasks", "stages", "task_activity", "snag_items", "site_photos", "notifications"];
  return Object.keys(keysByTable);
}

/**
 * One live channel per signed-in user. A change only rings a doorbell: the screen then
 * re-reads through the normal access rules, so a live event never grants access by itself.
 */
export function useRealtimeSync(userId: string | undefined, role: AppRole | null) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId || !role) return;
    const tables = tablesFor(role);
    const queued = new Set<string>();
    let timer: number | undefined;
    const flush = () => {
      queued.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
      queued.clear();
      timer = undefined;
    };
    const ring = (table: string) => {
      queryKeysFor(table).forEach((key) => queued.add(key));
      if (timer === undefined) timer = window.setTimeout(flush, 400);
    };
    const channel = supabase.channel(`erp-${userId}-${Math.random().toString(36).slice(2)}`);
    for (const table of tables) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          ...(table === "notifications" ? { filter: `recipient_id=eq.${userId}` } : {}),
        },
        () => ring(table),
      );
    }
    let joined = false;
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (joined) tables.forEach(ring); // reconnect: missed events are not replayed
      joined = true;
    });
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, userId, role]);
}
