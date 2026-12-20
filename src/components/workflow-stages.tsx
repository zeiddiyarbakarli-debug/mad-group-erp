import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, CirclePlus, ListChecks, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/format";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProgressBar, StatusBadge } from "./erp";

type Stage = Database["public"]["Tables"]["stages"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
export type StageWithTasks = Stage & { tasks: Task[] };
type TaskStatus = Database["public"]["Enums"]["task_status"];

export function WorkflowStages({ stages, projectId, unitId, kind, canManage, queryKey, profiles = [] }: { stages: StageWithTasks[]; projectId: string; unitId?: string; kind: "construction" | "finishing"; canManage: boolean; queryKey: readonly unknown[]; profiles?: { id: string; full_name: string; full_name_ar: string | null }[] }) {
  const { t, language, localize } = useLanguage();
  const queryClient = useQueryClient();
  const [stageOpen, setStageOpen] = useState(false);
  const [taskStage, setTaskStage] = useState<StageWithTasks | null>(null);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [dueDate, setDueDate] = useState("");
  const mutation = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: TaskStatus }) => {
      const { error } = await supabase.from("tasks").update({ status, completed_at: status === "done" ? new Date().toISOString() : null }).eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey }); toast.success(t("save")); },
    onError: () => toast.error(t("error")),
  });
  const assignMutation = useMutation({
    mutationFn: async ({ taskId, assigneeId }: { taskId: string; assigneeId: string | null }) => {
      const { error } = await supabase.from("tasks").update({ assignee_id: assigneeId }).eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey }); toast.success(t("save")); },
    onError: () => toast.error(t("error")),
  });
  const createStage = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("stages").insert({ project_id: projectId, unit_id: unitId ?? null, kind, name_ar: nameAr, name_en: nameEn, sort_order: stages.length + 1, due_date: dueDate || null });
      if (error) throw error;
    }, onSuccess: () => { void queryClient.invalidateQueries({ queryKey }); setStageOpen(false); setNameAr(""); setNameEn(""); toast.success(t("save")); }, onError: () => toast.error(t("error")),
  });
  const createTask = useMutation({
    mutationFn: async () => {
      if (!taskStage) return;
      const { error } = await supabase.from("tasks").insert({ stage_id: taskStage.id, title_ar: nameAr, title_en: nameEn, due_date: dueDate || null, sort_order: taskStage.tasks.length + 1 });
      if (error) throw error;
    }, onSuccess: () => { void queryClient.invalidateQueries({ queryKey }); setTaskStage(null); setNameAr(""); setNameEn(""); toast.success(t("save")); }, onError: () => toast.error(t("error")),
  });
  const submitStage = (event: FormEvent) => { event.preventDefault(); createStage.mutate(); };
  const submitTask = (event: FormEvent) => { event.preventDefault(); createTask.mutate(); };

  const profileName = (id: string) => {
    const profile = profiles.find((item) => item.id === id);
    return profile ? localize(profile.full_name_ar, profile.full_name) : null;
  };
  return <>
    <div className="card-surface overflow-hidden">
      <div className="flex items-center justify-between border-b px-5 py-4"><div className="flex items-center gap-2"><ListChecks className="size-4 text-muted-foreground" /><h2 className="text-sm font-semibold">{kind === "construction" ? t("constructionStages") : t("finishingStages")}</h2></div>{canManage && <Button variant="outline" size="sm" onClick={() => { setNameAr(""); setNameEn(""); setStageOpen(true); }}><Plus className="size-4" />{t("addStage")}</Button>}</div>
      <Accordion type="multiple" defaultValue={stages.slice(0, 2).map((stage) => stage.id)} className="px-5">
        {stages.map((stage, index) => <AccordionItem key={stage.id} value={stage.id} className="border-b last:border-0">
          <AccordionTrigger className="py-5 hover:no-underline"><div className="flex min-w-0 flex-1 items-center gap-4 text-start"><span className="numeric flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">{String(index + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><p className="truncate text-sm font-semibold">{localize(stage.name_ar, stage.name_en)}</p><span className="numeric me-3 text-xs font-semibold">{formatNumber(stage.completion_percentage, language)}%</span></div><div className="mt-2 me-3"><ProgressBar value={Number(stage.completion_percentage)} /></div></div></div></AccordionTrigger>
          <AccordionContent className="pb-5"><div className="ms-0 space-y-2 sm:ms-12">
            {stage.tasks && [...stage.tasks].sort((a, b) => a.sort_order - b.sort_order).map((task) => <div key={task.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border bg-background/60 p-3 sm:flex sm:gap-4"><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{localize(task.title_ar, task.title_en)}</p><div className="mt-1.5 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground"><span className="flex items-center gap-1"><CalendarDays className="size-3" />{formatDate(task.due_date, language)}</span><span className="flex items-center gap-1"><UserRound className="size-3" />{task.assignee_id ? (profileName(task.assignee_id) ?? t("unassigned")) : t("unassigned")}</span></div></div><div className="flex items-center gap-2"><StatusBadge status={task.status} /><Select value={task.status} onValueChange={(value) => mutation.mutate({ taskId: task.id, status: value as TaskStatus })}><SelectTrigger className="h-8 w-[130px] text-xs" aria-label={t("updateStatus")}><SelectValue /></SelectTrigger><SelectContent>{(["pending", "in_progress", "done", "issue"] as TaskStatus[]).map((status) => <SelectItem key={status} value={status}><StatusBadge status={status} /></SelectItem>)}</SelectContent></Select>{canManage && <Select value={task.assignee_id ?? "_none"} onValueChange={(value) => assignMutation.mutate({ taskId: task.id, assigneeId: value === "_none" ? null : value })}><SelectTrigger className="h-8 w-[120px] text-xs" aria-label={t("assignee")}><SelectValue placeholder={t("unassigned")} /></SelectTrigger><SelectContent><SelectItem value="_none">{t("unassigned")}</SelectItem>{profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{localize(profile.full_name_ar, profile.full_name)}</SelectItem>)}</SelectContent></Select>}</div></div>)}
            {canManage && <Button variant="ghost" size="sm" className="mt-2 text-muted-foreground" onClick={() => { setNameAr(""); setNameEn(""); setTaskStage(stage); }}><CirclePlus className="size-4" />{t("addTask")}</Button>}
          </div></AccordionContent>
        </AccordionItem>)}
      </Accordion>
    </div>
    <Dialog open={stageOpen} onOpenChange={setStageOpen}><DialogContent><DialogHeader><DialogTitle>{t("addStage")}</DialogTitle><DialogDescription>{kind === "construction" ? t("constructionStages") : t("finishingStages")}</DialogDescription></DialogHeader><form onSubmit={submitStage} className="space-y-4"><NameFields nameAr={nameAr} nameEn={nameEn} setNameAr={setNameAr} setNameEn={setNameEn} stage /><div className="space-y-2"><Label>{t("dueDate")}</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div><FormActions saving={createStage.isPending} onCancel={() => setStageOpen(false)} /></form></DialogContent></Dialog>
    <Dialog open={!!taskStage} onOpenChange={(open) => !open && setTaskStage(null)}><DialogContent><DialogHeader><DialogTitle>{t("addTask")}</DialogTitle><DialogDescription>{taskStage ? localize(taskStage.name_ar, taskStage.name_en) : ""}</DialogDescription></DialogHeader><form onSubmit={submitTask} className="space-y-4"><NameFields nameAr={nameAr} nameEn={nameEn} setNameAr={setNameAr} setNameEn={setNameEn} /><div className="space-y-2"><Label>{t("dueDate")}</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div><FormActions saving={createTask.isPending} onCancel={() => setTaskStage(null)} /></form></DialogContent></Dialog>
  </>;
}

function NameFields({ nameAr, nameEn, setNameAr, setNameEn, stage = false }: { nameAr: string; nameEn: string; setNameAr: (value: string) => void; setNameEn: (value: string) => void; stage?: boolean }) {
  const { t } = useLanguage();
  return <><div className="space-y-2"><Label>{stage ? t("stageNameAr") : t("taskNameAr")}</Label><Input required maxLength={120} dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} /></div><div className="space-y-2"><Label>{stage ? t("stageNameEn") : t("taskNameEn")}</Label><Input required maxLength={120} dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} /></div></>;
}
function FormActions({ saving, onCancel }: { saving: boolean; onCancel: () => void }) {
  const { t } = useLanguage();
  return <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>{t("cancel")}</Button><Button type="submit" disabled={saving}>{saving ? t("saving") : t("save")}</Button></div>;
}
