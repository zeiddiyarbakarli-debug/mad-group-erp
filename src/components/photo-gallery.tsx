import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Row } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { EmptyState } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

type Photo = Pick<
  Row<"site_photos">,
  "id" | "file_path" | "caption_ar" | "caption_en" | "taken_at"
>;

/** Signed links for a set of private photos; only photos the reader may see resolve. */
export function usePhotoUrls(paths: string[]) {
  return useQuery({
    queryKey: ["photo-urls", paths.join("|")],
    enabled: paths.length > 0,
    staleTime: 8 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("site-photos")
        .createSignedUrls(paths, 600);
      if (error) throw error;
      return Object.fromEntries(
        data.flatMap((item) =>
          item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [],
        ),
      ) as Record<string, string>;
    },
  });
}

export function PhotoGallery({ photos }: { photos: Photo[] }) {
  const { t, language, localize } = useLanguage();
  const [index, setIndex] = useState<number | null>(null);
  const urls = usePhotoUrls(photos.map((photo) => photo.file_path));
  if (photos.length === 0) return <EmptyState title={t("noPhotos")} />;
  const current = index === null ? undefined : photos[index];
  const step = (delta: number) =>
    setIndex((value) => (value === null ? value : (value + delta + photos.length) % photos.length));
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((photo, position) => {
          const url = urls.data?.[photo.file_path];
          const caption = localize(photo.caption_ar, photo.caption_en);
          return (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setIndex(position)}
                className="group block w-full overflow-hidden rounded-md border bg-muted text-start"
                aria-label={caption || t("sitePhotos")}
              >
                <div className="aspect-[4/3] w-full">
                  {urls.isLoading ? (
                    <Skeleton className="size-full rounded-none" />
                  ) : url ? (
                    <img
                      src={url}
                      alt={caption}
                      loading="lazy"
                      className="size-full object-cover transition-transform group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center">
                      <ImageOff className="size-5 text-muted-foreground" />
                    </div>
                  )}
                </div>
                <div className="bg-card p-2">
                  <p className="truncate text-xs font-medium">{caption || "—"}</p>
                  <p className="numeric mt-0.5 text-[10px] text-muted-foreground">
                    {formatDate(photo.taken_at, language)}
                  </p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog
        open={!!current}
        onOpenChange={(open) => {
          if (!open) setIndex(null);
        }}
      >
        <DialogContent className="max-w-4xl p-3 sm:p-4">
          <DialogTitle className="pe-8 text-sm">
            {current ? localize(current.caption_ar, current.caption_en) || t("sitePhotos") : ""}
          </DialogTitle>
          <DialogDescription className="numeric text-xs">
            {current ? formatDate(current.taken_at, language) : ""}
          </DialogDescription>
          {current && (
            <div className="flex items-center justify-center rounded-md bg-muted">
              {urls.data?.[current.file_path] ? (
                <img
                  src={urls.data[current.file_path]}
                  alt={localize(current.caption_ar, current.caption_en)}
                  className="max-h-[70vh] w-auto max-w-full object-contain"
                />
              ) : (
                <Skeleton className="h-[50vh] w-full" />
              )}
            </div>
          )}
          {photos.length > 1 && (
            <div className="flex justify-between gap-2">
              <Button variant="outline" className="min-h-11" onClick={() => step(-1)}>
                <ChevronLeft className="size-4 rtl:rotate-180" />
                {t("previous")}
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => step(1)}>
                {t("next")}
                <ChevronRight className="size-4 rtl:rotate-180" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
