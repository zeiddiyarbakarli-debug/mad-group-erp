import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, ImagePlus, RotateCcw, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { PHOTO_TYPES, checkFile, formatBytes, storagePath } from "@/lib/files";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

type Stage = "idle" | "uploading" | "saving" | "failed";
const fileErrors: Record<"empty" | "tooLarge" | "badType", TranslationKey> = {
  empty: "fileEmpty",
  tooLarge: "fileTooLarge",
  badType: "photoBadType",
};

/** Site photo upload for field and office users. The photo goes to the unit's private folder; the record is saved after it. */
export function SitePhotoUpload({
  units,
  defaultUnitId,
  canPublish,
  variant = "outline",
}: {
  units: { id: string; unit_number: string }[];
  defaultUnitId?: string;
  canPublish: boolean;
  variant?: "outline" | "default";
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [unitId, setUnitId] = useState(defaultUnitId ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [captionAr, setCaptionAr] = useState("");
  const [captionEn, setCaptionEn] = useState("");
  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [problem, setProblem] = useState<TranslationKey | null>(null);

  useEffect(() => {
    if (open) setUnitId(defaultUnitId ?? units[0]?.id ?? "");
  }, [open, defaultUnitId, units]);
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const reset = () => {
    setFile(null);
    setCaptionAr("");
    setCaptionEn("");
    setVisible(false);
    setStage("idle");
    setProblem(null);
  };
  const pick = async (picked: File | undefined) => {
    if (!picked) return;
    const check = await checkFile(picked, PHOTO_TYPES);
    if (!check.ok) {
      setFile(null);
      setProblem(fileErrors[check.reason]);
      return;
    }
    setProblem(null);
    setStage("idle");
    setFile(picked);
  };
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!file || !user || !unitId) return;
    const check = await checkFile(file, PHOTO_TYPES);
    if (!check.ok) {
      setProblem(fileErrors[check.reason]);
      return;
    }
    setProblem(null);
    setStage("uploading");
    const path = storagePath(unitId, file.name);
    const uploaded = await supabase.storage
      .from("site-photos")
      .upload(path, file, { contentType: check.mime, upsert: false });
    if (uploaded.error) {
      setStage("failed");
      setProblem(errorKey(uploaded.error));
      return;
    }
    setStage("saving");
    const { error } = await supabase.from("site_photos").insert({
      unit_id: unitId,
      file_path: path,
      caption_ar: captionAr.trim() || null,
      caption_en: captionEn.trim() || null,
      uploaded_by: user.id,
      is_client_visible: canPublish && visible,
    });
    if (error) {
      await supabase.storage.from("site-photos").remove([path]); // never leave a file without its record
      setStage("failed");
      setProblem(errorKey(error));
      return;
    }
    for (const key of ["finishing", "field", "portal", "admin"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(t("photoUploaded"));
    reset();
    setOpen(false);
  };
  const busy = stage === "uploading" || stage === "saving";

  return (
    <>
      <Button
        variant={variant}
        className="min-h-11"
        onClick={() => setOpen(true)}
        disabled={units.length === 0}
      >
        <Camera className="size-4" />
        {t("uploadPhoto")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) {
            setOpen(next);
            if (!next) reset();
          }
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("uploadPhoto")}</DialogTitle>
            <DialogDescription>{t("photoUploadHint")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <div className="space-y-2">
              <Label>{t("unit")}</Label>
              <Select value={unitId} onValueChange={setUnitId} disabled={busy}>
                <SelectTrigger className="numeric min-h-11" dir="ltr">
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
            </div>
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept={PHOTO_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => cameraRef.current?.click()}
              >
                <Camera className="size-4" />
                {t("takePhoto")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => galleryRef.current?.click()}
              >
                <ImagePlus className="size-4" />
                {t("chooseFromGallery")}
              </Button>
            </div>
            {preview && file && (
              <div className="overflow-hidden rounded-md border">
                <img
                  src={preview}
                  alt={t("photoPreview")}
                  className="max-h-56 w-full bg-muted object-contain"
                />
                <p
                  className="numeric truncate border-t px-3 py-2 text-[11px] text-muted-foreground"
                  dir="ltr"
                >
                  {file.name} · {formatBytes(file.size)}
                </p>
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">{t("photoRules")}</p>
            <div className="space-y-2">
              <Label htmlFor="photo-caption-ar">{t("photoCaptionAr")}</Label>
              <Input
                id="photo-caption-ar"
                dir="rtl"
                maxLength={200}
                value={captionAr}
                onChange={(event) => setCaptionAr(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="photo-caption-en">{t("photoCaptionEn")}</Label>
              <Input
                id="photo-caption-en"
                dir="ltr"
                maxLength={200}
                value={captionEn}
                onChange={(event) => setCaptionEn(event.target.value)}
                disabled={busy}
              />
            </div>
            {canPublish && (
              <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border px-3">
                <Label htmlFor="photo-visible">{t("visibleToClient")}</Label>
                <Switch
                  id="photo-visible"
                  checked={visible}
                  onCheckedChange={setVisible}
                  disabled={busy}
                />
              </div>
            )}
            {busy && (
              <div role="status" className="space-y-2">
                <Progress value={stage === "uploading" ? 45 : 90} className="h-1.5" />
                <p className="text-xs text-muted-foreground">
                  {t(stage === "uploading" ? "uploading" : "savingRecord")}
                </p>
              </div>
            )}
            {problem && (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {t(problem)}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => {
                  reset();
                  setOpen(false);
                }}
              >
                {t("cancel")}
              </Button>
              {stage === "failed" ? (
                <Button type="button" className="min-h-11" onClick={() => void submit()}>
                  <RotateCcw className="size-4" />
                  {t("retry")}
                </Button>
              ) : (
                <Button type="submit" className="min-h-11" disabled={busy || !file || !unitId}>
                  <Upload className="size-4" />
                  {busy ? t("uploading") : t("upload")}
                </Button>
              )}
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
