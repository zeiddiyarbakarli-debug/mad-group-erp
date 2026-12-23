import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { BLUEPRINT_TYPES, checkAttachment, OFFICE_TYPES, safeFileName } from "@/lib/files";
import { formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { FilePreview, type PreviewFile } from "@/components/file-preview";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export type AttachmentTarget = {
  type: "ledger" | "change_order" | "quotation" | "petty_cash" | "stock_movement" | "supplier_bill";
  id: string;
  label: string;
};

/** Receipts and invoices kept against one record. Who may see or add them is decided by the backend. */
export function AttachmentsDrawer({
  target,
  onClose,
}: {
  target: AttachmentTarget | null;
  onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const key = ["attachments", target?.type, target?.id];
  const query = useQuery({
    queryKey: key,
    enabled: !!target,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("file_attachments")
        .select("*")
        .eq("entity_type", target!.type)
        .eq("entity_id", target!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const upload = async (file: File | undefined) => {
    if (!file || !target || !user) return;
    const check = await checkAttachment(file);
    if (!check.ok) {
      toast.error(t("errFileType"));
      return;
    }
    setBusy(true);
    const path = `attachments/${user.id}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
    const stored = await supabase.storage
      .from("project-files")
      .upload(path, file, { contentType: check.mime });
    if (stored.error) {
      toast.error(t(errorKey(stored.error)));
      setBusy(false);
      return;
    }
    const { error } = await supabase.from("file_attachments").insert({
      entity_type: target.type,
      entity_id: target.id,
      file_path: path,
      file_name: file.name.slice(0, 200),
      mime_type: check.mime,
      uploaded_by: user.id,
    });
    if (error) {
      await supabase.storage.from("project-files").remove([path]);
      toast.error(t(errorKey(error)));
    } else {
      toast.success(t("saved"));
      void queryClient.invalidateQueries({ queryKey: key });
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const remove = async (id: string, path: string) => {
    const { error } = await supabase.from("file_attachments").delete().eq("id", id);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    await supabase.storage.from("project-files").remove([path]);
    void queryClient.invalidateQueries({ queryKey: key });
  };
  return (
    <>
      <Sheet open={!!target} onOpenChange={(open) => !open && onClose()}>
        <SheetContent
          side={language === "ar" ? "left" : "right"}
          className="w-full overflow-y-auto sm:max-w-lg"
        >
          <SheetHeader>
            <SheetTitle>{t("attachments")}</SheetTitle>
            <SheetDescription>{target?.label}</SheetDescription>
          </SheetHeader>
          <div className="space-y-4 p-4">
            <input
              ref={input}
              type="file"
              accept={[...BLUEPRINT_TYPES, ...Object.values(OFFICE_TYPES)].join(",")}
              className="hidden"
              onChange={(event) => void upload(event.target.files?.[0])}
            />
            <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>
              <Upload className="size-4" /> {t("uploadFile")}
            </Button>
            {query.isLoading ? (
              <p className="text-sm text-muted-foreground">…</p>
            ) : (query.data ?? []).length === 0 ? (
              <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                <Paperclip className="mx-auto mb-2 size-5" />
                {t("noAttachments")}
              </p>
            ) : (
              <ul className="divide-y rounded-md border">
                {(query.data ?? []).map((file) => (
                  <li
                    key={file.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium" dir="ltr">
                        {file.file_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(file.created_at, language)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={t("preview")}
                        onClick={() =>
                          setPreview({
                            bucket: "project-files",
                            path: file.file_path,
                            name: file.file_name,
                            mime: file.mime_type,
                          })
                        }
                      >
                        <Eye className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-destructive"
                        aria-label={t("delete")}
                        onClick={() => void remove(file.id, file.file_path)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </>
  );
}
