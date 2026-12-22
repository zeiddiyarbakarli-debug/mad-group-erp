import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Building2, Layers3, MapPin } from "lucide-react";
import { toast } from "sonner";
import { getDevelopmentData } from "@/lib/erp-data";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import {
  EmptyState,
  ErrorState,
  FieldRow,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  StatusBadge,
} from "@/components/erp";
import { WorkflowStages } from "@/components/workflow-stages";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/development")({
  validateSearch: z.object({ project: z.string().optional(), unit: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Real Estate Development | MAD Group" },
      { name: "description", content: "Marota City unit availability and construction workflows." },
      { property: "og:title", content: "MAD Group Real Estate Development" },
      { property: "og:description", content: "Units, construction stages, and tasks." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DevelopmentPage,
});

function DevelopmentPage() {
  const { t, language, localize } = useLanguage();
  const { role } = useAuth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["development"], queryFn: getDevelopmentData });
  const statusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: "available" | "reserved" | "sold";
    }) => {
      const { error } = await supabase.from("units").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["development"] });
      toast.success(t("saved"));
    },
    onError: (error) => toast.error(t(errorKey(error))),
  });
  if (query.isLoading) return <PageSkeleton cards={2} />;
  if (query.isError || !query.data)
    return <ErrorState retry={() => void query.refetch()} error={query.error} />;
  const data = query.data;
  const project = data.projects.find((item) => item.id === search.project) ?? data.projects[0];
  if (!project)
    return (
      <div className="card-surface">
        <EmptyState title={t("noProjects")} />
      </div>
    );
  const units = data.units.filter((unit) => unit.project_id === project.id);
  const stages = data.stages.filter((stage) => stage.project_id === project.id && !stage.unit_id);
  const selectedUnit = data.units.find((unit) => unit.id === search.unit);
  const clientLink = selectedUnit
    ? data.links.find((link) => link.unit_id === selectedUnit.id)
    : undefined;
  const client = clientLink
    ? data.profiles.find((profile) => profile.id === clientLink.client_id)
    : undefined;
  const count = (status: string) => units.filter((unit) => unit.status === status).length;

  return (
    <>
      <PageHeader
        title={t("development")}
        description={t("developmentHint")}
        actions={
          <Select
            value={project.id}
            onValueChange={(value) => void navigate({ to: ".", search: { project: value } })}
          >
            <SelectTrigger className="w-[230px] bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.projects.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {localize(item.name_ar, item.name_en)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      <section className="mb-5 grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(260px,0.6fr)]">
        <article className="card-surface relative overflow-hidden p-6">
          <div className="absolute end-0 top-0 size-40 translate-x-1/4 rounded-full bg-muted/70" />
          <div className="relative flex items-start justify-between gap-5">
            <div>
              <span className="numeric text-[11px] font-semibold tracking-widest text-muted-foreground">
                {project.code}
              </span>
              <h2 className="mt-2 text-xl font-semibold">
                {localize(project.name_ar, project.name_en)}
              </h2>
              <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                <MapPin className="size-3.5" />
                {localize(project.location_ar, project.location_en)}
              </p>
            </div>
            <div className="flex size-11 items-center justify-center rounded-md bg-anthracite text-anthracite-foreground">
              <Building2 className="size-5" />
            </div>
          </div>
          <p className="relative mt-5 max-w-2xl text-xs leading-6 text-muted-foreground">
            {localize(project.description_ar, project.description_en)}
          </p>
        </article>
        <article className="card-surface p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">{t("completion")}</span>
            <span className="numeric text-2xl font-semibold">
              {formatNumber(project.completion_percentage, language)}%
            </span>
          </div>
          <div className="mt-4">
            <ProgressBar value={Number(project.completion_percentage)} />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2 text-center">
            {[
              ["available", count("available")],
              ["reserved", count("reserved")],
              ["sold", count("sold")],
            ].map(([status, value]) => (
              <div key={status} className="rounded-md bg-muted p-2">
                <p className="numeric text-lg font-semibold">
                  {formatNumber(Number(value), language)}
                </p>
                <p className="mt-1 text-[9px] text-muted-foreground">
                  {t(status as "available" | "reserved" | "sold")}
                </p>
              </div>
            ))}
          </div>
        </article>
      </section>
      <section className="card-surface mb-5 p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers3 className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">{t("units")}</h2>
          </div>
          <div className="flex gap-3 text-[10px] text-muted-foreground">
            <span>{t("available")}</span>
            <span>{t("reserved")}</span>
            <span>{t("sold")}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {units.map((unit) => (
            <button
              key={unit.id}
              onClick={() =>
                void navigate({ to: ".", search: { project: project.id, unit: unit.id } })
              }
              className={cn(
                "group rounded-md border-2 bg-card p-4 text-start transition-all hover:-translate-y-0.5 hover:shadow-md",
                unit.status === "available"
                  ? "border-success/30 hover:border-success"
                  : unit.status === "reserved"
                    ? "border-warning/40 hover:border-warning"
                    : "border-info/30 hover:border-info",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="numeric text-sm font-semibold" dir="ltr">
                  {unit.unit_number}
                </span>
                <span
                  className={cn(
                    "size-2 rounded-full",
                    unit.status === "available"
                      ? "bg-success"
                      : unit.status === "reserved"
                        ? "bg-warning"
                        : "bg-info",
                  )}
                />
              </div>
              <p className="numeric mt-4 text-xs text-muted-foreground">
                {formatNumber(unit.area_sqm, language)} m²
              </p>
              <div className="mt-2">
                <StatusBadge status={unit.status} />
              </div>
            </button>
          ))}
        </div>
      </section>
      <WorkflowStages
        stages={stages}
        projectId={project.id}
        kind="construction"
        canManage={role === "super_admin" || role === "engineering_supervisor"}
        invalidate={["development", "dashboard"]}
        assignees={data.assignees}
      />
      <Sheet
        open={!!selectedUnit}
        onOpenChange={(open) => {
          if (!open) void navigate({ to: ".", search: { project: project.id } });
        }}
      >
        <SheetContent
          side={language === "ar" ? "left" : "right"}
          className="w-full overflow-y-auto sm:max-w-md"
        >
          <SheetHeader>
            <SheetTitle className="numeric" dir="ltr">
              {selectedUnit?.unit_number}
            </SheetTitle>
            <SheetDescription>{t("details")}</SheetDescription>
          </SheetHeader>
          {selectedUnit && (
            <div className="mt-6">
              <div className="rounded-md bg-muted p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{t("status")}</span>
                  <StatusBadge status={selectedUnit.status} />
                </div>
                <div className="mt-5">
                  <ProgressBar value={Number(selectedUnit.completion_percentage)} />
                </div>
              </div>
              <div className="mt-4 px-1">
                <FieldRow label={t("project")} value={localize(project.name_ar, project.name_en)} />
                <FieldRow
                  label={t("floor")}
                  value={
                    <span className="numeric">{formatNumber(selectedUnit.floor, language)}</span>
                  }
                />
                <FieldRow
                  label={t("area")}
                  value={
                    <span className="numeric">
                      {formatNumber(selectedUnit.area_sqm, language)} m²
                    </span>
                  }
                />
                <FieldRow
                  label={t("orientation")}
                  value={localize(selectedUnit.orientation_ar, selectedUnit.orientation_en)}
                />
                <FieldRow
                  label={t("price")}
                  value={
                    <div>
                      <p className="numeric">
                        {selectedUnit.price_usd
                          ? formatMoney(selectedUnit.price_usd, "USD", language)
                          : "—"}
                      </p>
                      <p className="numeric mt-1 text-xs text-muted-foreground">
                        {selectedUnit.price_syp
                          ? formatMoney(selectedUnit.price_syp, "SYP", language)
                          : ""}
                      </p>
                    </div>
                  }
                />
                <FieldRow
                  label={t("clientLabel")}
                  value={client ? localize(client.full_name_ar, client.full_name) : "—"}
                />
              </div>
              {role === "super_admin" && (
                <div className="mt-6 space-y-2">
                  <p className="text-xs font-medium">{t("status")}</p>
                  <Select
                    value={selectedUnit.status}
                    onValueChange={(value) =>
                      statusMutation.mutate({
                        id: selectedUnit.id,
                        status: value as "available" | "reserved" | "sold",
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="available">{t("available")}</SelectItem>
                      <SelectItem value="reserved">{t("reserved")}</SelectItem>
                      <SelectItem value="sold">{t("sold")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
