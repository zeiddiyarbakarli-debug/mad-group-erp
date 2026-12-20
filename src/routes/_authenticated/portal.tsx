import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Check, Eye, FileText, MessageSquare, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { getClientPortalData } from "@/lib/erp-data";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { sumByCurrency } from "@/lib/payments";
import { BlueprintComments } from "@/components/blueprint-comments";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  StatusBadge,
} from "@/components/erp";
import { FilePreview, type PreviewFile } from "@/components/file-preview";
import { PaymentStatement } from "@/components/payment-statement";
import { PhotoGallery } from "@/components/photo-gallery";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/portal")({
  head: () => ({
    meta: [
      { title: "Client Portal | MAD Group" },
      { name: "description", content: "Private unit progress, payment statement, and approvals." },
      { property: "og:title", content: "MAD Group Client Portal" },
      { property: "og:description", content: "Your property delivery in one private view." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PortalPage,
});

function PortalPage() {
  const { t, language, localize } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [commentsOf, setCommentsOf] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["portal", user?.id],
    queryFn: () => getClientPortalData(user!.id),
    enabled: !!user,
  });
  const decide = useMutation({
    mutationFn: async ({
      id,
      status,
      blueprint,
    }: {
      id: string;
      status: "approved" | "rejected";
      blueprint: boolean;
    }) => {
      // Who decided and when is stamped by the backend, not sent from here.
      const { error } = blueprint
        ? await supabase.from("blueprints").update({ status }).eq("id", id)
        : await supabase.rpc("decide_change_order", { _id: id, _approve: status === "approved" });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["portal"] });
      toast.success(t("saved"));
    },
    onError: (error) => toast.error(t(errorKey(error))),
  });
  if (query.isLoading) return <PageSkeleton cards={2} />;
  if (query.isError) return <ErrorState retry={() => void query.refetch()} error={query.error} />;
  if (!query.data?.unit)
    return (
      <div className="card-surface">
        <EmptyState title={t("noUnitLinked")} description={t("contactAdmin")} />
      </div>
    );
  const data = query.data;
  const unit = data.unit!;
  const paid = sumByCurrency(data.payments.filter((payment) => payment.computed_status === "paid"));
  const remaining = sumByCurrency(
    data.payments.filter((payment) => payment.computed_status !== "paid"),
  );
  const blueprints = [...data.blueprints].sort(
    (a, b) => Number(b.is_current) - Number(a.is_current),
  );
  return (
    <>
      <div className="no-print">
        <PageHeader
          title={t("portal")}
          description={localize(unit.projects?.name_ar, unit.projects?.name_en)}
        />
        <section className="card-surface mb-5 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="numeric text-2xl font-semibold" dir="ltr">
                {unit.unit_number}
              </p>
              <p className="numeric mt-1 text-xs text-muted-foreground">
                {formatNumber(unit.area_sqm, language)} m²
              </p>
            </div>
            <span className="numeric text-3xl font-semibold text-brass-deep">
              {formatNumber(unit.completion_percentage, language)}%
            </span>
          </div>
          <div className="mt-5">
            <ProgressBar value={Number(unit.completion_percentage)} />
          </div>
          <div className="mt-6 space-y-4">
            {data.stages.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("noStages")}</p>
            ) : (
              data.stages.map((stage) => (
                <div key={stage.id}>
                  <div className="mb-2 flex justify-between text-xs">
                    <span>{localize(stage.name_ar, stage.name_en)}</span>
                  </div>
                  <ProgressBar value={Number(stage.completion_percentage)} />
                </div>
              ))
            )}
          </div>
        </section>
        <section className="grid gap-5 lg:grid-cols-2">
          <article className="card-surface p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{t("payments")}</h2>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                disabled={data.payments.length === 0}
              >
                <Printer className="size-3.5" />
                {t("printStatement")}
              </Button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-md border border-success/30 bg-success/10 p-3">
                <p className="text-[11px] font-medium text-success">{t("paid")}</p>
                <p className="numeric mt-2 text-sm font-semibold">
                  {formatMoney(paid.USD, "USD", language)}
                </p>
                <p className="numeric mt-1 text-[11px]">{formatMoney(paid.SYP, "SYP", language)}</p>
              </div>
              <div className="rounded-md bg-muted p-3">
                <p className="text-[11px] text-muted-foreground">{t("remaining")}</p>
                <p className="numeric mt-2 text-sm font-semibold">
                  {formatMoney(remaining.USD, "USD", language)}
                </p>
                <p className="numeric mt-1 text-[11px]">
                  {formatMoney(remaining.SYP, "SYP", language)}
                </p>
              </div>
            </div>
            <div className="mt-4 divide-y">
              {data.payments.length === 0 ? (
                <EmptyState title={t("noPayments")} />
              ) : (
                data.payments.map((payment) => (
                  <div
                    key={payment.id}
                    className="flex items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate">{localize(payment.label_ar, payment.label_en)}</p>
                      <p className="numeric mt-1 text-[11px] text-muted-foreground">
                        {t("dueDate")}: {formatDate(payment.due_date, language)}
                        {payment.paid_at
                          ? ` · ${t("paidOn")}: ${formatDate(payment.paid_at, language)}`
                          : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="numeric font-semibold">
                        {formatMoney(payment.amount, payment.currency ?? "USD", language)}
                      </p>
                      <div className="mt-1">
                        <StatusBadge status={payment.computed_status ?? "pending"} />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </article>
          <article className="card-surface p-5">
            <h2 className="text-sm font-semibold">{t("blueprints")}</h2>
            <div className="mt-4 divide-y">
              {blueprints.length === 0 ? (
                <EmptyState title={t("noBlueprints")} />
              ) : (
                blueprints.map((blueprint) => (
                  <div
                    key={blueprint.id}
                    className={blueprint.is_current ? "py-4" : "py-4 opacity-70"}
                  >
                    <div className="flex items-start gap-3">
                      <FileText
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        strokeWidth={1.7}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium">
                          {localize(blueprint.title_ar, blueprint.title_en)}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          <span className="numeric" dir="ltr">
                            {blueprint.version}
                          </span>{" "}
                          · {blueprint.discipline}
                          {!blueprint.is_current && ` · ${t("superseded")}`}
                        </p>
                      </div>
                      <StatusBadge status={blueprint.status} />
                    </div>
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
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
                          size="sm"
                          variant="ghost"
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
                      {blueprint.status === "pending" && blueprint.is_current && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={decide.isPending}
                            onClick={() =>
                              decide.mutate({
                                id: blueprint.id,
                                status: "rejected",
                                blueprint: true,
                              })
                            }
                          >
                            <X className="size-3" />
                            {t("reject")}
                          </Button>
                          <Button
                            size="sm"
                            disabled={decide.isPending}
                            onClick={() =>
                              decide.mutate({
                                id: blueprint.id,
                                status: "approved",
                                blueprint: true,
                              })
                            }
                          >
                            <Check className="size-3" />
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
          <h2 className="mb-4 text-sm font-semibold">{t("photosGallery")}</h2>
          <PhotoGallery photos={data.photos} />
        </section>
        <section className="card-surface mt-5 p-5">
          <h2 className="text-sm font-semibold">{t("changeOrders")}</h2>
          {data.changes.length === 0 ? (
            <EmptyState title={t("noChangeOrders")} />
          ) : (
            data.changes.map((change) => (
              <div key={change.id} className="mt-4 rounded-md border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {localize(change.title_ar, change.title_en)}
                    </p>
                    <p className="numeric mt-1 text-xs text-muted-foreground">
                      {formatMoney(change.amount, change.currency, language)}
                    </p>
                  </div>
                  <StatusBadge status={change.workflow_status} />
                </div>
                {change.description && (
                  <p className="mt-2 text-xs leading-6 text-muted-foreground">
                    {change.description}
                  </p>
                )}
                {change.workflow_status === "sent" && (
                  <div className="mt-3 flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={decide.isPending}
                      onClick={() =>
                        decide.mutate({ id: change.id, status: "rejected", blueprint: false })
                      }
                    >
                      {t("reject")}
                    </Button>
                    <Button
                      size="sm"
                      disabled={decide.isPending}
                      onClick={() =>
                        decide.mutate({ id: change.id, status: "approved", blueprint: false })
                      }
                    >
                      {t("approve")}
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      </div>
      <PaymentStatement
        unitNumber={unit.unit_number}
        projectName={localize(unit.projects?.name_ar, unit.projects?.name_en)}
        payments={data.payments}
      />
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </>
  );
}
