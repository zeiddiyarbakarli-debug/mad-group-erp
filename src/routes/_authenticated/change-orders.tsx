import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Ban, Check, History, Send, X } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optDate, optNum, optText, oneOf, req, reqId } from "@/lib/form-schema";
import { formatMoney } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { useLookups, useRpc } from "@/lib/modules";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { EntityHistory } from "@/components/admin/entity-history";
import { StatusBadge } from "@/components/erp";
import { currencyOptions, ModulePage, pageHead } from "@/components/module-kit";

export const Route = createFileRoute("/_authenticated/change-orders")({
  head: pageHead("Change orders"),
  component: ChangeOrdersPage,
});

type Order = Row<"change_orders">;
type Act = { kind: "approve" | "reject" | "cancel"; row: Order } | null;
const schema = z.object({
  unit_id: reqId,
  title_ar: req(),
  title_en: req(),
  description: optText(2000),
  amount: optNum,
  currency: oneOf(["USD", "SYP"]),
  payment_due_date: optDate,
});

function ChangeOrdersPage() {
  const { t, language, localize } = useLanguage();
  const { role } = useAuth();
  const rpc = useRpc();
  const { unitOptions, unitLabel } = useLookups();
  const [act, setAct] = useState<Act>(null);
  const [history, setHistory] = useState<Order | null>(null);
  const manager = role === "super_admin" || role === "engineering_supervisor";
  const admin = role === "super_admin";
  const statuses = ["draft", "sent", "approved", "rejected", "cancelled"];
  return (
    <ModulePage
      roles={["super_admin", "engineering_supervisor", "accountant"]}
      resource="change_orders"
      title={t("changeOrders")}
      description={t("changeOrdersDesc")}
    >
      <AdminCrud<Order>
        table="change_orders"
        queryKey={["change-orders"]}
        load={async () => {
          const { data, error } = await supabase.from("change_orders").select("*").order("created_at", { ascending: false });
          if (error) throw error;
          return data;
        }}
        title={t("changeOrder")}
        canCreate={manager}
        canEdit={(row) => manager && row.workflow_status === "draft"}
        canDelete={(row) => manager && row.workflow_status === "draft"}
        search={(row) => `${row.title_ar} ${row.title_en}`}
        columns={[
          {
            key: "title",
            header: t("title"),
            cell: (row) => (
              <div>
                <p>{localize(row.title_ar, row.title_en)}</p>
                {row.client_comment && <p className="text-[11px] text-muted-foreground">“{row.client_comment}”</p>}
              </div>
            ),
          },
          { key: "unit", header: t("unit"), cell: (row) => <span dir="ltr">{unitLabel(row.unit_id)}</span> },
          { key: "amount", header: t("amount"), className: "text-end", cell: (row) => <span className="numeric font-semibold">{formatMoney(row.amount, row.currency, language)}</span> },
          { key: "status", header: t("status"), cell: (row) => <StatusBadge status={row.workflow_status} /> },
        ]}
        filters={[
          { key: "status", label: "status", options: statuses.map((value) => ({ value, label: value })), match: (row, value) => row.workflow_status === value },
          { key: "unit", label: "unit", options: unitOptions, match: (row, value) => row.unit_id === value },
        ]}
        fields={[
          { name: "unit_id", label: "unit", type: "select", options: unitOptions },
          { name: "title_ar", label: "titleAr", dir: "rtl" },
          { name: "title_en", label: "titleEn", dir: "ltr" },
          { name: "description", label: "description", type: "textarea", optional: true },
          { name: "amount", label: "amount", type: "number", half: true },
          { name: "currency", label: "currency", type: "select", options: currencyOptions, half: true },
          { name: "payment_due_date", label: "dueDate", type: "date", optional: true },
        ]}
        schema={schema}
        defaults={(row) => ({
          unit_id: row?.unit_id ?? "",
          title_ar: row?.title_ar ?? "",
          title_en: row?.title_en ?? "",
          description: row?.description ?? "",
          amount: row?.amount ?? 0,
          currency: row?.currency ?? "USD",
          payment_due_date: row?.payment_due_date ?? "",
        })}
        prepare={(values) => ({ ...values, amount: values["amount"] ?? 0 })}
        menu={[
          { label: t("sendToClient"), icon: Send, show: (row) => manager && row.workflow_status === "draft", onSelect: (row) => void rpc("send_change_order", { _id: row.id }).catch(() => undefined) },
          { label: t("approveOverride"), icon: Check, show: (row) => admin && row.workflow_status === "sent", onSelect: (row) => setAct({ kind: "approve", row }) },
          { label: t("rejectOverride"), icon: X, show: (row) => admin && row.workflow_status === "sent", onSelect: (row) => setAct({ kind: "reject", row }) },
          { label: t("cancel"), icon: Ban, show: (row) => manager && ["draft", "sent", "approved"].includes(row.workflow_status), onSelect: (row) => setAct({ kind: "cancel", row }) },
          { label: t("history"), icon: History, show: () => admin, onSelect: setHistory },
        ]}
      />
      <EntityDrawer
        open={!!act}
        onOpenChange={(open) => !open && setAct(null)}
        title={act ? t(act.kind === "cancel" ? "cancel" : act.kind === "approve" ? "approveOverride" : "rejectOverride") : ""}
        description={t("reasonRequiredDesc")}
        fields={[{ name: "reason", label: "reason", type: "textarea" }]}
        schema={z.object({ reason: req(500).min(3, "vRequired") })}
        defaults={{ reason: "" }}
        onSubmit={async (values) => {
          if (!act) return;
          try {
            if (act.kind === "cancel") await rpc("cancel_change_order", { _id: act.row.id, _reason: values["reason"] });
            else await rpc("decide_change_order", { _id: act.row.id, _approve: act.kind === "approve", _override_reason: values["reason"] });
            setAct(null);
          } catch {
            /* toast shown */
          }
        }}
      />
      <EntityHistory
        target={history ? { type: "change_orders", id: history.id, label: localize(history.title_ar, history.title_en) } : null}
        onClose={() => setHistory(null)}
      />
    </ModulePage>
  );
}
