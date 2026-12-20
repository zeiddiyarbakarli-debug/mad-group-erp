import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BarChart3, Building2, ClipboardCheck, Globe2, HardHat, Languages, LogOut, Menu, PanelLeftClose, UsersRound, X } from "lucide-react";
import { useAuth, type AppRole } from "@/lib/auth";
import { roleLabels, useLanguage, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type NavItem = { to: string; label: TranslationKey; icon: typeof BarChart3; roles: AppRole[] };
const office: AppRole[] = ["super_admin", "accountant", "engineering_supervisor"];
export const navItems: NavItem[] = [
  { to: "/dashboard", label: "dashboard", icon: BarChart3, roles: office },
  { to: "/development", label: "development", icon: Building2, roles: ["super_admin", "engineering_supervisor"] },
  { to: "/finishing", label: "finishing", icon: ClipboardCheck, roles: ["super_admin", "engineering_supervisor", "site_engineer"] },
  { to: "/field", label: "field", icon: HardHat, roles: ["site_engineer", "contractor", "craftsman"] },
  { to: "/portal", label: "portal", icon: Globe2, roles: ["client"] },
  { to: "/users", label: "users", icon: UsersRound, roles: ["super_admin"] },
];

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { t, role: languageRole, language } = { ...useLanguage(), role: undefined };
  const { role, profile } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const visible = navItems.filter((item) => role && item.roles.includes(role));
  return <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
    <div className="flex h-20 items-center border-b border-sidebar-border px-6"><div><p className="text-lg font-semibold tracking-[0.13em] text-white" dir="ltr">MAD Group</p><p className="mt-1 text-[10px] text-slate-400">{t("location")}</p></div></div>
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-6" aria-label={t("menu")}>
      <p className="mb-3 px-3 text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-500">{t("overview")}</p>
      {visible.map((item) => { const Icon = item.icon; const active = pathname === item.to; return <Link key={item.to} to={item.to} onClick={onNavigate} className={cn("group flex items-center gap-3 rounded-md px-3 py-3 text-xs font-medium transition-colors", active ? "bg-sidebar-accent text-white shadow-sm" : "text-slate-400 hover:bg-sidebar-accent/60 hover:text-white")}><Icon className={cn("size-[18px]", active ? "text-white" : "text-slate-500 group-hover:text-slate-300")} strokeWidth={1.7} /><span>{t(item.label)}</span>{active && <span className="ms-auto size-1.5 rounded-full bg-white" />}</Link>; })}
    </nav>
    <div className="border-t border-sidebar-border p-4"><div className="flex items-center gap-3 rounded-md bg-white/[0.035] p-3"><div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">{profile?.full_name?.slice(0, 1) ?? "M"}</div><div className="min-w-0"><p className="truncate text-xs font-medium text-white">{profile?.full_name ?? "MAD Group"}</p><p className="mt-1 truncate text-[10px] text-slate-500">{role ? roleLabels[role]?.[language] : ""}</p></div></div></div>
  </div>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, toggleLanguage, language } = useLanguage();
  const { role, signOut } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const current = navItems.find((item) => item.to === pathname);
  const allowed = current && role && current.roles.includes(role);
  return <div className="min-h-screen bg-background">
    <aside className="fixed inset-y-0 start-0 z-40 hidden w-64 lg:block"><Navigation /></aside>
    <div className="min-h-screen lg:ms-64">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-card/95 px-4 backdrop-blur sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3"><Sheet open={open} onOpenChange={setOpen}><SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("menu")}><Menu className="size-5" /></Button></SheetTrigger><SheetContent side={language === "ar" ? "right" : "left"} className="w-72 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"><SheetTitle className="sr-only">{t("menu")}</SheetTitle><Navigation onNavigate={() => setOpen(false)} /></SheetContent></Sheet><div className="min-w-0"><p className="truncate text-sm font-semibold">{current ? t(current.label) : "MAD Group"}</p><p className="mt-0.5 hidden text-[10px] text-muted-foreground sm:block">{t("location")}</p></div></div>
        <div className="flex shrink-0 items-center gap-1.5"><Button variant="ghost" size="sm" onClick={toggleLanguage} className="gap-2 text-xs text-muted-foreground"><Languages className="size-4" /><span>{t("language")}</span></Button><div className="mx-1 h-5 w-px bg-border" /><Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label={t("logout")} title={t("logout")}><LogOut className="size-4" /></Button></div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">{allowed ? children : <div className="card-surface p-10 text-center"><PanelLeftClose className="mx-auto size-7 text-muted-foreground" /><p className="mt-4 text-sm text-muted-foreground">{t("accessDenied")}</p></div>}</main>
    </div>
  </div>;
}
