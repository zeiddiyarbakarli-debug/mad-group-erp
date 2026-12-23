import { useQuery } from "@tanstack/react-query";
import { Download, FileWarning } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isOffice } from "@/lib/files";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";

export type PreviewFile = {
  bucket: "project-files" | "site-photos";
  path: string;
  name: string;
  mime?: string | null;
};

/** In-app preview for private files. Links are short-lived and issued only if the reader may see the file. */
export function FilePreview({ file, onClose }: { file: PreviewFile | null; onClose: () => void }) {
  const { t, language } = useLanguage();
  const query = useQuery({
    queryKey: ["signed-url", file?.bucket, file?.path],
    enabled: !!file,
    staleTime: 90_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(file!.bucket)
        .createSignedUrl(file!.path, 120);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  const isPdf = file?.mime === "application/pdf" || !!file?.path.toLowerCase().endsWith(".pdf");
  const download = async () => {
    if (!file) return;
    const { data, error } = await supabase.storage
      .from(file.bucket)
      .createSignedUrl(file.path, 60, { download: file.name });
    if (error) {
      toast.error(t("error"));
      return;
    }
    const link = document.createElement("a");
    link.href = data.signedUrl;
    link.download = file.name;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };
  return (
    <Sheet
      open={!!file}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side={language === "ar" ? "left" : "right"}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl"
      >
        <SheetHeader className="border-b p-4 pe-12 text-start">
          <SheetTitle className="truncate text-sm">{file?.name}</SheetTitle>
          <SheetDescription>{t("filePreview")}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 bg-muted">
          {query.isLoading ? (
            <div className="p-4">
              <Skeleton className="h-[60vh] w-full" />
            </div>
          ) : query.isError || !query.data ? (
            <div
              className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
              role="alert"
            >
              <FileWarning className="size-7 text-destructive" />
              <p className="text-sm text-muted-foreground">{t("previewUnavailable")}</p>
              <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
                {t("retry")}
              </Button>
            </div>
          ) : isPdf ? (
            <iframe
              title={file?.name ?? t("filePreview")}
              src={query.data}
              className="size-full min-h-[70vh] border-0 bg-white"
            />
          ) : isOffice(file?.mime) || /\.(dxf|dwg|ifc|csv|txt)$/i.test(file?.path ?? "") ? (
            <p className="flex h-full items-center justify-center p-8 text-center text-sm text-muted-foreground">
              {t("previewDownloadOnly")}
            </p>
          ) : (
            <div className="flex size-full items-center justify-center overflow-auto p-4">
              <img
                src={query.data}
                alt={file?.name ?? ""}
                className="max-h-full max-w-full rounded-md object-contain"
              />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t p-3">
          <Button variant="outline" onClick={onClose}>
            {t("close")}
          </Button>
          <Button onClick={() => void download()} disabled={!query.data}>
            <Download className="size-4" />
            {t("downloadFile")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
