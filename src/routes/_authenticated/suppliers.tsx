import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Ban, Wallet } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optDate, optId, optPosNum, optText, oneOf, posNum, req, reqDate, reqId } from "@/lib/form-schema";
import { formatDate, formatMoney, todayIso } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { useLookups, useRpc } from "@/lib/modules";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { StatusBadge } from "@/components/erp";
import { currencyOptions, ModulePage, pageHead } from "@/components/module-kit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: pageHead("Suppliers"),
  component: SuppliersPage,
});

type Supplier = Row<"suppliers">;
type Bill = Row<"supplier_bills">;
const supplierSchema = z.object({ name: req(), contact_name: optText(200), phone: optText(60), email: optText(200), specialty: optText(200), notes: optText(1000) });
const billSchema = z.object({
  supplier_id: reqId,
  project_id: optId,
  bill_number: optText(60),
  bill_date: reqDate,
  due_date: optDate,
  description: req(500),
  amount: posNum,
  currency: oneOf(["USD", "SYP"]),
  manual_fx_rate: optPosNum,
});
const loadSuppliers = async () => {
  const { data, error } = await supabase.from("suppliers").select("*").order("name");
  if (error) throw error;
  return data;
};

function SuppliersPage() {
  const { t, language } = useLanguage();
  const { role } = useAuth();
  const rpc = useRpc();
  const { projectOptions, projectLabel } = useLookups();
  const finance = role === "super_admin" || role === "accountant";
  const suppliers = useQuery({ queryKey: ["admin", "suppliers"], queryFn: loadSuppliers });
  const supplierOptions = (suppliers.data ?? []).map((item) => ({ value: item.id, label: item.name }));
  const nameOf = (id: string) => suppliers.data?.find((item) => item.id === id)?.name ?? "—";
  const [act, setAct] = useState<{ kind: "pay" | "cancel"; row: Bill } | null>(null);
  return (
    <ModulePage roles={["super_admin", "accountant", "engineering_supervisor"]} resource="suppliers" title={t("suppliers")} description={t("suppliersDesc")}>
      <Tabs defaultValue="directory">
        <TabsList className="no-print mb-4">
          <TabsTrigger value="directory">{t("directory")}</TabsTrigger>
          {finance && <TabsTrigger value="bills">{t("supplierBills")}</TabsTrigger>}
        </TabsList>
        <TabsContent value="directory">
          <AdminCrud<Supplier>
            table="suppliers"
            queryKey={["suppliers"]}
            load={loadSuppliers}
            title={t("supplier")}
            canCreate={finance}
            canEdit={() => finance}
            canDelete={() => finance}
            search={(row) => `${row.name} ${row.specialty ?? ""} ${row.contact_name ?? ""}`}
            columns={[
              { key: "name", header: t("name"), cell: (row) => row.name, sort: (row) => row.name },
              { key: "specialty", header: t("specialty"), cell: (row) => row.specialty ?? "—" },
              { key: "contact", header: t("contact"), cell: (row) => row.contact_name ?? "—", hideOnMobile: true },
              { key: "phone", header: t("phone"), cell: (row) => <span dir="ltr">{row.phone ?? "—"}</span> },
            ]}
            fields={[
              { name: "name", label: "name" },
              { name: "specialty", label: "specialty", optional: true },
              { name: "contact_name", label: "contact", optional: true },
              { name: "phone", label: "phone", optional: true, dir: "ltr", half: true },
              { name: "email", label: "email", optional: true, dir: "ltr", half: true },
              { name: "notes", label: "notes", type: "textarea", optional: true },
            ]}
            schema={supplierSchema}
            defaults={(row) => ({ name: row?.name ?? "", specialty: row?.specialty ?? "", contact_name: row?.contact_name ?? "", phone: row?.phone ?? "", email: row?.email ?? "", notes: row?.notes ?? "" })}
          />
        </TabsContent>
        {finance && (
          <TabsContent value="bills">
            <AdminCrud<Bill>
              table="supplier_bills"
              queryKey={["supplier-bills"]}
              load={async () => {
                const { data, error } = await supabase.from("supplier_bills").select("*").order("bill_date", { ascending: false });
                if (error) throw error;
                return data;
              }}
              title={t("supplierBill")}
              canEdit={(row) => row.status === "unpaid"}
              canDelete={(row) => row.status === "unpaid"}
              search={(row) => `${row.description} ${row.bill_number ?? ""} ${nameOf(row.supplier_id)}`}
              columns={[
                { key: "supplier", header: t("supplier"), cell: (row) => nameOf(row.supplier_id) },
                { key: "desc", header: t("description"), cell: (row) => row.description, hideOnMobile: true },
                { key: "date", header: t("date"), cell: (row) => formatDate(row.bill_date, language), sort: (row) => row.bill_date },
                { key: "amount", header: t("amount"), className: "text-end", cell: (row) => <span className="numeric font-semibold">{formatMoney(row.amount, row.currency, language)}</span> },
                { key: "project", header: t("project"), cell: (row) => projectLabel(row.project_id), hideOnMobile: true },
                { key: "status", header: t("status"), cell: (row) => <StatusBadge status={row.status} /> },
              ]}
              filters={[
                { key: "currency", label: "currency", options: currencyOptions, match: (row, value) => row.currency === value },
                { key: "supplier", label: "supplier", options: supplierOptions, match: (row, value) => row.supplier_id === value },
              ]}
              fields={[
                { name: "supplier_id", label: "supplier", type: "select", options: supplierOptions },
                { name: "description", label: "description" },
                { name: "bill_number", label: "billNumber", optional: true, half: true },
                { name: "bill_date", label: "date", type: "date", half: true },
                { name: "amount", label: "amount", type: "number", half: true },
                { name: "currency", label: "currency", type: "select", options: currencyOptions, half: true },
                { name: "manual_fx_rate", label: "fxRate", type: "number", optional: true, hint: "fxHint", half: true },
                { name: "due_date", label: "dueDate", type: "date", optional: true, half: true },
                { name: "project_id", label: "project", type: "select", options: projectOptions, optional: true },
              ]}
              schema={billSchema}
              defaults={(row) => ({
                supplier_id: row?.supplier_id ?? "",
                description: row?.description ?? "",
                bill_number: row?.bill_number ?? "",
                bill_date: row?.bill_date ?? todayIso(),
                amount: row?.amount ?? "",
                currency: row?.currency ?? "USD",
                manual_fx_rate: row?.manual_fx_rate ?? "",
                due_date: row?.due_date ?? "",
                project_id: row?.project_id ?? "_none",
              })}
              menu={[
                { label: t("recordPayment"), icon: Wallet, show: (row) => row.status === "unpaid", onSelect: (row) => setAct({ kind: "pay", row }) },
                { label: t("cancel"), icon: Ban, show: (row) => row.status !== "cancelled", onSelect: (row) => setAct({ kind: "cancel", row }) },
              ]}
            />
          </TabsContent>
        )}
      </Tabs>
      <EntityDrawer
        open={act?.kind === "pay"}
        onOpenChange={(open) => !open && setAct(null)}
        title={t("recordPayment")}
        description={t("payPostsLedger")}
        fields={[
          { name: "paid_at", label: "paidOn", type: "date" },
          { name: "fx", label: "fxRate", type: "number", optional: true, hint: "fxHint" },
        ]}
        schema={z.object({ paid_at: reqDate, fx: optPosNum })}
        defaults={{ paid_at: todayIso(), fx: "" }}
        onSubmit={async (values) => {
          try {
            await rpc("pay_supplier_bill", { _id: act!.row.id, _paid_at: values["paid_at"], _fx_rate: values["fx"] });
            setAct(null);
          } catch {
            /* toast shown */
          }
        }}
      />
      <EntityDrawer
        open={act?.kind === "cancel"}
        onOpenChange={(open) => !open && setAct(null)}
        title={t("cancel")}
        description={t("reasonRequiredDesc")}
        fields={[{ name: "reason", label: "reason", type: "textarea" }]}
        schema={z.object({ reason: req(500).min(3, "vRequired") })}
        defaults={{ reason: "" }}
        onSubmit={async (values) => {
          try {
            await rpc("cancel_supplier_bill", { _id: act!.row.id, _reason: values["reason"] });
            setAct(null);
          } catch {
            /* toast shown */
          }
        }}
      />
    </ModulePage>
  );
}
