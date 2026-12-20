import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Banknote, Building2, CheckCircle2, Clock3, TrendingUp, WalletCards } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getDashboardData } from "@/lib/dashboard";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { ErrorState, LoadingState, PageHeader, ProgressBar, StatCard } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [
    { title: "Executive Dashboard | MAD Group" }, { name: "description", content: "Live project, unit, cash-flow, and operational alerts for MAD Group." },
    { property: "og:title", content: "MAD Group Executive Dashboard" }, { property: "og:description", content: "Marota City development operations at a glance." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: DashboardPage,
});

function DashboardPage() {
  const { t, language, localize } = useLanguage();
  const { role } = useAuth();
  const [currency, setCurrency] = useState<"USD" | "SYP">("USD");
  const query = useQuery({ queryKey: ["dashboard"], queryFn: getDashboardData });
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState retry={() => void query.refetch()} />;
  const data = query.data;
  const unitCount = (status: string) => data.units.filter((unit) => unit.status === status).length;
  const totals = (direction: string, code: "USD" | "SYP") => data.cashFlow.filter((row) => row.direction === direction && row.currency === code).reduce((sum, row) => sum + Number(row.total), 0);
  const activeFinishing = data.units.filter((unit) => unit.status === "sold" && Number(unit.completion_percentage) < 100).length;
  const months = [...new Set(data.cashFlow.map((row) => row.month))].sort();
  const chartData = months.map((month) => {
    const rows = data.cashFlow.filter((row) => row.month === month && row.currency === currency);
    return { month: new Intl.DateTimeFormat(language === "ar" ? "ar-SY" : "en-US", { month: "short" }).format(new Date(month ?? "")), cashIn: rows.find((row) => row.direction === "in")?.total ?? 0, cashOut: rows.find((row) => row.direction === "out")?.total ?? 0 };
  });
  const alerts = [
    { icon: Clock3, label: t("overdue"), value: data.overdueCount, show: true },
    { icon: AlertTriangle, label: t("snags"), value: data.openSnags, show: role !== "accountant" },
    { icon: CheckCircle2, label: t("changeOrders"), value: data.pendingChanges, show: role !== "accountant" },
  ].filter((item) => item.show);

  return <>
    <PageHeader eyebrow={`${t("overview")} · ${t("today")}`} title={t("dashboard")} description={language === "ar" ? "مؤشرات المشاريع والحركة المالية وسير التنفيذ في مكان واحد." : "Project indicators, cash movement, and delivery progress in one workspace."} actions={<span className="rounded-md border bg-card px-3 py-2 text-[10px] font-medium text-muted-foreground">{t("sampleData")}</span>} />
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <StatCard label={t("activeProjects")} icon={Building2}><p className="numeric text-3xl font-semibold">{formatNumber(activeFinishing, language)}</p><p className="mt-2 text-[11px] text-muted-foreground">{formatNumber(data.projects.length, language)} {t("projects")}</p></StatCard>
      <StatCard label={t("units")} icon={WalletCards}><div className="flex items-end gap-2"><p className="numeric text-3xl font-semibold">{formatNumber(data.units.length, language)}</p><span className="pb-1 text-[10px] text-muted-foreground">{t("total")}</span></div><div className="mt-3 flex gap-3 text-[10px]"><span className="text-success">{formatNumber(unitCount("available"), language)} {t("available")}</span><span className="text-warning-foreground">{formatNumber(unitCount("reserved"), language)} {t("reserved")}</span><span className="text-info">{formatNumber(unitCount("sold"), language)} {t("sold")}</span></div></StatCard>
      <StatCard label={t("cashIn")} icon={ArrowDownLeft}><p className="numeric text-xl font-semibold text-success">{formatMoney(totals("in", "USD"), "USD", language)}</p><p className="numeric mt-2 text-xs font-medium text-muted-foreground">{formatMoney(totals("in", "SYP"), "SYP", language)}</p></StatCard>
      <StatCard label={t("cashOut")} icon={ArrowUpRight}><p className="numeric text-xl font-semibold">{formatMoney(totals("out", "USD"), "USD", language)}</p><p className="numeric mt-2 text-xs font-medium text-muted-foreground">{formatMoney(totals("out", "SYP"), "SYP", language)}</p></StatCard>
      {role === "super_admin" ? <StatCard label={t("netProfit")} icon={TrendingUp}><p className="numeric text-xl font-semibold">{formatMoney(totals("in", "USD") - totals("out", "USD"), "USD", language)}</p><p className="numeric mt-2 text-xs font-medium text-muted-foreground">{formatMoney(totals("in", "SYP") - totals("out", "SYP"), "SYP", language)}</p></StatCard> : <StatCard label={t("overdue")} icon={Clock3}><p className="numeric text-3xl font-semibold text-destructive">{formatNumber(data.overdueCount, language)}</p><p className="numeric mt-2 text-xs text-muted-foreground">{formatMoney(data.overdue.filter((row) => row.currency === "USD").reduce((sum, row) => sum + Number(row.amount), 0), "USD", language)}</p></StatCard>}
    </section>

    <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.75fr)]">
      <article className="card-surface p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">{t("cashFlow")}</h2><p className="mt-1 text-[10px] text-muted-foreground">USD / SYP · {t("currency")}</p></div><div className="flex rounded-md border bg-muted p-1">{(["USD", "SYP"] as const).map((code) => <button key={code} onClick={() => setCurrency(code)} className={cn("numeric rounded px-3 py-1.5 text-[10px] font-semibold transition-colors", currency === code ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>{code}</button>)}</div></div>
        <div className="mt-6 h-[290px] w-full" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={4} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} /><YAxis axisLine={false} tickLine={false} width={52} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickFormatter={(value) => currency === "USD" ? `$${Number(value) / 1000}k` : `${Number(value) / 1000000}m`} /><Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={{ border: "1px solid var(--border)", borderRadius: 8, background: "var(--card)", fontSize: 12 }} formatter={(value) => formatMoney(Number(value), currency, language)} /><Bar dataKey="cashIn" name={t("cashIn")} fill="var(--success)" radius={[3, 3, 0, 0]} maxBarSize={24} /><Bar dataKey="cashOut" name={t("cashOut")} fill="var(--primary)" radius={[3, 3, 0, 0]} maxBarSize={24} /></BarChart></ResponsiveContainer></div>
        <div className="mt-3 flex justify-center gap-5 text-[10px] text-muted-foreground"><span className="flex items-center gap-2"><span className="size-2 rounded-sm bg-success" />{t("cashIn")}</span><span className="flex items-center gap-2"><span className="size-2 rounded-sm bg-primary" />{t("cashOut")}</span></div>
      </article>
      <article className="card-surface p-5 sm:p-6"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">{t("alerts")}</h2><span className="flex size-7 items-center justify-center rounded-full bg-destructive/10 text-destructive"><AlertTriangle className="size-3.5" /></span></div><div className="mt-5 space-y-3">{alerts.map((alert) => { const Icon = alert.icon; return <div key={alert.label} className="flex items-center gap-3 rounded-md border bg-background/70 p-3"><div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted"><Icon className="size-4 text-muted-foreground" /></div><div className="min-w-0 flex-1"><p className="text-xs font-medium">{alert.label}</p><p className="mt-1 text-[10px] text-muted-foreground">{t("quickActions")}</p></div><span className="numeric text-xl font-semibold">{formatNumber(alert.value, language)}</span></div>; })}{alerts.every((alert) => alert.value === 0) && <p className="py-6 text-center text-xs text-muted-foreground">{t("noAlerts")}</p>}</div><div className="mt-5 border-t pt-4"><p className="text-[10px] leading-5 text-muted-foreground">{language === "ar" ? "تُحدّث المؤشرات مباشرة عند تغيير حالة المهام والدفعات." : "Indicators update when task and payment statuses change."}</p></div></article>
    </section>

    <section className="mt-5 card-surface p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-sm font-semibold">{t("projects")}</h2><p className="mt-1 text-[10px] text-muted-foreground">{t("completion")}</p></div>{role !== "accountant" && <Link to="/development"><Button variant="outline" size="sm">{t("viewAll")}</Button></Link>}</div><div className="grid gap-4 md:grid-cols-2">{data.projects.map((project) => <article key={project.id} className="rounded-md border bg-background/50 p-4"><div className="flex items-start justify-between gap-4"><div><p className="numeric text-[10px] font-semibold text-muted-foreground">{project.code}</p><h3 className="mt-1 text-sm font-semibold">{localize(project.name_ar, project.name_en)}</h3></div><span className="numeric text-2xl font-semibold">{formatNumber(project.completion_percentage, language)}%</span></div><div className="mt-4"><ProgressBar value={Number(project.completion_percentage)} /></div><div className="mt-4 flex items-center justify-between text-[10px] text-muted-foreground"><span>{formatNumber(data.units.filter((unit) => unit.project_id === project.id).length, language)} {t("units")}</span><span>{localize(project.location_ar, project.location_en)}</span></div></article>)}</div></section>
  </>;
}
