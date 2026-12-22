import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Ban, Check, X } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optId, optPosNum, oneOf, posNum, req, reqDate, reqId } from "@/lib/form-schema";
import { formatDate, formatMoney, todayIso } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { loadNames, useLookups, useRpc } from "@/lib/modules";
import { holderBalances } from "@/lib/petty-cash";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { StatusBadge } from "@/components/erp";
import { currencyOptions, ModulePage, pageHead } from "@/components/module-kit";

export const Route = createFileRoute("/_authenticated/petty-cash")({
  head: pageHead("Petty cash"),
  component: PettyCashPage,
});

type Log = Row<"petty_cash_logs">;
const typeKey = (type: string) => `petty_${type}` as TranslationKey;
const load = async () => {
  const { data, error } = await supabase
    .from("petty_cash_logs")
    .select("*")
    .order("entry_date", { ascending: false })
    .limit(1000);
  if (error) throw error;
  const names = await loadNames(data.map((row) => row.holder_id));
  return data.map((row) => ({ ...row, holder_name: names.get(row.holder_id ?? "") ?? "—" }));
};
type LogRow = Log & { holder_name: string };

function PettyCashPage() {
  const { t, language } = useLanguage();
  const { role, user, profile } = useAuth();
  const rpc = useRpc();
  const { projectOptions } = useLookups();
  const finance = role === "super_admin" || role === "accountant";
  const [voiding, setVoiding] = useState<Log | null>(null);
  const query = useQuery({ queryKey: ["admin", "petty"], queryFn: load });
  const people = useQuery({
    queryKey: ["modules", "holders"],
    enabled: finance,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("assignable_users");
      if (error) throw error;
      return data;
    },
  });
  const holderOptions = [
    ...(user ? [{ value: user.id, label: profile?.full_name ?? t("me") }] : []),
    ...(people.data ?? [])
      .filter((item) => item.id !== user?.id)
      .map((item) => ({ value: item.id, label: item.full_name })),
  ];
  const types = (finance ? ["advance", "expense", "return"] : ["expense"]).map((value) => ({
    value,
    label: t(typeKey(value)),
  }));
  const balances = holderBalances(query.data ?? []);
  const nameOf = (id: string) =>
    query.data?.find((row) => row.holder_id === id)?.holder_name ?? "—";
  return (
    <ModulePage
      roles={["super_admin", "accountant", "engineering_supervisor", "site_engineer"]}
      resource="petty_cash"
      title={t("pettyCash")}
      description={t("pettyCashDesc")}
    >
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {balances.map((item) => (
          <article key={`${item.holderId}${item.currency}`} className="card-surface p-5">
            <p className="text-xs text-muted-foreground">
              {nameOf(item.holderId)} · {item.currency}
            </p>
            <p className="numeric mt-2 text-xl font-semibold text-foreground">
              {formatMoney(item.balance, item.currency, language)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {t("petty_advance")}: {formatMoney(item.advanced, item.currency, language)} ·{" "}
              {t("petty_expense")}: {formatMoney(item.spent, item.currency, language)}
              {item.pending > 0 &&
                ` · ${t("pending")}: ${formatMoney(item.pending, item.currency, language)}`}
            </p>
          </article>
        ))}
      </div>
      <AdminCrud<LogRow>
        table="petty_cash_logs"
        queryKey={["petty"]}
        load={load}
        title={t("pettyEntry")}
        canCreate={finance || role === "site_engineer" || role === "engineering_supervisor"}
        canEdit={() => false}
        canDelete={() => false}
        search={(row) => `${row.description} ${row.holder_name}`}
        columns={[
          {
            key: "date",
            header: t("date"),
            cell: (row) => formatDate(row.entry_date, language),
            sort: (row) => row.entry_date,
          },
          { key: "type", header: t("type"), cell: (row) => t(typeKey(row.entry_type)) },
          {
            key: "desc",
            header: t("description"),
            cell: (row) => row.description,
            hideOnMobile: true,
          },
          {
            key: "holder",
            header: t("holder"),
            cell: (row) => row.holder_name,
            hideOnMobile: true,
          },
          {
            key: "amount",
            header: t("amount"),
            className: "text-end",
            cell: (row) => (
              <span className="numeric font-semibold">
                {formatMoney(row.amount, row.currency, language)}
              </span>
            ),
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.voided_at ? "voided" : row.status} />,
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
            key: "type",
            label: "type",
            options: ["advance", "expense", "return"].map((value) => ({
              value,
              label: t(typeKey(value)),
            })),
            match: (row, value) => row.entry_type === value,
          },
        ]}
        fields={[
          { name: "entry_type", label: "type", type: "select", options: types, half: true },
          { name: "entry_date", label: "date", type: "date", half: true },
          ...(finance
            ? [
                {
                  name: "holder_id",
                  label: "holder" as const,
                  type: "select" as const,
                  options: holderOptions,
                },
              ]
            : []),
          { name: "description", label: "description" },
          { name: "amount", label: "amount", type: "number", half: true, hint: "pettyLimitHint" },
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
          },
        ]}
        schema={z.object({
          entry_type: oneOf(["advance", "expense", "return"]),
          entry_date: reqDate,
          holder_id: reqId,
          description: req(300),
          amount: posNum,
          currency: oneOf(["USD", "SYP"]),
          manual_fx_rate: optPosNum,
          project_id: optId,
        })}
        defaults={() => ({
          entry_type: "expense",
          entry_date: todayIso(),
          holder_id: user?.id ?? "",
          description: "",
          amount: "",
          currency: "USD",
          manual_fx_rate: "",
          project_id: "_none",
        })}
        menu={[
          {
            label: t("approve"),
            icon: Check,
            show: (row) => role === "super_admin" && row.status === "pending" && !row.voided_at,
            onSelect: (row) =>
              void rpc("decide_petty_cash", { _id: row.id, _approve: true }).catch(() => undefined),
          },
          {
            label: t("reject"),
            icon: X,
            show: (row) => role === "super_admin" && row.status === "pending" && !row.voided_at,
            onSelect: (row) =>
              void rpc("decide_petty_cash", { _id: row.id, _approve: false }).catch(
                () => undefined,
              ),
          },
          {
            label: t("voidEntry"),
            icon: Ban,
            show: (row) => finance && !row.voided_at,
            onSelect: setVoiding,
          },
        ]}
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
            await rpc("void_petty_cash", { _id: voiding!.id, _reason: values["reason"] });
            setVoiding(null);
          } catch {
            /* toast shown */
          }
        }}
      />
    </ModulePage>
  );
}
