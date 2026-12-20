import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutTemplate, ListTree, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { errorKey, type Row } from "@/lib/db";
import { getAssignees } from "@/lib/erp-data";
import { oneOf, optPosNum, optText, posNum, req } from "@/lib/form-schema";
import { formatNumber } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { useCrud } from "@/lib/use-crud";
import { templatePreview, type TemplateStage } from "@/lib/workflow";
import { AdminCrud } from "@/components/admin/admin-crud";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { EmptyState, ErrorState, ListSkeleton, StatusBadge } from "@/components/erp";
import { WorkflowStages, type StageWithTasks } from "@/components/workflow-stages";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/admin/stages")({ component: StagesTab });

type Template = Row<"stage_templates">;
type TemplateStageRow = Row<"stage_template_stages"> & {
  stage_template_tasks: Row<"stage_template_tasks">[];
};
const templateSchema = z.object({
  name_ar: req(120),
  name_en: req(120),
  kind: oneOf(["construction", "finishing"]),
  description: optText(500),
});
const tStageSchema = z.object({
  name_ar: req(120),
  name_en: req(120),
  weight: posNum,
  default_duration_days: optPosNum,
});
const tTaskSchema = z.object({ title_ar: req(160), title_en: req(160), completion_weight: posNum });

async function loadTemplateStages(templateId: string) {
  const { data, error } = await supabase
    .from("stage_template_stages")
    .select("*,stage_template_tasks(*)")
    .eq("template_id", templateId)
    .order("sort_order");
  if (error) throw error;
  return data as TemplateStageRow[];
}
const toPreview = (rows: TemplateStageRow[]): TemplateStage[] =>
  rows.map((row) => ({
    name_ar: row.name_ar,
    name_en: row.name_en,
    weight: Number(row.weight),
    tasks: [...row.stage_template_tasks]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((task) => ({
        title_ar: task.title_ar,
        title_en: task.title_en,
        completion_weight: Number(task.completion_weight),
      })),
  }));

