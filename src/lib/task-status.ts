import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { errorKey } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";

export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type PendingUpdate = {
  status: TaskStatus;
  note?: string;
  state: "sending" | "waiting" | "failed";
};

/**
 * Sends task status changes and keeps unsent ones in memory only. An update counts as saved
 * only after the backend confirms it; while offline it waits and retries when the connection returns.
 */
export function useTaskStatus(invalidate: readonly string[]) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const [pending, setPending] = useState<Record<string, PendingUpdate>>({});
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const keysRef = useRef(invalidate);
  keysRef.current = invalidate;

  const send = useCallback(
    async (taskId: string, status: TaskStatus, note?: string) => {
      const entry = (state: PendingUpdate["state"]): PendingUpdate => ({
        status,
        state,
        ...(note ? { note } : {}),
      });
      setPending((current) => ({ ...current, [taskId]: entry("sending") }));
      const { error } = await supabase.rpc("update_task_status", {
        _task_id: taskId,
        _status: status,
        ...(note ? { _note: note } : {}),
      });
      if (error) {
        const key = errorKey(error);
        const offline = key === "errNetwork";
        setPending((current) => ({ ...current, [taskId]: entry(offline ? "waiting" : "failed") }));
        toast.error(t(offline ? "pendingSync" : key));
        return false;
      }
      setPending((current) => {
        const next = { ...current };
        delete next[taskId];
        return next;
      });
      keysRef.current.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
      toast.success(t(status === "issue" ? "issueReported" : "saved"));
      return true;
    },
    [queryClient, t],
  );

  const retry = useCallback(
    (taskId: string) => {
      const entry = pendingRef.current[taskId];
      if (entry) void send(taskId, entry.status, entry.note);
    },
    [send],
  );

  useEffect(() => {
    const onOnline = () =>
      Object.entries(pendingRef.current).forEach(([taskId, entry]) => {
        if (entry.state === "waiting") void send(taskId, entry.status, entry.note);
      });
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [send]);

  return { pending, send, retry };
}
