import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Rows3,
  Rows4,
  Search,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sort?: (row: T) => string | number;
  className?: string;
  hideOnMobile?: boolean;
};
export type Density = "comfortable" | "compact";

export function useDensity() {
  const [density, setDensity] = useState<Density>("comfortable");
  useEffect(() => {
    if (window.localStorage.getItem("mad-density") === "compact") setDensity("compact");
  }, []);
  const toggle = () =>
    setDensity((value) => {
      const next = value === "compact" ? "comfortable" : "compact";
      window.localStorage.setItem("mad-density", next);
      return next;
    });
  return { density, toggle };
}

/** Shared admin table: search, sorting, filters, pagination, density, and loading / empty / error states. */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  search,
  filters,
  toolbar,
  actions,
  loading,
  error,
  onRetry,
  emptyTitle,
  pageSize = 10,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  search?: (row: T) => string;
  filters?: ReactNode;
  toolbar?: ReactNode;
  actions?: (row: T) => ReactNode;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  pageSize?: number;
}) {
  const { t, language } = useLanguage();
  const { density, toggle } = useDensity();
  const [text, setText] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const visible = useMemo(() => {
    const needle = text.trim().toLowerCase();
    let list =
      needle && search ? rows.filter((row) => search(row).toLowerCase().includes(needle)) : rows;
    const column = sort ? columns.find((item) => item.key === sort.key) : undefined;
    if (sort && column?.sort) {
      const read = column.sort;
      list = [...list].sort((a, b) => {
        const x = read(a);
        const y = read(b);
        return (
          (typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y), language)) * sort.dir
        );
      });
    }
    return list;
  }, [rows, text, sort, columns, search, language]);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  useEffect(() => {
    setPage(0);
  }, [text, rows.length]);
  const slice = visible.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const cellPad = density === "compact" ? "px-3 py-1.5" : "px-4 py-3";

  return (
    <div className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        {search && (
          <div className="relative min-w-40 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              className="h-9 ps-9 text-xs"
            />
          </div>
        )}
        {filters}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={toggle}
            aria-label={`${t("density")}: ${t(density)}`}
            title={`${t("density")}: ${t(density)}`}
          >
            {density === "compact" ? <Rows4 className="size-4" /> : <Rows3 className="size-4" />}
          </Button>
          {toolbar}
        </div>
      </div>
      {loading ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState error={error} {...(onRetry ? { retry: onRetry } : {})} />
      ) : visible.length === 0 ? (
        <EmptyState title={emptyTitle ?? t("empty")} />
      ) : (
        <div className="max-h-[68vh] overflow-auto">
          <table className="w-full min-w-max border-collapse text-xs sm:min-w-full">
            <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--border)]">
              <tr>
                {columns.map((column) => {
                  const active = sort?.key === column.key;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                      className={cn(
                        "whitespace-nowrap text-start text-[11px] font-semibold text-muted-foreground",
                        cellPad,
                        column.hideOnMobile && "hidden md:table-cell",
                      )}
                    >
                      {column.sort ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 hover:text-foreground"
                          onClick={() =>
                            setSort(
                              active
                                ? sort.dir === 1
                                  ? { key: column.key, dir: -1 }
                                  : null
                                : { key: column.key, dir: 1 },
                            )
                          }
                        >
                          {column.header}
                          {active ? (
                            sort.dir === 1 ? (
                              <ArrowUp className="size-3" />
                            ) : (
                              <ArrowDown className="size-3" />
                            )
                          ) : (
                            <ChevronsUpDown className="size-3 opacity-50" />
                          )}
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
                {actions && (
                  <th
                    scope="col"
                    className={cn(
                      "text-end text-[11px] font-semibold text-muted-foreground",
                      cellPad,
                    )}
                  >
                    <span className="sr-only">{t("actions")}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {slice.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-muted/50">
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        "align-middle",
                        cellPad,
                        column.className,
                        column.hideOnMobile && "hidden md:table-cell",
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                  {actions && <td className={cn("text-end", cellPad)}>{actions(row)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && !error && visible.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-[11px] text-muted-foreground">
          <span className="numeric">
            {t("showing")} {formatNumber(safePage * pageSize + 1, language)}–
            {formatNumber(Math.min(visible.length, (safePage + 1) * pageSize), language)} {t("of")}{" "}
            {formatNumber(visible.length, language)}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="size-8"
              disabled={safePage === 0}
              onClick={() => setPage(safePage - 1)}
              aria-label={t("previous")}
            >
              <ChevronLeft className="size-4 rtl:rotate-180" />
            </Button>
            <span className="numeric px-2">
              {formatNumber(safePage + 1, language)} / {formatNumber(pages, language)}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="size-8"
              disabled={safePage >= pages - 1}
              onClick={() => setPage(safePage + 1)}
              aria-label={t("next")}
            >
              <ChevronRight className="size-4 rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
