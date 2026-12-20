import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  AlarmClock,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  ClipboardList,
  FileClock,
  FolderCog,
  Layers3,
  ListChecks,
  TriangleAlert,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getDashboardData } from "@/lib/dashboard";
import { useAuth } from "@/lib/auth";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { sumByCurrency } from "@/lib/payments";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  StatCard,
  StatusBadge,
} from "@/components/erp";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard | MAD Group" },
      {
        name: "description",
        content: "Live project, unit, cash movement, and operational alerts for MAD Group.",
      },
      { property: "og:title", content: "MAD Group Dashboard" },
      { property: "og:description", content: "Marota City development operations at a glance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardPage,
});

const entityLabels: Record<string, TranslationKey> = {
  projects: "projects",
  units: "units",
  tasks: "tasks",
  stages: "stagesTasks",
  payments: "payments_",
  blueprints: "blueprints_",
  site_photos: "photos_",
  snag_items: "snags_",
  user_roles: "users_",
  profiles: "users_",
  unit_clients: "links",
  app_settings: "settings",
  blueprint_comments: "comments",
  stage_templates: "templates",
  auth_user: "users_",
};
const actionLabels: Record<string, TranslationKey> = {
  insert: "actCreated",
  update: "actUpdated",
  delete: "actDeleted",
  password_reset: "resetPassword",
};

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="card-surface p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </article>
  );
}
function MoneyPair({ usd, syp, tone }: { usd: number; syp: number; tone?: string }) {
  const { language } = useLanguage();
  return (
    <>
      <p className={cn("numeric text-xl font-semibold", tone)}>
        {formatMoney(usd, "USD", language)}
      </p>
      <p className="numeric mt-1.5 text-xs font-medium text-muted-foreground">
        {formatMoney(syp, "SYP", language)}
      </p>
    </>
  );
}

