import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  AlarmClock,
  CalendarDays,
  Check,
  CloudOff,
  HardHat,
  History,
  ListChecks,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { getFieldData } from "@/lib/erp-data";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatNumber, todayIso } from "@/lib/format";
import { useTaskStatus, type TaskStatus } from "@/lib/task-status";
import { EmptyState, ErrorState, PageHeader, PageSkeleton, StatusBadge } from "@/components/erp";
import { IssueDialog, TaskHistory } from "@/components/issue-dialog";
import { PhotoGallery } from "@/components/photo-gallery";
import { SitePhotoUpload } from "@/components/site-photo-upload";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/field")({
  head: () => ({
    meta: [
      { title: "Field Tasks | MAD Group" },
      { name: "description", content: "Mobile field task status updates." },
      { property: "og:title", content: "MAD Group Field Tasks" },
      { property: "og:description", content: "Assigned site work and status updates." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FieldPage,
});

const actions: TaskStatus[] = ["in_progress", "done", "issue"];

function FieldPage() {
  const { t, language, localize } = useLanguage();
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["field", user?.id],
    queryFn: () => getFieldData(user!.id),
    enabled: !!user,
  });
  const status = useTaskStatus(["field", "finishing", "dashboard"]);
  const [issueTask, setIssueTask] = useState<{ id: string; title: string } | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const snagMutation = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: string }) => {
      const { error } = await supabase.from("snag_items").update({ status: next }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["field"] });
      toast.success(t("saved"));
    },
    onError: (error) => toast.error(t(errorKey(error))),
  });
  if (query.isLoading) return <PageSkeleton cards={4} />;
  if (query.isError || !query.data)
    return <ErrorState retry={() => void query.refetch()} error={query.error} />;
  const data = query.data;
  const today = todayIso();
  const openTasks = data.tasks.filter((task) => task.status !== "done");
  const summary = [
    { label: t("assignedTasks"), value: openTasks.length, icon: ListChecks },
    {
      label: t("dueToday"),
      value: openTasks.filter((task) => task.due_date === today).length,
      icon: CalendarDays,
    },
    {
      label: t("overdueTasks"),
      value: openTasks.filter((task) => task.due_date && task.due_date < today).length,
      icon: AlarmClock,
    },
    {
      label: t("issues"),
      value: data.tasks.filter((task) => task.status === "issue").length,
      icon: TriangleAlert,
    },
  ];
  const canUpload = role === "site_engineer" || role === "craftsman";
  const unitOf = (unitId: string | null | undefined) =>
    data.units.find((item) => item.id === unitId);

  return (
    <div className="pb-6">
      <PageHeader
        title={t("myTasks")}
        description={t("fieldHint")}
        actions={
          canUpload ? (
            <SitePhotoUpload
              units={data.units}
              canPublish={role === "site_engineer"}
              variant="default"
            />
          ) : undefined
        }
      />
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="card-surface flex items-center gap-3 p-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
                <Icon className="size-4 text-muted-foreground" strokeWidth={1.7} />
              </div>
              <div className="min-w-0">
                <p className="numeric text-xl font-semibold">
                  {formatNumber(item.value, language)}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{item.label}</p>
              </div>
            </div>
          );
        })}
      </section>
      <div className="space-y-3">
        {data.tasks.length === 0 ? (
          <div className="card-surface">
            <EmptyState title={t("noTasks")} description={t("noTasksHint")} />
          </div>
        ) : (
          data.tasks.map((task) => {
            const stage = Array.isArray(task.stages) ? task.stages[0] : task.stages;
            const unit = unitOf(stage?.unit_id);
            const project = stage?.projects;
            const waiting = status.pending[task.id];
            const shown = waiting?.status ?? task.status;
            const late = task.status !== "done" && !!task.due_date && task.due_date < today;
            return (
              <article key={task.id} className="card-surface p-4">
                <div className="flex items-start gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">
                    <HardHat className="size-4" strokeWidth={1.7} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold">
                        {localize(task.title_ar, task.title_en)}
                      </h2>
                      <StatusBadge status={task.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {unit && (
                        <span className="numeric font-semibold text-foreground" dir="ltr">
                          {unit.unit_number}
                        </span>
                      )}
                      {unit && " · "}
                      {localize(project?.name_ar, project?.name_en)}
                      {stage && ` · ${localize(stage.name_ar, stage.name_en)}`}
                    </p>
                    <p
                      className={cn(
                        "mt-2 flex items-center gap-1 text-[11px]",
                        late ? "font-semibold text-destructive" : "text-muted-foreground",
                      )}
                    >
                      <CalendarDays className="size-3" />
                      {t("dueDate")}:{" "}
                      <span className="numeric">{formatDate(task.due_date, language)}</span>
                      {late && ` · ${t("overdueStatus")}`}
                    </p>
                    {task.description && (
                      <p className="mt-2 whitespace-pre-wrap rounded-md bg-muted p-2 text-xs leading-6">
                        {task.description}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {actions.map((next) => (
                    <Button
                      key={next}
                      className="min-h-11"
                      variant={shown === next ? "default" : "outline"}
                      disabled={waiting?.state === "sending" || (shown === next && !waiting)}
                      onClick={() => {
                        if (next === "issue")
                          setIssueTask({
                            id: task.id,
                            title: localize(task.title_ar, task.title_en),
                          });
                        else void status.send(task.id, next);
                      }}
                    >
                      {next === "done" && <Check className="size-4" />}
                      {t(next === "in_progress" ? "inProgress" : next)}
                    </Button>
                  ))}
                </div>
                {waiting && (
                  <div
                    className="mt-3 flex items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning-foreground"
                    role="status"
                  >
                    <span className="flex items-center gap-2">
                      <CloudOff className="size-4" />
                      {t(
                        waiting.state === "sending"
                          ? "saving"
                          : waiting.state === "waiting"
                            ? "pendingSync"
                            : "updateFailed",
                      )}
                    </span>
                    {waiting.state !== "sending" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-9"
                        onClick={() => status.retry(task.id)}
                      >
                        <RotateCcw className="size-3.5" />
                        {t("retry")}
                      </Button>
                    )}
                  </div>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 min-h-9 text-muted-foreground"
                  onClick={() => setHistoryOf(historyOf === task.id ? null : task.id)}
                  aria-expanded={historyOf === task.id}
                >
                  <History className="size-3.5" />
                  {t("progressHistory")}
                </Button>
                {historyOf === task.id && <TaskHistory taskId={task.id} />}
              </article>
            );
          })
        )}
      </div>
      {data.snags.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-semibold">{t("snags")}</h2>
          <div className="space-y-2">
            {data.snags.map((snag) => (
              <div key={snag.id} className="card-surface flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium">{localize(snag.title_ar, snag.title_en)}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    <span className="numeric" dir="ltr">
                      {unitOf(snag.unit_id)?.unit_number ?? "—"}
                    </span>{" "}
                    · <span className="numeric">{formatDate(snag.due_date, language)}</span>
                  </p>
                  {snag.description && (
                    <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                      {snag.description}
                    </p>
                  )}
                </div>
                <Button
                  variant={snag.status === "open" ? "default" : "outline"}
                  className="min-h-11 shrink-0"
                  disabled={snagMutation.isPending}
                  onClick={() =>
                    snagMutation.mutate({
                      id: snag.id,
                      next: snag.status === "open" ? "completed" : "open",
                    })
                  }
                >
                  {t(snag.status === "open" ? "markCompleted" : "reopen")}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      {canUpload && data.photos.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-semibold">{t("myUploads")}</h2>
          <PhotoGallery photos={data.photos} />
        </section>
      )}
      <IssueDialog
        task={issueTask}
        onClose={() => setIssueTask(null)}
        onSubmit={(taskId, note) => status.send(taskId, "issue", note)}
      />
    </div>
  );
}
