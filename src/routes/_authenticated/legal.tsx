import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, Share2, Upload } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey, type Row } from "@/lib/db";
import { BLUEPRINT_TYPES, checkFile, safeFileName } from "@/lib/files";
import { cleanupFile } from "@/lib/files-cleanup";
import { optDate, optId, optText, oneOf, req } from "@/lib/form-schema";
import { formatDate, todayIso } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useLookups } from "@/lib/modules";
import { useCrud } from "@/lib/use-crud";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { FilePreview, type PreviewFile } from "@/components/file-preview";
import { ModulePage, pageHead } from "@/components/module-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/legal")({
  head: pageHead("Legal vault"),
  component: LegalPage,
});

type Doc = Row<"legal_documents">;
const TYPES = ["sale_contract", "permit", "guarantee", "other"] as const;
const typeKey = (type: string) => `doc_${type}` as TranslationKey;

function LegalPage() {
  const { t, language } = useLanguage();
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const crud = useCrud("legal_documents");
  const { projectOptions, unitOptions, projectLabel, unitLabel } = useLookups();
  const admin = role === "super_admin";
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [uploading, setUploading] = useState<{ supersedes: Doc | null } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const types = TYPES.map((value) => ({ value, label: t(typeKey(value)) }));
  const soon = (date: string | null) => !!date && date <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const upload = async (values: Record<string, unknown>) => {
    if (!file) return void toast.error(t("vRequired"));
    const check = await checkFile(file, BLUEPRINT_TYPES);
    if (!check.ok) return void toast.error(t("errFileType"));
    setBusy(true);
    const path = `legal/${crypto.randomUUID()}-${safeFileName(file.name)}`;
    const stored = await supabase.storage.from("project-files").upload(path, file, { contentType: check.mime });
    if (stored.error) {
      setBusy(false);
      return void toast.error(t(errorKey(stored.error)));
    }
    const previous = uploading?.supersedes;
    const { error } = await supabase.from("legal_documents").insert({
      title: String(values["title"]),
      document_type: String(values["document_type"]),
      project_id: (values["project_id"] as string | null) ?? null,
      unit_id: (values["unit_id"] as string | null) ?? null,
      expiry_date: (values["expiry_date"] as string | null) ?? null,
      notes: (values["notes"] as string | null) ?? null,
      version: previous ? `V${Number(previous.version.replace(/\D/g, "") || 1) + 1}` : "V1",
      supersedes_id: previous?.id ?? null,
      file_path: path,
      file_name: file.name,
      mime_type: check.mime,
    });
    setBusy(false);
    if (error) {
      await cleanupFile("project-files", path);
      return void toast.error(t(errorKey(error)));
    }
    toast.success(t("saved"));
    setUploading(null);
    setFile(null);
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
  };
  return (
    <ModulePage
      roles={["super_admin", "accountant"]}
      resource="legal"
      title={t("legalVault")}
      description={t("legalDesc")}
      actions={
        admin && (
          <Button size="sm" onClick={() => setUploading({ supersedes: null })}>
            <Upload className="size-4" /> {t("uploadDocument")}
          </Button>
        )
      }
    >
      <AdminCrud<Doc>
        table="legal_documents"
        queryKey={["legal"]}
        load={async () => {
          const { data, error } = await supabase.from("legal_documents").select("*").order("created_at", { ascending: false });
          if (error) throw error;
          return data;
        }}
        title={t("document")}
        canCreate={false}
        canEdit={() => admin}
        canDelete={() => admin}
        afterDelete={async (row) => {
          if (!(await cleanupFile("project-files", row.file_path))) toast.warning(t("cleanupPending"));
        }}
        search={(row) => `${row.title} ${row.notes ?? ""}`}
        columns={[
          {
            key: "title",
            header: t("title"),
            cell: (row) => (
              <div>
                <p>{row.title}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t(typeKey(row.document_type))} · {row.version}
                  {!row.is_current && ` · ${t("superseded")}`}
                  {row.shared_with_client && ` · ${t("sharedWithClient")}`}
                </p>
              </div>
            ),
          },
          { key: "where", header: t("project"), cell: (row) => `${projectLabel(row.project_id)}${row.unit_id ? ` · ${unitLabel(row.unit_id)}` : ""}`, hideOnMobile: true },
          {
            key: "expiry",
            header: t("expiryDate"),
            sort: (row) => row.expiry_date ?? "9999",
            cell: (row) => <span className={row.is_current && soon(row.expiry_date) ? "font-semibold text-destructive" : undefined}>{formatDate(row.expiry_date, language)}</span>,
          },
        ]}
        filters={[
          { key: "type", label: "type", options: types, match: (row, value) => row.document_type === value },
          { key: "expiring", label: "expiryDate", options: [{ value: "soon", label: t("expiringSoon") }], match: (row) => row.is_current && soon(row.expiry_date) },
        ]}
        fields={[
          { name: "title", label: "title" },
          { name: "document_type", label: "type", type: "select", options: types, half: true },
          { name: "expiry_date", label: "expiryDate", type: "date", optional: true, half: true },
          { name: "notes", label: "notes", type: "textarea", optional: true },
        ]}
        schema={z.object({ title: req(), document_type: oneOf(TYPES), expiry_date: optDate, notes: optText(1000) })}
        defaults={(row) => ({ title: row?.title ?? "", document_type: row?.document_type ?? "other", expiry_date: row?.expiry_date ?? "", notes: row?.notes ?? "" })}
        menu={[
          { label: t("preview"), icon: Eye, onSelect: (row) => setPreview({ bucket: "project-files", path: row.file_path, name: row.file_name ?? row.title, mime: row.mime_type }) },
          { label: t("newVersion"), icon: Upload, show: (row) => admin && row.is_current, onSelect: (row) => setUploading({ supersedes: row }) },
          {
            label: t("toggleClientShare"),
            icon: Share2,
            show: (row) => admin && !!row.unit_id && row.is_current,
            onSelect: (row) => crud.update.mutate({ id: row.id, values: { shared_with_client: !row.shared_with_client } }),
          },
        ]}
      />
      <EntityDrawer
        open={!!uploading}
        onOpenChange={(open) => !open && setUploading(null)}
        title={t(uploading?.supersedes ? "newVersion" : "uploadDocument")}
        fields={[
          { name: "title", label: "title" },
          { name: "document_type", label: "type", type: "select", options: types, half: true },
          { name: "expiry_date", label: "expiryDate", type: "date", optional: true, half: true },
          { name: "project_id", label: "project", type: "select", options: projectOptions, optional: true, half: true },
          { name: "unit_id", label: "unit", type: "select", options: unitOptions, optional: true, half: true },
          { name: "notes", label: "notes", type: "textarea", optional: true },
        ]}
        schema={z.object({ title: req(), document_type: oneOf(TYPES), expiry_date: optDate, project_id: optId, unit_id: optId, notes: optText(1000) })}
        defaults={{
          title: uploading?.supersedes?.title ?? "",
          document_type: uploading?.supersedes?.document_type ?? "sale_contract",
          expiry_date: "",
          project_id: uploading?.supersedes?.project_id ?? "_none",
          unit_id: uploading?.supersedes?.unit_id ?? "_none",
          notes: "",
        }}
        onSubmit={upload}
        saving={busy}
      >
        <div className="space-y-1.5">
          <label htmlFor="legal-file" className="text-xs font-medium">
            {t("file")} (PDF / PNG / JPEG · 25 MB)
          </label>
          <Input id="legal-file" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </div>
      </EntityDrawer>
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </ModulePage>
  );
}