function TemplateEditor({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const { t, language, localize } = useLanguage();
  const stages = useCrud("stage_template_stages");
  const tasks = useCrud("stage_template_tasks");
  const [stageForm, setStageForm] = useState<{ row: TemplateStageRow | null } | null>(null);
  const [taskForm, setTaskForm] = useState<{
    row: Row<"stage_template_tasks"> | null;
    stage: TemplateStageRow;
  } | null>(null);
  const [removing, setRemoving] = useState<{
    kind: "stage" | "task";
    id: string;
    label: string;
  } | null>(null);
  const query = useQuery({
    queryKey: ["admin", "template-stages", template?.id],
    enabled: !!template,
    queryFn: () => loadTemplateStages(template!.id),
  });
  const rows = query.data ?? [];
  const preview = templatePreview([], toPreview(rows));
  const saveStage = async (values: Record<string, unknown>) => {
    try {
      if (stageForm?.row) await stages.update.mutateAsync({ id: stageForm.row.id, values });
      else
        await stages.create.mutateAsync({
          ...values,
          template_id: template!.id,
          sort_order: rows.length + 1,
        });
      setStageForm(null);
    } catch {
      /* toast shown */
    }
  };
  const saveTask = async (values: Record<string, unknown>) => {
    if (!taskForm) return;
    try {
      if (taskForm.row) await tasks.update.mutateAsync({ id: taskForm.row.id, values });
      else
        await tasks.create.mutateAsync({
          ...values,
          template_stage_id: taskForm.stage.id,
          sort_order: taskForm.stage.stage_template_tasks.length + 1,
        });
      setTaskForm(null);
    } catch {
      /* toast shown */
    }
  };
  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await (removing.kind === "stage" ? stages : tasks).remove.mutateAsync(removing.id);
      setRemoving(null);
    } catch {
      /* toast shown */
    }
  };
  return (
    <>
      <Dialog
        open={!!template}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {template ? localize(template.name_ar, template.name_en) : ""}
            </DialogTitle>
            <DialogDescription>{t("templateContentHint")}</DialogDescription>
          </DialogHeader>
          {query.isLoading ? (
            <ListSkeleton rows={3} />
          ) : query.isError ? (
            <ErrorState retry={() => void query.refetch()} error={query.error} />
          ) : (
            <div className="space-y-3">
              {rows.length === 0 && <EmptyState title={t("errTemplateEmpty")} />}
              {rows.map((stage, index) => (
                <div key={stage.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">
                        {localize(stage.name_ar, stage.name_en)}
                      </p>
                      <p className="numeric mt-0.5 text-[11px] text-muted-foreground">
                        {t("weightShare")}{" "}
                        {formatNumber(preview.stages[index]?.share ?? 0, language, 1)}%
                        {stage.default_duration_days
                          ? ` · ${formatNumber(stage.default_duration_days, language)} ${t("days")}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={t("edit")}
                        title={t("edit")}
                        onClick={() => setStageForm({ row: stage })}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-destructive hover:text-destructive"
                        aria-label={t("delete")}
                        title={t("delete")}
                        onClick={() =>
                          setRemoving({
                            kind: "stage",
                            id: stage.id,
                            label: localize(stage.name_ar, stage.name_en),
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {[...stage.stage_template_tasks]
                      .sort((a, b) => a.sort_order - b.sort_order)
                      .map((task) => (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-2 rounded bg-muted px-2 py-1 text-[11px]"
                        >
                          <span className="min-w-0 truncate">
                            {localize(task.title_ar, task.title_en)}
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            <span className="numeric text-muted-foreground">
                              {formatNumber(task.completion_weight, language, 2)}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={t("edit")}
                              onClick={() => setTaskForm({ row: task, stage })}
                            >
                              <Pencil className="size-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-destructive hover:text-destructive"
                              aria-label={t("delete")}
                              onClick={() =>
                                setRemoving({
                                  kind: "task",
                                  id: task.id,
                                  label: localize(task.title_ar, task.title_en),
                                })
                              }
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </span>
                        </li>
                      ))}
                  </ul>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2 text-muted-foreground"
                    onClick={() => setTaskForm({ row: null, stage })}
                  >
                    <Plus className="size-3.5" />
                    {t("addTask")}
                  </Button>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => setStageForm({ row: null })}>
                <Plus className="size-4" />
                {t("addStage")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <EntityDrawer
        open={!!stageForm}
        onOpenChange={(open) => {
          if (!open) setStageForm(null);
        }}
        title={stageForm?.row ? t("editStage") : t("addStage")}
        schema={tStageSchema}
        saving={stages.saving}
        onSubmit={saveStage}
        fields={[
          { name: "name_ar", label: "stageNameAr", dir: "rtl" },
          { name: "name_en", label: "stageNameEn", dir: "ltr" },
          { name: "weight", label: "stageWeight", type: "number", half: true, hint: "weightHint" },
          {
            name: "default_duration_days",
            label: "defaultDuration",
            type: "number",
            step: "1",
            half: true,
          },
        ]}
        defaults={{
          name_ar: stageForm?.row?.name_ar ?? "",
          name_en: stageForm?.row?.name_en ?? "",
          weight: stageForm?.row?.weight ?? 1,
          default_duration_days: stageForm?.row?.default_duration_days ?? "",
        }}
      />
      <EntityDrawer
        open={!!taskForm}
        onOpenChange={(open) => {
          if (!open) setTaskForm(null);
        }}
        title={taskForm?.row ? t("editTask") : t("addTask")}
        schema={tTaskSchema}
        saving={tasks.saving}
        onSubmit={saveTask}
        fields={[
          { name: "title_ar", label: "taskNameAr", dir: "rtl" },
          { name: "title_en", label: "taskNameEn", dir: "ltr" },
          {
            name: "completion_weight",
            label: "taskWeight",
            type: "number",
            half: true,
            hint: "weightHint",
          },
        ]}
        defaults={{
          title_ar: taskForm?.row?.title_ar ?? "",
          title_en: taskForm?.row?.title_en ?? "",
          completion_weight: taskForm?.row?.completion_weight ?? 1,
        }}
      />
      <ConfirmDrawer
        open={!!removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`${t("delete")} · ${removing?.label ?? ""}`}
        description={t("confirmDeleteDescription")}
        onConfirm={() => void confirmRemove()}
        pending={stages.removing || tasks.removing}
      />
    </>
  );
}

function ApplyTemplate({
  open,
  onClose,
  kind,
  projectId,
  unitId,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  kind: "construction" | "finishing";
  projectId: string;
  unitId: string | null;
  existing: StageWithTasks[];
}) {
  const { t, language, localize } = useLanguage();
  const queryClient = useQueryClient();
  const [templateId, setTemplateId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const templates = useQuery({
    queryKey: ["admin", "templates", kind],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stage_templates")
        .select("*")
        .eq("kind", kind)
        .eq("active", true)
        .order("name_en");
      if (error) throw error;
      return data;
    },
  });
  const stages = useQuery({
    queryKey: ["admin", "template-stages", templateId],
    enabled: open && !!templateId,
    queryFn: () => loadTemplateStages(templateId),
  });
  const preview = stages.data
    ? templatePreview(
        existing.map((stage) => Number(stage.weight)),
        toPreview(stages.data),
      )
    : null;
  const needsConfirm = existing.length > 0;
  const apply = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("apply_stage_template", {
      _template_id: templateId,
      _project_id: projectId,
      ...(unitId ? { _unit_id: unitId } : {}),
    });
    setBusy(false);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    for (const key of ["admin", "finishing", "development", "dashboard", "portal"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(t("saved"));
    setConfirmed(false);
    setTemplateId("");
    onClose();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("applyTemplate")}</DialogTitle>
          <DialogDescription>{t("applyTemplateHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>{t("templates")}</Label>
            <Select
              value={templateId}
              onValueChange={(value) => {
                setTemplateId(value);
                setConfirmed(false);
              }}
            >
              <SelectTrigger aria-label={t("templates")}>
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {(templates.data ?? []).map((template) => (
                  <SelectItem key={template.id} value={template.id}>
                    {localize(template.name_ar, template.name_en)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {templates.data?.length === 0 && (
              <p className="text-xs text-muted-foreground">{t("noTemplates")}</p>
            )}
          </div>
          {stages.isLoading && templateId && <ListSkeleton rows={3} />}
          {preview && (
            <div className="space-y-2" aria-live="polite">
              <p className="text-xs font-semibold">{t("preview")}</p>
              {needsConfirm && (
                <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning-foreground">
                  {t("templateExistingNote")}{" "}
                  <span className="numeric font-semibold">
                    {formatNumber(preview.existingShare, language, 1)}%
                  </span>
                </p>
              )}
              {!preview.valid && (
                <p className="text-xs text-destructive" role="alert">
                  {t("errTemplateEmpty")}
                </p>
              )}
              {preview.stages.map((stage, index) => (
                <div key={`${stage.name_en}-${index}`} className="rounded-md border p-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="font-semibold">{localize(stage.name_ar, stage.name_en)}</span>
                    <span className="numeric text-muted-foreground">
                      {t("weightShare")} {formatNumber(stage.share, language, 1)}%
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 text-[11px] text-muted-foreground">
                    {stage.tasks.map((task, position) => (
                      <li
                        key={`${task.title_en}-${position}`}
                        className="flex justify-between gap-3"
                      >
                        <span>{localize(task.title_ar, task.title_en)}</span>
                        <span className="numeric">
                          {formatNumber(stage.taskShares[position] ?? 0, language, 1)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {needsConfirm && (
                <label className="flex min-h-11 items-center gap-3 rounded-md border px-3 text-xs">
                  <Switch checked={confirmed} onCheckedChange={setConfirmed} />
                  {t("templateConfirm")}
                </label>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              {t("cancel")}
            </Button>
            <Button
              disabled={busy || !preview?.valid || (needsConfirm && !confirmed)}
              onClick={() => void apply()}
            >
              {busy ? t("saving") : t("applyTemplate")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StagesTab() {
  const { t, localize } = useLanguage();
  const [projectId, setProjectId] = useState("");
  const [kind, setKind] = useState<"construction" | "finishing">("construction");
  const [unitId, setUnitId] = useState("");
  const [applyOpen, setApplyOpen] = useState(false);
  const [view, setView] = useState<"stages" | "templates">("stages");
  const [editing, setEditing] = useState<Template | null>(null);
  const lookups = useQuery({
    queryKey: ["admin", "stage-lookups"],
    queryFn: async () => {
      const [projects, units, assignees] = await Promise.all([
        supabase.from("projects").select("id,name_ar,name_en,code").order("code"),
        supabase.from("units").select("id,unit_number,project_id").order("unit_number"),
        getAssignees(),
      ]);
      if (projects.error) throw projects.error;
      if (units.error) throw units.error;
      return { projects: projects.data, units: units.data, assignees };
    },
  });
  const project =
    lookups.data?.projects.find((item) => item.id === projectId) ?? lookups.data?.projects[0];
  const units = (lookups.data?.units ?? []).filter((unit) => unit.project_id === project?.id);
  const unit =
    kind === "finishing" ? (units.find((item) => item.id === unitId) ?? units[0]) : undefined;
  const scopeReady = !!project && (kind === "construction" || !!unit);
  const stages = useQuery({
    queryKey: ["admin", "stages", project?.id, kind, unit?.id],
    enabled: scopeReady,
    queryFn: async () => {
      let query = supabase
        .from("stages")
        .select("*,tasks(*)")
        .eq("project_id", project!.id)
        .eq("kind", kind)
        .order("sort_order");
      query = unit ? query.eq("unit_id", unit.id) : query.is("unit_id", null);
      const { data, error } = await query;
      if (error) throw error;
      return data as StageWithTasks[];
    },
  });
  if (lookups.isLoading)
    return (
      <div className="card-surface">
        <ListSkeleton />
      </div>
    );
  if (lookups.isError)
    return <ErrorState retry={() => void lookups.refetch()} error={lookups.error} />;
  return (
    <>
      <div
        className="mb-4 flex gap-1 rounded-md border bg-muted p-1 sm:w-fit"
        role="group"
        aria-label={t("stagesTasks")}
      >
        {(["stages", "templates"] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={view === item}
            onClick={() => setView(item)}
            className={`flex min-h-9 flex-1 items-center justify-center gap-2 rounded px-4 text-xs font-medium ${view === item ? "bg-card shadow-sm" : "text-muted-foreground"}`}
          >
            {item === "stages" ? (
              <ListTree className="size-3.5" />
            ) : (
              <LayoutTemplate className="size-3.5" />
            )}
            {t(item === "stages" ? "stagesTasks" : "templates")}
          </button>
        ))}
      </div>
      {view === "stages" ? (
        <>
          <div className="card-surface mb-4 flex flex-wrap items-end gap-3 p-4">
            <div className="space-y-1.5">
              <Label>{t("project")}</Label>
              <Select value={project?.id ?? ""} onValueChange={setProjectId}>
                <SelectTrigger className="h-9 w-[220px] text-xs" aria-label={t("project")}>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {lookups.data?.projects.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {localize(item.name_ar, item.name_en)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t("stageKind")}</Label>
              <Select
                value={kind}
                onValueChange={(value) => setKind(value as "construction" | "finishing")}
              >
                <SelectTrigger className="h-9 w-[170px] text-xs" aria-label={t("stageKind")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="construction">{t("constructionStages")}</SelectItem>
                  <SelectItem value="finishing">{t("finishingStages")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {kind === "finishing" && (
              <div className="space-y-1.5">
                <Label>{t("unit")}</Label>
                <Select value={unit?.id ?? ""} onValueChange={setUnitId}>
                  <SelectTrigger
                    className="numeric h-9 w-[150px] text-xs"
                    dir="ltr"
                    aria-label={t("unit")}
                  >
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        <span className="numeric">{item.unit_number}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              className="ms-auto h-9"
              disabled={!scopeReady}
              onClick={() => setApplyOpen(true)}
            >
              <LayoutTemplate className="size-4" />
              {t("applyTemplate")}
            </Button>
          </div>
          {!scopeReady ? (
            <div className="card-surface">
              <EmptyState title={t(project ? "errUnitRequired" : "noProjects")} />
            </div>
          ) : stages.isLoading ? (
            <div className="card-surface">
              <ListSkeleton />
            </div>
          ) : stages.isError ? (
            <ErrorState retry={() => void stages.refetch()} error={stages.error} />
          ) : (
            <WorkflowStages
              stages={stages.data ?? []}
              projectId={project!.id}
              {...(unit ? { unitId: unit.id } : {})}
              kind={kind}
              canManage
              invalidate={["admin", "development", "finishing", "dashboard", "portal", "field"]}
              assignees={lookups.data?.assignees ?? []}
            />
          )}
          {scopeReady && (
            <ApplyTemplate
              open={applyOpen}
              onClose={() => setApplyOpen(false)}
              kind={kind}
              projectId={project!.id}
              unitId={unit?.id ?? null}
              existing={stages.data ?? []}
            />
          )}
        </>
      ) : (
        <>
          <AdminCrud<Template>
            table="stage_templates"
            queryKey={["templates-all"]}
            title={t("templates")}
            load={async () => {
              const { data, error } = await supabase
                .from("stage_templates")
                .select("*")
                .order("name_en");
              if (error) throw error;
              return data;
            }}
            search={(row) => `${row.name_ar} ${row.name_en}`}
            columns={[
              {
                key: "name",
                header: t("name"),
                cell: (row) => (
                  <span className="font-medium">{localize(row.name_ar, row.name_en)}</span>
                ),
                sort: (row) => localize(row.name_ar, row.name_en),
              },
              {
                key: "kind",
                header: t("stageKind"),
                cell: (row) =>
                  t(row.kind === "construction" ? "constructionStages" : "finishingStages"),
                sort: (row) => row.kind,
              },
              {
                key: "active",
                header: t("status"),
                cell: (row) => <StatusBadge status={row.active ? "active" : "inactive"} />,
              },
            ]}
            fields={[
              { name: "name_ar", label: "nameAr", dir: "rtl" },
              { name: "name_en", label: "nameEn", dir: "ltr" },
              {
                name: "kind",
                label: "stageKind",
                type: "select",
                options: [
                  { value: "construction", label: t("constructionStages") },
                  { value: "finishing", label: t("finishingStages") },
                ],
              },
              { name: "description", label: "description", type: "textarea" },
            ]}
            schema={templateSchema}
            defaults={(row) => ({
              name_ar: row?.name_ar ?? "",
              name_en: row?.name_en ?? "",
              kind: row?.kind ?? "finishing",
              description: row?.description ?? "",
            })}
            menu={[{ label: t("templateContent"), icon: ListTree, onSelect: setEditing }]}
          />
          <TemplateEditor template={editing} onClose={() => setEditing(null)} />
        </>
      )}
    </>
  );
}
