import { useEffect, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  ClipboardList,
  FileText,
  History,
  Layers3,
  ListChecks,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type AppRole } from "@/lib/auth";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Hit = { id: string; label: string; hint?: string; go: () => void };
type Group = { key: TranslationKey; icon: LucideIcon; hits: Hit[] };
export type PaletteLink = { to: string; label: TranslationKey; icon: LucideIcon };

const recent: string[] = [];
const sanitize = (value: string) =>
  value
    .replace(/[%_,()*\\]/g, " ")
    .trim()
    .slice(0, 60);

/** What each role may search. The queries themselves still run under that person's access rules. */
export function searchScopes(role: AppRole | null) {
  const office =
    role === "super_admin" ||
    role === "engineering_supervisor" ||
    role === "accountant" ||
    role === "site_engineer";
  return {
    projects: office,
    units: office,
    people: office,
    tasks: role !== "client" && role !== "accountant" && role !== null,
    snags: role !== "client" && role !== "accountant" && role !== null,
    blueprints: role !== "accountant" && role !== null,
    payments: role === "super_admin" || role === "accountant",
  };
}

export function CommandPalette({
  open,
  onOpenChange,
  links,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  links: PaletteLink[];
}) {
  const { t, localize } = useLanguage();
  const { role } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(sanitize(text)), 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    if (!open) setText("");
  }, [open]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const close = (go: () => void) => () => {
    if (term && !recent.includes(term)) {
      recent.unshift(term);
      recent.splice(5);
    }
    onOpenChange(false);
    go();
  };
  const unitTarget = (unitId: string | null, projectId?: string | null) => () => {
    if (role === "client") void navigate({ to: "/portal" });
    else if (role === "contractor" || role === "craftsman") void navigate({ to: "/field" });
    else if (unitId) void navigate({ to: "/finishing", search: { unit: unitId } });
    else if (projectId && role !== "site_engineer")
      void navigate({ to: "/development", search: { project: projectId } });
    else void navigate({ to: "/finishing" });
  };

  const query = useQuery({
    queryKey: ["global-search", role, term],
    enabled: open && term.length >= 2,
    staleTime: 30_000,
    queryFn: async (): Promise<Group[]> => {
      const scope = searchScopes(role);
      const like = `%${term}%`;
      const either = (a: string, b: string) => `${a}.ilike.${like},${b}.ilike.${like}`;
      const [projects, units, people, tasks, snags, blueprints, payments] = await Promise.all([
        scope.projects
          ? supabase
              .from("projects")
              .select("id,code,name_ar,name_en")
              .or(`${either("name_ar", "name_en")},code.ilike.${like}`)
              .limit(5)
          : null,
        scope.units
          ? supabase
              .from("units")
              .select("id,unit_number,project_id,status")
              .ilike("unit_number", like)
              .limit(5)
          : null,
        scope.people
          ? supabase
              .from("profiles")
              .select("id,full_name,full_name_ar")
              .or(either("full_name", "full_name_ar"))
              .limit(5)
          : null,
        scope.tasks
          ? supabase
              .from("tasks")
              .select("id,title_ar,title_en,stages!inner(unit_id,project_id)")
              .or(either("title_ar", "title_en"))
              .limit(5)
          : null,
        scope.snags
          ? supabase
              .from("snag_items")
              .select("id,title_ar,title_en,unit_id")
              .or(either("title_ar", "title_en"))
              .limit(5)
          : null,
        scope.blueprints
          ? supabase
              .from("blueprints")
              .select("id,title_ar,title_en,unit_id,version")
              .or(either("title_ar", "title_en"))
              .limit(5)
          : null,
        scope.payments
          ? supabase
              .from("payments")
              .select("id,label_ar,label_en,unit_id")
              .or(either("label_ar", "label_en"))
              .limit(5)
          : null,
      ]);
      const failed = [projects, units, people, tasks, snags, blueprints, payments].find(
        (result) => result?.error,
      );
      if (failed?.error) throw failed.error;
      const admin = role === "super_admin";
      return [
        {
          key: "projects",
          icon: Building2,
          hits: (projects?.data ?? []).map((row) => ({
            id: row.id,
            label: localize(row.name_ar, row.name_en),
            hint: row.code,
            go:
              role === "accountant" || role === "site_engineer"
                ? () => void navigate({ to: "/dashboard" })
                : () => void navigate({ to: "/development", search: { project: row.id } }),
          })),
        },
        {
          key: "units",
          icon: Layers3,
          hits: (units?.data ?? []).map((row) => ({
            id: row.id,
            label: row.unit_number,
            go:
              role === "super_admin" || role === "engineering_supervisor"
                ? () =>
                    void navigate({
                      to: "/development",
                      search: { project: row.project_id, unit: row.id },
                    })
                : role === "accountant"
                  ? () => void navigate({ to: "/dashboard" })
                  : unitTarget(row.status === "sold" ? row.id : null),
          })),
        },
        {
          key: "people",
          icon: UserRound,
          hits: (people?.data ?? []).map((row) => ({
            id: row.id,
            label: localize(row.full_name_ar, row.full_name),
            go: admin ? () => void navigate({ to: "/admin/users" }) : () => undefined,
          })),
        },
        {
          key: "tasks",
          icon: ListChecks,
          hits: (tasks?.data ?? []).map((row) => {
            const stage = Array.isArray(row.stages) ? row.stages[0] : row.stages;
            return {
              id: row.id,
              label: localize(row.title_ar, row.title_en),
              go: unitTarget(stage?.unit_id ?? null, stage?.project_id),
            };
          }),
        },
        {
          key: "snags",
          icon: ClipboardList,
          hits: (snags?.data ?? []).map((row) => ({
            id: row.id,
            label: localize(row.title_ar, row.title_en),
            go: unitTarget(row.unit_id),
          })),
        },
        {
          key: "blueprints",
          icon: FileText,
          hits: (blueprints?.data ?? []).map((row) => ({
            id: row.id,
            label: localize(row.title_ar, row.title_en),
            hint: row.version,
            go: unitTarget(row.unit_id),
          })),
        },
        {
          key: "payments",
          icon: Wallet,
          hits: (payments?.data ?? []).map((row) => ({
            id: row.id,
            label: localize(row.label_ar, row.label_en),
            go: admin
              ? () => void navigate({ to: "/admin/payments", search: { unit: row.unit_id } })
              : () => void navigate({ to: "/dashboard" }),
          })),
        },
      ].filter((group) => group.hits.length > 0) as Group[];
    },
  });
  const groups = query.data ?? [];
  const pageHits = links.filter(
    (link) => !term || t(link.label).toLowerCase().includes(term.toLowerCase()),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0">
        <DialogTitle className="sr-only">{t("search")}</DialogTitle>
        <DialogDescription className="sr-only">{t("typeToSearch")}</DialogDescription>
        <Command
          shouldFilter={false}
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:gap-2 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2.5"
        >
          <CommandInput value={text} onValueChange={setText} placeholder={t("typeToSearch")} />
          <CommandList>
            {term.length >= 2 && query.isFetching && (
              <p className="px-4 py-3 text-xs text-muted-foreground" role="status">
                {t("loading")}
              </p>
            )}
            {query.isError && (
              <p className="px-4 py-3 text-xs text-destructive" role="alert">
                {t("error")}
              </p>
            )}
            <CommandEmpty>{t("noResults")}</CommandEmpty>
            {!term && recent.length > 0 && (
              <CommandGroup heading={t("recentSearches")}>
                {recent.map((value) => (
                  <CommandItem
                    key={value}
                    value={`recent-${value}`}
                    onSelect={() => setText(value)}
                  >
                    <History className="size-4 text-muted-foreground" />
                    {value}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {groups.map((group) => {
              const Icon = group.icon;
              return (
                <CommandGroup key={group.key} heading={t(group.key)}>
                  {group.hits.map((hit) => (
                    <CommandItem
                      key={hit.id}
                      value={`${group.key}-${hit.id}`}
                      onSelect={close(hit.go)}
                    >
                      <Icon className="size-4 text-muted-foreground" strokeWidth={1.7} />
                      <span className="min-w-0 flex-1 truncate">{hit.label}</span>
                      {hit.hint && (
                        <span className="numeric text-[10px] text-muted-foreground">
                          {hit.hint}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
            {pageHits.length > 0 && (
              <CommandGroup heading={t("pages")}>
                {pageHits.map((link) => {
                  const Icon = link.icon;
                  return (
                    <CommandItem
                      key={link.to}
                      value={`page-${link.to}`}
                      onSelect={close(() => router.history.push(link.to))}
                    >
                      <Icon className="size-4 text-muted-foreground" strokeWidth={1.7} />
                      {t(link.label)}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
