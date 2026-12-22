import { BrandLogo, BrandMark } from "@/components/brand-logo";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpenText,
  Boxes,
  Building2,
  ChevronsLeft,
  Coins,
  FilePenLine,
  HandCoins,
  Scale,
  Truck,
  UserSearch,
  Users,
  ClipboardCheck,
  FolderCog,
  HardHat,
  Home,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type AppRole } from "@/lib/auth";
import { setSystemDigits } from "@/lib/format";
import { roleLabels, useLanguage, type LabelOverrides, type TranslationKey } from "@/lib/i18n";
import { useOverrides } from "@/lib/modules";
import { useRealtimeSync } from "@/lib/realtime";
import { cn } from "@/lib/utils";
import { CommandPalette } from "@/components/command-palette";
import { NotificationBell } from "@/components/notification-bell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type NavItem = {
  to: string;
  label: TranslationKey;
  icon: LucideIcon;
  roles: AppRole[];
  section: TranslationKey;
  resource?: string;
};
export const navItems: NavItem[] = [
  {
    to: "/dashboard",
    label: "dashboard",
    icon: LayoutDashboard,
    roles: ["super_admin", "accountant", "engineering_supervisor", "site_engineer"],
    section: "overview",
  },
  {
    to: "/development",
    label: "development",
    icon: Building2,
    roles: ["super_admin", "engineering_supervisor"],
    section: "navOperations",
  },
  {
    to: "/finishing",
    label: "finishing",
    icon: ClipboardCheck,
    roles: ["super_admin", "engineering_supervisor", "site_engineer"],
    section: "navOperations",
  },
  {
    to: "/field",
    label: "field",
    icon: HardHat,
    roles: ["site_engineer", "contractor", "craftsman"],
    section: "navOperations",
  },
  { to: "/portal", label: "portal", icon: Home, roles: ["client"], section: "overview" },
  {
    to: "/ledger",
    label: "ledger",
    icon: BookOpenText,
    roles: ["super_admin", "accountant", "engineering_supervisor"],
    section: "navFinance",
    resource: "ledger",
  },
  {
    to: "/change-orders",
    label: "changeOrders",
    icon: FilePenLine,
    roles: ["super_admin", "engineering_supervisor", "accountant"],
    section: "navFinance",
    resource: "change_orders",
  },
  {
    to: "/quotations",
    label: "qTitle",
    icon: FilePenLine,
    roles: ["super_admin", "accountant"],
    section: "navFinance",
    resource: "quotations",
  },
  {
    to: "/payouts",
    label: "payouts",
    icon: HandCoins,
    roles: ["super_admin", "accountant", "contractor", "craftsman"],
    section: "navFinance",
    resource: "payouts",
  },
  {
    to: "/labor",
    label: "labor",
    icon: Users,
    roles: ["super_admin", "accountant", "engineering_supervisor"],
    section: "navFinance",
    resource: "labor",
  },
  {
    to: "/petty-cash",
    label: "pettyCash",
    icon: Coins,
    roles: ["super_admin", "accountant", "engineering_supervisor", "site_engineer"],
    section: "navFinance",
    resource: "petty_cash",
  },
  {
    to: "/crm",
    label: "crm",
    icon: UserSearch,
    roles: ["super_admin", "accountant", "engineering_supervisor"],
    section: "navSupply",
    resource: "crm",
  },
  {
    to: "/suppliers",
    label: "suppliers",
    icon: Truck,
    roles: ["super_admin", "accountant", "engineering_supervisor"],
    section: "navSupply",
    resource: "suppliers",
  },
  {
    to: "/materials",
    label: "materials",
    icon: Boxes,
    roles: [
      "super_admin",
      "engineering_supervisor",
      "accountant",
      "site_engineer",
      "contractor",
      "craftsman",
    ],
    section: "navSupply",
    resource: "materials",
  },
  {
    to: "/legal",
    label: "legalVault",
    icon: Scale,
    roles: ["super_admin", "accountant"],
    section: "navSupply",
    resource: "legal",
  },
  {
    to: "/admin",
    label: "contentManagement",
    icon: FolderCog,
    roles: ["super_admin"],
    section: "adminPanel",
  },
];
const everyRole: AppRole[] = [
  "super_admin",
  "accountant",
  "engineering_supervisor",
  "site_engineer",
  "contractor",
  "craftsman",
  "client",
];

/** Whether a role may open a path. The data behind every page is protected separately by the backend. */
export function canOpen(role: AppRole | null, pathname: string) {
  if (!role) return false;
  if (pathname === "/notifications") return everyRole.includes(role);
  if (pathname === "/users") return role === "super_admin";
  const item = navItems.find(
    (entry) => pathname === entry.to || pathname.startsWith(`${entry.to}/`),
  );
  return !!item && item.roles.includes(role);
}

