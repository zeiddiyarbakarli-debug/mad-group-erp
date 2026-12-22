import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Download, Printer, Undo2 } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { downloadCsv } from "@/lib/csv";
import type { Row } from "@/lib/db";
import { optId, optPosNum, oneOf, posNum, req, reqDate } from "@/lib/form-schema";
import { formatDate, formatMoney, todayIso } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { LEDGER_CATEGORIES, ledgerTotals } from "@/lib/ledger";
import { useLookups, useRpc } from "@/lib/modules";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { currencyOptions, FlowCards, ModulePage, pageHead } from "@/components/module-kit";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/ledger")({
  head: pageHead("Ledger"),
  component: LedgerPage,
});

type Entry = Row<"ledger_entries">;
const categoryKey = (category: string) => `cat_${category}` as TranslationKey;
const schema = z.object({
  transaction_date: reqDate,
  direction: oneOf(["in", "out"]),
  category: req(40),
  description_ar: req(300),
  description_en: req(300),
  amount: posNum,
  currency: oneOf(["USD", "SYP"]),
  manual_fx_rate: optPosNum,
  project_id: optId,
  unit_id: optId,
});
const load = async () => {
  const { data, error } = await supabase
    .from("ledger_entries")
    .select("*")
    .order("transaction_date", { ascending: false })
    .order("id")
    .limit(1000);
  if (error) throw error;
  return data;
};