function DashboardPage() {
  const { t, language, localize } = useLanguage();
  const { role, user } = useAuth();
  const [currency, setCurrency] = useState<"USD" | "SYP">("USD");
  const query = useQuery({
    queryKey: ["dashboard", role, user?.id],
    queryFn: () => getDashboardData(role!, user!.id),
    enabled: !!role && !!user,
  });
  if (query.isLoading || !role) return <PageSkeleton cards={4} />;
  if (query.isError || !query.data)
    return <ErrorState retry={() => void query.refetch()} error={query.error} />;
  const data = query.data;
  const manager = role === "super_admin" || role === "engineering_supervisor";
  const finance = role === "super_admin" || role === "accountant";
  const engineer = role === "site_engineer";
  const unitCount = (status: string) => data.units.filter((unit) => unit.status === status).length;
  const flow = (direction: string, code: "USD" | "SYP") =>
    data.cashFlow
      .filter((row) => row.direction === direction && row.currency === code)
      .reduce((sum, row) => sum + Number(row.total), 0);
  const months = [...new Set(data.cashFlow.map((row) => row.month))].sort();
  const chartData = months.map((month) => {
    const rows = data.cashFlow.filter((row) => row.month === month && row.currency === currency);
    return {
      month: new Intl.DateTimeFormat(language === "ar" ? "ar-SY-u-nu-latn" : "en-US", {
        month: "short",
      }).format(new Date(month ?? "")),
      cashIn: Number(rows.find((row) => row.direction === "in")?.total ?? 0),
      cashOut: Number(rows.find((row) => row.direction === "out")?.total ?? 0),
    };
  });
  const overduePayments = data.payments.filter((row) => row.computed_status === "overdue");
  const paid = sumByCurrency(data.payments.filter((row) => row.computed_status === "paid"));
  const outstanding = sumByCurrency(
    data.payments.filter(
      (row) => row.computed_status === "pending" || row.computed_status === "overdue",
    ),
  );
  const overdueSum = sumByCurrency(overduePayments);
  const recentPaid = data.payments
    .filter((row) => row.computed_status === "paid" && row.paid_at)
    .sort((a, b) => String(b.paid_at).localeCompare(String(a.paid_at)))
    .slice(0, 6);
  const lateTasks = data.tasks.filter((task) => task.due_date && task.due_date < data.today);
  const todayTasks = data.tasks.filter((task) => task.due_date === data.today);
  const issueTasks = data.tasks.filter((task) => task.status === "issue");
  const activeProjects = data.projects.filter((project) => project.status === "active").length;
  const inFinishing = data.units.filter(
    (unit) => unit.status === "sold" && Number(unit.completion_percentage) < 100,
  ).length;
  const workload = data.people
    .map((person) => ({
      person,
      open: data.tasks.filter((task) => task.assignee_id === person.id).length,
    }))
    .filter((row) => row.open > 0)
    .sort((a, b) => b.open - a.open)
    .slice(0, 6);
  const taskList = (tasks: typeof data.tasks, empty: string) =>
    tasks.length === 0 ? (
      <p className="py-4 text-xs text-muted-foreground">{empty}</p>
    ) : (
      <ul className="divide-y">
        {tasks.slice(0, 6).map((task) => (
          <li key={task.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
            <span className="min-w-0 truncate">{localize(task.title_ar, task.title_en)}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="numeric text-[11px] text-muted-foreground">
                {formatDate(task.due_date, language)}
              </span>
              <StatusBadge status={task.status} />
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <PageHeader
        title={t("dashboard")}
        description={t(
          engineer ? "dashEngineerHint" : finance && !manager ? "dashFinanceHint" : "dashHint",
        )}
        actions={
          role === "super_admin" ? (
            <Link to="/admin">
              <Button variant="outline">
                <FolderCog className="size-4" />
                {t("contentManagement")}
              </Button>
            </Link>
          ) : engineer ? (
            <Link to="/field">
              <Button variant="outline">
                <ListChecks className="size-4" />
                {t("myTasks")}
              </Button>
            </Link>
          ) : undefined
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!engineer && (
          <StatCard label={t("activeProjects")} icon={Building2}>
            <p className="numeric text-3xl font-semibold">
              {formatNumber(activeProjects, language)}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {formatNumber(inFinishing, language)} {t("unitsInFinishing")}
            </p>
          </StatCard>
        )}
        {!engineer && (
          <StatCard label={t("units")} icon={Layers3}>
            <p className="numeric text-3xl font-semibold">
              {formatNumber(data.units.length, language)}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span>
                {formatNumber(unitCount("available"), language)} {t("available")}
              </span>
              <span>
                {formatNumber(unitCount("reserved"), language)} {t("reserved")}
              </span>
              <span>
                {formatNumber(unitCount("sold"), language)} {t("sold")}
              </span>
            </div>
          </StatCard>
        )}
        {finance && (
          <StatCard label={t("overdue")} icon={AlarmClock}>
            <p
              className={cn(
                "numeric text-3xl font-semibold",
                overduePayments.length > 0 && "text-destructive",
              )}
            >
              {formatNumber(overduePayments.length, language)}
            </p>
            <p className="numeric mt-2 text-[11px] text-muted-foreground">
              {formatMoney(overdueSum.USD, "USD", language)} ·{" "}
              {formatMoney(overdueSum.SYP, "SYP", language)}
            </p>
          </StatCard>
        )}
        {finance && (
          <StatCard label={t("netCashMovement")} icon={ArrowLeftRight}>
            <MoneyPair
              usd={flow("in", "USD") - flow("out", "USD")}
              syp={flow("in", "SYP") - flow("out", "SYP")}
              tone="text-brass-deep"
            />
          </StatCard>
        )}
        {role === "engineering_supervisor" && (
          <StatCard label={t("delayedTasks")} icon={AlarmClock}>
            <p
              className={cn(
                "numeric text-3xl font-semibold",
                lateTasks.length > 0 && "text-destructive",
              )}
            >
              {formatNumber(lateTasks.length, language)}
            </p>
          </StatCard>
        )}
        {role === "engineering_supervisor" && (
          <StatCard label={t("pendingApprovals")} icon={FileClock}>
            <p className="numeric text-3xl font-semibold">
              {formatNumber(data.pendingBlueprints + data.pendingChanges, language)}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {formatNumber(data.pendingBlueprints, language)} {t("blueprints_")} ·{" "}
              {formatNumber(data.pendingChanges, language)} {t("changeOrders")}
            </p>
          </StatCard>
        )}
        {engineer && (
          <>
            <StatCard label={t("assignedTasks")} icon={ListChecks}>
              <p className="numeric text-3xl font-semibold">
                {formatNumber(data.tasks.length, language)}
              </p>
            </StatCard>
            <StatCard label={t("dueToday")} icon={ClipboardList}>
              <p className="numeric text-3xl font-semibold">
                {formatNumber(todayTasks.length, language)}
              </p>
            </StatCard>
            <StatCard label={t("overdueTasks")} icon={AlarmClock}>
              <p
                className={cn(
                  "numeric text-3xl font-semibold",
                  lateTasks.length > 0 && "text-destructive",
                )}
              >
                {formatNumber(lateTasks.length, language)}
              </p>
            </StatCard>
            <StatCard label={t("issues")} icon={TriangleAlert}>
              <p className="numeric text-3xl font-semibold">
                {formatNumber(issueTasks.length, language)}
              </p>
            </StatCard>
          </>
        )}
      </section>

      {role === "super_admin" && (
        <section className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("users_")} icon={UsersRound}>
            <p className="numeric text-3xl font-semibold">
              {formatNumber(data.userCount, language)}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {formatNumber(data.clientCount, language)} {t("linkedClients")}
            </p>
          </StatCard>
          <StatCard label={t("pendingApprovals")} icon={FileClock}>
            <p className="numeric text-3xl font-semibold">
              {formatNumber(data.pendingBlueprints + data.pendingChanges, language)}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {formatNumber(data.pendingBlueprints, language)} {t("blueprints_")} ·{" "}
              {formatNumber(data.pendingChanges, language)} {t("changeOrders")}
            </p>
          </StatCard>
          <StatCard label={t("delayedTasks")} icon={AlarmClock}>
            <p
              className={cn(
                "numeric text-3xl font-semibold",
                lateTasks.length > 0 && "text-destructive",
              )}
            >
              {formatNumber(lateTasks.length, language)}
            </p>
          </StatCard>
          <StatCard label={t("openSnags")} icon={TriangleAlert}>
            <p className="numeric text-3xl font-semibold">
              {formatNumber(data.openSnags, language)}
            </p>
          </StatCard>
        </section>
      )}

      {(finance || role === "engineering_supervisor") && (
        <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,0.8fr)]">
          <Panel
            title={t("cashFlow")}
            action={
              <div
                className="flex rounded-md border bg-muted p-1"
                role="group"
                aria-label={t("currency")}
              >
                {(["USD", "SYP"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={currency === code}
                    onClick={() => setCurrency(code)}
                    className={cn(
                      "numeric rounded px-3 py-1.5 text-[11px] font-semibold transition-colors",
                      currency === code
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground",
                    )}
                  >
                    {code}
                  </button>
                ))}
              </div>
            }
          >
            <p className="-mt-2 mb-4 text-[11px] text-muted-foreground">{t("cashFlowNote")}</p>
            {chartData.length === 0 ? (
              <EmptyState title={t("noLedger")} />
            ) : (
              <div className="h-[270px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    barGap={4}
                    margin={{ top: 5, right: 0, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="month"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      width={52}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      tickFormatter={(value) =>
                        currency === "USD"
                          ? `$${Number(value) / 1000}k`
                          : `${Number(value) / 1000000}m`
                      }
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)" }}
                      contentStyle={{
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        background: "var(--card)",
                        fontSize: 12,
                      }}
                      formatter={(value) => formatMoney(Number(value), currency, language)}
                    />
                    <Bar
                      dataKey="cashIn"
                      isAnimationActive={false}
                      name={t("cashIn")}
                      fill="var(--success)"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      dataKey="cashOut"
                      isAnimationActive={false}
                      name={t("cashOut")}
                      fill="var(--primary)"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-md border p-3">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <ArrowDownLeft className="size-3.5" />
                  {t("cashIn")}
                </p>
                <div className="mt-2">
                  <MoneyPair usd={flow("in", "USD")} syp={flow("in", "SYP")} />
                </div>
              </div>
              <div className="rounded-md border p-3">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <ArrowUpRight className="size-3.5" />
                  {t("cashOut")}
                </p>
                <div className="mt-2">
                  <MoneyPair usd={flow("out", "USD")} syp={flow("out", "SYP")} />
                </div>
              </div>
            </div>
          </Panel>
          {finance ? (
            <Panel title={t("installments")}>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-success/30 bg-success/10 p-3">
                  <p className="text-[11px] font-medium text-success">{t("paid")}</p>
                  <div className="mt-2">
                    <MoneyPair usd={paid.USD} syp={paid.SYP} />
                  </div>
                </div>
                <div className="rounded-md bg-muted p-3">
                  <p className="text-[11px] text-muted-foreground">{t("outstanding")}</p>
                  <div className="mt-2">
                    <MoneyPair usd={outstanding.USD} syp={outstanding.SYP} />
                  </div>
                </div>
              </div>
              <h3 className="mb-1 mt-5 text-xs font-semibold">{t("recentPayments")}</h3>
              {recentPaid.length === 0 ? (
                <p className="py-3 text-xs text-muted-foreground">{t("noPayments")}</p>
              ) : (
                <ul className="divide-y">
                  {recentPaid.map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <span className="min-w-0 truncate">
                        {localize(row.label_ar, row.label_en)}
                      </span>
                      <span className="shrink-0 text-end">
                        <span className="numeric block font-semibold">
                          {formatMoney(row.amount, row.currency ?? "USD", language)}
                        </span>
                        <span className="numeric block text-[11px] text-muted-foreground">
                          {formatDate(row.paid_at, language)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : (
            <Panel title={t("workload")}>
              {workload.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">{t("noTasks")}</p>
              ) : (
                <ul className="divide-y">
                  {workload.map((row) => (
                    <li
                      key={row.person.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <span className="truncate">
                        {localize(row.person.full_name_ar, row.person.full_name)}
                      </span>
                      <span className="numeric font-semibold">
                        {formatNumber(row.open, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </section>
      )}

      {(manager || engineer) && (
        <section className="mt-5 grid gap-5 lg:grid-cols-2">
          <Panel title={engineer ? t("dueToday") : t("delayedTasks")}>
            {taskList(engineer ? todayTasks : lateTasks, t("noTasks"))}
          </Panel>
          <Panel title={engineer ? t("overdueTasks") : t("issues")}>
            {taskList(engineer ? lateTasks : issueTasks, t("noAlerts"))}
          </Panel>
          {manager && (
            <Panel title={t("stageProgress")}>
              {data.stages.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">{t("noStages")}</p>
              ) : (
                <div className="space-y-4">
                  {data.stages.map((stage) => (
                    <div key={stage.id}>
                      <p className="mb-1.5 truncate text-xs">
                        {localize(stage.name_ar, stage.name_en)}
                      </p>
                      <ProgressBar value={Number(stage.completion_percentage)} />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          )}
          {role === "super_admin" && (
            <Panel title={t("workload")}>
              {workload.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">{t("noTasks")}</p>
              ) : (
                <ul className="divide-y">
                  {workload.map((row) => (
                    <li
                      key={row.person.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <span className="truncate">
                        {localize(row.person.full_name_ar, row.person.full_name)}
                      </span>
                      <span className="numeric font-semibold">
                        {formatNumber(row.open, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {role === "engineering_supervisor" && (
            <Panel title={t("openSnags")}>
              <p className="numeric text-3xl font-semibold">
                {formatNumber(data.openSnags, language)}
              </p>
              <Link
                to="/finishing"
                className="mt-3 inline-block text-xs font-medium underline underline-offset-4"
              >
                {t("finishing")}
              </Link>
            </Panel>
          )}
        </section>
      )}

      {!engineer && (
        <section className="mt-5">
          <Panel
            title={t("projects")}
            action={
              manager ? (
                <Link to="/development">
                  <Button variant="outline" size="sm">
                    {t("viewAll")}
                  </Button>
                </Link>
              ) : undefined
            }
          >
            {data.projects.length === 0 ? (
              <EmptyState title={t("noProjects")} />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {data.projects.map((project) => (
                  <article key={project.id} className="rounded-md border bg-background/50 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p
                          className="numeric text-[11px] font-semibold text-muted-foreground"
                          dir="ltr"
                        >
                          {project.code}
                        </p>
                        <h3 className="mt-1 truncate text-sm font-semibold">
                          {localize(project.name_ar, project.name_en)}
                        </h3>
                      </div>
                      <span className="numeric text-2xl font-semibold">
                        {formatNumber(project.completion_percentage, language)}%
                      </span>
                    </div>
                    <div className="mt-4">
                      <ProgressBar value={Number(project.completion_percentage)} />
                    </div>
                    <div className="mt-4 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>
                        {formatNumber(
                          data.units.filter((unit) => unit.project_id === project.id).length,
                          language,
                        )}{" "}
                        {t("units")}
                      </span>
                      <span>{localize(project.location_ar, project.location_en)}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Panel>
        </section>
      )}

      {role === "super_admin" && (
        <section className="mt-5">
          <Panel
            title={t("recentActivity")}
            action={
              <Link to="/admin/audit">
                <Button variant="outline" size="sm">
                  {t("auditLog")}
                </Button>
              </Link>
            }
          >
            {data.activity.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">{t("noHistory")}</p>
            ) : (
              <ul className="divide-y">
                {data.activity.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <span>
                      <span className="font-medium">
                        {t(entityLabels[entry.entity_type] ?? "details")}
                      </span>{" "}
                      · {t(actionLabels[entry.action] ?? "actUpdated")}
                    </span>
                    <span className="numeric text-[11px] text-muted-foreground">
                      {formatDateTime(entry.created_at, language)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>
      )}
      {finance && (
        <p className="mt-4 flex items-center gap-2 text-[11px] text-muted-foreground">
          <Wallet className="size-3.5" />
          {t("currencyNote")}
        </p>
      )}
    </>
  );
}
