import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { NameRow } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/erp";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const actionLabels: Record<string, TranslationKey> = {
  insert: "actCreated",
  update: "actUpdated",
  delete: "actDeleted",
  password_reset: "resetPassword",
};
const show = (value: unknown) =>
  value === null || value === undefined || value === ""
    ? "—"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

/** Before / after values of one audit record; for updates only the changed fields are listed. */
export function AuditDiff({ before, after }: { before: unknown; after: unknown }) {
  const { t } = useLanguage();
  const o = (before ?? {}) as Record<string, unknown>;
  const n = (after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter(
    (key) =>
      key !== "updated_at" &&
      (before === null || after === null || JSON.stringify(o[key]) !== JSON.stringify(n[key])),
  );
  if (keys.length === 0) return <p className="text-xs text-muted-foreground">—</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="text-start text-muted-foreground">
            <th className="py-1 pe-3 text-start font-medium">{t("field_")}</th>
            <th className="py-1 pe-3 text-start font-medium">{t("before")}</th>
            <th className="py-1 text-start font-medium">{t("after")}</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => (
            <tr key={key} className="border-t align-top">
              <td className="numeric py-1.5 pe-3 font-medium" dir="ltr">
                {key}
              </td>
              <td className="max-w-[180px] break-words py-1.5 pe-3 text-muted-foreground">
                {show(o[key])}
              </td>
              <td className="max-w-[180px] break-words py-1.5">{show(n[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Change history of one record, from the protected audit log. */
export function EntityHistory({
  target,
  onClose,
}: {
  target: { type: string; id: string; label: string } | null;
  onClose: () => void;
}) {
  const { t, language, localize } = useLanguage();
  const query = useQuery({
    queryKey: ["admin", "history", target?.type, target?.id],
    enabled: !!target,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("entity_type", target!.type)
        .eq("entity_key", target!.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      const ids = [...new Set(data.flatMap((entry) => (entry.actor_id ? [entry.actor_id] : [])))];
      const names = ids.length
        ? await supabase.rpc("display_names", { _ids: ids })
        : { data: [] as NameRow[] };
      return { entries: data, names: (names.data ?? []) as NameRow[] };
    },
  });
  return (
    <Sheet
      open={!!target}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side={language === "ar" ? "left" : "right"}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
      >
        <SheetHeader className="border-b p-5 pe-12 text-start">
          <SheetTitle className="text-base">{t("history")}</SheetTitle>
          <SheetDescription>{target?.label}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {query.isLoading ? (
            <ListSkeleton rows={4} />
          ) : query.isError ? (
            <ErrorState retry={() => void query.refetch()} error={query.error} />
          ) : !query.data || query.data.entries.length === 0 ? (
            <EmptyState title={t("noHistory")} />
          ) : (
            <ol className="divide-y">
              {query.data.entries.map((entry) => {
                const actor = query.data.names.find((item) => item.id === entry.actor_id);
                return (
                  <li key={entry.id} className="p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">
                        {t(actionLabels[entry.action] ?? "actUpdated")} ·{" "}
                        {actor ? localize(actor.full_name_ar, actor.full_name) : t("system")}
                      </span>
                      <span className="numeric text-[11px] text-muted-foreground">
                        {formatDateTime(entry.created_at, language)}
                      </span>
                    </div>
                    <AuditDiff before={entry.old_values} after={entry.new_values} />
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
