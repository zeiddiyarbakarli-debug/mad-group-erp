import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Fragment, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { NameRow } from "@/lib/db";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { AuditDiff, actionLabels } from "@/components/admin/entity-history";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/audit")({ component: AuditTab });

const PAGE = 25;
const entities: Record<string, TranslationKey> = {
  projects: "projects_",
  units: "units_",
  stages: "stage",
  tasks: "tasks",
  snag_items: "snags_",
  blueprints: "blueprints_",
  payments: "payments_",
  unit_clients: "links",
  profiles: "users_",
  user_roles: "role",
  site_photos: "photos_",
  app_settings: "settings_",
  change_orders: "changeOrders",
  stage_templates: "templates",
  auth_user: "account",
};

function AuditTab() {
  const { t, language, localize } = useLanguage();
  const [entity, setEntity] = useState("_all");
  const [action, setAction] = useState("_all");
  const [actor, setActor] = useState("_all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const people = useQuery({
    queryKey: ["admin", "audit-people"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,full_name_ar")
        .order("full_name");
      if (error) throw error;
      return data as NameRow[];
    },
  });
  // The log only grows, so filtering and paging happen in the database.
  const query = useQuery({
    queryKey: ["admin", "audit", entity, action, actor, from, to, page],
    queryFn: async () => {
      let request = supabase
        .from("audit_logs")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (entity !== "_all") request = request.eq("entity_type", entity);
      if (action !== "_all") request = request.eq("action", action);
      if (actor !== "_all") request = request.eq("actor_id", actor);
      if (from) request = request.gte("created_at", `${from}T00:00:00`);
      if (to) request = request.lte("created_at", `${to}T23:59:59.999`);
      const { data, error, count } = await request;
      if (error) throw error;
      return { entries: data, total: count ?? data.length };
    },
  });
  const name = (id: string | null) => {
    const row = people.data?.find((item) => item.id === id);
    return row ? localize(row.full_name_ar, row.full_name) : t("system");
  };
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE));
  const reset =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(0);
      setOpen(null);
    };
  return (
    <>
      <div className="card-surface mb-4 flex flex-wrap items-end gap-2 p-3">
        <Select value={entity} onValueChange={reset(setEntity)}>
          <SelectTrigger className="h-9 w-[170px] text-xs" aria-label={t("record")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">
              {t("record")}: {t("all")}
            </SelectItem>
            {Object.entries(entities).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {t(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={action} onValueChange={reset(setAction)}>
          <SelectTrigger className="h-9 w-[150px] text-xs" aria-label={t("action")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">
              {t("action")}: {t("all")}
            </SelectItem>
            {Object.entries(actionLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {t(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={actor} onValueChange={reset(setActor)}>
          <SelectTrigger className="h-9 w-[180px] text-xs" aria-label={t("actor")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">
              {t("actor")}: {t("all")}
            </SelectItem>
            {(people.data ?? []).map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {localize(person.full_name_ar, person.full_name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          {t("fromDate")}
          <Input
            type="date"
            dir="ltr"
            className="numeric h-9 w-[150px] text-xs"
            value={from}
            onChange={(event) => reset(setFrom)(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          {t("toDate")}
          <Input
            type="date"
            dir="ltr"
            className="numeric h-9 w-[150px] text-xs"
            value={to}
            onChange={(event) => reset(setTo)(event.target.value)}
          />
        </label>
        <span className="numeric ms-auto text-xs text-muted-foreground">
          {formatNumber(query.data?.total ?? 0, language)}
        </span>
      </div>
      <div className="card-surface overflow-hidden">
        {query.isLoading ? (
          <ListSkeleton />
        ) : query.isError ? (
          <ErrorState retry={() => void query.refetch()} error={query.error} />
        ) : !query.data || query.data.entries.length === 0 ? (
          <EmptyState title={t("noHistory")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="border-b bg-muted text-[11px] text-muted-foreground">
                  <th className="px-4 py-2.5 text-start font-medium">{t("when")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("actor")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("action")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("record")}</th>
                  <th className="w-10 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {query.data.entries.map((entry) => (
                  <Fragment key={entry.id}>
                    <tr className="hover:bg-muted/50">
                      <td className="numeric whitespace-nowrap px-4 py-2.5">
                        {formatDateTime(entry.created_at, language)}
                      </td>
                      <td className="px-4 py-2.5">{name(entry.actor_id)}</td>
                      <td className="px-4 py-2.5 font-medium">
                        {t(actionLabels[entry.action] ?? "actUpdated")}
                      </td>
                      <td className="px-4 py-2.5">
                        {entities[entry.entity_type]
                          ? t(entities[entry.entity_type]!)
                          : entry.entity_type}
                        <span className="numeric ms-2 text-[10px] text-muted-foreground" dir="ltr">
                          {(entry.entity_key ?? "").slice(0, 8)}
                        </span>
                      </td>
                      <td className="px-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-expanded={open === entry.id}
                          aria-label={t("details")}
                          title={t("details")}
                          onClick={() => setOpen(open === entry.id ? null : entry.id)}
                        >
                          <ChevronDown
                            className={`size-4 transition-transform ${open === entry.id ? "rotate-180" : ""}`}
                          />
                        </Button>
                      </td>
                    </tr>
                    {open === entry.id && (
                      <tr className="bg-muted/40">
                        <td colSpan={5} className="px-4 py-3">
                          <AuditDiff before={entry.old_values} after={entry.new_values} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-xs">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t("previous")}
          </Button>
          <span className="numeric">
            {formatNumber(page + 1, language)} / {formatNumber(pages, language)}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            {t("next")}
          </Button>
        </div>
      )}
    </>
  );
}
