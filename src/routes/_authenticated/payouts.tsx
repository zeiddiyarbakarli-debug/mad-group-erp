import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Printer, Trash2, Wallet } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optId, posNum, reqDate, reqId } from "@/lib/form-schema";
import { formatDate, formatMoney, todayIso } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { loadNames, useLookups, useRpc } from "@/lib/modules";
import { DataTable } from "@/components/admin/data-table";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { StatusBadge } from "@/components/erp";
import { ModulePage, pageHead } from "@/components/module-kit";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/_authenticated/payouts")({
  head: pageHead("Contractor payouts"),
  component: PayoutsPage,
});

type Extract = Row<"contractor_extracts"> & { contractor_name: string };

function PayoutsPage() {
  const { t, language } = useLanguage();
  const { role } = useAuth();
  const rpc = useRpc();
  const { projectOptions, unitOptions, projectLabel } = useLookups();
  const finance = role === "super_admin" || role === "accountant";
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<Extract | null>(null);
  const query = useQuery({
    queryKey: ["admin", "payouts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contractor_extracts")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const names = await loadNames(data.map((row) => row.contractor_id));
      return data.map((row) => ({ ...row, contractor_name: names.get(row.contractor_id) ?? "—" }));
    },
  });
  const summary = useQuery({
    queryKey: ["modules", "my-payouts"],
    enabled: !finance,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_payout_summary");
      if (error) throw error;
      return data;
    },
  });
  const people = useQuery({
    queryKey: ["modules", "payees"],
    enabled: finance,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("assignable_users");
      if (error) throw error;
      return data
        .filter((item) => item.role !== "site_engineer")
        .map((item) => ({ value: item.id, label: item.full_name }));
    },
  });
  const run = (name: string, args: Record<string, unknown>) =>
    void rpc(name, args).catch(() => undefined);
  return (
    <ModulePage
      roles={["super_admin", "accountant", "contractor", "craftsman"]}
      resource="payouts"
      title={t(finance ? "payouts" : "myPayouts")}
      description={t("payoutsDesc")}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" /> {t("print")}
          </Button>
          {finance && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="size-4" /> {t("generateExtract")}
            </Button>
          )}
        </>
      }
    >
      {!finance && (
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          {(summary.data ?? []).map((row) => {
            const currency = row.currency === "SYP" ? "SYP" : "USD";
            return (
              <article key={row.currency} className="card-surface p-5">
                <p className="text-xs font-semibold text-muted-foreground">{row.currency}</p>
                <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">{t("earned")}</dt>
                    <dd className="numeric font-semibold">
                      {formatMoney(row.earned, currency, language)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">{t("paid")}</dt>
                    <dd className="numeric font-semibold">
                      {formatMoney(row.paid, currency, language)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">{t("pending")}</dt>
                    <dd className="numeric font-semibold text-foreground">
                      {formatMoney(Number(row.earned) - Number(row.paid), currency, language)}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      )}
      <DataTable<Extract>
        rows={query.data ?? []}
        rowKey={(row) => row.id}
        loading={query.isLoading}
        error={query.isError ? query.error : undefined}
        onRetry={() => void query.refetch()}
        search={(row) => row.contractor_name}
        columns={[
          { key: "who", header: t("contractor"), cell: (row) => row.contractor_name },
          {
            key: "period",
            header: t("period"),
            cell: (row) =>
              `${formatDate(row.period_start, language)} → ${formatDate(row.period_end, language)}`,
          },
          {
            key: "project",
            header: t("project"),
            cell: (row) => projectLabel(row.project_id),
            hideOnMobile: true,
          },
          {
            key: "usd",
            header: "USD",
            className: "text-end",
            cell: (row) => (
              <span className="numeric font-semibold">
                {formatMoney(row.amount_usd, "USD", language)}
              </span>
            ),
          },
          {
            key: "syp",
            header: "SYP",
            className: "text-end",
            cell: (row) => (
              <span className="numeric font-semibold">
                {formatMoney(row.amount_syp, "SYP", language)}
              </span>
            ),
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.status} />,
          },
        ]}
        {...(finance
          ? {
              actions: (row: Extract) =>
                row.status === "paid" ? null : (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" aria-label={t("actions")}>
                        ⋯
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {row.status === "draft" && (
                        <>
                          <DropdownMenuItem
                            onSelect={() => run("approve_contractor_extract", { _id: row.id })}
                          >
                            <Check className="size-4" /> {t("approve")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => run("delete_contractor_extract", { _id: row.id })}
                          >
                            <Trash2 className="size-4" /> {t("delete")}
                          </DropdownMenuItem>
                        </>
                      )}
                      {row.status === "approved" && (
                        <DropdownMenuItem onSelect={() => setPaying(row)}>
                          <Wallet className="size-4" /> {t("recordPayment")}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ),
            }
          : {})}
      />
      <EntityDrawer
        open={creating}
        onOpenChange={setCreating}
        title={t("generateExtract")}
        description={t("generateExtractDesc")}
        fields={[
          { name: "contractor", label: "contractor", type: "select", options: people.data ?? [] },
          { name: "project", label: "project", type: "select", options: projectOptions },
          { name: "unit", label: "unit", type: "select", options: unitOptions, optional: true },
          { name: "start", label: "periodStart", type: "date", half: true },
          { name: "end", label: "periodEnd", type: "date", half: true },
        ]}
        schema={z.object({
          contractor: reqId,
          project: reqId,
          unit: optId,
          start: reqDate,
          end: reqDate,
        })}
        defaults={{
          contractor: "",
          project: "",
          unit: "_none",
          start: `${todayIso().slice(0, 8)}01`,
          end: todayIso(),
        }}
        onSubmit={async (values) => {
          try {
            await rpc("generate_contractor_extract", {
              _contractor: values["contractor"],
              _project: values["project"],
              _unit: values["unit"],
              _start: values["start"],
              _end: values["end"],
            });
            setCreating(false);
          } catch {
            /* toast shown */
          }
        }}
      />
      <EntityDrawer
        open={!!paying}
        onOpenChange={(open) => !open && setPaying(null)}
        title={t("recordPayment")}
        description={t("payPostsLedger")}
        fields={[
          { name: "paid_at", label: "paidOn", type: "date" },
          { name: "fx", label: "fxRate", type: "number", hint: "fxHint" },
        ]}
        schema={z.object({ paid_at: reqDate, fx: posNum })}
        defaults={{ paid_at: todayIso(), fx: "" }}
        onSubmit={async (values) => {
          try {
            await rpc("pay_contractor_extract", {
              _id: paying!.id,
              _paid_at: values["paid_at"],
              _fx_rate: values["fx"],
            });
            setPaying(null);
          } catch {
            /* toast shown */
          }
        }}
      />
    </ModulePage>
  );
}
