import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { errorKey, type Row } from "@/lib/db";
import { BLUEPRINT_TYPES, checkFile, storagePath } from "@/lib/files";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const fileErrors: Record<"empty" | "tooLarge" | "badType", TranslationKey> = {
  empty: "fileEmpty",
  tooLarge: "fileTooLarge",
  badType: "fileBadType",
};

/** Uploads a blueprint, or a new version of one. A new version never replaces the earlier file: both stay in the history. */
export function BlueprintUpload({
  open,
  onOpenChange,
  unitId,
  unitLabel,
  previous,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unitId: string;
  unitLabel: string;
  previous?: Row<"blueprints"> | null;
}) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [titleAr, setTitleAr] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [version, setVersion] = useState("V1");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<TranslationKey | null>(null);
  useEffect(() => {
    if (!open) return;
    setTitleAr(previous?.title_ar ?? "");
    setTitleEn(previous?.title_en ?? "");
    setDiscipline(previous?.discipline ?? "");
    const match = previous?.version.match(/^V(\d+)$/i);
    setVersion(previous ? (match ? `V${Number(match[1]) + 1}` : "") : "V1");
    setFile(null);
    setProblem(null);
  }, [open, previous]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    const check = await checkFile(file, BLUEPRINT_TYPES);
    if (!check.ok) {
      setProblem(fileErrors[check.reason]);
      return;
    }
    setBusy(true);
    setProblem(null);
    const path = storagePath(unitId, file.name);
    const uploaded = await supabase.storage
      .from("project-files")
      .upload(path, file, { contentType: check.mime, upsert: false });
    if (uploaded.error) {
      setBusy(false);
      setProblem(errorKey(uploaded.error));
      return;
    }
    const { error } = await supabase.from("blueprints").insert({
      unit_id: unitId,
      title_ar: titleAr.trim(),
      title_en: titleEn.trim(),
      discipline: discipline.trim(),
      version: version.trim(),
      file_name: file.name,
      file_path: path,
      mime_type: check.mime,
      ...(previous ? { supersedes_id: previous.id } : {}),
    });
    if (error) {
      await supabase.storage.from("project-files").remove([path]);
      setBusy(false);
      setProblem(errorKey(error));
      return;
    }
    setBusy(false);
    for (const key of ["finishing", "portal", "admin", "dashboard"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(t("saved"));
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{previous ? t("newVersion") : t("uploadBlueprint")}</DialogTitle>
          <DialogDescription>
            <span className="numeric" dir="ltr">
              {unitLabel}
            </span>
            {previous ? ` · ${previous.version}` : ""}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bp-title-ar">{t("titleAr")}</Label>
            <Input
              id="bp-title-ar"
              required
              maxLength={160}
              dir="rtl"
              value={titleAr}
              onChange={(event) => setTitleAr(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bp-title-en">{t("titleEn")}</Label>
            <Input
              id="bp-title-en"
              required
              maxLength={160}
              dir="ltr"
              value={titleEn}
              onChange={(event) => setTitleEn(event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="bp-version">{t("version")}</Label>
              <Input
                id="bp-version"
                required
                maxLength={20}
                dir="ltr"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bp-discipline">{t("discipline")}</Label>
              <Input
                id="bp-discipline"
                required
                maxLength={60}
                value={discipline}
                onChange={(event) => setDiscipline(event.target.value)}
                disabled={!!previous}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="bp-file">{t("file")}</Label>
            <Input
              id="bp-file"
              type="file"
              required
              accept=".pdf,.png,.jpg,.jpeg"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setProblem(null);
              }}
              className="pt-2"
            />
            <p className="text-[11px] text-muted-foreground">{t("blueprintRules")}</p>
          </div>
          {problem && (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {t(problem)}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy || !file}>
            <FileUp className="size-4" />
            {busy ? t("uploading") : t("upload")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
