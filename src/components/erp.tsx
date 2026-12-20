import type { ReactNode } from "react";
import { AlertCircle, ArrowUpLeft, ArrowUpRight, Inbox, LoaderCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div className="min-w-0">{eyebrow && <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{eyebrow}</p>}<h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[28px]">{title}</h1>{description && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>}</div>{actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}</div>;
}

export function LoadingState() {
  const { t } = useLanguage();
  return <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-muted-foreground" role="status"><LoaderCircle className="size-6 animate-spin" /><p className="text-sm">{t("loading")}</p></div>;
}

export function ErrorState({ retry }: { retry?: () => void }) {
  const { t } = useLanguage();
  return <div className="card-surface flex min-h-56 flex-col items-center justify-center p-8 text-center"><AlertCircle className="size-6 text-destructive" /><p className="mt-3 text-sm text-muted-foreground">{t("error")}</p>{retry && <Button variant="outline" size="sm" onClick={retry} className="mt-4">{t("retry")}</Button>}</div>;
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return <div className="flex min-h-48 flex-col items-center justify-center p-8 text-center"><Inbox className="size-7 text-muted-foreground" strokeWidth={1.5} /><p className="mt-3 text-sm font-medium">{title}</p>{description && <p className="mt-2 max-w-sm text-xs leading-6 text-muted-foreground">{description}</p>}</div>;
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  const keyMap: Record<string, Parameters<ReturnType<typeof useLanguage>["t"]>[0]> = { available: "available", reserved: "reserved", sold: "sold", pending: "pending", in_progress: "inProgress", done: "done", issue: "issue", open: "open", completed: "completed", approved: "approved", rejected: "rejected", paid: "paid", overdue: "overdue" };
  const styles: Record<string, string> = { available: "bg-success/10 text-success border-success/20", done: "bg-success/10 text-success border-success/20", completed: "bg-success/10 text-success border-success/20", approved: "bg-success/10 text-success border-success/20", paid: "bg-success/10 text-success border-success/20", sold: "bg-info/10 text-info border-info/20", in_progress: "bg-info/10 text-info border-info/20", reserved: "bg-warning/15 text-warning-foreground border-warning/25", pending: "bg-muted text-muted-foreground", open: "bg-warning/15 text-warning-foreground border-warning/25", issue: "bg-destructive/10 text-destructive border-destructive/20", rejected: "bg-destructive/10 text-destructive border-destructive/20", overdue: "bg-destructive/10 text-destructive border-destructive/20" };
  const key = keyMap[status];
  return <span className={cn("inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-semibold", styles[status] ?? "bg-muted text-muted-foreground")}>{key ? t(key) : status}</span>;
}

export function ProgressBar({ value, dark = false }: { value: number; dark?: boolean }) {
  return <div className="flex items-center gap-3"><Progress value={Math.min(100, Math.max(0, value))} className={cn("h-1.5 flex-1", dark && "bg-white/10")} /><span className="numeric w-11 text-end text-xs font-semibold">{Math.round(value)}%</span></div>;
}

export function StatCard({ label, children, icon: Icon, trend }: { label: string; children: ReactNode; icon: React.ComponentType<{ className?: string }>; trend?: string }) {
  return <article className="card-surface relative overflow-hidden p-5"><div className="flex items-start justify-between gap-3"><p className="text-xs font-medium text-muted-foreground">{label}</p><div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><Icon className="size-4" /></div></div><div className="mt-4">{children}</div>{trend && <p className="mt-3 flex items-center gap-1 text-[11px] text-success">{trend === "up" ? <ArrowUpRight className="size-3" /> : <ArrowUpLeft className="size-3" />}{trend}</p>}</article>;
}

export function FieldRow({ label, value }: { label: string; value: ReactNode }) {
  return <div className="flex items-center justify-between gap-4 border-b py-3 text-sm last:border-0"><span className="text-xs text-muted-foreground">{label}</span><span className="text-end font-medium">{value}</span></div>;
}
