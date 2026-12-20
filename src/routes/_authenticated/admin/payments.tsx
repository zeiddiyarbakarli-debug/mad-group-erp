import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, History, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { errorKey, type PaymentStatusRow } from "@/lib/db";
import { oneOf, optPosNum, optText, posNum, req, reqDate, reqId } from "@/lib/form-schema";
import { formatDate, formatMoney, formatNumber, todayIso } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { EntityHistory } from "@/components/admin/entity-history";
import { StatusBadge } from "@/components/erp";

export const Route = createFileRoute("/_authenticated/admin/payments")({ component: PaymentsTab });

type PaymentRow = PaymentStatusRow & { id: string; unit_id: string } & Record<string, unknown>;
const schema = z.object({
  unit_id: reqId,
  label_ar: req(160),
  label_en: req(160),
  amount: posNum,
  currency: oneOf(["USD", "SYP"]),
  due_date: reqDate,
  manual_fx_rate: optPosNum,
  notes: optText(1000),
});
const paySchema = z.object({ paid_at: reqDate, fx_rate: optPosNum, notes: optText(1000) });
const reverseSchema = z.object({
  reason: z.string().trim().min(5, "errReasonRequired").max(500, "vTooLong"),
});

function PaymentsTab() {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const [history, setHistory] = useState<{ type: string; id: string; label: string } | null>(null);
  const [paying, setPaying] = useState<PaymentRow | null>(null);
  const [reversing, setReversing] = useState<PaymentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const lookups = useQuery({
    queryKey: ["admin", "payment-lookups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units")
        .select("id,unit_number,price_usd,price_syp")
        .order("unit_number");
      if (error) throw error;
      return data;
    },
  });
  const units = lookups.data ?? [];
  const unitNumber = (id: string | null) =>
    units.find((unit) => unit.id === id)?.unit_number ?? "—";
  const money = (row: PaymentRow) =>
    formatMoney(Number(row.amount ?? 0), row.currency ?? "USD", language);
  const done = () => {
    for (const key of ["admin", "dashboard", "portal", "development"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(t("saved"));
  };
  const run = async (
    call: PromiseLike<{ error: { message: string } | null }>,
    close: () => void,
  ) => {
    setBusy(true);
    const { error } = await call;
    setBusy(false);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    close();
    done();
  };
  const statusOptions = (["pending", "overdue", "paid", "cancelled"] as const).map((value) => ({
    value,
    label: t(value === "overdue" ? "overdueStatus" : value),
  }));
  return (
    <>
      <AdminCrud<PaymentRow>
        table="payments"
        queryKey={["payments"]}
        title={t("installment")}
        deleteConsequences={["paymentDeleteNote"]}
        load={async () => {
          const { data, error } = await supabase
            .from("payments_status")
            .select("*")
            .order("due_date")
            .limit(1000);
          if (error) throw error;
          return data.filter((row): row is PaymentRow => !!row.id && !!row.unit_id);
        }}
        search={(row) => `${row.label_ar ?? ""} ${row.label_en ?? ""} ${unitNumber(row.unit_id)}`}
        canEdit={(row) => row.status === "pending"}
        canDelete={(row) => row.status === "pending"}
        filters={[
          {
            key: "unit",
            label: "unit",
            options: units.map((unit) => ({ value: unit.id, label: unit.unit_number })),
            match: (row, value) => row.unit_id === value,
          },
          {
            key: "status",
            label: "status",
            options: statusOptions,
            match: (row, value) => row.computed_status === value,
          },
          {
            key: "currency",
            label: "currency",
            options: [
              { value: "USD", label: "USD" },
              { value: "SYP", label: "SYP" },
            ],
            match: (row, value) => row.currency === value,
          },
        ]}
        columns={[
          {
            key: "unit",
            header: t("unit"),
            cell: (row) => (
              <span className="numeric font-semibold" dir="ltr">
                {unitNumber(row.unit_id)}
              </span>
            ),
            sort: (row) => unitNumber(row.unit_id),
          },
          {
            key: "label",
            header: t("installment"),
            cell: (row) => (language === "ar" ? row.label_ar : row.label_en) ?? "—",
            hideOnMobile: true,
          },
          {
            key: "amount",
            header: t("amount"),
            cell: (row) => <span className="numeric font-medium">{money(row)}</span>,
            sort: (row) => Number(row.amount ?? 0),
          },
          {
            key: "due",
            header: t("dueDate"),
            cell: (row) => <span className="numeric">{formatDate(row.due_date, language)}</span>,
            sort: (row) => row.due_date ?? "",
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.computed_status ?? "pending"} />,
            sort: (row) => row.computed_status ?? "",
          },
          {
            key: "paid",
            header: t("paidDate"),
            cell: (row) => <span className="numeric">{formatDate(row.paid_at, language)}</span>,
            sort: (row) => row.paid_at ?? "",
            hideOnMobile: true,
          },
          {
            key: "fx",
            header: t("fxRate"),
            cell: (row) => (
              <span className="numeric">
                {(row.paid_fx_rate ?? row.manual_fx_rate)
                  ? formatNumber(Number(row.paid_fx_rate ?? row.manual_fx_rate), language)
                  : "—"}
              </span>
            ),
            hideOnMobile: true,
          },
        ]}
        fields={(row) => [
          {
            name: "unit_id",
            label: "unit",
            type: "select",
            options: units.map((unit) => ({ value: unit.id, label: unit.unit_number })),
            section: "secBasics",
            disabled: !!row,
          },
          { name: "label_ar", label: "titleAr", dir: "rtl", section: "secNames" },
          { name: "label_en", label: "titleEn", dir: "ltr", section: "secNames" },
          { name: "amount", label: "amount", type: "number", half: true, section: "secPrices" },
          {
            name: "currency",
            label: "currency",
            type: "select",
            options: [
              { value: "USD", label: "USD" },
              { value: "SYP", label: "SYP" },
            ],
            half: true,
            section: "secPrices",
            hint: "currencySeparate",
          },
          { name: "due_date", label: "dueDate", type: "date", half: true, section: "secPrices" },
          {
            name: "manual_fx_rate",
            label: "fxRate",
            type: "number",
            half: true,
            section: "secPrices",
            hint: "fxHint",
          },
          { name: "notes", label: "notes", type: "textarea", section: "secPrices" },
        ]}
        schema={schema}
        defaults={(row) => ({
          unit_id: row?.unit_id ?? units[0]?.id ?? "",
          label_ar: row?.label_ar ?? "",
          label_en: row?.label_en ?? "",
          amount: row?.amount ?? "",
          currency: row?.currency ?? "USD",
          due_date: row?.due_date ?? todayIso(),
          manual_fx_rate: row?.manual_fx_rate ?? "",
          notes: row?.notes ?? "",
        })}
        menu={[
          {
            label: t("markPaid"),
            icon: BadgeCheck,
            show: (row) => row.status === "pending",
            onSelect: setPaying,
          },
          {
            label: t("reversePayment"),
            icon: Undo2,
            show: (row) => row.status === "paid",
            onSelect: setReversing,
          },
          {
            label: t("history"),
            icon: History,
            onSelect: (row) =>
              setHistory({
                type: "payments",
                id: row.id,
                label: `${unitNumber(row.unit_id)} · ${money(row)}`,
              }),
          },
        ]}
      />
      <EntityDrawer
        open={!!paying}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
        title={t("markPaid")}
        description={paying ? `${unitNumber(paying.unit_id)} · ${money(paying)}` : ""}
        schema={paySchema}
        saving={busy}
        submitLabel={t("markPaid")}
        fields={[
          { name: "paid_at", label: "paidDate", type: "date", half: true },
          { name: "fx_rate", label: "fxRate", type: "number", half: true, hint: "fxHint" },
          { name: "notes", label: "notes", type: "textarea" },
        ]}
        defaults={{ paid_at: todayIso(), fx_rate: paying?.manual_fx_rate ?? "", notes: "" }}
        onSubmit={(values) =>
          run(
            supabase.rpc("record_payment", {
              _payment_id: paying!.id,
              _paid_at: String(values["paid_at"]),
              ...(values["fx_rate"] ? { _fx_rate: Number(values["fx_rate"]) } : {}),
              ...(values["notes"] ? { _notes: String(values["notes"]) } : {}),
            }),
            () => setPaying(null),
          )
        }
      />
      <EntityDrawer
        open={!!reversing}
        onOpenChange={(open) => {
          if (!open) setReversing(null);
        }}
        title={t("reversePayment")}
        description={t("reverseHint")}
        schema={reverseSchema}
        saving={busy}
        submitLabel={t("reversePayment")}
        fields={[{ name: "reason", label: "reason", type: "textarea" }]}
        defaults={{ reason: "" }}
        onSubmit={(values) =>
          run(
            supabase.rpc("reverse_payment", {
              _payment_id: reversing!.id,
              _reason: String(values["reason"]),
            }),
            () => setReversing(null),
          )
        }
      />
      <EntityHistory target={history} onClose={() => setHistory(null)} />
    </>
  );
}
