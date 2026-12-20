import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Eye, GitBranch, History, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { NameRow, Row } from "@/lib/db";
import { cleanupFile } from "@/lib/files-cleanup";
import { oneOf, optText, req } from "@/lib/form-schema";
import { formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityHistory } from "@/components/admin/entity-history";
import { BlueprintUpload } from "@/components/blueprint-upload";
import { StatusBadge } from "@/components/erp";
import { FilePreview, type PreviewFile } from "@/components/file-preview";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/blueprints")({
  component: BlueprintsTab,
});

type Blueprint = Row<"blueprints">;
const schema = z.object({
  title_ar: req(160),
  title_en: req(160),
  discipline: req(60),
  version: req(20),
  status: oneOf(["pending", "approved", "rejected"]),
  client_comment: optText(1000),
});

function BlueprintsTab() {
  const { t, language, localize } = useLanguage();
  const [history, setHistory] = useState<{ type: string; id: string; label: string } | null>(null);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [upload, setUpload] = useState<{ unitId: string; previous: Blueprint | null } | null>(null);
  const [uploadUnit, setUploadUnit] = useState("");
  const lookups = useQuery({
    queryKey: ["admin", "blueprint-lookups"],
    queryFn: async () => {
      const [units, names] = await Promise.all([
        supabase.from("units").select("id,unit_number").order("unit_number"),
        supabase.from("profiles").select("id,full_name,full_name_ar"),
      ]);
      if (units.error) throw units.error;
      if (names.error) throw names.error;
      return { units: units.data, names: names.data as NameRow[] };
    },
  });
  const units = lookups.data?.units ?? [];
  const unitNumber = (id: string) => units.find((unit) => unit.id === id)?.unit_number ?? "—";
  const person = (id: string | null) => {
    const row = lookups.data?.names.find((item) => item.id === id);
    return row ? localize(row.full_name_ar, row.full_name) : "—";
  };
  const statusOptions = (["pending", "approved", "rejected"] as const).map((value) => ({
    value,
    label: t(value),
  }));
  return (
    <>
      <AdminCrud<Blueprint>
        table="blueprints"
        queryKey={["blueprints"]}
        title={t("blueprints_")}
        canCreate={false}
        deleteConsequences={["blueprintDeleteNote"]}
        load={async () => {
          const { data, error } = await supabase
            .from("blueprints")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000);
          if (error) throw error;
          return data;
        }}
        afterDelete={async (row) => {
          if (!(await cleanupFile("project-files", row.file_path)))
            toast.warning(t("cleanupPending"));
        }}
        search={(row) =>
          `${row.title_ar} ${row.title_en} ${row.discipline} ${row.version} ${unitNumber(row.unit_id)}`
        }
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
            match: (row, value) => row.status === value,
          },
          {
            key: "current",
            label: "version",
            options: [
              { value: "current", label: t("currentVersion") },
              { value: "old", label: t("superseded") },
            ],
            match: (row, value) => (value === "current" ? row.is_current : !row.is_current),
          },
        ]}
        columns={[
          {
            key: "title",
            header: t("title"),
            cell: (row) => (
              <div className="min-w-40">
                <p className="font-medium">{localize(row.title_ar, row.title_en)}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {row.discipline} · {row.file_name ?? t("noFile")}
                </p>
              </div>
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
            key: "version",
            header: t("version"),
            cell: (row) => (
              <span className="flex items-center gap-1.5">
                <span className="numeric font-semibold" dir="ltr">
                  {row.version}
                </span>
                {!row.is_current && (
                  <span className="rounded border px-1 text-[10px] text-muted-foreground">
                    {t("superseded")}
                  </span>
                )}
              </span>
            ),
            sort: (row) => row.version,
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.status} />,
            sort: (row) => row.status,
          },
          {
            key: "uploader",
            header: t("uploadedBy"),
            cell: (row) => person(row.uploaded_by),
            hideOnMobile: true,
          },
          {
            key: "approved",
            header: t("approvalDate"),
            cell: (row) => <span className="numeric">{formatDate(row.approved_at, language)}</span>,
            sort: (row) => row.approved_at ?? "",
            hideOnMobile: true,
          },
        ]}
        fields={[
          { name: "title_ar", label: "titleAr", dir: "rtl", section: "secNames" },
          { name: "title_en", label: "titleEn", dir: "ltr", section: "secNames" },
          { name: "discipline", label: "discipline", half: true, section: "secBasics" },
          { name: "version", label: "version", dir: "ltr", half: true, section: "secBasics" },
          {
            name: "status",
            label: "status",
            type: "select",
            options: statusOptions,
            section: "secBasics",
            hint: "approvalStamped",
          },
          {
            name: "client_comment",
            label: "clientComment",
            type: "textarea",
            section: "secBasics",
          },
        ]}
        schema={schema}
        defaults={(row) => ({
          title_ar: row?.title_ar ?? "",
          title_en: row?.title_en ?? "",
          discipline: row?.discipline ?? "",
          version: row?.version ?? "",
          status: row?.status ?? "pending",
          client_comment: row?.client_comment ?? "",
        })}
        toolbar={
          <>
            <Select value={uploadUnit} onValueChange={setUploadUnit}>
              <SelectTrigger
                className="numeric h-9 w-[130px] text-xs"
                dir="ltr"
                aria-label={t("selectUnit")}
              >
                <SelectValue placeholder={t("selectUnit")} />
              </SelectTrigger>
              <SelectContent>
                {units.map((unit) => (
                  <SelectItem key={unit.id} value={unit.id}>
                    <span className="numeric">{unit.unit_number}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              className="h-9"
              disabled={!uploadUnit}
              onClick={() => setUpload({ unitId: uploadUnit, previous: null })}
            >
              <Upload className="size-4" />
              {t("uploadBlueprint")}
            </Button>
          </>
        }
        menu={[
          {
            label: t("filePreview"),
            icon: Eye,
            show: (row) => !!row.file_path,
            onSelect: (row) =>
              setPreview({
                bucket: "project-files",
                path: row.file_path!,
                name: row.file_name ?? row.version,
                mime: row.mime_type,
              }),
          },
          {
            label: t("newVersion"),
            icon: GitBranch,
            show: (row) => row.is_current,
            onSelect: (row) => setUpload({ unitId: row.unit_id, previous: row }),
          },
          {
            label: t("history"),
            icon: History,
            onSelect: (row) =>
              setHistory({
                type: "blueprints",
                id: row.id,
                label: `${localize(row.title_ar, row.title_en)} · ${row.version}`,
              }),
          },
        ]}
      />
      <BlueprintUpload
        open={!!upload}
        onOpenChange={(open) => {
          if (!open) setUpload(null);
        }}
        unitId={upload?.unitId ?? ""}
        unitLabel={unitNumber(upload?.unitId ?? "")}
        previous={upload?.previous ?? null}
      />
      <FilePreview file={preview} onClose={() => setPreview(null)} />
      <EntityHistory target={history} onClose={() => setHistory(null)} />
    </>
  );
}
