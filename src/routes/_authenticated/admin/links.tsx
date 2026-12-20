import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Unlink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { errorKey } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
import { DataTable } from "@/components/admin/data-table";
import { StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/links")({ component: LinksTab });

type LinkRow = {
  unitId: string;
  unitNumber: string;
  status: string;
  clientId: string | null;
  clientName: string | null;
  linkedAt: string | null;
  linkId: string | null;
};

function LinksTab() {
  const { t, language, localize } = useLanguage();
  const queryClient = useQueryClient();
  const [linking, setLinking] = useState<LinkRow | null>(null);
  const [clientId, setClientId] = useState("");
  const [unlinking, setUnlinking] = useState<LinkRow | null>(null);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["admin", "links"],
    queryFn: async () => {
      const [units, links, clients, profiles] = await Promise.all([
        supabase
          .from("units")
          .select("id,unit_number,status")
          .is("archived_at", null)
          .order("unit_number"),
        supabase.from("unit_clients").select("*"),
        supabase.from("user_roles").select("user_id").eq("role", "client"),
        supabase.from("profiles").select("id,full_name,full_name_ar,active,deleted_at"),
      ]);
      for (const result of [units, links, clients, profiles]) if (result.error) throw result.error;
      const clientIds = new Set((clients.data ?? []).map((row) => row.user_id));
      const people = (profiles.data ?? []).filter(
        (profile) => clientIds.has(profile.id) && profile.active && !profile.deleted_at,
      );
      const rows: LinkRow[] = (units.data ?? []).map((unit) => {
        const link = links.data?.find((item) => item.unit_id === unit.id);
        const client = profiles.data?.find((item) => item.id === link?.client_id);
        return {
          unitId: unit.id,
          unitNumber: unit.unit_number,
          status: unit.status,
          clientId: link?.client_id ?? null,
          clientName: client ? client.full_name_ar || client.full_name : null,
          linkedAt: link?.created_at ?? null,
          linkId: link?.id ?? null,
        };
      });
      return {
        rows,
        people,
        linked: new Map((links.data ?? []).map((link) => [link.client_id, link.unit_id])),
      };
    },
  });
  const refresh = () => {
    for (const key of ["admin", "development", "portal", "dashboard", "finishing"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(t("saved"));
  };
  const otherUnit = clientId ? query.data?.linked.get(clientId) : undefined;
  const moves =
    !!linking &&
    ((!!otherUnit && otherUnit !== linking.unitId) ||
      (!!linking.clientId && linking.clientId !== clientId));
  const link = async () => {
    if (!linking || !clientId) return;
    setBusy(true);
    const { error } = await supabase.rpc("link_client_to_unit", {
      _client_id: clientId,
      _unit_id: linking.unitId,
      _replace: moves,
    });
    setBusy(false);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    setLinking(null);
    refresh();
  };
  const unlink = async () => {
    if (!unlinking?.linkId) return;
    setBusy(true);
    const { error } = await supabase.from("unit_clients").delete().eq("id", unlinking.linkId);
    setBusy(false);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    setUnlinking(null);
    refresh();
  };
  const unitOf = (id: string) =>
    query.data?.rows.find((row) => row.unitId === id)?.unitNumber ?? "—";
  return (
    <>
      <DataTable<LinkRow>
        rows={query.data?.rows ?? []}
        rowKey={(row) => row.unitId}
        search={(row) => `${row.unitNumber} ${row.clientName ?? ""}`}
        loading={query.isLoading}
        error={query.isError ? query.error : undefined}
        onRetry={() => void query.refetch()}
        columns={[
          {
            key: "unit",
            header: t("unit"),
            cell: (row) => (
              <span className="numeric font-semibold" dir="ltr">
                {row.unitNumber}
              </span>
            ),
            sort: (row) => row.unitNumber,
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.status} />,
            sort: (row) => row.status,
          },
          {
            key: "client",
            header: t("clientLabel"),
            cell: (row) =>
              row.clientName ?? <span className="text-muted-foreground">{t("notLinked")}</span>,
            sort: (row) => row.clientName ?? "",
          },
          {
            key: "since",
            header: t("linkedSince"),
            cell: (row) => <span className="numeric">{formatDate(row.linkedAt, language)}</span>,
            sort: (row) => row.linkedAt ?? "",
            hideOnMobile: true,
          },
        ]}
        actions={(row) => (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setClientId(row.clientId ?? "");
                setLinking(row);
              }}
            >
              <Link2 className="size-3.5" />
              {t(row.clientId ? "changeClient" : "linkClient")}
            </Button>
            {row.linkId && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-destructive hover:text-destructive"
                aria-label={t("unlink")}
                title={t("unlink")}
                onClick={() => setUnlinking(row)}
              >
                <Unlink className="size-3.5" />
              </Button>
            )}
          </div>
        )}
      />
      <Dialog
        open={!!linking}
        onOpenChange={(open) => {
          if (!open && !busy) setLinking(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("linkClient")} ·{" "}
              <span className="numeric" dir="ltr">
                {linking?.unitNumber}
              </span>
            </DialogTitle>
            <DialogDescription>{t("linkHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t("clientLabel")}</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger aria-label={t("clientLabel")}>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {(query.data?.people ?? []).map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {localize(person.full_name_ar, person.full_name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {query.data?.people.length === 0 && (
                <p className="text-xs text-muted-foreground">{t("noClients")}</p>
              )}
            </div>
            {moves && (
              <div
                className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs"
                role="alert"
              >
                <p className="font-semibold">{t("linkReplaceTitle")}</p>
                <ul className="mt-1 list-disc space-y-1 ps-4">
                  {otherUnit && otherUnit !== linking?.unitId && (
                    <li>
                      {t("linkMovesClient")}{" "}
                      <span className="numeric" dir="ltr">
                        {unitOf(otherUnit)}
                      </span>
                    </li>
                  )}
                  {linking?.clientId && linking.clientId !== clientId && (
                    <li>
                      {t("linkReplacesClient")} {linking.clientName}
                    </li>
                  )}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setLinking(null)} disabled={busy}>
                {t("cancel")}
              </Button>
              <Button
                disabled={busy || !clientId || clientId === linking?.clientId}
                onClick={() => void link()}
              >
                {busy ? t("saving") : t(moves ? "confirmReplace" : "linkClient")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDrawer
        open={!!unlinking}
        onOpenChange={(open) => {
          if (!open) setUnlinking(null);
        }}
        title={`${t("unlink")} · ${unlinking?.unitNumber ?? ""}`}
        description={t("unlinkHint")}
        confirmLabel={t("unlink")}
        onConfirm={() => void unlink()}
        pending={busy}
      />
    </>
  );
}
