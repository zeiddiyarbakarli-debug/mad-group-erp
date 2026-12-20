import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const NOTIFICATION_PAGE = 30;

export function useNotifications(userId: string | undefined, limit = NOTIFICATION_PAGE) {
  const queryClient = useQueryClient();
  // Time-based notices (overdue tasks, due installments) are produced when a session starts.
  useEffect(() => {
    if (!userId) return;
    void supabase
      .rpc("refresh_due_notifications")
      .then(() => queryClient.invalidateQueries({ queryKey: ["notifications"] }));
  }, [userId, queryClient]);

  const list = useQuery({
    queryKey: ["notifications", userId, limit],
    enabled: !!userId,
    queryFn: async () => {
      const [rows, unread] = await Promise.all([
        supabase
          .from("notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id")
          .limit(limit),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .is("read_at", null),
      ]);
      if (rows.error) throw rows.error;
      if (unread.error) throw unread.error;
      return { rows: rows.data, unread: unread.count ?? 0 };
    },
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const markAllRead = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .is("read_at", null);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  return { list, markRead, markAllRead };
}
