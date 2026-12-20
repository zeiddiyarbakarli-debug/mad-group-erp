import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import {
  Check,
  CheckCircle2,
  Eye,
  FileText,
  GitBranch,
  MessageSquare,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getFinishingData } from "@/lib/erp-data";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey, type Row } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/format";
import { BlueprintComments } from "@/components/blueprint-comments";
import { BlueprintUpload } from "@/components/blueprint-upload";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  StatusBadge,
} from "@/components/erp";
import { FilePreview, type PreviewFile } from "@/components/file-preview";
import { PhotoGallery } from "@/components/photo-gallery";
import { SitePhotoUpload } from "@/components/site-photo-upload";
import { WorkflowStages } from "@/components/workflow-stages";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/finishing")({
  validateSearch: z.object({ unit: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Finishing & Workflows | MAD Group" },
      {
        name: "description",
        content: "Finishing stages, snag resolution, and controlled blueprint versions.",
      },
      { property: "og:title", content: "MAD Group Finishing Workflows" },
      { property: "og:description", content: "Live finishing operations and quality control." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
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
  const [upload, setUpload] = useState<{ previous: Row<"blueprints"> | null } | null>(null);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [commentsOf, setCommentsOf] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [description, setDescription] = useState("");
  const [assignee, setAssignee] = useState("_none");
  const [dueDate, setDueDate] = useState("");
  const canManage = role === "super_admin" || role === "engineering_supervisor";
  const canAddSnag = canManage || role === "site_engineer";
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["finishing"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const fail = (error: unknown) => {
    toast.error(t(errorKey(error)));
  };
  const snagMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("snag_items").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(t("saved"));
    },
    onError: fail,
  });
  const addSnag = useMutation({
    mutationFn: async (unitId: string) => {
      const { error } = await supabase.from("snag_items").insert({
        unit_id: unitId,
        title_ar: nameAr.trim(),
        title_en: nameEn.trim(),
        description: description.trim() || null,
        assignee_id: assignee === "_none" ? null : assignee,
        due_date: dueDate || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      setSnagOpen(false);
      setNameAr("");
      setNameEn("");
      setDescription("");
      setAssignee("_none");
      setDueDate("");
      toast.success(t("saved"));
    },
    onError: fail,
  });
  const approvalMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" }) => {
      const { error } = await supabase.from("blueprints").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(t("saved"));
    },
    onError: fail,
  });

  if (query.isLoading) return <PageSkeleton cards={2} />;
  if (query.isError || !query.data)
    return <ErrorState retry={() => void query.refetch()} error={query.error} />;
  const data = query.data;
  const unit = data.units.find((item) => item.id === search.unit) ?? data.units[0];
  if (!unit)
    return (
      <>
        <PageHeader title={t("finishing")} />
        <div className="card-surface">
          <EmptyState title={t("noSoldUnits")} description={t("noSoldUnitsHint")} />
        </div>
      </>
    );
  const stages = data.stages.filter((stage) => stage.unit_id === unit.id);
  const snags = data.snags.filter((snag) => snag.unit_id === unit.id);
  const blueprints = data.blueprints
    .filter((blueprint) => blueprint.unit_id === unit.id)
    .sort((a, b) => Number(b.is_current) - Number(a.is_current));
  const photos = data.photos.filter((photo) => photo.unit_id === unit.id);
  const nameOf = (id: string | null) => {
    const person = data.assignees.find((item) => item.id === id);
    return person ? localize(person.full_name_ar, person.full_name) : id ? "—" : t("unassigned");
  };

  return (
    <>
      <PageHeader
        title={t("finishing")}
        description={t("finishingHint")}
        actions={
          <>
            <SitePhotoUpload
              units={data.units}
              defaultUnitId={unit.id}
              canPublish={canManage || role === "site_engineer"}
            />
            <Select
              value={unit.id}
              onValueChange={(value) => void navigate({ to: ".", search: { unit: value } })}
            >
              <SelectTrigger
                className="numeric h-11 w-[190px] bg-card"
                dir="ltr"
                aria-label={t("selectUnit")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.units.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    <span className="numeric">{item.unit_number}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
      />
      <section className="card-surface mb-5 flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="numeric text-xl font-semibold" dir="ltr">
            {unit.unit_number}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {localize(unit.projects?.name_ar, unit.projects?.name_en)} ·{" "}
            <span className="numeric">{formatNumber(unit.area_sqm, language)} m²</span>
          </p>
        </div>
        <div className="w-full sm:max-w-md">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{t("completion")}</span>
            <span className="numeric font-semibold">
              {formatNumber(unit.completion_percentage, language)}%
            </span>
          </div>
          <ProgressBar value={Number(unit.completion_percentage)} />
        </div>
      </section>
      <WorkflowStages
        stages={stages}
        projectId={unit.project_id}
        unitId={unit.id}
        kind="finishing"
        canManage={canManage}
        invalidate={["finishing", "dashboard", "field"]}
        assignees={data.assignees}
      />
      <section className="mt-5 grid gap-5 xl:grid-cols-2">
        <article className="card-surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">{t("snags")}</h2>
              <p className="numeric mt-1 text-[11px] text-muted-foreground">
                {formatNumber(snags.filter((item) => item.status === "open").length, language)}{" "}
                {t("open")}
              </p>
            </div>
            {canAddSnag && (
              <Button variant="outline" size="sm" onClick={() => setSnagOpen(true)}>
                <Plus className="size-4" />
                {t("addSnag")}
              </Button>
            )}
          </div>
          <div className="divide-y">
            {snags.length === 0 ? (
              <EmptyState title={t("noSnags")} />
            ) : (
              snags.map((snag) => {
                const mayToggle = canManage || snag.assignee_id === user?.id;
                return (
                  <div key={snag.id} className="flex items-start gap-3 p-4">
                    <button
                      type="button"
                      disabled={!mayToggle || snagMutation.isPending}
                      onClick={() =>
                        snagMutation.mutate({
                          id: snag.id,
                          status: snag.status === "open" ? "completed" : "open",
                        })
                      }
                      className={cn(
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border disabled:opacity-50",
                        snag.status === "completed"
                          ? "border-success bg-success text-success-foreground"
                          : "border-warning bg-warning/10 text-warning-foreground",
                      )}
                      aria-label={snag.status === "open" ? t("markCompleted") : t("reopen")}
                      title={snag.status === "open" ? t("markCompleted") : t("reopen")}
                    >
                      {snag.status === "completed" ? (
                        <Check className="size-4" />
                      ) : (
                        <span className="size-2 rounded-full bg-warning" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "text-xs font-medium",
                          snag.status === "completed" && "line-through opacity-60",
                        )}
                      >
                        {localize(snag.title_ar, snag.title_en)}
                      </p>
                      {snag.description && (
                        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                          {snag.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                        <span>{nameOf(snag.assignee_id)}</span>
                        <span className="numeric">{formatDate(snag.due_date, language)}</span>
                      </div>
                    </div>
                    <StatusBadge status={snag.status} />
                  </div>
                );
              })
            )}
          </div>
        </article>
        <article className="card-surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">{t("blueprints")}</h2>
              <p className="numeric mt-1 text-[11px] text-muted-foreground">
                {formatNumber(blueprints.length, language)} {t("version")}
              </p>
            </div>
            {canManage && (
              <Button variant="outline" size="sm" onClick={() => setUpload({ previous: null })}>
                <Upload className="size-4" />
                {t("uploadBlueprint")}
              </Button>
            )}
          </div>
          <div className="divide-y">
            {blueprints.length === 0 ? (
              <EmptyState title={t("noBlueprints")} />
            ) : (
              blueprints.map((blueprint) => (
                <div
                  key={blueprint.id}
                  className={cn("p-4", !blueprint.is_current && "opacity-70")}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">
                      <FileText className="size-4 text-muted-foreground" strokeWidth={1.7} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-xs font-medium">
                          {localize(blueprint.title_ar, blueprint.title_en)}
                        </p>
                        <span
                          className="numeric rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold"
                          dir="ltr"
                        >
                          {blueprint.version}
                        </span>
                        {!blueprint.is_current && (
                          <span className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {t("superseded")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {blueprint.discipline} · {blueprint.file_name ?? t("noFile")}
                      </p>
                      {blueprint.client_comment && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {t("clientComment")}: {blueprint.client_comment}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={blueprint.status} />
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setCommentsOf(commentsOf === blueprint.id ? null : blueprint.id)
                      }
                      aria-expanded={commentsOf === blueprint.id}
                    >
                      <MessageSquare className="size-3.5" />
                      {t("comments")}
                    </Button>
                    {blueprint.file_path && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setPreview({
                            bucket: "project-files",
                            path: blueprint.file_path!,
                            name: blueprint.file_name ?? blueprint.version,
                            mime: blueprint.mime_type,
                          })
                        }
                      >
                        <Eye className="size-3.5" />
                        {t("download")}
                      </Button>
                    )}
                    {canManage && blueprint.is_current && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setUpload({ previous: blueprint })}
                      >
                        <GitBranch className="size-3.5" />
                        {t("newVersion")}
                      </Button>
                    )}
                    {canManage && blueprint.is_current && blueprint.status === "pending" && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={approvalMutation.isPending}
                          onClick={() =>
                            approvalMutation.mutate({ id: blueprint.id, status: "rejected" })
                          }
                        >
                          <X className="size-3.5" />
                          {t("reject")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={approvalMutation.isPending}
                          onClick={() =>
                            approvalMutation.mutate({ id: blueprint.id, status: "approved" })
                          }
                        >
                          <CheckCircle2 className="size-3.5" />
                          {t("approve")}
                        </Button>
                      </>
                    )}
                  </div>
                  {commentsOf === blueprint.id && (
                    <BlueprintComments blueprintId={blueprint.id} canWrite />
                  )}
                </div>
              ))
            )}
          </div>
        </article>
      </section>
      <section className="card-surface mt-5 p-5">
        <h2 className="mb-4 text-sm font-semibold">{t("sitePhotos")}</h2>
        <PhotoGallery photos={photos} />
      </section>
      <Dialog open={snagOpen} onOpenChange={setSnagOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("addSnag")}</DialogTitle>
            <DialogDescription className="numeric" dir="ltr">
              {unit.unit_number}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              addSnag.mutate(unit.id);
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="snag-ar">{t("titleAr")}</Label>
              <Input
                id="snag-ar"
                required
                maxLength={160}
                dir="rtl"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="snag-en">{t("titleEn")}</Label>
              <Input
                id="snag-en"
                required
                maxLength={160}
                dir="ltr"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="snag-desc">{t("description")}</Label>
              <Textarea
                id="snag-desc"
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{t("assignee")}</Label>
                <Select value={assignee} onValueChange={setAssignee}>
                  <SelectTrigger aria-label={t("assignee")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">{t("unassigned")}</SelectItem>
                    {data.assignees.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {localize(person.full_name_ar, person.full_name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="snag-due">{t("dueDate")}</Label>
                <Input
                  id="snag-due"
                  type="date"
                  dir="ltr"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSnagOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={addSnag.isPending}>
                {addSnag.isPending ? t("saving") : t("save")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <BlueprintUpload
        open={!!upload}
        onOpenChange={(open) => {
          if (!open) setUpload(null);
        }}
        unitId={unit.id}
        unitLabel={unit.unit_number}
        previous={upload?.previous ?? null}
      />
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </>
  );
}
