import { createFileRoute } from "@tanstack/react-router";
import { History } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Row } from "@/lib/db";
import { oneOf, optDate, optText, req } from "@/lib/form-schema";
import { formatDate, formatNumber } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityHistory } from "@/components/admin/entity-history";
import { ProgressBar, StatusBadge } from "@/components/erp";

export const Route = createFileRoute("/_authenticated/admin/projects")({ component: ProjectsTab });

type ProjectRow = Row<"projects"> & { unitCount: number };
const schema = z.object({
  code: req(30),
  name_ar: req(),
  name_en: req(),
  location_ar: req(),
  location_en: req(),
  description_ar: optText(2000),
  description_en: optText(2000),
  status: oneOf(["active", "completed", "on_hold"]),
  start_date: optDate,
  target_date: optDate,
});

function ProjectsTab() {
  const { t, language, localize } = useLanguage();
  const [history, setHistory] = useState<{ type: string; id: string; label: string } | null>(null);
  const statusOptions = [
    { value: "active", label: t("active") },
    { value: "completed", label: t("completed") },
    { value: "on_hold", label: t("onHold") },
  ];
  return (
    <>
      <AdminCrud<ProjectRow>
        table="projects"
        queryKey={["projects"]}
        title={t("project")}
        archivable
        deleteConsequences={["unitsExist"]}
        load={async () => {
          const [projects, units] = await Promise.all([
            supabase.from("projects").select("*").order("code"),
            supabase.from("units").select("project_id"),
          ]);
          if (projects.error) throw projects.error;
          if (units.error) throw units.error;
          return projects.data.map((project) => ({
            ...project,
            unitCount: units.data.filter((unit) => unit.project_id === project.id).length,
          }));
        }}
        search={(row) =>
          `${row.code} ${row.name_ar} ${row.name_en} ${row.location_ar} ${row.location_en}`
        }
        filters={[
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
            key: "code",
            header: t("projectCode"),
            cell: (row) => (
              <span className="numeric font-semibold" dir="ltr">
                {row.code}
              </span>
            ),
            sort: (row) => row.code,
          },
          {
            key: "name",
            header: t("name"),
            cell: (row) => (
              <div className="min-w-40">
                <p className="font-medium">{localize(row.name_ar, row.name_en)}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {localize(row.location_ar, row.location_en)}
                </p>
              </div>
            ),
            sort: (row) => localize(row.name_ar, row.name_en),
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.archived_at ? "archived" : row.status} />,
            sort: (row) => row.status,
          },
          {
            key: "units",
            header: t("units"),
            cell: (row) => <span className="numeric">{formatNumber(row.unitCount, language)}</span>,
            sort: (row) => row.unitCount,
          },
          {
            key: "completion",
            header: t("completion"),
            cell: (row) => (
              <div className="w-32">
                <ProgressBar value={Number(row.completion_percentage)} />
              </div>
            ),
            sort: (row) => Number(row.completion_percentage),
            hideOnMobile: true,
          },
          {
            key: "target",
            header: t("targetDate"),
            cell: (row) => <span className="numeric">{formatDate(row.target_date, language)}</span>,
            sort: (row) => row.target_date ?? "",
            hideOnMobile: true,
          },
        ]}
        fields={[
          { name: "code", label: "projectCode", dir: "ltr", half: true, section: "secBasics" },
          {
            name: "status",
            label: "status",
            type: "select",
            options: statusOptions,
            half: true,
            section: "secBasics",
          },
          { name: "name_ar", label: "nameAr", dir: "rtl", section: "secNames" },
          { name: "name_en", label: "nameEn", dir: "ltr", section: "secNames" },
          { name: "location_ar", label: "locationAr", dir: "rtl", section: "secNames" },
          { name: "location_en", label: "locationEn", dir: "ltr", section: "secNames" },
          {
            name: "description_ar",
            label: "descriptionAr",
            type: "textarea",
            dir: "rtl",
            section: "secDescription",
          },
          {
            name: "description_en",
            label: "descriptionEn",
            type: "textarea",
            dir: "ltr",
            section: "secDescription",
          },
          {
            name: "start_date",
            label: "startDate",
            type: "date",
            half: true,
            section: "secPlanning",
          },
          {
            name: "target_date",
            label: "targetDate",
            type: "date",
            half: true,
            section: "secPlanning",
          },
        ]}
        schema={schema}
        defaults={(row) => ({
          code: row?.code ?? "",
          name_ar: row?.name_ar ?? "",
          name_en: row?.name_en ?? "",
          location_ar: row?.location_ar ?? "مدينة ماروتا، دمشق",
          location_en: row?.location_en ?? "Marota City, Damascus",
          description_ar: row?.description_ar ?? "",
          description_en: row?.description_en ?? "",
          status: row?.status ?? "active",
          start_date: row?.start_date ?? "",
          target_date: row?.target_date ?? "",
        })}
        menu={[
          {
            label: t("history"),
            icon: History,
            onSelect: (row) =>
              setHistory({
                type: "projects",
                id: row.id,
                label: localize(row.name_ar, row.name_en),
              }),
          },
        ]}
      />
      <EntityHistory target={history} onClose={() => setHistory(null)} />
    </>
  );
}
