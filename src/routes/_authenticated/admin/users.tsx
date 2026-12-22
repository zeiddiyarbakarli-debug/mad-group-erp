import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { History, KeyRound, Pencil, Plus, Trash2, UserCheck, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type AppRole } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { oneOf, optId, optText, req } from "@/lib/form-schema";
import { formatDateTime } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import {
  createManagedUser,
  listManagedUsers,
  resetUserPassword,
  setUserActive,
  softDeleteUser,
  updateManagedUser,
} from "@/lib/users.functions";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
import { DataTable } from "@/components/admin/data-table";
import { EntityDrawer, type Field } from "@/components/admin/entity-drawer";
import { EntityHistory } from "@/components/admin/entity-history";
import { HeaderAction, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/users")({ component: UsersTab });

const roles = [
  "super_admin",
  "accountant",
  "engineering_supervisor",
  "site_engineer",
  "contractor",
  "craftsman",
  "client",
] as const;
type UserRow = {
  id: string;
  fullName: string;
  fullNameAr: string | null;
  phone: string | null;
  language: string;
  active: boolean;
  role: AppRole | null;
  email: string;
  lastSignInAt: string | null;
  unitId: string | null;
};
const password = z.string().min(10, "errPasswordShort").max(128, "vTooLong");
const base = {
  fullName: req(100),
  fullNameAr: optText(100),
  phone: optText(30),
  preferredLanguage: oneOf(["ar", "en"]),
  role: oneOf(roles),
  unitId: optId,
};
const clientNeedsUnit = (
  value: { role: string; unitId?: string | null | undefined },
  ctx: z.RefinementCtx,
) => {
  if (value.role === "client" && !value.unitId)
    ctx.addIssue({ code: "custom", path: ["unitId"], message: "errUnitRequired" });
};
const createSchema = z
  .object({ ...base, email: z.string().trim().email("vInvalid").max(255, "vTooLong"), password })
  .superRefine(clientNeedsUnit);
const editSchema = z.object(base);
const resetSchema = z.object({ password });

function UsersTab() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const list = useServerFn(listManagedUsers);
  const create = useServerFn(createManagedUser);
  const update = useServerFn(updateManagedUser);
  const activate = useServerFn(setUserActive);
  const softDelete = useServerFn(softDeleteUser);
  const reset = useServerFn(resetUserPassword);
  const [form, setForm] = useState<{ row: UserRow | null } | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [confirm, setConfirm] = useState<{
    row: UserRow;
    action: "deactivate" | "activate" | "delete";
  } | null>(null);
  const [history, setHistory] = useState<{ type: string; id: string; label: string } | null>(null);
  const [roleFilter, setRoleFilter] = useState("_all");
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const [accounts, profiles, userRoles, links, units] = await Promise.all([
        list(),
        supabase.from("profiles").select("*").is("deleted_at", null).order("full_name"),
        supabase.from("user_roles").select("user_id,role"),
        supabase.from("unit_clients").select("client_id,unit_id"),
        supabase
          .from("units")
          .select("id,unit_number")
          .is("archived_at", null)
          .order("unit_number"),
      ]);
      for (const result of [profiles, userRoles, links, units])
        if (result.error) throw result.error;
      const rows: UserRow[] = (profiles.data ?? []).map((profile) => {
        const account = accounts.find((item) => item.id === profile.id);
        return {
          id: profile.id,
          fullName: profile.full_name,
          fullNameAr: profile.full_name_ar,
          phone: profile.phone,
          language: profile.preferred_language,
          active: profile.active,
          role: userRoles.data?.find((item) => item.user_id === profile.id)?.role ?? null,
          email: account?.email ?? "",
          lastSignInAt: account?.lastSignInAt ?? null,
          unitId: links.data?.find((item) => item.client_id === profile.id)?.unit_id ?? null,
        };
      });
      return { rows, units: units.data ?? [] };
    },
  });
  const units = query.data?.units ?? [];
  const unitNumber = (id: string | null) =>
    units.find((unit) => unit.id === id)?.unit_number ?? null;
  const act = async (work: () => Promise<unknown>, close: () => void) => {
    setBusy(true);
    try {
      await work();
      close();
      toast.success(t("saved"));
      for (const key of ["admin", "dashboard", "development", "portal"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    } catch (error) {
      toast.error(t(errorKey(error)));
    } finally {
      setBusy(false);
    }
  };
  const save = (values: Record<string, unknown>) => {
    const payload = {
      fullName: String(values["fullName"]),
      fullNameAr: (values["fullNameAr"] as string | null) || null,
      phone: (values["phone"] as string | null) || null,
      preferredLanguage: values["preferredLanguage"] as "ar" | "en",
      role: values["role"] as AppRole,
      unitId: values["role"] === "client" ? ((values["unitId"] as string | null) ?? null) : null,
    };
    return act(
      () =>
        form?.row
          ? update({ data: { ...payload, userId: form.row.id } })
          : create({
              data: {
                ...payload,
                email: String(values["email"]),
                password: String(values["password"]),
              },
            }),
      () => setForm(null),
    );
  };
  const roleOptions = roles.map((value) => ({ value, label: t(value as TranslationKey) }));
  const fields: Field[] = [
    { name: "fullName", label: "fullName", dir: "ltr", section: "secNames" },
    { name: "fullNameAr", label: "fullNameAr", dir: "rtl", section: "secNames" },
    ...(form?.row
      ? []
      : ([
          { name: "email", label: "email", type: "email", section: "secAccess" },
          {
            name: "password",
            label: "tempPassword",
            type: "password",
            section: "secAccess",
            hint: "passwordHint",
          },
        ] as Field[])),
    {
      name: "role",
      label: "role",
      type: "select",
      options: roleOptions,
      half: true,
      section: "secAccess",
      disabled: form?.row?.id === user?.id,
      ...(form?.row?.id === user?.id ? { hint: "ownRoleLocked" as const } : {}),
    },
    {
      name: "preferredLanguage",
      label: "language",
      type: "select",
      options: [
        { value: "ar", label: "العربية" },
        { value: "en", label: "English" },
      ],
      half: true,
      section: "secAccess",
    },
    { name: "phone", label: "phone", dir: "ltr", half: true, section: "secAccess" },
    {
      name: "unitId",
      label: "clientUnit",
      type: "select",
      optional: true,
      options: units.map((unit) => ({ value: unit.id, label: unit.unit_number })),
      half: true,
      section: "secAccess",
      hint: "clientUnitHint",
    },
  ];
  const rows = (query.data?.rows ?? []).filter(
    (row) => roleFilter === "_all" || row.role === roleFilter,
  );
  const self = (row: UserRow) => row.id === user?.id;
  return (
    <>
      <DataTable<UserRow>
        rows={rows}
        rowKey={(row) => row.id}
        search={(row) => `${row.fullName} ${row.fullNameAr ?? ""} ${row.email} ${row.phone ?? ""}`}
        loading={query.isLoading}
        error={query.isError ? query.error : undefined}
        onRetry={() => void query.refetch()}
        filters={
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="h-9 w-[170px] text-xs" aria-label={t("role")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">
                {t("role")}: {t("all")}
              </SelectItem>
              {roleOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
        toolbar={
          <HeaderAction>
            <Button size="sm" onClick={() => setForm({ row: null })}>
              <Plus className="size-4" />
              {t("addUser")}
            </Button>
          </HeaderAction>
        }
        columns={[
          {
            key: "name",
            header: t("name"),
            cell: (row) => (
              <div className="min-w-40">
                <p className="font-medium">
                  {(language === "ar" ? row.fullNameAr : null) || row.fullName}
                </p>
                <p className="numeric mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                  {row.email}
                </p>
              </div>
            ),
            sort: (row) => row.fullName,
          },
          {
            key: "role",
            header: t("role"),
            cell: (row) => (row.role ? t(row.role as TranslationKey) : "—"),
            sort: (row) => row.role ?? "",
          },
          {
            key: "unit",
            header: t("unit"),
            cell: (row) => (
              <span className="numeric" dir="ltr">
                {unitNumber(row.unitId) ?? "—"}
              </span>
            ),
            hideOnMobile: true,
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.active ? "active" : "inactive"} />,
            sort: (row) => (row.active ? 0 : 1),
          },
          {
            key: "seen",
            header: t("lastSignIn"),
            cell: (row) => (
              <span className="numeric">
                {row.lastSignInAt ? formatDateTime(row.lastSignInAt, language) : "—"}
              </span>
            ),
            sort: (row) => row.lastSignInAt ?? "",
            hideOnMobile: true,
          },
        ]}
        actions={(row) => (
          <div className="flex justify-end gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("edit")}
              title={t("edit")}
              onClick={() => setForm({ row })}
            >
              <Pencil className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("resetPassword")}
              title={t("resetPassword")}
              onClick={() => setResetting(row)}
            >
              <KeyRound className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("history")}
              title={t("history")}
              onClick={() => setHistory({ type: "profiles", id: row.id, label: row.fullName })}
            >
              <History className="size-3.5" />
            </Button>
            {!self(row) && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t(row.active ? "deactivate" : "activate")}
                title={t(row.active ? "deactivate" : "activate")}
                onClick={() => setConfirm({ row, action: row.active ? "deactivate" : "activate" })}
              >
                {row.active ? <UserX className="size-3.5" /> : <UserCheck className="size-3.5" />}
              </Button>
            )}
            {!self(row) && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-destructive hover:text-destructive"
                aria-label={t("delete")}
                title={t("delete")}
                onClick={() => setConfirm({ row, action: "delete" })}
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        )}
      />
      <EntityDrawer
        open={!!form}
        onOpenChange={(open) => {
          if (!open) setForm(null);
        }}
        title={form?.row ? `${t("edit")} · ${form.row.fullName}` : t("addUser")}
        fields={fields}
        schema={form?.row ? editSchema.superRefine(clientNeedsUnit) : createSchema}
        saving={busy}
        onSubmit={save}
        defaults={{
          fullName: form?.row?.fullName ?? "",
          fullNameAr: form?.row?.fullNameAr ?? "",
          phone: form?.row?.phone ?? "",
          preferredLanguage: form?.row?.language === "en" ? "en" : "ar",
          role: form?.row?.role ?? "site_engineer",
          unitId: form?.row?.unitId ?? null,
          email: "",
          password: "",
        }}
      />
      <EntityDrawer
        open={!!resetting}
        onOpenChange={(open) => {
          if (!open) setResetting(null);
        }}
        title={`${t("resetPassword")} · ${resetting?.fullName ?? ""}`}
        description={t("resetPasswordHint")}
        schema={resetSchema}
        saving={busy}
        submitLabel={t("resetPassword")}
        fields={[
          { name: "password", label: "tempPassword", type: "password", hint: "passwordHint" },
        ]}
        defaults={{ password: "" }}
        onSubmit={(values) =>
          act(
            () => reset({ data: { userId: resetting!.id, password: String(values["password"]) } }),
            () => setResetting(null),
          )
        }
      />
      <ConfirmDrawer
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        destructive={confirm?.action !== "activate"}
        pending={busy}
        title={`${t(confirm?.action === "delete" ? "delete" : confirm?.action === "activate" ? "activate" : "deactivate")} · ${confirm?.row.fullName ?? ""}`}
        description={t(
          confirm?.action === "delete"
            ? "userDeleteHint"
            : confirm?.action === "activate"
              ? "userActivateHint"
              : "userDeactivateHint",
        )}
        consequences={
          confirm?.action === "delete"
            ? [t("userDeleteKeepsHistory"), t("userDeleteUnlinks")]
            : confirm?.action === "deactivate"
              ? [t("userDeactivateSession")]
              : []
        }
        confirmLabel={t(
          confirm?.action === "delete"
            ? "delete"
            : confirm?.action === "activate"
              ? "activate"
              : "deactivate",
        )}
        onConfirm={() => {
          if (!confirm) return;
          const { row, action } = confirm;
          void act(
            () =>
              action === "delete"
                ? softDelete({ data: { userId: row.id } })
                : activate({ data: { userId: row.id, active: action === "activate" } }),
            () => setConfirm(null),
          );
        }}
      />
      <EntityHistory target={history} onClose={() => setHistory(null)} />
    </>
  );
}
