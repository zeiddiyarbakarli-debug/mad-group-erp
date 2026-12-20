import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, PackageCheck, ShoppingCart, TriangleAlert, X } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optDate, optId, optNum, optText, oneOf, posNum, req, reqId } from "@/lib/form-schema";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useLookups, useRpc } from "@/lib/modules";
import { isLowStock } from "@/lib/stock";
import { useCrud } from "@/lib/use-crud";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EmptyState, StatusBadge } from "@/components/erp";
import { ModulePage, pageHead } from "@/components/module-kit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/materials")({
  head: pageHead("Materials"),
  component: MaterialsPage,
});

type Material = Row<"materials">;
type Movement = Row<"stock_movements">;
type Request = Row<"material_requests">;
const loadMaterials = async () => {
  const { data, error } = await supabase.from("materials").select("*").order("name_en");
  if (error) throw error;
  return data;
};
const moveKey = (type: string) => `move_${type}` as TranslationKey;

function MyMaterials() {
  const { t, localize, language } = useLanguage();
  const query = useQuery({
    queryKey: ["modules", "my-materials"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_task_materials");
      if (error) throw error;
      return data;
    },
  });
  if ((query.data ?? []).length === 0) return <EmptyState title={t("noMaterialsForTasks")} />;
  return (
    <ul className="space-y-3">
      {(query.data ?? []).map((row, index) => (
        <li key={index} className="card-surface flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{localize(row.material_ar, row.material_en)}</p>
            <p className="truncate text-xs text-muted-foreground">{localize(row.task_title_ar, row.task_title_en)}</p>
          </div>
          <span className="numeric shrink-0 text-sm font-semibold">
            {formatNumber(row.quantity, language, 2)} {row.unit}
          </span>
        </li>
      ))}
    </ul>
  );
}

