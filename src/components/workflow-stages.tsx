import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpDown,
  CalendarDays,
  CirclePlus,
  CloudOff,
  History,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey, type Row } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/format";
import { useTaskStatus, type TaskStatus } from "@/lib/task-status";
import { weightShares } from "@/lib/workflow";
import { ReorderDialog } from "@/components/admin/reorder-list";
import { IssueDialog, TaskHistory } from "@/components/issue-dialog";
import {
  RemoveStageTask,
  StageEditor,
  TaskEditor,
  type Assignee,
  type RemoveTarget,
} from "@/components/stage-task-editors";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ProgressBar, StatusBadge } from "./erp";

type Stage = Row<"stages">;
type Task = Row<"tasks">;
export type StageWithTasks = Stage & { tasks: Task[] };
const statuses: TaskStatus[] = ["pending", "in_progress", "done", "issue"];

export function WorkflowStages({
  stages,
  projectId,
  unitId,
  kind,
  canManage,
  invalidate,
  assignees,
}: {
  stages: StageWithTasks[];
  projectId: string;
  unitId?: string;
  kind: "construction" | "finishing";
  canManage: boolean;
  invalidate: readonly string[];
  assignees: Assignee[];
}) {
  const { t, language, localize } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const status = useTaskStatus(invalidate);
  const [issueTask, setIssueTask] = useState<{ id: string; title: string } | null>(null);
  const [stageForm, setStageForm] = useState<{ stage: Stage | null } | null>(null);
  const [taskForm, setTaskForm] = useState<{ task: Task | null; stage: StageWithTasks } | null>(
    null,
  );
  const [removing, setRemoving] = useState<RemoveTarget | null>(null);
  const [reorder, setReorder] = useState<{ stage: StageWithTasks | null } | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const saveOrder = useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.all(
        ids.map((id, index) =>
          reorder?.stage
            ? supabase
                .from("tasks")
                .update({ sort_order: index + 1 })
                .eq("id", id)
            : supabase
                .from("stages")
                .update({ sort_order: index + 1 })
                .eq("id", id),
        ),
      );
      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;
    },
    onSuccess: () => {
      invalidate.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
      setReorder(null);
      toast.success(t("saved"));
    },
    onError: (error) => toast.error(t(errorKey(error))),
  });
  const shares = weightShares(stages.map((stage) => Number(stage.weight)));
  const nameOf = (id: string | null) => {
    const person = assignees.find((item) => item.id === id);
    return person ? localize(person.full_name_ar, person.full_name) : id ? "—" : t("unassigned");
  };
  const sorted = (stage: StageWithTasks) =>
    [...stage.tasks].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <>
      <div className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <ListChecks className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">
              {kind === "construction" ? t("constructionStages") : t("finishingStages")}
            </h2>
          </div>
          {canManage && (
            <div className="flex gap-2">
              {stages.length > 1 && (
                <Button variant="ghost" size="sm" onClick={() => setReorder({ stage: null })}>
                  <ArrowUpDown className="size-4" />
                  {t("reorder")}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setStageForm({ stage: null })}>
                <Plus className="size-4" />
                {t("addStage")}
              </Button>
            </div>
          )}
        </div>
        {stages.length === 0 ? (
          <EmptyState
            title={t("noStages")}
            {...(canManage ? { description: t("noStagesHint") } : {})}
          />
        ) : (
          <Accordion
            type="multiple"
            defaultValue={stages.slice(0, 2).map((stage) => stage.id)}
            className="px-5"
          >
            {stages.map((stage, index) => (
              <AccordionItem key={stage.id} value={stage.id} className="border-b last:border-0">
                <AccordionTrigger className="py-5 hover:no-underline">
                  <div className="flex min-w-0 flex-1 items-center gap-4 text-start">
                    <span className="numeric flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-semibold">
                          {localize(stage.name_ar, stage.name_en)}
                        </p>
                        <span className="numeric me-3 shrink-0 text-[11px] text-muted-foreground">
                          {t("weightShare")} {formatNumber(shares[index] ?? 0, language, 1)}%
                        </span>
                      </div>
                      <div className="mt-2 me-3">
                        <ProgressBar value={Number(stage.completion_percentage)} />
                      </div>
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pb-5">
                  <div className="ms-0 space-y-2 sm:ms-12">
                    {canManage && (
                      <div className="flex flex-wrap gap-1 pb-1">
                        <Button variant="ghost" size="sm" onClick={() => setStageForm({ stage })}>
                          <Pencil className="size-3.5" />
                          {t("editStage")}
                        </Button>
                        {stage.tasks.length > 1 && (
                          <Button variant="ghost" size="sm" onClick={() => setReorder({ stage })}>
                            <ArrowUpDown className="size-3.5" />
                            {t("reorder")}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setRemoving({
                              type: "stage",
                              id: stage.id,
                              label: localize(stage.name_ar, stage.name_en),
                              taskCount: stage.tasks.length,
                            })
                          }
                        >
                          <Trash2 className="size-3.5" />
                          {t("delete")}
                        </Button>
                      </div>
                    )}
                    {stage.tasks.length === 0 && (
                      <p className="py-3 text-xs text-muted-foreground">{t("noTasks")}</p>
                    )}
                    {sorted(stage).map((task) => {
                      const waiting = status.pending[task.id];
                      const mayUpdate = canManage || task.assignee_id === user?.id;
                      return (
                        <div key={task.id} className="rounded-md border bg-background/60 p-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium sm:truncate">
                                {localize(task.title_ar, task.title_en)}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                                <span className="flex items-center gap-1">
                                  <CalendarDays className="size-3" />
                                  {formatDate(task.due_date, language)}
                                </span>
                                <span className="flex items-center gap-1">
                                  <UserRound className="size-3" />
                                  {nameOf(task.assignee_id)}
                                </span>
                                <span className="numeric">
                                  {t("taskWeight")}:{" "}
                                  {formatNumber(task.completion_weight, language, 2)}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                              {mayUpdate ? (
                                <Select
                                  value={waiting?.status ?? task.status}
                                  disabled={waiting?.state === "sending"}
                                  onValueChange={(value) => {
                                    if (value === "issue")
                                      setIssueTask({
                                        id: task.id,
                                        title: localize(task.title_ar, task.title_en),
                                      });
                                    else void status.send(task.id, value as TaskStatus);
                                  }}
                                >
                                  <SelectTrigger
                                    className="h-9 w-[150px] text-xs"
                                    aria-label={t("updateStatus")}
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {statuses.map((item) => (
                                      <SelectItem key={item} value={item}>
                                        <StatusBadge status={item} />
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <StatusBadge status={task.status} />
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                onClick={() => setHistoryOf(historyOf === task.id ? null : task.id)}
                                aria-label={t("progressHistory")}
                                title={t("progressHistory")}
                                aria-expanded={historyOf === task.id}
                              >
                                <History className="size-3.5" />
                              </Button>
                              {canManage && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8"
                                    onClick={() => setTaskForm({ task, stage })}
                                    aria-label={t("editTask")}
                                    title={t("editTask")}
                                  >
                                    <Pencil className="size-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 text-muted-foreground hover:text-destructive"
                                    onClick={() =>
                                      setRemoving({
                                        type: "task",
                                        id: task.id,
                                        label: localize(task.title_ar, task.title_en),
                                      })
                                    }
                                    aria-label={t("delete")}
                                    title={t("delete")}
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                          {waiting && waiting.state !== "sending" && (
                            <div
                              className="mt-2 flex items-center justify-between gap-2 rounded border border-warning/40 bg-warning/10 px-2 py-1.5 text-[11px] text-warning-foreground"
                              role="status"
                            >
                              <span className="flex items-center gap-1.5">
                                <CloudOff className="size-3.5" />
                                {t(waiting.state === "waiting" ? "pendingSync" : "updateFailed")}
                              </span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-[11px]"
                                onClick={() => status.retry(task.id)}
                              >
                                <RotateCcw className="size-3" />
                                {t("retry")}
                              </Button>
                            </div>
                          )}
                          {historyOf === task.id && <TaskHistory taskId={task.id} />}
                        </div>
                      );
                    })}
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-2 text-muted-foreground"
                        onClick={() => setTaskForm({ task: null, stage })}
                      >
                        <CirclePlus className="size-4" />
                        {t("addTask")}
                      </Button>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </div>
      <IssueDialog
        task={issueTask}
        onClose={() => setIssueTask(null)}
        onSubmit={(taskId, note) => status.send(taskId, "issue", note)}
      />
      <StageEditor
        open={!!stageForm}
        onOpenChange={(open) => {
          if (!open) setStageForm(null);
        }}
        stage={stageForm?.stage ?? null}
        scope={{ projectId, unitId: unitId ?? null, kind, nextOrder: stages.length + 1 }}
      />
      <TaskEditor
        open={!!taskForm}
        onOpenChange={(open) => {
          if (!open) setTaskForm(null);
        }}
        task={taskForm?.task ?? null}
        stageId={taskForm?.stage.id ?? ""}
        nextOrder={(taskForm?.stage.tasks.length ?? 0) + 1}
        assignees={assignees}
      />
      <RemoveStageTask target={removing} onClose={() => setRemoving(null)} />
      <ReorderDialog
        open={!!reorder}
        onOpenChange={(open) => {
          if (!open) setReorder(null);
        }}
        title={t("reorder")}
        saving={saveOrder.isPending}
        onSave={(ids) => saveOrder.mutate(ids)}
        items={
          reorder?.stage
            ? sorted(reorder.stage).map((task) => ({
                id: task.id,
                label: localize(task.title_ar, task.title_en),
              }))
            : stages.map((stage) => ({
                id: stage.id,
                label: localize(stage.name_ar, stage.name_en),
                hint: `${formatNumber(stage.completion_percentage, language)}%`,
              }))
        }
      />
    </>
  );
}
