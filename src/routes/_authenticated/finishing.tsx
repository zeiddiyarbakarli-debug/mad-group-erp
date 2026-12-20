import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Check, CheckCircle2, Download, FileUp, Paperclip, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { getFinishingData } from "@/lib/erp-data";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/format";
import { EmptyState, ErrorState, LoadingState, PageHeader, ProgressBar, StatusBadge } from "@/components/erp";
import { WorkflowStages } from "@/components/workflow-stages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/finishing")({
  validateSearch: z.object({ unit: z.string().optional() }),
  head: () => ({ meta: [
    { title: "Finishing & Workflows | MAD Group" }, { name: "description", content: "Finishing stages, snag resolution, and controlled blueprint versions." },
    { property: "og:title", content: "MAD Group Finishing Workflows" }, { property: "og:description", content: "Live finishing operations and quality control." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: FinishingPage,
});

function FinishingPage() {
  const { t, language, localize } = useLanguage();
  const { role, user } = useAuth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["finishing"], queryFn: getFinishingData });
  const [snagOpen, setSnagOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [description, setDescription] = useState("");
  const [assignee, setAssignee] = useState("");
  const [version, setVersion] = useState("V1");
  const [discipline, setDiscipline] = useState("Electrical");
  const [file, setFile] = useState<File | null>(null);
  const canManage = role === "super_admin" || role === "engineering_supervisor";
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["finishing"] }); void queryClient.invalidateQueries({ queryKey: ["dashboard"] }); };
  const snagMutation = useMutation({ mutationFn: async ({ id, status }: { id: string; status: string }) => { const { error } = await supabase.from("snag_items").update({ status, completed_at: status === "completed" ? new Date().toISOString() : null }).eq("id", id); if (error) throw error; }, onSuccess: refresh, onError: () => toast.error(t("error")) });
  const addSnag = useMutation({ mutationFn: async (unitId: string) => { const { error } = await supabase.from("snag_items").insert({ unit_id: unitId, title_ar: nameAr, title_en: nameEn, description: description || null, assignee_id: assignee || null, created_by: user?.id ?? null }); if (error) throw error; }, onSuccess: () => { refresh(); setSnagOpen(false); setNameAr(""); setNameEn(""); setDescription(""); toast.success(t("save")); }, onError: () => toast.error(t("error")) });
  const uploadBlueprint = useMutation({ mutationFn: async (unitId: string) => {
    if (!file || !user) throw new Error("File required");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${unitId}/${crypto.randomUUID()}-${safeName}`;
    const uploaded = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type });
    if (uploaded.error) throw uploaded.error;
    const { error } = await supabase.from("blueprints").insert({ unit_id: unitId, title_ar: nameAr, title_en: nameEn, discipline, version, file_name: file.name, file_path: path, mime_type: file.type, uploaded_by: user.id });
    if (error) { await supabase.storage.from("project-files").remove([path]); throw error; }
  }, onSuccess: () => { refresh(); setUploadOpen(false); setFile(null); setNameAr(""); setNameEn(""); toast.success(t("save")); }, onError: () => toast.error(t("error")) });
  const approvalMutation = useMutation({ mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" }) => { const { error } = await supabase.from("blueprints").update({ status, approved_at: status === "approved" ? new Date().toISOString() : null }).eq("id", id); if (error) throw error; }, onSuccess: refresh, onError: () => toast.error(t("error")) });

  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState retry={() => void query.refetch()} />;
  const data = query.data;
  const unit = data.units.find((item) => item.id === search.unit) ?? data.units[0];
  if (!unit) return <EmptyState title={t("empty")} />;
  const stages = data.stages.filter((stage) => stage.unit_id === unit.id);
  const snags = data.snags.filter((snag) => snag.unit_id === unit.id);
  const blueprints = data.blueprints.filter((blueprint) => blueprint.unit_id === unit.id);
  const profileName = (id: string | null) => {
    const profile = data.profiles.find((item) => item.id === id);
    return profile ? localize(profile.full_name_ar, profile.full_name) : t("unassigned");
  };
  const openFile = async (path: string) => {
    const { data: signed, error } = await supabase.storage.from("project-files").createSignedUrl(path, 60);
    if (error) toast.error(t("error")); else window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
  };

  return <>
    <PageHeader eyebrow="FINISHING · 03" title={t("finishing")} description={language === "ar" ? "تقدّم التشطيب والجودة والمخططات، منعكسة مباشرة في بوابة العميل." : "Finishing progress, quality, and drawings mirrored to the Client Portal."} actions={<Select value={unit.id} onValueChange={(value) => void navigate({ to: ".", search: { unit: value } })}><SelectTrigger className="numeric w-[190px] bg-card" dir="ltr"><SelectValue /></SelectTrigger><SelectContent>{data.units.map((item) => <SelectItem key={item.id} value={item.id}><span className="numeric">{item.unit_number}</span></SelectItem>)}</SelectContent></Select>} />
    <section className="card-surface mb-5 flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="numeric text-xl font-semibold" dir="ltr">{unit.unit_number}</p><p className="mt-1 text-xs text-muted-foreground">{localize(unit.projects?.name_ar, unit.projects?.name_en)} · <span className="numeric">{formatNumber(unit.area_sqm, language)} m²</span></p></div><div className="w-full sm:max-w-md"><div className="mb-2 flex items-center justify-between text-xs"><span className="text-muted-foreground">{t("completion")}</span><span className="numeric font-semibold">{formatNumber(unit.completion_percentage, language)}%</span></div><ProgressBar value={Number(unit.completion_percentage)} /></div></section>
    <WorkflowStages stages={stages} projectId={unit.project_id} unitId={unit.id} kind="finishing" canManage={canManage} queryKey={["finishing"]} profiles={data.profiles} />
    <section className="mt-5 grid gap-5 xl:grid-cols-2">
      <article className="card-surface overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-4"><div><h2 className="text-sm font-semibold">{t("snags")}</h2><p className="numeric mt-1 text-[10px] text-muted-foreground">{snags.filter((item) => item.status === "open").length} {t("open")}</p></div>{canManage && <Button variant="outline" size="sm" onClick={() => setSnagOpen(true)}><Plus className="size-4" />{t("addSnag")}</Button>}</div><div className="divide-y">{snags.length === 0 ? <EmptyState title={t("empty")} /> : snags.map((snag) => <div key={snag.id} className="flex items-start gap-3 p-4"><button onClick={() => snagMutation.mutate({ id: snag.id, status: snag.status === "open" ? "completed" : "open" })} className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border", snag.status === "completed" ? "border-success bg-success text-success-foreground" : "border-warning bg-warning/10 text-warning-foreground")} aria-label={snag.status === "open" ? t("completed") : t("open")}>{snag.status === "completed" ? <Check className="size-3.5" /> : <span className="size-1.5 rounded-full bg-warning" />}</button><div className="min-w-0 flex-1"><p className={cn("text-xs font-medium", snag.status === "completed" && "line-through opacity-60")}>{localize(snag.title_ar, snag.title_en)}</p>{snag.description && <p className="mt-1 text-[10px] leading-5 text-muted-foreground">{snag.description}</p>}<div className="mt-2 flex flex-wrap gap-3 text-[10px] text-muted-foreground"><span>{profileName(snag.assignee_id)}</span><span className="numeric">{formatDate(snag.due_date, language)}</span></div></div><StatusBadge status={snag.status} /></div>)}</div></article>
      <article className="card-surface overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-4"><div><h2 className="text-sm font-semibold">{t("blueprints")}</h2><p className="numeric mt-1 text-[10px] text-muted-foreground">{blueprints.length} {t("version")}</p></div>{canManage && <Button variant="outline" size="sm" onClick={() => setUploadOpen(true)}><Upload className="size-4" />{t("uploadBlueprint")}</Button>}</div><div className="divide-y">{blueprints.length === 0 ? <EmptyState title={t("empty")} /> : blueprints.map((blueprint) => <div key={blueprint.id} className="p-4"><div className="flex items-start gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted"><Paperclip className="size-4 text-muted-foreground" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-xs font-medium">{localize(blueprint.title_ar, blueprint.title_en)}</p><span className="numeric rounded bg-muted px-1.5 py-0.5 text-[9px] font-semibold">{blueprint.version}</span></div><p className="mt-1 text-[10px] text-muted-foreground">{blueprint.discipline} · {blueprint.file_name ?? t("noFile")}</p></div><StatusBadge status={blueprint.status} /></div><div className="mt-3 flex flex-wrap justify-end gap-2">{blueprint.file_path && <Button variant="ghost" size="sm" onClick={() => void openFile(blueprint.file_path!)}><Download className="size-3.5" />{t("download")}</Button>}{canManage && blueprint.status === "pending" && <><Button variant="ghost" size="sm" onClick={() => approvalMutation.mutate({ id: blueprint.id, status: "rejected" })}><X className="size-3.5" />{t("reject")}</Button><Button variant="outline" size="sm" onClick={() => approvalMutation.mutate({ id: blueprint.id, status: "approved" })}><CheckCircle2 className="size-3.5" />{t("approve")}</Button></>}</div></div>)}</div></article>
    </section>
    <Dialog open={snagOpen} onOpenChange={setSnagOpen}><DialogContent><DialogHeader><DialogTitle>{t("addSnag")}</DialogTitle><DialogDescription className="numeric">{unit.unit_number}</DialogDescription></DialogHeader><form onSubmit={(event: FormEvent) => { event.preventDefault(); addSnag.mutate(unit.id); }} className="space-y-4"><div className="space-y-2"><Label>{t("taskNameAr")}</Label><Input required dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} /></div><div className="space-y-2"><Label>{t("taskNameEn")}</Label><Input required dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} /></div><div className="space-y-2"><Label>{t("details")}</Label><Textarea maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} /></div><div className="space-y-2"><Label>{t("assignee")}</Label><Select value={assignee} onValueChange={setAssignee}><SelectTrigger><SelectValue placeholder={t("unassigned")} /></SelectTrigger><SelectContent>{data.profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{localize(profile.full_name_ar, profile.full_name)}</SelectItem>)}</SelectContent></Select></div><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSnagOpen(false)}>{t("cancel")}</Button><Button type="submit" disabled={addSnag.isPending}>{addSnag.isPending ? t("saving") : t("save")}</Button></div></form></DialogContent></Dialog>
    <Dialog open={uploadOpen} onOpenChange={setUploadOpen}><DialogContent><DialogHeader><DialogTitle>{t("uploadBlueprint")}</DialogTitle><DialogDescription className="numeric">{unit.unit_number}</DialogDescription></DialogHeader><form onSubmit={(event: FormEvent) => { event.preventDefault(); uploadBlueprint.mutate(unit.id); }} className="space-y-4"><div className="space-y-2"><Label>{t("taskNameAr")}</Label><Input required dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} /></div><div className="space-y-2"><Label>{t("taskNameEn")}</Label><Input required dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} /></div><div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label>{t("version")}</Label><Input required value={version} onChange={(e) => setVersion(e.target.value)} dir="ltr" /></div><div className="space-y-2"><Label>{t("discipline")}</Label><Input required value={discipline} onChange={(e) => setDiscipline(e.target.value)} dir="ltr" /></div></div><div className="space-y-2"><Label>{t("file")}</Label><Input type="file" required accept=".pdf,.png,.jpg,.jpeg,.svg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="pt-2" /><p className="text-[10px] text-muted-foreground">PDF, PNG, JPG, SVG · 25 MB</p></div><Button type="submit" className="w-full" disabled={uploadBlueprint.isPending}><FileUp className="size-4" />{uploadBlueprint.isPending ? t("saving") : t("upload")}</Button></form></DialogContent></Dialog>
  </>;
}