function Navigation({
  onNavigate,
  collapsed = false,
}: {
  onNavigate?: () => void;
  collapsed?: boolean;
}) {
  const { t, language } = useLanguage();
  const { role, profile } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { hidden } = useOverrides();
  const visible = navItems.filter(
    (item) => role && item.roles.includes(role) && !hidden(item.resource),
  );
  const sections = [...new Set(visible.map((item) => item.section))];
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div
        className={cn(
          "flex h-16 items-center border-b border-sidebar-border",
          collapsed ? "justify-center px-2" : "px-6",
        )}
      >
        {collapsed ? <BrandMark /> : <BrandLogo tone="inverse" className="h-7" />}
      </div>
      <nav
        className={cn("flex-1 overflow-y-auto py-5", collapsed ? "px-2" : "px-3")}
        aria-label={t("menu")}
      >
        {sections.map((section) => (
          <div key={section} className="mb-5">
            {!collapsed && (
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/60">
                {t(section)}
              </p>
            )}
            <ul className="space-y-1">
              {visible
                .filter((item) => item.section === section)
                .map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={onNavigate}
                        title={collapsed ? t(item.label) : undefined}
                        aria-label={collapsed ? t(item.label) : undefined}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex min-h-11 items-center gap-3 rounded-md text-xs font-medium transition-colors",
                          collapsed ? "justify-center px-0" : "px-3",
                          active
                            ? "bg-sidebar-accent text-white"
                            : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-white",
                        )}
                      >
                        {active && (
                          <span
                            className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-brass"
                            aria-hidden
                          />
                        )}
                        <Icon
                          className={cn(
                            "size-[18px] shrink-0",
                            active
                              ? "text-brass"
                              : "text-sidebar-foreground/60 group-hover:text-sidebar-foreground",
                          )}
                          strokeWidth={1.7}
                        />
                        {!collapsed && <span className="truncate">{t(item.label)}</span>}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>
      {!collapsed && (
        <div className="border-t border-sidebar-border p-4">
          <div className="flex items-center gap-3 rounded-md bg-white/[0.04] p-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
              {profile?.full_name?.slice(0, 1) ?? "M"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white">
                {language === "ar"
                  ? profile?.full_name_ar || profile?.full_name
                  : profile?.full_name}
              </p>
              <p className="mt-0.5 truncate text-[10px] text-sidebar-foreground/60">
                {role ? roleLabels[role]?.[language] : ""}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Applies the system-wide display settings (label overrides, digit style) once they load. */
function usePublicSettings() {
  const { setOverrides } = useLanguage();
  const query = useQuery({
    queryKey: ["settings-public"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("key,value")
        .in("key", ["labels.overrides", "display.digits"]);
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    for (const row of query.data ?? []) {
      const value = (row.value ?? {}) as Record<string, unknown>;
      if (row.key === "labels.overrides") setOverrides(value as LabelOverrides);
      if (row.key === "display.digits")
        setSystemDigits(value["format"] === "arabic-indic" ? "arabic-indic" : "western");
    }
  }, [query.data, setOverrides]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, toggleLanguage, language } = useLanguage();
  const { role, user, profile, signOut } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(window.localStorage.getItem("mad-sidebar") === "collapsed");
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((value) => {
      window.localStorage.setItem("mad-sidebar", value ? "open" : "collapsed");
      return !value;
    });
  useRealtimeSync(user?.id, role);
  usePublicSettings();
  const current = navItems.find(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  const title =
    pathname === "/notifications" ? t("notifications") : current ? t(current.label) : "MAD Group";
  const links = navItems
    .filter((item) => role && item.roles.includes(role))
    .map((item) => ({ to: item.to, label: item.label, icon: item.icon }));
  return (
    <div className="min-h-screen bg-background">
      <aside
        className={cn(
          "fixed inset-y-0 start-0 z-40 hidden transition-[width] lg:block",
          collapsed ? "w-[68px]" : "w-64",
        )}
      >
        <Navigation collapsed={collapsed} />
      </aside>
      <div
        className={cn("min-h-screen transition-[margin]", collapsed ? "lg:ms-[68px]" : "lg:ms-64")}
      >
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b bg-card/95 px-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("menu")}>
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side={language === "ar" ? "right" : "left"}
                className="w-72 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
              >
                <SheetTitle className="sr-only">{t("menu")}</SheetTitle>
                <Navigation onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              onClick={toggleCollapsed}
              aria-label={t(collapsed ? "expandMenu" : "collapseMenu")}
              title={t(collapsed ? "expandMenu" : "collapseMenu")}
            >
              <ChevronsLeft
                className={cn(
                  "size-4 transition-transform rtl:rotate-180",
                  collapsed && "rotate-180 rtl:rotate-0",
                )}
              />
            </Button>
            <p className="truncate text-sm font-semibold">{title}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSearchOpen(true)}
              className="hidden gap-2 text-xs text-muted-foreground md:inline-flex"
            >
              <Search className="size-3.5" />
              <span>{t("search")}</span>
              <kbd className="numeric rounded border bg-muted px-1.5 text-[10px]" dir="ltr">
                Ctrl K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSearchOpen(true)}
              className="md:hidden"
              aria-label={t("search")}
              title={t("search")}
            >
              <Search className="size-4" />
            </Button>
            <NotificationBell />
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleLanguage}
              className="gap-2 text-xs text-muted-foreground"
              aria-label={t("language")}
            >
              <Languages className="size-4" strokeWidth={1.7} />
              <span className="hidden sm:inline">{t("language")}</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("account")} title={t("account")}>
                  <span className="flex size-7 items-center justify-center rounded-full bg-anthracite text-[11px] font-semibold text-anthracite-foreground">
                    {profile?.full_name?.slice(0, 1) ?? "M"}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate text-xs">
                    {language === "ar"
                      ? profile?.full_name_ar || profile?.full_name
                      : profile?.full_name}
                  </span>
                  <span
                    className="mt-0.5 block truncate text-[10px] font-normal text-muted-foreground"
                    dir="ltr"
                  >
                    {user?.email}
                  </span>
                  <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
                    {role ? roleLabels[role]?.[language] : ""}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void signOut()}>
                  <LogOut className="size-4" />
                  {t("logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">
          {canOpen(role, pathname) ? (
            children
          ) : (
            <div className="card-surface p-10 text-center" role="alert">
              <ShieldAlert className="mx-auto size-7 text-muted-foreground" />
              <p className="mt-4 text-sm text-muted-foreground">{t("accessDenied")}</p>
            </div>
          )}
        </main>
      </div>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} links={links} />
    </div>
  );
}
