import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Row } from "@/lib/db";
import { getAssignees } from "@/lib/erp-data";
import { oneOf, optDate, optId, optText, req, reqId } from "@/lib/form-schema";
import { formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityHistory } from "@/components/admin/entity-history";
import { StatusBadge } from "@/components/erp";

export const Route = createFileRoute("/_authenticated/admin/snags")({ component: SnagsTab });

const schema = z.object({
  unit_id: reqId,
  stage_id: optId,
  title_ar: req(160),
  title_en: req(160),
  description: optText(1000),
  assignee_id: optId,
  due_date: optDate,
  status: oneOf(["open", "completed"]),
});

function SnagsTab() {
  const { t, language, localize } = useLanguage();
  const [history, setHistory] = useState<{ type: string; id: string; label: string } | null>(null);
  const lookups = useQuery({
    queryKey: ["admin", "snag-lookups"],
    queryFn: async () => {
      const [units, stages, assignees] = await Promise.all([
        supabase.from("units").select("id,unit_number").order("unit_number"),
        supabase
          .from("stages")
          .select("id,unit_id,name_ar,name_en")
          .eq("kind", "finishing")
          .order("sort_order"),
        getAssignees(),
      ]);
      if (units.error) throw units.error;
      if (stages.error) throw stages.error;
      return { units: units.data, stages: stages.data, assignees };
    },
  });
  const units = lookups.data?.units ?? [];
  const unitNumber = (id: string) => units.find((unit) => unit.id === id)?.unit_number ?? "—";
  const person = (id: string | null) => {
    const row = lookups.data?.assignees.find((item) => item.id === id);
    return row ? localize(row.full_name_ar, row.full_name) : id ? "—" : t("unassigned");
  };
  const statusOptions = [
    { value: "open", label: t("open") },
    { value: "completed", label: t("completed") },
  ];
  return (
    <>
      <AdminCrud<Row<"snag_items">>
        table="snag_items"
        queryKey={["snags"]}
        title={t("snags_")}
        archivable
        deleteConsequences={["snagDeleteNote"]}
        load={async () => {
          const { data, error } = await supabase
            .from("snag_items")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000);
          if (error) throw error;
          return data;
        }}
        search={(row) => `${row.title_ar} ${row.title_en} ${unitNumber(row.unit_id)}`}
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
            options: [...statusOptions, { value: "archived", label: t("archived") }],
            match: (row, value) =>
              value === "archived" ? !!row.archived_at : !row.archived_at && row.status === value,
          },
        ]}
        columns={[
          {
            key: "title",
            header: t("title"),
            cell: (row) => (
              <span className="font-medium">{localize(row.title_ar, row.title_en)}</span>
            ),
            sort: (row) => localize(row.title_ar, row.title_en),
          },
          {
            key: "unit",
            header: t("unit"),
            cell: (row) => (
              <span className="numeric" dir="ltr">
                {unitNumber(row.unit_id)}
              </span>
            ),
            sort: (row) => unitNumber(row.unit_id),
          },
          {
            key: "assignee",
            header: t("assignee"),
            cell: (row) => person(row.assignee_id),
            sort: (row) => person(row.assignee_id),
            hideOnMobile: true,
          },
          {
            key: "due",
            header: t("dueDate"),
            cell: (row) => <span className="numeric">{formatDate(row.due_date, language)}</span>,
            sort: (row) => row.due_date ?? "",
            hideOnMobile: true,
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.archived_at ? "archived" : row.status} />,
            sort: (row) => row.status,
          },
        ]}
        fields={[
          {
            name: "unit_id",
            label: "unit",
            type: "select",
            options: units.map((unit) => ({ value: unit.id, label: unit.unit_number })),
            half: true,
            section: "secBasics",
          },
          {
            name: "status",
            label: "status",
            type: "select",
            options: statusOptions,
            half: true,
            section: "secBasics",
          },
          {
            name: "stage_id",
            label: "stage",
            type: "select",
            optional: true,
            options: (lookups.data?.stages ?? []).map((stage) => ({
              value: stage.id,
              label: `${unitNumber(stage.unit_id ?? "")} · ${localize(stage.name_ar, stage.name_en)}`,
            })),
            section: "secBasics",
          },
          { name: "title_ar", label: "titleAr", dir: "rtl", section: "secNames" },
          { name: "title_en", label: "titleEn", dir: "ltr", section: "secNames" },
          { name: "description", label: "description", type: "textarea", section: "secNames" },
          {
            name: "assignee_id",
            label: "assignee",
            type: "select",
            optional: true,
            options: (lookups.data?.assignees ?? []).map((item) => ({
              value: item.id,
              label: localize(item.full_name_ar, item.full_name),
            })),
            half: true,
            section: "secPlanning",
          },
          { name: "due_date", label: "dueDate", type: "date", half: true, section: "secPlanning" },
        ]}
        schema={schema}
        defaults={(row) => ({
          unit_id: row?.unit_id ?? units[0]?.id ?? "",
          stage_id: row?.stage_id ?? null,
          title_ar: row?.title_ar ?? "",
          title_en: row?.title_en ?? "",
          description: row?.description ?? "",
          assignee_id: row?.assignee_id ?? null,
          due_date: row?.due_date ?? "",
          status: row?.status ?? "open",
        })}
        menu={[
          {
            label: t("history"),
            icon: History,
            onSelect: (row) =>
              setHistory({
                type: "snag_items",
                id: row.id,
                label: localize(row.title_ar, row.title_en),
              }),
          },
        ]}
      />
      <EntityHistory target={history} onClose={() => setHistory(null)} />
    </>
  );
}
