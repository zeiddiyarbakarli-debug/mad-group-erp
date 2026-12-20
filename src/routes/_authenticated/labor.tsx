import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Ban } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optId, optNum, optPosNum, optText, oneOf, posNum, req, reqDate, reqId } from "@/lib/form-schema";
import { formatDate, formatMoney, todayIso } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { isoWeek, periodTotals } from "@/lib/ledger";
import { useLookups, useRpc } from "@/lib/modules";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { StatusBadge } from "@/components/erp";
import { currencyOptions, ModulePage, pageHead } from "@/components/module-kit";

export const Route = createFileRoute("/_authenticated/labor")({
  head: pageHead("Daily labor"),
  component: LaborPage,
});

type Log = Row<"labor_logs">;
const load = async () => {
  const { data, error } = await supabase.from("labor_logs").select("*").order("work_date", { ascending: false }).limit(1000);
  if (error) throw error;
  return data;
};

function LaborPage() {
  const { t, language } = useLanguage();
  const { role } = useAuth();
  const rpc = useRpc();
  const { projectOptions, unitOptions, projectLabel } = useLookups();
  const finance = role === "super_admin" || role === "accountant";
  const [voiding, setVoiding] = useState<Log | null>(null);
  const query = useQuery({ queryKey: ["admin", "labor"], queryFn: load });
  const live = (query.data ?? []).filter((row) => !row.voided_at);
  const weeks = periodTotals(live, (row) => isoWeek(row.work_date)).slice(0, 4);
  const months = periodTotals(live, (row) => row.work_date.slice(0, 7)).slice(0, 3);
  return (
    <ModulePage roles={["super_admin", "accountant", "engineering_supervisor"]} resource="labor" title={t("labor")} description={t("laborDesc")}>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        {[
          { title: t("weekly"), rows: weeks },
          { title: t("monthly"), rows: months },
        ].map((block) => (
          <section key={block.title} className="card-surface p-5">
            <h2 className="text-xs font-semibold text-muted-foreground">{block.title}</h2>
            <table className="mt-3 w-full text-sm">
              <tbody>
                {block.rows.map((row) => (
                  <tr key={row.period} className="border-b last:border-0">
                    <td className="py-2" dir="ltr">{row.period}</td>
                    <td className="numeric py-2 text-end">{formatMoney(row.USD, "USD", language)}</td>
                    <td className="numeric py-2 text-end">{formatMoney(row.SYP, "SYP", language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <AdminCrud<Log>
        table="labor_logs"
        queryKey={["labor"]}
        load={load}
        title={t("laborLog")}
        canCreate={finance}
        canEdit={() => false}
        canDelete={() => false}
        search={(row) => `${row.worker_name} ${row.notes ?? ""}`}
        columns={[
          { key: "date", header: t("date"), cell: (row) => formatDate(row.work_date, language), sort: (row) => row.work_date },
          { key: "worker", header: t("worker"), cell: (row) => row.worker_name },
          { key: "hours", header: t("hours"), className: "text-end", cell: (row) => <span className="numeric">{row.hours}</span>, hideOnMobile: true },
          { key: "amount", header: t("amount"), className: "text-end", cell: (row) => <span className="numeric font-semibold">{formatMoney(row.amount, row.currency, language)}</span> },
          { key: "project", header: t("project"), cell: (row) => projectLabel(row.project_id), hideOnMobile: true },
          { key: "status", header: t("status"), cell: (row) => (row.voided_at ? <StatusBadge status="voided" /> : "—") },
        ]}
        filters={[
          { key: "currency", label: "currency", options: currencyOptions, match: (row, value) => row.currency === value },
          { key: "project", label: "project", options: projectOptions, match: (row, value) => row.project_id === value },
        ]}
        fields={[
          { name: "worker_name", label: "worker" },
          { name: "work_date", label: "date", type: "date", half: true },
          { name: "hours", label: "hours", type: "number", half: true },
          { name: "amount", label: "amount", type: "number", half: true },
          { name: "currency", label: "currency", type: "select", options: currencyOptions, half: true },
          { name: "manual_fx_rate", label: "fxRate", type: "number", optional: true, hint: "fxHint" },
          { name: "project_id", label: "project", type: "select", options: projectOptions, half: true },
          { name: "unit_id", label: "unit", type: "select", options: unitOptions, optional: true, half: true },
          { name: "notes", label: "notes", type: "textarea", optional: true },
        ]}
        schema={z.object({ worker_name: req(), work_date: reqDate, hours: optNum, amount: posNum, currency: oneOf(["USD", "SYP"]), manual_fx_rate: optPosNum, project_id: reqId, unit_id: optId, notes: optText(500) })}
        defaults={() => ({ worker_name: "", work_date: todayIso(), hours: 8, amount: "", currency: "USD", manual_fx_rate: "", project_id: "", unit_id: "_none", notes: "" })}
        prepare={(values) => ({ ...values, hours: values["hours"] ?? 0 })}
        menu={[{ label: t("voidEntry"), icon: Ban, show: (row) => finance && !row.voided_at, onSelect: setVoiding }]}
      />
      <EntityDrawer
        open={!!voiding}
        onOpenChange={(open) => !open && setVoiding(null)}
        title={t("voidEntry")}
        description={t("reverseEntryDesc")}
        fields={[{ name: "reason", label: "reason", type: "textarea" }]}
        schema={z.object({ reason: req(500).min(3, "vRequired") })}
        defaults={{ reason: "" }}
        onSubmit={async (values) => {
          try {
            await rpc("void_labor_log", { _id: voiding!.id, _reason: values["reason"] });
            setVoiding(null);
          } catch {
            /* toast shown */
          }
        }}
      />
    </ModulePage>
  );
}