function LedgerPage() {
  const { t, language, localize } = useLanguage();
  const { role } = useAuth();
  const rpc = useRpc();
  const { projectOptions, unitOptions, projectLabel, unitLabel } = useLookups();
  const [reversing, setReversing] = useState<Entry | null>(null);
  const finance = role === "super_admin" || role === "accountant";
  const totalsQuery = useQuery({ queryKey: ["admin", "ledger"], queryFn: load });
  const rows = totalsQuery.data ?? [];
  const reversed = new Set(rows.map((row) => row.reverses_id).filter(Boolean));
  const cats = LEDGER_CATEGORIES.map((value) => ({ value, label: t(categoryKey(value)) }));
  const dirs = [
    { value: "in", label: t("cashIn") },
    { value: "out", label: t("cashOut") },
  ];
  const exportCsv = (currency: "USD" | "SYP") =>
    downloadCsv(
      `ledger-${currency}-${todayIso()}.csv`,
      [
        "date",
        "direction",
        "category",
        "description",
        "amount",
        "currency",
        "fx_rate",
        "project",
        "unit",
        "reversal_of",
      ],
      rows
        .filter((row) => row.currency === currency)
        .map((row) => [
          row.transaction_date,
          row.direction,
          row.category,
          localize(row.description_ar, row.description_en),
          row.amount,
          row.currency,
          row.manual_fx_rate,
          projectLabel(row.project_id),
          unitLabel(row.unit_id),
          row.reverses_id,
        ]),
    );
  return (
    <ModulePage
      roles={["super_admin", "accountant", "engineering_supervisor"]}
      resource="ledger"
      title={t("ledger")}
      description={t("ledgerDesc")}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => exportCsv("USD")}>
            <Download className="size-4" /> CSV USD
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportCsv("SYP")}>
            <Download className="size-4" /> CSV SYP
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" /> {t("print")}
          </Button>
        </>
      }
    >
      <FlowCards totals={ledgerTotals(rows)} />
      <AdminCrud<Entry>
        table="ledger_entries"
        queryKey={["ledger"]}
        load={load}
        title={t("ledgerEntry")}
        canCreate={finance}
        canEdit={() => false}
        canDelete={() => false}
        search={(row) =>
          `${row.description_ar} ${row.description_en} ${row.counterparty_name ?? ""}`
        }
        columns={[
          {
            key: "date",
            header: t("date"),
            className: "max-w-28 sm:max-w-none",
            cell: (row) => formatDate(row.transaction_date, language),
            sort: (row) => row.transaction_date,
          },
          {
            key: "desc",
            header: t("description"),
            cell: (row) => (
              <div className="min-w-0">
                <p className="truncate">{localize(row.description_ar, row.description_en)}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t(categoryKey(row.category))}
                  {row.reverses_id
                    ? ` · ${t("reversal")}`
                    : reversed.has(row.id)
                      ? ` · ${t("reversed")}`
                      : ""}
                </p>
              </div>
            ),
          },
          {
            key: "dir",
            header: t("direction"),
            cell: (row) => {
              const Icon = row.direction === "in" ? ArrowDownLeft : ArrowUpRight;
              return (
                <span className="inline-flex items-center gap-1.5 text-xs text-foreground/80">
                  <Icon className="size-3.5 text-muted-foreground" aria-hidden />
                  {t(row.direction === "in" ? "cashIn" : "cashOut")}
                </span>
              );
            },
            hideOnMobile: true,
          },
          {
            key: "amount",
            header: t("amount"),
            className: "whitespace-nowrap text-end",
            cell: (row) => (
              <span className="numeric font-semibold">
                {formatMoney(row.amount, row.currency, language)}
              </span>
            ),
            sort: (row) => Number(row.amount),
          },
          {
            key: "fx",
            header: t("fxRate"),
            cell: (row) => <span className="numeric">{row.manual_fx_rate ?? "—"}</span>,
            hideOnMobile: true,
          },
          {
            key: "project",
            header: t("project"),
            cell: (row) => projectLabel(row.project_id),
            hideOnMobile: true,
          },
        ]}
        filters={[
          {
            key: "currency",
            label: "currency",
            options: currencyOptions,
            match: (row, value) => row.currency === value,
          },
          {
            key: "direction",
            label: "direction",
            options: dirs,
            match: (row, value) => row.direction === value,
          },
          {
            key: "category",
            label: "category",
            options: cats,
            match: (row, value) => row.category === value,
          },
          {
            key: "project",
            label: "project",
            options: projectOptions,
            match: (row, value) => row.project_id === value,
          },
        ]}
        fields={[
          { name: "transaction_date", label: "date", type: "date", half: true },
          { name: "direction", label: "direction", type: "select", options: dirs, half: true },
          { name: "category", label: "category", type: "select", options: cats },
          { name: "description_ar", label: "descriptionAr", dir: "rtl" },
          { name: "description_en", label: "descriptionEn", dir: "ltr" },
          { name: "amount", label: "amount", type: "number", half: true },
          {
            name: "currency",
            label: "currency",
            type: "select",
            options: currencyOptions,
            half: true,
          },
          {
            name: "manual_fx_rate",
            label: "fxRate",
            type: "number",
            optional: true,
            hint: "fxHint",
          },
          {
            name: "project_id",
            label: "project",
            type: "select",
            options: projectOptions,
            optional: true,
            half: true,
          },
          {
            name: "unit_id",
            label: "unit",
            type: "select",
            options: unitOptions,
            optional: true,
            half: true,
          },
        ]}
        schema={schema}
        defaults={() => ({
          transaction_date: todayIso(),
          direction: "out",
          category: "other",
          description_ar: "",
          description_en: "",
          amount: "",
          currency: "USD",
          manual_fx_rate: "",
          project_id: "_none",
          unit_id: "_none",
        })}
        menu={[
          {
            label: t("reverseEntry"),
            icon: Undo2,
            onSelect: setReversing,
            show: (row) =>
              finance &&
              !row.reverses_id &&
              !reversed.has(row.id) &&
              (row.reference_type ?? "manual") === "manual",
          },
        ]}
      />
      <EntityDrawer
        open={!!reversing}
        onOpenChange={(open) => !open && setReversing(null)}
        title={t("reverseEntry")}
        description={t("reverseEntryDesc")}
        fields={[{ name: "reason", label: "reason", type: "textarea" }]}
        schema={z.object({ reason: req(500).min(3, "vRequired") })}
        defaults={{ reason: "" }}
        onSubmit={async (values) => {
          try {
            await rpc("reverse_ledger_entry", {
              _entry_id: reversing!.id,
              _reason: values["reason"],
            });
            setReversing(null);
          } catch {
            /* toast shown */
          }
        }}
      />
    </ModulePage>
  );
}
