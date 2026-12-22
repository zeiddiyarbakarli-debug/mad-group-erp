import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouterState } from "@tanstack/react-router";
import {
  AlertCircle,
  Archive,
  Ban,
  CheckCircle2,
  CircleDashed,
  ChevronRight,
  CircleDot,
  Clock3,
  Inbox,
  Loader,
  LoaderCircle,
  PauseCircle,
  ShieldAlert,
  TriangleAlert,
  WifiOff,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { navItems } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Section › page trail shown above every page title (the admin area draws its own). */
function Trail() {
  const { t } = useLanguage();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname.startsWith("/admin")) return null;
  const item = navItems.find(
    (entry) => pathname === entry.to || pathname.startsWith(`${entry.to}/`),
  );
  if (!item) return null;
  return (
    <nav
      aria-label={t("breadcrumb")}
      className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground"
    >
      <span>{t(item.section)}</span>
      <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
      <span className="text-foreground/80">{t(item.label)}</span>
    </nav>
  );
}

// The header's action area is a portal target, so a page body can place its single primary
// action (add / create) in the header, where every page expects it.
let slot: HTMLElement | null = null;
const slotListeners = new Set<() => void>();
const setSlot = (element: HTMLElement | null) => {
  if (slot === element) return;
  slot = element;
  slotListeners.forEach((listener) => listener());
};
const subscribeSlot = (listener: () => void) => {
  slotListeners.add(listener);
  return () => void slotListeners.delete(listener);
};

/** Renders its children inside the current page header's action area (after any fixed actions). */
export function HeaderAction({ children }: { children: ReactNode }) {
  const target = useSyncExternalStore(
    subscribeSlot,
    () => slot,
    () => null,
  );
  return target ? createPortal(children, target) : null;
}

/** One header for every page: trail, title, short description, then the page actions. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  /** Kept for existing callers; the trail above the title replaces it. */
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <Trail />
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      <div ref={setSlot} className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">
        {actions}
      </div>
    </div>
  );
}

export function LoadingState() {
  const { t } = useLanguage();
  return (
    <div
      className="flex min-h-64 flex-col items-center justify-center gap-3 text-muted-foreground"
      role="status"
    >
      <LoaderCircle className="size-6 animate-spin" />
      <p className="text-sm">{t("loading")}</p>
    </div>
  );
}

/** Skeleton for data-heavy pages: a row of figures and a content block. */
export function PageSkeleton({ cards = 4 }: { cards?: number }) {
  const { t } = useLanguage();
  return (
    <div role="status" aria-label={t("loading")} className="space-y-5">
      <Skeleton className="h-9 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: cards }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  const { t } = useLanguage();
  return (
    <div role="status" aria-label={t("loading")} className="space-y-2 p-4">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-11 rounded-md" />
      ))}
    </div>
  );
}

export function ErrorState({ retry, error }: { retry?: () => void; error?: unknown }) {
  const { t } = useLanguage();
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  const denied = (error as { code?: string } | undefined)?.code === "42501";
  const Icon = offline ? WifiOff : denied ? ShieldAlert : AlertCircle;
  return (
    <div
      className="card-surface flex min-h-56 flex-col items-center justify-center p-8 text-center"
      role="alert"
    >
      <Icon className="size-6 text-destructive" />
      <p className="mt-3 text-sm text-muted-foreground">
        {t(offline ? "errNetwork" : denied ? "accessDenied" : "error")}
      </p>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry} className="mt-4">
          {t("retry")}
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center p-8 text-center">
      <Inbox className="size-7 text-muted-foreground" strokeWidth={1.5} />
      <p className="mt-3 text-sm font-medium">{title}</p>
      {description && (
        <p className="mt-2 max-w-sm text-xs leading-6 text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

type Tone = "success" | "warning" | "danger" | "info" | "neutral";
const tones: Record<Tone, string> = {
  success: "border-success/30 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/15 text-warning-foreground",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  info: "border-info/30 bg-info/10 text-info",
  neutral: "border-border bg-muted text-foreground/75",
};
const statusMeta: Record<string, { label: TranslationKey; tone: Tone; icon: LucideIcon }> = {
  available: { label: "available", tone: "success", icon: CheckCircle2 },
  reserved: { label: "reserved", tone: "warning", icon: Clock3 },
  sold: { label: "sold", tone: "info", icon: CircleDot },
  pending: { label: "pending", tone: "neutral", icon: CircleDashed },
  in_progress: { label: "inProgress", tone: "info", icon: Loader },
  done: { label: "done", tone: "success", icon: CheckCircle2 },
  issue: { label: "issue", tone: "danger", icon: TriangleAlert },
  open: { label: "open", tone: "warning", icon: CircleDot },
  completed: { label: "completed", tone: "success", icon: CheckCircle2 },
  approved: { label: "approved", tone: "success", icon: CheckCircle2 },
  rejected: { label: "rejected", tone: "danger", icon: XCircle },
  paid: { label: "paid", tone: "success", icon: CheckCircle2 },
  overdue: { label: "overdueStatus", tone: "danger", icon: TriangleAlert },
  cancelled: { label: "cancelled", tone: "neutral", icon: Ban },
  archived: { label: "archived", tone: "neutral", icon: Archive },
  active: { label: "active", tone: "success", icon: CheckCircle2 },
  inactive: { label: "inactive", tone: "neutral", icon: Ban },
  on_hold: { label: "onHold", tone: "warning", icon: PauseCircle },
  draft: { label: "draft", tone: "neutral", icon: CircleDashed },
  sent: { label: "sent", tone: "info", icon: Clock3 },
  unpaid: { label: "unpaid", tone: "warning", icon: Clock3 },
  purchased: { label: "purchased", tone: "success", icon: CheckCircle2 },
  voided: { label: "voided", tone: "neutral", icon: Ban },
};

/** Status is always shown with an icon and a translated label, never by colour alone. */
export function StatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  const meta = statusMeta[status];
  const Icon = meta?.icon ?? CircleDashed;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        tones[meta?.tone ?? "neutral"],
      )}
    >
      <Icon className="size-3 shrink-0" strokeWidth={2} aria-hidden />
      {meta ? t(meta.label) : status}
    </span>
  );
}

export function ProgressBar({ value, dark = false }: { value: number; dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Progress
        value={Math.min(100, Math.max(0, value))}
        className={cn("h-1.5 flex-1", dark && "bg-white/10")}
      />
      <span className="numeric w-11 text-end text-xs font-semibold">{Math.round(value)}%</span>
    </div>
  );
}

export function StatCard({
  label,
  children,
  icon: Icon,
  to,
}: {
  label: string;
  children: ReactNode;
  icon: LucideIcon;
  to?: ReactNode;
}) {
  return (
    <article className="card-surface relative overflow-hidden p-3.5 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <div className="hidden size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground sm:flex">
          <Icon className="size-4" strokeWidth={1.7} />
        </div>
      </div>
      <div className="mt-3 sm:mt-4">{children}</div>
      {to}
    </article>
  );
}

export function FieldRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-3 text-sm last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-end font-medium">{value}</span>
    </div>
  );
}