function MaterialsPage() {
  const { t, localize, language } = useLanguage();
  const { role, user } = useAuth();
  const rpc = useRpc();
  const { projectOptions, unitOptions, projectLabel, unitLabel } = useLookups();
  const field = role === "contractor" || role === "craftsman";
  const manager = role === "super_admin" || role === "engineering_supervisor";
  const stockWriter = manager || role === "accountant";
  const materials = useQuery({ queryKey: ["admin", "materials"], queryFn: loadMaterials, enabled: !field });
  const movementCrud = useCrud("stock_movements");
  const materialOptions = (materials.data ?? []).map((item) => ({ value: item.id, label: `${item.sku} · ${localize(item.name_ar, item.name_en)}` }));
  const materialName = (id: string) => {
    const item = materials.data?.find((entry) => entry.id === id);
    return item ? localize(item.name_ar, item.name_en) : "—";
  };
  const moveTypes = ["receipt", "issue", "adjustment"].map((value) => ({ value, label: t(moveKey(value)) }));
  return (
    <ModulePage
      roles={["super_admin", "engineering_supervisor", "accountant", "site_engineer", "contractor", "craftsman"]}
      resource="materials"
      title={t("materials")}
      description={t(field ? "myMaterialsDesc" : "materialsDesc")}
    >
      {field ? (
        <MyMaterials />
      ) : (
        <Tabs defaultValue="catalog">
          <TabsList className="mb-4">
            <TabsTrigger value="catalog">{t("catalog")}</TabsTrigger>
            <TabsTrigger value="movements">{t("stockMovements")}</TabsTrigger>
            {role !== "site_engineer" && <TabsTrigger value="requests">{t("materialRequests")}</TabsTrigger>}
          </TabsList>
          <TabsContent value="catalog">
            <AdminCrud<Material>
              table="materials"
              queryKey={["materials"]}
              load={loadMaterials}
              title={t("material")}
              canCreate={manager}
              canEdit={() => manager}
              canDelete={() => manager}
              search={(row) => `${row.sku} ${row.name_ar} ${row.name_en}`}
              columns={[
                { key: "sku", header: "SKU", cell: (row) => <span dir="ltr">{row.sku}</span> },
                { key: "name", header: t("name"), cell: (row) => localize(row.name_ar, row.name_en) },
                {
                  key: "stock",
                  header: t("currentStock"),
                  className: "text-end",
                  sort: (row) => Number(row.stock_quantity),
                  cell: (row) => (
                    <span className="numeric inline-flex items-center gap-1.5 font-semibold">
                      {isLowStock(row.stock_quantity, row.reorder_level) && (
                        <TriangleAlert className="size-3.5 text-destructive" aria-label={t("lowStock")} />
                      )}
                      {formatNumber(row.stock_quantity, language, 2)} {row.unit}
                    </span>
                  ),
                },
                { key: "reorder", header: t("reorderLevel"), className: "text-end", cell: (row) => <span className="numeric">{formatNumber(row.reorder_level, language, 2)}</span>, hideOnMobile: true },
              ]}
              filters={[{ key: "low", label: "lowStock", options: [{ value: "low", label: t("lowStock") }], match: (row) => isLowStock(row.stock_quantity, row.reorder_level) }]}
              fields={[
                { name: "sku", label: "sku", dir: "ltr", half: true },
                { name: "unit", label: "measureUnit", half: true },
                { name: "name_ar", label: "nameAr", dir: "rtl" },
                { name: "name_en", label: "nameEn", dir: "ltr" },
                { name: "reorder_level", label: "reorderLevel", type: "number", hint: "stockHint" },
              ]}
              schema={z.object({ sku: req(40), unit: req(20), name_ar: req(), name_en: req(), reorder_level: optNum })}
              defaults={(row) => ({ sku: row?.sku ?? "", unit: row?.unit ?? "pcs", name_ar: row?.name_ar ?? "", name_en: row?.name_en ?? "", reorder_level: row?.reorder_level ?? 0 })}
              prepare={(values) => ({ ...values, reorder_level: values["reorder_level"] ?? 0 })}
            />
          </TabsContent>
          <TabsContent value="movements">
            <AdminCrud<Movement>
              table="stock_movements"
              queryKey={["stock-movements"]}
              load={async () => {
                const { data, error } = await supabase.from("stock_movements").select("*").order("created_at", { ascending: false }).limit(500);
                if (error) throw error;
                return data;
              }}
              title={t("stockMovement")}
              canCreate={stockWriter}
              canEdit={() => false}
              canDelete={() => false}
              search={(row) => `${materialName(row.material_id)} ${row.notes ?? ""}`}
              columns={[
                { key: "date", header: t("date"), cell: (row) => formatDateTime(row.created_at, language), sort: (row) => row.created_at },
                { key: "material", header: t("material"), cell: (row) => materialName(row.material_id) },
                { key: "type", header: t("type"), cell: (row) => t(moveKey(row.movement_type)) },
                { key: "qty", header: t("quantity"), className: "text-end", cell: (row) => <span className="numeric font-semibold">{formatNumber(row.quantity, language, 2)}</span> },
                { key: "where", header: t("project"), cell: (row) => `${projectLabel(row.project_id)}${row.unit_id ? ` · ${unitLabel(row.unit_id)}` : ""}`, hideOnMobile: true },
              ]}
              filters={[{ key: "type", label: "type", options: [...moveTypes, { value: "delivery_confirmation", label: t(moveKey("delivery_confirmation")) }], match: (row, value) => row.movement_type === value }]}
              fields={[
                { name: "material_id", label: "material", type: "select", options: materialOptions },
                { name: "movement_type", label: "type", type: "select", options: moveTypes, half: true },
                { name: "quantity", label: "quantity", type: "number", half: true, hint: "adjustHint" },
                { name: "project_id", label: "project", type: "select", options: projectOptions, optional: true, half: true },
                { name: "unit_id", label: "unit", type: "select", options: unitOptions, optional: true, half: true },
                { name: "notes", label: "notes", type: "textarea", optional: true },
              ]}
              schema={z.object({
                material_id: reqId,
                movement_type: oneOf(["receipt", "issue", "adjustment"]),
                quantity: z.preprocess((value) => Number(value), z.number("vNumber").refine((value) => value !== 0, "vNumber")),
                project_id: optId,
                unit_id: optId,
                notes: optText(500),
              })}
              defaults={() => ({ material_id: "", movement_type: "receipt", quantity: "", project_id: "_none", unit_id: "_none", notes: "" })}
              prepare={(values) => ({ ...values, recorded_by: user?.id })}
              menu={[
                {
                  label: t("confirmDelivery"),
                  icon: PackageCheck,
                  show: (row) => row.movement_type === "issue" && (manager || role === "site_engineer"),
                  onSelect: (row) =>
                    movementCrud.create.mutate({ material_id: row.material_id, movement_type: "delivery_confirmation", quantity: row.quantity, confirms_movement_id: row.id, recorded_by: user?.id }),
                },
              ]}
            />
          </TabsContent>
          <TabsContent value="requests">
            <AdminCrud<Request>
              table="material_requests"
              queryKey={["material-requests"]}
              load={async () => {
                const { data, error } = await supabase.from("material_requests").select("*").order("created_at", { ascending: false });
                if (error) throw error;
                return data;
              }}
              title={t("materialRequest")}
              canCreate={manager}
              canEdit={() => false}
              canDelete={(row) => row.status === "pending" && (role === "super_admin" || row.requested_by === user?.id)}
              search={(row) => `${materialName(row.material_id)} ${row.notes ?? ""}`}
              columns={[
                { key: "material", header: t("material"), cell: (row) => materialName(row.material_id) },
                { key: "qty", header: t("quantity"), className: "text-end", cell: (row) => <span className="numeric">{formatNumber(row.quantity, language, 2)}</span> },
                { key: "where", header: t("project"), cell: (row) => projectLabel(row.project_id), hideOnMobile: true },
                { key: "status", header: t("status"), cell: (row) => <StatusBadge status={row.status} /> },
              ]}
              fields={[
                { name: "material_id", label: "material", type: "select", options: materialOptions },
                { name: "quantity", label: "quantity", type: "number", half: true },
                { name: "needed_by", label: "neededBy", type: "date", optional: true, half: true },
                { name: "project_id", label: "project", type: "select", options: projectOptions, optional: true, half: true },
                { name: "unit_id", label: "unit", type: "select", options: unitOptions, optional: true, half: true },
                { name: "notes", label: "notes", type: "textarea", optional: true },
              ]}
              schema={z.object({ material_id: reqId, quantity: posNum, needed_by: optDate, project_id: optId, unit_id: optId, notes: optText(500) })}
              defaults={() => ({ material_id: "", quantity: "", needed_by: "", project_id: "_none", unit_id: "_none", notes: "" })}
              prepare={(values) => ({ ...values, requested_by: user?.id })}
              menu={[
                { label: t("approve"), icon: Check, show: (row) => role === "super_admin" && row.status === "pending", onSelect: (row) => void rpc("set_material_request_status", { _id: row.id, _status: "approved" }).catch(() => undefined) },
                { label: t("reject"), icon: X, show: (row) => role === "super_admin" && row.status === "pending", onSelect: (row) => void rpc("set_material_request_status", { _id: row.id, _status: "rejected" }).catch(() => undefined) },
                { label: t("markPurchased"), icon: ShoppingCart, show: (row) => (role === "super_admin" || role === "accountant") && row.status === "approved", onSelect: (row) => void rpc("set_material_request_status", { _id: row.id, _status: "purchased" }).catch(() => undefined) },
              ]}
            />
          </TabsContent>
        </Tabs>
      )}
    </ModulePage>
  );
}
