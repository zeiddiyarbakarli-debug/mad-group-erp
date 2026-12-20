import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { optDate, optId, optText, oneOf, req } from "@/lib/form-schema";
import { formatDate, todayIso } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useLookups } from "@/lib/modules";
import { AdminCrud } from "@/components/admin/admin-crud";
import { ModulePage, pageHead } from "@/components/module-kit";

export const Route = createFileRoute("/_authenticated/crm")({
  head: pageHead("CRM"),
  component: CrmPage,
});

type Lead = Row<"leads">;
const STAGES = ["inquiry", "viewing", "negotiation", "contract"] as const;
const stageKey = (stage: string) => `lead_${stage}` as TranslationKey;

function CrmPage() {
  const { t, language } = useLanguage();
  const { role, user } = useAuth();
  const { unitOptions, unitLabel } = useLookups();
  const stages = STAGES.map((value) => ({ value, label: t(stageKey(value)) }));
  return (
    <ModulePage roles={["super_admin", "accountant", "engineering_supervisor"]} resource="crm" title={t("crm")} description={t("crmDesc")}>
      <AdminCrud<Lead>
        table="leads"
        queryKey={["leads"]}
        load={async () => {
          const { data, error } = await supabase.from("leads").select("*").is("archived_at", null).order("created_at", { ascending: false });
          if (error) throw error;
          return data;
        }}
        title={t("lead")}
        archivable
        canDelete={() => role === "super_admin"}
        search={(row) => `${row.full_name} ${row.phone ?? ""} ${row.email ?? ""} ${row.source ?? ""}`}
        columns={[
          { key: "name", header: t("name"), cell: (row) => row.full_name, sort: (row) => row.full_name },
          { key: "phone", header: t("phone"), cell: (row) => <span dir="ltr">{row.phone ?? "—"}</span>, hideOnMobile: true },
          { key: "stage", header: t("stage"), cell: (row) => t(stageKey(row.stage)) },
          { key: "unit", header: t("interestedUnit"), cell: (row) => <span dir="ltr">{unitLabel(row.interested_unit_id)}</span>, hideOnMobile: true },
          {
            key: "follow",
            header: t("nextFollowUp"),
            sort: (row) => row.next_follow_up ?? "9999",
            cell: (row) => (
              <span className={row.next_follow_up && row.next_follow_up <= todayIso() ? "font-semibold text-destructive" : undefined}>
                {formatDate(row.next_follow_up, language)}
              </span>
            ),
          },
        ]}
        filters={[{ key: "stage", label: "stage", options: stages, match: (row, value) => row.stage === value }]}
        fields={[
          { name: "full_name", label: "name" },
          { name: "phone", label: "phone", optional: true, dir: "ltr", half: true },
          { name: "email", label: "email", optional: true, dir: "ltr", half: true },
          { name: "source", label: "leadSource", optional: true, half: true },
          { name: "stage", label: "stage", type: "select", options: stages, half: true },
          { name: "interested_unit_id", label: "interestedUnit", type: "select", options: unitOptions, optional: true, half: true },
          { name: "next_follow_up", label: "nextFollowUp", type: "date", optional: true, half: true },
          { name: "notes", label: "notes", type: "textarea", optional: true },
        ]}
        schema={z.object({ full_name: req(), phone: optText(60), email: optText(200), source: optText(100), stage: oneOf(STAGES), interested_unit_id: optId, next_follow_up: optDate, notes: optText(2000) })}
        defaults={(row) => ({
          full_name: row?.full_name ?? "",
          phone: row?.phone ?? "",
          email: row?.email ?? "",
          source: row?.source ?? "",
          stage: row?.stage ?? "inquiry",
          interested_unit_id: row?.interested_unit_id ?? "_none",
          next_follow_up: row?.next_follow_up ?? "",
          notes: row?.notes ?? "",
        })}
        prepare={(values, row) => (row ? values : { ...values, assigned_to: user?.id })}
      />
    </ModulePage>
  );
}
