import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, ImageOff, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { NameRow, Row } from "@/lib/db";
import { cleanupFile } from "@/lib/files-cleanup";
import { optText } from "@/lib/form-schema";
import { formatDate, formatNumber } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { useCrud } from "@/lib/use-crud";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
import { EntityDrawer } from "@/components/admin/entity-drawer";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/erp";
import { usePhotoUrls } from "@/components/photo-gallery";
import { SitePhotoUpload } from "@/components/site-photo-upload";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/photos")({ component: PhotosTab });

type Photo = Row<"site_photos">;
const PAGE = 24;
const schema = z.object({ caption_ar: optText(300), caption_en: optText(300) });

function PhotosTab() {
  const { t, language, localize } = useLanguage();
  const crud = useCrud("site_photos");
  const [unitId, setUnitId] = useState("_all");
  const [visibility, setVisibility] = useState("_all");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Photo | null>(null);
  const [deleting, setDeleting] = useState<Photo | null>(null);
  const lookups = useQuery({
    queryKey: ["admin", "photo-lookups"],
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
  // Filters and paging run in the database, so the gallery stays fast as photos accumulate.
  const query = useQuery({
    queryKey: ["admin", "photos", unitId, visibility, page],
    queryFn: async () => {
      let request = supabase
        .from("site_photos")
        .select("*", { count: "exact" })
        .order("taken_at", { ascending: false })
        .order("id")
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (unitId !== "_all") request = request.eq("unit_id", unitId);
      if (visibility !== "_all")
        request = request.eq("is_client_visible", visibility === "visible");
      const { data, error, count } = await request;
      if (error) throw error;
      return { photos: data, total: count ?? data.length };
    },
  });
  const photos = query.data?.photos ?? [];
  const urls = usePhotoUrls(photos.map((photo) => photo.file_path));
  const units = lookups.data?.units ?? [];
  const unitNumber = (id: string) => units.find((unit) => unit.id === id)?.unit_number ?? "—";
  const person = (id: string | null) => {
    const row = lookups.data?.names.find((item) => item.id === id);
    return row ? localize(row.full_name_ar, row.full_name) : "—";
  };
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE));
  const remove = async () => {
    if (!deleting) return;
    try {
      await crud.remove.mutateAsync(deleting.id);
      if (!(await cleanupFile("site-photos", deleting.file_path)))
        toast.warning(t("cleanupPending"));
      setDeleting(null);
    } catch {
      /* toast shown */
    }
  };
  return (
    <>
      <div className="card-surface mb-4 flex flex-wrap items-center gap-2 p-3">
        <Select
          value={unitId}
          onValueChange={(value) => {
            setUnitId(value);
            setPage(0);
          }}
        >
          <SelectTrigger className="h-9 w-[160px] text-xs" aria-label={t("unit")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">
              {t("unit")}: {t("all")}
            </SelectItem>
            {units.map((unit) => (
              <SelectItem key={unit.id} value={unit.id}>
                <span className="numeric">{unit.unit_number}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={visibility}
          onValueChange={(value) => {
            setVisibility(value);
            setPage(0);
          }}
        >
          <SelectTrigger className="h-9 w-[190px] text-xs" aria-label={t("clientVisibility")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">
              {t("clientVisibility")}: {t("all")}
            </SelectItem>
            <SelectItem value="visible">{t("visibleToClient")}</SelectItem>
            <SelectItem value="hidden">{t("hiddenFromClient")}</SelectItem>
          </SelectContent>
        </Select>
        <span className="numeric ms-auto text-xs text-muted-foreground">
          {formatNumber(query.data?.total ?? 0, language)}
        </span>
        <SitePhotoUpload
          units={units}
          canPublish
          variant="default"
          {...(unitId !== "_all" ? { defaultUnitId: unitId } : {})}
        />
      </div>
      {query.isLoading ? (
        <div className="card-surface">
          <ListSkeleton />
        </div>
      ) : query.isError ? (
        <ErrorState retry={() => void query.refetch()} error={query.error} />
      ) : photos.length === 0 ? (
        <div className="card-surface">
          <EmptyState title={t("noPhotos")} />
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {photos.map((photo) => {
            const url = urls.data?.[photo.file_path];
            const caption = localize(photo.caption_ar, photo.caption_en);
            return (
              <li key={photo.id} className="card-surface overflow-hidden">
                <div className="flex aspect-[4/3] items-center justify-center bg-muted">
                  {url ? (
                    <img
                      src={url}
                      alt={caption || t("sitePhotos")}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <ImageOff className="size-5 text-muted-foreground" aria-hidden />
                  )}
                </div>
                <div className="space-y-2 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="numeric font-semibold" dir="ltr">
                      {unitNumber(photo.unit_id)}
                    </span>
                    <span className="numeric text-[11px] text-muted-foreground">
                      {formatDate(photo.taken_at, language)}
                    </span>
                  </div>
                  <p className="line-clamp-2 min-h-8 text-muted-foreground">{caption || "—"}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {person(photo.uploaded_by)}
                  </p>
                  <div className="flex items-center justify-between gap-1 border-t pt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-[11px]"
                      aria-pressed={photo.is_client_visible}
                      onClick={() =>
                        crud.update.mutate({
                          id: photo.id,
                          values: { is_client_visible: !photo.is_client_visible },
                        })
                      }
                    >
                      {photo.is_client_visible ? (
                        <Eye className="size-3.5" />
                      ) : (
                        <EyeOff className="size-3.5" />
                      )}
                      {t(photo.is_client_visible ? "visibleToClient" : "hiddenFromClient")}
                    </Button>
                    <span className="flex">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={t("edit")}
                        title={t("edit")}
                        onClick={() => setEditing(photo)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-destructive hover:text-destructive"
                        aria-label={t("delete")}
                        title={t("delete")}
                        onClick={() => setDeleting(photo)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-xs">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t("previous")}
          </Button>
          <span className="numeric">
            {formatNumber(page + 1, language)} / {formatNumber(pages, language)}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            {t("next")}
          </Button>
        </div>
      )}
      <EntityDrawer
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={`${t("edit")} · ${t("caption")}`}
        schema={schema}
        saving={crud.saving}
        fields={[
          { name: "caption_ar", label: "captionAr", type: "textarea", dir: "rtl" },
          { name: "caption_en", label: "captionEn", type: "textarea", dir: "ltr" },
        ]}
        defaults={{ caption_ar: editing?.caption_ar ?? "", caption_en: editing?.caption_en ?? "" }}
        onSubmit={async (values) => {
          try {
            await crud.update.mutateAsync({ id: editing!.id, values });
            setEditing(null);
          } catch {
            /* toast shown */
          }
        }}
      />
      <ConfirmDrawer
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("confirmDelete")}
        description={t("confirmDeleteDescription")}
        consequences={[t("photoDeleteNote")]}
        onConfirm={() => void remove()}
        pending={crud.removing}
      />
    </>
  );
}
