import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { ZodType } from "zod";
import { HeaderAction } from "@/components/erp";
import type { TableName } from "@/lib/db";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useCrud } from "@/lib/use-crud";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
import { DataTable, type Column } from "@/components/admin/data-table";
import { EntityDrawer, type Field } from "@/components/admin/entity-drawer";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FilterDef<T> = {
  key: string;
  label: TranslationKey;
  options: { value: string; label: string }[];
  match: (row: T, value: string) => boolean;
};
export type MenuAction<T> = {
  label: string;
  icon: LucideIcon;
  onSelect: (row: T) => void;
  show?: (row: T) => boolean;
};

/** One list + drawer screen driven by configuration, reused by the Content Management tabs. */
export function AdminCrud<T extends Record<string, unknown>>({
  table,
  idColumn = "id",
  queryKey,
  load,
  columns,
  search,
  fields,
  schema,
  defaults,
  prepare,
  title,
  createLabel,
  canCreate = true,
  canEdit,
  canDelete,
  archivable,
  deleteConsequences,
  menu,
  toolbar,
  filters = [],
  afterDelete,
  initialFilters,
}: {
  table: TableName;
  idColumn?: string;
  queryKey: readonly unknown[];
  load: () => Promise<T[]>;
  columns: Column<T>[];
  search: (row: T) => string;
  fields: Field[] | ((row: T | null) => Field[]);
  schema: ZodType;
  defaults: (row: T | null) => Record<string, unknown>;
  prepare?: (values: Record<string, unknown>, row: T | null) => Record<string, unknown>;
  title: string;
  createLabel?: string;
  canCreate?: boolean;
  canEdit?: (row: T) => boolean;
  canDelete?: (row: T) => boolean;
  archivable?: boolean;
  deleteConsequences?: TranslationKey[];
  menu?: MenuAction<T>[];
  toolbar?: ReactNode;
  filters?: FilterDef<T>[];
  afterDelete?: (row: T) => Promise<void> | void;
  initialFilters?: Record<string, string>;
}) {
  const { t } = useLanguage();
  const query = useQuery({ queryKey: ["admin", ...queryKey], queryFn: load });
  const crud = useCrud(table, { idColumn });
  const [editing, setEditing] = useState<T | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<T | null>(null);
  const [active, setActive] = useState<Record<string, string>>(initialFilters ?? {});
  const idOf = (row: T) => String(row[idColumn]);
  const rows = (query.data ?? []).filter((row) =>
    filters.every((filter) => {
      const value = active[filter.key];
      return !value || value === "_all" || filter.match(row, value);
    }),
  );
  const allColumns: Column<T>[] = archivable ? columns : columns;
  const save = async (values: Record<string, unknown>) => {
    const payload = prepare ? prepare(values, editing) : values;
    try {
      if (editing) await crud.update.mutateAsync({ id: idOf(editing), values: payload });
      else await crud.create.mutateAsync(payload);
      setFormOpen(false);
    } catch {
      /* the error toast is shown by useCrud; the drawer stays open */
    }
  };
  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await crud.remove.mutateAsync(idOf(deleting));
      await afterDelete?.(deleting);
      setDeleting(null);
    } catch {
      /* toast shown */
    }
  };
  return (
    <>
      <DataTable
        rows={rows}
        columns={allColumns}
        rowKey={idOf}
        search={search}
        loading={query.isLoading}
        error={query.isError ? query.error : undefined}
        onRetry={() => void query.refetch()}
        filters={filters.map((filter) => (
          <Select
            key={filter.key}
            value={active[filter.key] ?? "_all"}
            onValueChange={(value) => setActive((current) => ({ ...current, [filter.key]: value }))}
          >
            <SelectTrigger className="h-9 w-[150px] text-xs" aria-label={t(filter.label)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">
                {t(filter.label)}: {t("all")}
              </SelectItem>
              {filter.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
        toolbar={
          <>
            {toolbar}
            {canCreate && (
              <HeaderAction>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="size-4" />
                  {createLabel ?? t("add")}
                </Button>
              </HeaderAction>
            )}
          </>
        }
        actions={(row) => {
          const extra = (menu ?? []).filter((item) => !item.show || item.show(row));
          const editable = !canEdit || canEdit(row);
          const deletable = !canDelete || canDelete(row);
          const archived = archivable && !!row["archived_at"];
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={t("actions")}
                  title={t("actions")}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {editable && (
                  <DropdownMenuItem
                    onSelect={() => {
                      setEditing(row);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="size-4" />
                    {t("edit")}
                  </DropdownMenuItem>
                )}
                {extra.map((item) => {
                  const Icon = item.icon;
                  return (
                    <DropdownMenuItem key={item.label} onSelect={() => item.onSelect(row)}>
                      <Icon className="size-4" />
                      {item.label}
                    </DropdownMenuItem>
                  );
                })}
                {archivable && (
                  <DropdownMenuItem
                    onSelect={() =>
                      crud.update.mutate({
                        id: idOf(row),
                        values: { archived_at: archived ? null : new Date().toISOString() },
                      })
                    }
                  >
                    {archived ? (
                      <ArchiveRestore className="size-4" />
                    ) : (
                      <Archive className="size-4" />
                    )}
                    {t(archived ? "restore" : "archive")}
                  </DropdownMenuItem>
                )}
                {deletable && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => setDeleting(row)}
                    >
                      <Trash2 className="size-4" />
                      {t("delete")}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        }}
      />
      <EntityDrawer
        open={formOpen}
        onOpenChange={setFormOpen}
        title={`${editing ? t("edit") : t("add")} · ${title}`}
        fields={typeof fields === "function" ? fields(editing) : fields}
        schema={schema}
        defaults={defaults(editing)}
        onSubmit={save}
        saving={crud.saving}
      />
      <ConfirmDrawer
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("confirmDelete")}
        description={t("confirmDeleteDescription")}
        consequences={(deleteConsequences ?? []).map((key) => t(key))}
        onConfirm={() => void confirmDelete()}
        pending={crud.removing}
      />
    </>
  );
}
