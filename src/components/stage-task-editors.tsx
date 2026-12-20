import { z } from "zod";
import type { Row } from "@/lib/db";
import { optDate, optId, optText, posNum, req } from "@/lib/form-schema";
import { roleLabels, useLanguage } from "@/lib/i18n";
import { useCrud } from "@/lib/use-crud";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
import { EntityDrawer, type Field } from "@/components/admin/entity-drawer";

export type Assignee = { id: string; full_name: string; full_name_ar: string | null; role: string };
type Stage = Row<"stages">;
type Task = Row<"tasks">;

const stageSchema = z.object({
  name_ar: req(120),
  name_en: req(120),
  weight: posNum,
  start_date: optDate,
  due_date: optDate,
});
const taskSchema = z.object({
  title_ar: req(160),
  title_en: req(160),
  description: optText(1000),
  completion_weight: posNum,
  assignee_id: optId,
  due_date: optDate,
});

export function StageEditor({
  open,
  onOpenChange,
  stage,
  scope,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stage: Stage | null;
  scope: {
    projectId: string;
    unitId: string | null;
    kind: "construction" | "finishing";
    nextOrder: number;
  };
}) {
  const { t } = useLanguage();
  const crud = useCrud("stages");
  const fields: Field[] = [
    { name: "name_ar", label: "stageNameAr", dir: "rtl", section: "secNames" },
    { name: "name_en", label: "stageNameEn", dir: "ltr", section: "secNames" },
    {
      name: "weight",
      label: "stageWeight",
      type: "number",
      half: true,
      section: "secPlanning",
      hint: "weightHint",
    },
    { name: "start_date", label: "startDate", type: "date", half: true, section: "secPlanning" },
    { name: "due_date", label: "dueDate", type: "date", half: true, section: "secPlanning" },
  ];
  const save = async (values: Record<string, unknown>) => {
    try {
      if (stage) await crud.update.mutateAsync({ id: stage.id, values });
      else
        await crud.create.mutateAsync({
          ...values,
          project_id: scope.projectId,
          unit_id: scope.unitId,
          kind: scope.kind,
          sort_order: scope.nextOrder,
        });
      onOpenChange(false);
    } catch {
      /* toast shown by useCrud */
    }
  };
  return (
    <EntityDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={stage ? t("editStage") : t("addStage")}
      fields={fields}
      schema={stageSchema}
      saving={crud.saving}
      onSubmit={save}
      defaults={{
        name_ar: stage?.name_ar ?? "",
        name_en: stage?.name_en ?? "",
        weight: stage?.weight ?? 1,
        start_date: stage?.start_date ?? "",
        due_date: stage?.due_date ?? "",
      }}
    />
  );
}

export function TaskEditor({
  open,
  onOpenChange,
  task,
  stageId,
  nextOrder,
  assignees,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: Task | null;
  stageId: string;
  nextOrder: number;
  assignees: Assignee[];
}) {
  const { t, language, localize } = useLanguage();
  const crud = useCrud("tasks");
  const fields: Field[] = [
    { name: "title_ar", label: "taskNameAr", dir: "rtl", section: "secNames" },
    { name: "title_en", label: "taskNameEn", dir: "ltr", section: "secNames" },
    { name: "description", label: "instructions", type: "textarea", section: "secNames" },
    {
      name: "assignee_id",
      label: "assignee",
      type: "select",
      optional: true,
      section: "secPlanning",
      options: assignees.map((person) => ({
        value: person.id,
        label: `${localize(person.full_name_ar, person.full_name)} · ${roleLabels[person.role]?.[language] ?? ""}`,
      })),
    },
    {
      name: "completion_weight",
      label: "taskWeight",
      type: "number",
      half: true,
      section: "secPlanning",
      hint: "weightHint",
    },
    { name: "due_date", label: "dueDate", type: "date", half: true, section: "secPlanning" },
  ];
  const save = async (values: Record<string, unknown>) => {
    try {
      if (task) await crud.update.mutateAsync({ id: task.id, values });
      else await crud.create.mutateAsync({ ...values, stage_id: stageId, sort_order: nextOrder });
      onOpenChange(false);
    } catch {
      /* toast shown by useCrud */
    }
  };
  return (
    <EntityDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={task ? t("editTask") : t("addTask")}
      fields={fields}
      schema={taskSchema}
      saving={crud.saving}
      onSubmit={save}
      defaults={{
        title_ar: task?.title_ar ?? "",
        title_en: task?.title_en ?? "",
        description: task?.description ?? "",
        completion_weight: task?.completion_weight ?? 1,
        assignee_id: task?.assignee_id ?? null,
        due_date: task?.due_date ?? "",
      }}
    />
  );
}

export type RemoveTarget = {
  type: "stage" | "task";
  id: string;
  label: string;
  taskCount?: number;
};
export function RemoveStageTask({
  target,
  onClose,
}: {
  target: RemoveTarget | null;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const stages = useCrud("stages");
  const tasks = useCrud("tasks");
  const confirm = async () => {
    if (!target) return;
    try {
      await (target.type === "stage" ? stages : tasks).remove.mutateAsync(target.id);
      onClose();
    } catch {
      /* toast shown */
    }
  };
  return (
    <ConfirmDrawer
      open={!!target}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`${t("delete")} · ${target?.label ?? ""}`}
      description={t("confirmDeleteDescription")}
      consequences={
        target?.type === "stage"
          ? [
              `${t("stageDeleteTasks")} (${target.taskCount ?? 0})`,
              t("stageDeleteBlocked"),
              t("progressRecalculated"),
            ]
          : [t("taskDeleteHistory"), t("progressRecalculated")]
      }
      onConfirm={() => void confirm()}
      pending={stages.removing || tasks.removing}
    />
  );
}
