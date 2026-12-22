import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Building2,
  Camera,
  ChevronRight,
  ClipboardList,
  FileText,
  History,
  Layers3,
  Globe,
  Link2,
  ListChecks,
  Settings,
  ShieldAlert,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { PageHeader } from "@/components/erp";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Content Management | MAD Group" },
      { name: "description", content: "Super Admin content management for MAD Group." },
      { property: "og:title", content: "MAD Group Content Management" },
      {
        property: "og:description",
        content: "Projects, units, workflows, payments, users and settings.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminLayout,
});

const tabs: { to: string; label: TranslationKey; icon: LucideIcon }[] = [
  { to: "/admin/projects", label: "projects_", icon: Building2 },
  { to: "/admin/units", label: "units_", icon: Layers3 },
  { to: "/admin/stages", label: "stagesTasks", icon: ListChecks },
  { to: "/admin/snags", label: "snags_", icon: ClipboardList },
  { to: "/admin/blueprints", label: "blueprints_", icon: FileText },
  { to: "/admin/payments", label: "payments_", icon: Wallet },
  { to: "/admin/links", label: "links", icon: Link2 },
  { to: "/admin/users", label: "users_", icon: UsersRound },
  { to: "/admin/photos", label: "photos_", icon: Camera },
  { to: "/admin/site", label: "websiteContent", icon: Globe },
  { to: "/admin/settings", label: "settings_", icon: Settings },
  { to: "/admin/audit", label: "auditLog", icon: History },
];

function AdminLayout() {
  const { t } = useLanguage();
  const { role } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (role !== "super_admin")
    return (
      <div className="card-surface p-10 text-center" role="alert">
        <ShieldAlert className="mx-auto size-7 text-muted-foreground" />
        <p className="mt-4 text-sm text-muted-foreground">{t("accessDenied")}</p>
      </div>
    );
  const current = tabs.find((tab) => pathname.startsWith(tab.to));
  return (
    <>
      <nav
        aria-label={t("breadcrumb")}
        className="no-print mb-3 flex items-center gap-1.5 text-[11px] text-muted-foreground"
      >
        <Link to="/admin" className="hover:text-foreground">
          {t("contentManagement")}
        </Link>
        {current && (
          <>
            <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
            <span className="font-medium text-foreground" aria-current="page">
              {t(current.label)}
            </span>
          </>
        )}
      </nav>
      <div className="no-print">
        <PageHeader title={t("contentManagement")} description={t("contentDesc")} />
      </div>
      <div className="no-print mb-5">
        <div
          role="tablist"
          aria-label={t("contentManagement")}
          className="flex gap-x-0.5 overflow-x-auto border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = pathname.startsWith(tab.to);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                role="tab"
                aria-selected={active}
                className={cn(
                  "-mb-px flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-2.5 text-xs font-medium transition-colors",
                  active
                    ? "border-brass-deep text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("size-4", active && "text-brass-deep")} strokeWidth={1.7} />
                {t(tab.label)}
              </Link>
            );
          })}
        </div>
      </div>
      <Outlet />
    </>
  );
}
