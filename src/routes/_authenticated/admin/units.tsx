import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Grid3x3, History } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { errorKey, type Row } from "@/lib/db";
import { intNum, oneOf, optNum, optText, posNum, req, reqId } from "@/lib/form-schema";
import { formatMoney, formatNumber } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import {
  UNIT_CSV_HEADER,
  generateUnits,
  validateUnitsCsv,
  type UnitDraft,
  type UnitRowError,
} from "@/lib/units-import";
import { AdminCrud } from "@/components/admin/admin-crud";
import { EntityHistory } from "@/components/admin/entity-history";
import { StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/admin/units")({ component: UnitsTab });

type UnitRow = Row<"units"> & { clientName: string | null };
const schema = z.object({
  project_id: reqId,
  unit_number: req(30),
  floor: intNum,
  area_sqm: posNum,
  orientation_ar: optText(80),
  orientation_en: optText(80),
  price_usd: optNum,
  price_syp: optNum,
  status: oneOf(["available", "reserved", "sold"]),
});
const rowErrors: Record<UnitRowError, TranslationKey> = {
  missingNumber: "csvMissingNumber",
  badFloor: "csvBadFloor",
  badArea: "csvBadArea",
  badPrice: "csvBadPrice",
  badStatus: "csvBadStatus",
  duplicateInFile: "csvDuplicateFile",
  duplicateExisting: "csvDuplicateExisting",
};

function ProjectPicker({
  projects,
  value,
  onChange,
}: {
  projects: Row<"projects">[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t, localize } = useLanguage();
  return (
    <div className="space-y-2">
      <Label>{t("project")}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={t("project")}>
          <SelectValue placeholder="—" />
        </SelectTrigger>
        <SelectContent>
          {projects.map((project) => (
            <SelectItem key={project.id} value={project.id}>
              {localize(project.name_ar, project.name_en)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Shared commit step: all rows are inserted in one request, so either every unit is added or none. */
function useCommitUnits(onDone: () => void) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const commit = async (projectId: string, drafts: UnitDraft[]) => {
    setSaving(true);
    const { error } = await supabase
      .from("units")
      .insert(drafts.map((draft) => ({ ...draft, project_id: projectId })));
    setSaving(false);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    for (const key of ["admin", "development", "dashboard"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(`${t("unitsAdded")}: ${formatNumber(drafts.length, language)}`);
    onDone();
  };
  return { commit, saving };
}

function BulkUnits({
  projects,
  existing,
}: {
  projects: Row<"projects">[];
  existing: Row<"units">[];
}) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [prefix, setPrefix] = useState("A-");
  const [floorFrom, setFloorFrom] = useState("1");
  const [floorTo, setFloorTo] = useState("5");
  const [perFloor, setPerFloor] = useState("4");
  const [area, setArea] = useState("120");
  const { commit, saving } = useCommitUnits(() => setOpen(false));
  const drafts = useMemo(
    () =>
      generateUnits({
        prefix: prefix.trim(),
        floorFrom: Number(floorFrom),
        floorTo: Number(floorTo),
        perFloor: Number(perFloor),
        area: Number(area),
      }),
    [prefix, floorFrom, floorTo, perFloor, area],
  );
  const taken = new Set(
    existing
      .filter((unit) => unit.project_id === projectId)
      .map((unit) => unit.unit_number.toLowerCase()),
  );
  const clashes = drafts.filter((draft) => taken.has(draft.unit_number.toLowerCase()));
  const number = (
    id: string,
    label: TranslationKey,
    value: string,
    set: (value: string) => void,
  ) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{t(label)}</Label>
      <Input
        id={id}
        type="number"
        dir="ltr"
        className="numeric"
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
  return (
    <>
      <Button variant="outline" size="sm" className="h-9" onClick={() => setOpen(true)}>
        <Grid3x3 className="size-4" />
        {t("bulkAddUnits")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!saving) setOpen(next);
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("bulkAddUnits")}</DialogTitle>
            <DialogDescription>{t("bulkHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <ProjectPicker projects={projects} value={projectId} onChange={setProjectId} />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="bulk-prefix">{t("unitPrefix")}</Label>
                <Input
                  id="bulk-prefix"
                  dir="ltr"
                  maxLength={10}
                  value={prefix}
                  onChange={(event) => setPrefix(event.target.value)}
                />
              </div>
              {number("bulk-area", "area", area, setArea)}
              {number("bulk-from", "floorFrom", floorFrom, setFloorFrom)}
              {number("bulk-to", "floorTo", floorTo, setFloorTo)}
              {number("bulk-per", "unitsPerFloor", perFloor, setPerFloor)}
            </div>
            <div className="rounded-md border bg-muted p-3 text-xs" aria-live="polite">
              {drafts.length === 0 ? (
                <p className="text-destructive">{t("bulkInvalid")}</p>
              ) : (
                <>
                  <p className="font-semibold">
                    {t("preview")}:{" "}
                    <span className="numeric">{formatNumber(drafts.length, language)}</span>{" "}
                    {t("units")}
                  </p>
                  <p className="numeric mt-1 text-muted-foreground" dir="ltr">
                    {drafts
                      .slice(0, 6)
                      .map((draft) => draft.unit_number)
                      .join(", ")}
                    {drafts.length > 6 ? " …" : ""}
                  </p>
                </>
              )}
              {clashes.length > 0 && (
                <p className="mt-2 text-destructive" role="alert">
                  {t("csvDuplicateExisting")}:{" "}
                  <span className="numeric" dir="ltr">
                    {clashes
                      .slice(0, 8)
                      .map((draft) => draft.unit_number)
                      .join(", ")}
                  </span>
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                {t("cancel")}
              </Button>
              <Button
                disabled={saving || !projectId || drafts.length === 0 || clashes.length > 0}
                onClick={() => void commit(projectId, drafts)}
              >
                {saving ? t("saving") : t("add")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CsvImport({
  projects,
  existing,
}: {
  projects: Row<"projects">[];
  existing: Row<"units">[];
}) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [text, setText] = useState("");
  const { commit, saving } = useCommitUnits(() => {
    setOpen(false);
    setText("");
  });
  const result = useMemo(
    () =>
      text.trim()
        ? validateUnitsCsv(
            text,
            new Set(
              existing
                .filter((unit) => unit.project_id === projectId)
                .map((unit) => unit.unit_number.toLowerCase()),
            ),
          )
        : null,
    [text, existing, projectId],
  );
  const bad = result ? result.rows.filter((row) => row.errors.length > 0).length : 0;
  return (
    <>
      <Button variant="outline" size="sm" className="h-9" onClick={() => setOpen(true)}>
        <FileSpreadsheet className="size-4" />
        {t("csvImport")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!saving) setOpen(next);
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("csvImport")}</DialogTitle>
            <DialogDescription>{t("csvHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <ProjectPicker projects={projects} value={projectId} onChange={setProjectId} />
            <p className="numeric rounded-md bg-muted p-2 text-[11px]" dir="ltr">
              {UNIT_CSV_HEADER.join(",")}
            </p>
            <div className="space-y-2">
              <Label htmlFor="csv-file">{t("file")}</Label>
              <Input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                className="pt-2"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void file.text().then(setText);
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="csv-text">{t("csvPaste")}</Label>
              <Textarea
                id="csv-text"
                rows={4}
                dir="ltr"
                className="numeric text-xs"
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            {result && !result.headerOk && (
              <p
                className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
                role="alert"
              >
                {t("csvBadHeader")}
              </p>
            )}
            {result && result.headerOk && (
              <div aria-live="polite">
                <p className="mb-2 text-xs font-semibold">
                  {t("preview")}:{" "}
                  <span className="numeric">{formatNumber(result.valid.length, language)}</span>{" "}
                  {t("csvValid")} ·{" "}
                  <span className={bad > 0 ? "numeric text-destructive" : "numeric"}>
                    {formatNumber(bad, language)}
                  </span>{" "}
                  {t("csvInvalid")}
                </p>
                <div className="max-h-64 overflow-auto rounded-md border">
                  <table className="w-full min-w-max text-[11px]">
                    <thead className="sticky top-0 bg-card">
                      <tr>
                        <th className="px-2 py-1.5 text-start">#</th>
                        <th className="px-2 py-1.5 text-start">{t("unit")}</th>
                        <th className="px-2 py-1.5 text-start">{t("floor")}</th>
                        <th className="px-2 py-1.5 text-start">{t("area")}</th>
                        <th className="px-2 py-1.5 text-start">{t("status")}</th>
                        <th className="px-2 py-1.5 text-start">{t("csvCheck")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {result.rows.map((row) => (
                        <tr key={row.line} className={row.errors.length ? "bg-destructive/5" : ""}>
                          <td className="numeric px-2 py-1.5">{row.line}</td>
                          <td className="numeric px-2 py-1.5" dir="ltr">
                            {row.raw[0]}
                          </td>
                          <td className="numeric px-2 py-1.5">{row.raw[1]}</td>
                          <td className="numeric px-2 py-1.5">{row.raw[2]}</td>
                          <td className="px-2 py-1.5">{row.raw[7] || "available"}</td>
                          <td className="px-2 py-1.5">
                            {row.errors.length ? (
                              <span className="text-destructive">
                                {row.errors.map((code) => t(rowErrors[code])).join(" · ")}
                              </span>
                            ) : (
                              t("csvOk")
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {result.hasErrors && (
                  <p className="mt-2 text-xs text-destructive" role="alert">
                    {t("csvFixFirst")}
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                {t("cancel")}
              </Button>
              <Button
                disabled={saving || !projectId || !result || result.hasErrors}
                onClick={() => {
                  if (result) void commit(projectId, result.valid);
                }}
              >
                {saving ? t("saving") : t("csvCommit")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function UnitsTab() {
  const { t, language, localize } = useLanguage();
  const [history, setHistory] = useState<{ type: string; id: string; label: string } | null>(null);
  const lookups = useQuery({
    queryKey: ["admin", "unit-lookups"],
    queryFn: async () => {
      const [projects, units] = await Promise.all([
        supabase.from("projects").select("*").order("code"),
        supabase.from("units").select("*"),
      ]);
      if (projects.error) throw projects.error;
      if (units.error) throw units.error;
      return { projects: projects.data, units: units.data };
    },
  });
  const projects = lookups.data?.projects ?? [];
  const statusOptions = (["available", "reserved", "sold"] as const).map((value) => ({
    value,
    label: t(value),
  }));
  const projectName = (id: string) => {
    const project = projects.find((item) => item.id === id);
    return project ? localize(project.name_ar, project.name_en) : "—";
  };
  return (
    <>
      <AdminCrud<UnitRow>
        table="units"
        queryKey={["units"]}
        title={t("unit")}
        archivable
        deleteConsequences={["unitDeleteBlocked"]}
        load={async () => {
          const [units, links, profiles] = await Promise.all([
            supabase.from("units").select("*").order("unit_number"),
            supabase.from("unit_clients").select("unit_id,client_id"),
            supabase.from("profiles").select("id,full_name,full_name_ar"),
          ]);
          for (const result of [units, links, profiles]) if (result.error) throw result.error;
          return (units.data ?? []).map((unit) => {
            const link = links.data?.find((item) => item.unit_id === unit.id);
            const client = profiles.data?.find((item) => item.id === link?.client_id);
            return { ...unit, clientName: client ? client.full_name_ar || client.full_name : null };
          });
        }}
        search={(row) =>
          `${row.unit_number} ${row.clientName ?? ""} ${projectName(row.project_id)}`
        }
        filters={[
          {
            key: "project",
            label: "project",
            options: projects.map((project) => ({
              value: project.id,
              label: localize(project.name_ar, project.name_en),
            })),
            match: (row, value) => row.project_id === value,
          },
          {
            key: "status",
            label: "status",
            options: [...statusOptions, { value: "archived", label: t("archived") }],
            match: (row, value) =>
              value === "archived" ? !!row.archived_at : !row.archived_at && row.status === value,
          },
        ]}
        columns={[
          {
            key: "number",
            header: t("unit"),
            cell: (row) => (
              <span className="numeric font-semibold" dir="ltr">
                {row.unit_number}
              </span>
            ),
            sort: (row) => row.unit_number,
          },
          {
            key: "project",
            header: t("project"),
            cell: (row) => projectName(row.project_id),
            sort: (row) => projectName(row.project_id),
            hideOnMobile: true,
          },
          {
            key: "floor",
            header: t("floor"),
            cell: (row) => <span className="numeric">{formatNumber(row.floor, language)}</span>,
            sort: (row) => row.floor,
          },
          {
            key: "area",
            header: t("area"),
            cell: (row) => (
              <span className="numeric">{formatNumber(row.area_sqm, language)} m²</span>
            ),
            sort: (row) => Number(row.area_sqm),
            hideOnMobile: true,
          },
          {
            key: "usd",
            header: t("priceUsd"),
            cell: (row) => (
              <span className="numeric">
                {row.price_usd === null ? "—" : formatMoney(row.price_usd, "USD", language)}
              </span>
            ),
            sort: (row) => Number(row.price_usd ?? 0),
          },
          {
            key: "syp",
            header: t("priceSyp"),
            cell: (row) => (
              <span className="numeric">
                {row.price_syp === null ? "—" : formatMoney(row.price_syp, "SYP", language)}
              </span>
            ),
            sort: (row) => Number(row.price_syp ?? 0),
            hideOnMobile: true,
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.archived_at ? "archived" : row.status} />,
            sort: (row) => row.status,
          },
          {
            key: "client",
            header: t("clientLabel"),
            cell: (row) =>
              row.clientName ?? (
                <Link
                  to="/admin/links"
                  className="text-muted-foreground underline underline-offset-2"
                >
                  {t("linkClient")}
                </Link>
              ),
            sort: (row) => row.clientName ?? "",
          },
        ]}
        fields={(row) => [
          {
            name: "project_id",
            label: "project",
            type: "select",
            options: projects.map((project) => ({
              value: project.id,
              label: localize(project.name_ar, project.name_en),
            })),
            section: "secBasics",
            disabled: !!row,
          },
          {
            name: "unit_number",
            label: "unitNumber",
            dir: "ltr",
            half: true,
            section: "secBasics",
          },
          {
            name: "status",
            label: "status",
            type: "select",
            options: statusOptions,
            half: true,
            section: "secBasics",
          },
          {
            name: "floor",
            label: "floor",
            type: "number",
            step: "1",
            half: true,
            section: "secBasics",
          },
          { name: "area_sqm", label: "area", type: "number", half: true, section: "secBasics" },
          {
            name: "orientation_ar",
            label: "orientationAr",
            dir: "rtl",
            half: true,
            section: "secBasics",
          },
          {
            name: "orientation_en",
            label: "orientationEn",
            dir: "ltr",
            half: true,
            section: "secBasics",
          },
          {
            name: "price_usd",
            label: "priceUsd",
            type: "number",
            half: true,
            section: "secPrices",
            hint: "currencySeparate",
          },
          {
            name: "price_syp",
            label: "priceSyp",
            type: "number",
            half: true,
            section: "secPrices",
          },
        ]}
        schema={schema}
        defaults={(row) => ({
          project_id: row?.project_id ?? projects[0]?.id ?? "",
          unit_number: row?.unit_number ?? "",
          floor: row?.floor ?? 1,
          area_sqm: row?.area_sqm ?? "",
          orientation_ar: row?.orientation_ar ?? "",
          orientation_en: row?.orientation_en ?? "",
          price_usd: row?.price_usd ?? "",
          price_syp: row?.price_syp ?? "",
          status: row?.status ?? "available",
        })}
        toolbar={
          <>
            <BulkUnits projects={projects} existing={lookups.data?.units ?? []} />
            <CsvImport projects={projects} existing={lookups.data?.units ?? []} />
          </>
        }
        menu={[
          {
            label: t("history"),
            icon: History,
            onSelect: (row) => setHistory({ type: "units", id: row.id, label: row.unit_number }),
          },
        ]}
      />
      <EntityHistory target={history} onClose={() => setHistory(null)} />
    </>
  );
}
