import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, HardHat } from "lucide-react";
import { toast } from "sonner";
import { getFieldData } from "@/lib/erp-data";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";

type TaskStatus = Database["public"]["Enums"]["task_status"];
export const Route = createFileRoute("/_authenticated/field")({
  head: () => ({ meta: [{ title: "Field Tasks | MAD Group" }, { name: "description", content: "Mobile field task status updates." }, { property: "og:title", content: "MAD Group Field Tasks" }, { property: "og:description", content: "Assigned site work and status updates." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: FieldPage,
});
function FieldPage() {
  const { t, language, localize } = useLanguage();
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["field", user?.id], queryFn: () => getFieldData(user!.id, role === "site_engineer"), enabled: !!user });
  const mutation = useMutation({ mutationFn: async ({ id, status }: { id: string; status: TaskStatus }) => { const { error } = await supabase.from("tasks").update({ status, completed_at: status === "done" ? new Date().toISOString() : null }).eq("id", id); if (error) throw error; }, onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["field"] }); void queryClient.invalidateQueries({ queryKey: ["finishing"] }); }, onError: () => toast.error(t("error")) });
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState retry={() => void query.refetch()} />;
  return <><PageHeader eyebrow="FIELD · 04" title={role === "site_engineer" ? t("allTasks") : t("myTasks")} description={t("updateStatus")} /><div className="space-y-3">{query.data.tasks.length === 0 ? <div className="card-surface"><EmptyState title={t("noTasks")} /></div> : query.data.tasks.map((task) => { const joined = task.stages; const stage = Array.isArray(joined) ? joined[0] : joined; const unit = query.data.units.find((item) => item.id === stage?.unit_id); return <article key={task.id} className="card-surface p-4"><div className="flex items-start gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted"><HardHat className="size-4" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">{localize(task.title_ar, task.title_en)}</h2><StatusBadge status={task.status} /></div><p className="numeric mt-1 text-xs text-muted-foreground">{unit?.unit_number ?? "—"}</p><p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground"><CalendarDays className="size-3" />{formatDate(task.due_date, language)}</p></div></div><div className="mt-4 grid grid-cols-3 gap-2">{(["in_progress", "done", "issue"] as TaskStatus[]).map((status) => <Button key={status} size="sm" variant={task.status === status ? "default" : "outline"} disabled={mutation.isPending} onClick={() => mutation.mutate({ id: task.id, status })}>{status === "in_progress" ? t("inProgress") : status === "done" ? t("done") : t("issue")}</Button>)}</div></article>; })}</div></>;
}
