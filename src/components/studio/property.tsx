import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fs, num, SCOPES, txt, useStudio, type FsProject } from "@/lib/studio";
import { useLookups } from "@/lib/modules";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { AreaIn, Pick, TextIn, useRun } from "./kit";

type Draft = Record<string, string>;
const PROFILE_KEYS = [
  "bedrooms",
  "bathrooms",
  "ceiling",
  "finish_level",
  "orientation",
  "notes",
] as const;
const toDraft = (p?: FsProject): Draft => ({
  title: p?.title ?? "",
  project_id: p?.project_id ?? "",
  unit_id: p?.unit_id ?? "",
  client_name: p?.client_name ?? "",
  tower: p?.tower ?? "",
  address: p?.address ?? "",
  floor_label: p?.floor_label ?? "",
  gross_area_m2: p?.gross_area_m2?.toString() ?? "",
  net_area_m2: p?.net_area_m2?.toString() ?? "",
  survey_date: p?.survey_date ?? "",
  engineer_id: p?.engineer_id ?? "",
  designer_id: p?.designer_id ?? "",
  pricing_id: p?.pricing_id ?? "",
  scope: p?.scope ?? "full_finishing",
  client_budget: p?.client_budget?.toString() ?? "",
  currency: p?.currency ?? "USD",
  fx_rate: p?.fx_rate?.toString() ?? "",
  fx_rate_date: p?.fx_rate_date ?? "",
  style_notes: p?.style_notes ?? "",
  notes: p?.notes ?? "",
  duration_days: p?.duration_days?.toString() ?? "",
  quotation_id: p?.quotation_id ?? "",
  ...Object.fromEntries(PROFILE_KEYS.map((k) => [`pf_${k}`, String(p?.profile?.[k] ?? "")])),
});

export function usePeople() {
  const { localize } = useLanguage();
  const query = useQuery({
    queryKey: ["studio", "people"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await fs
        .from("profiles")
        .select("id,full_name,full_name_ar")
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as { id: string; full_name: string; full_name_ar: string | null }[];
    },
  });
  return (query.data ?? []).map((p) => ({
    value: p.id,
    label: localize(p.full_name_ar, p.full_name),
  }));
}

export function PropertyForm({
  initial,
  onDone,
  locked,
}: {
  initial?: FsProject;
  onDone?: (id: string) => void;
  locked?: boolean;
}) {
  const { s } = useStudio();
  const { projectOptions, units } = useLookups();
  const people = usePeople();
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const run = useRun([
    ["studio", "projects"],
    ["studio", "project", initial?.id ?? ""],
  ]);
  const set = (k: string) => (v: string) => setD((prev) => ({ ...prev, [k]: v }));
  const quotes = useQuery({
    queryKey: ["studio", "quotations"],
    queryFn: async () => {
      const { data, error } = await fs
        .from("quotations")
        .select("id,quotation_number,client_name,unit_id")
        .eq("is_current", true)
        .order("quote_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        quotation_number: string;
        client_name: string | null;
        unit_id: string;
      }[];
    },
  });
  const unitsFor = units.filter((u) => !d["project_id"] || u.project_id === d["project_id"]);

  const pickUnit = (id: string) => {
    const u = units.find((x) => x.id === id);
    setD((prev) => ({
      ...prev,
      unit_id: id,
      ...(u && !prev["gross_area_m2"] ? { gross_area_m2: String(u.area_sqm ?? "") } : {}),
    }));
  };

  const submit = async () => {
    if (!d["title"]?.trim()) return;
    const row = {
      title: d["title"]!.trim(),
      project_id: txt(d["project_id"]),
      unit_id: txt(d["unit_id"]),
      client_name: txt(d["client_name"]),
      tower: txt(d["tower"]),
      address: txt(d["address"]),
      floor_label: txt(d["floor_label"]),
      gross_area_m2: num(d["gross_area_m2"]),
      net_area_m2: num(d["net_area_m2"]),
      survey_date: txt(d["survey_date"]),
      engineer_id: txt(d["engineer_id"]),
      designer_id: txt(d["designer_id"]),
      pricing_id: txt(d["pricing_id"]),
      scope: d["scope"],
      client_budget: num(d["client_budget"]),
      currency: d["currency"],
      fx_rate: num(d["fx_rate"]),
      fx_rate_date: txt(d["fx_rate_date"]),
      style_notes: txt(d["style_notes"]),
      notes: txt(d["notes"]),
      duration_days: num(d["duration_days"]),
      quotation_id: txt(d["quotation_id"]),
      profile: {
        ...(initial?.profile ?? {}),
        ...Object.fromEntries(PROFILE_KEYS.map((k) => [k, txt(d[`pf_${k}`])])),
      },
    };
    if (initial) {
      if (await run(() => fs.from("fs_projects").update(row).eq("id", initial.id)))
        onDone?.(initial.id);
    } else {
      let id = "";
      const ok = await run(async () => {
        const res = await fs.from("fs_projects").insert(row).select("id").single();
        id = (res.data as { id: string } | null)?.id ?? "";
        return res;
      });
      if (ok && id) onDone?.(id);
    }
  };

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextIn
          label={s("fileTitle")}
          value={d["title"]}
          onChange={set("title")}
          className="sm:col-span-2"
        />
        <Pick
          label={s("project")}
          value={d["project_id"]}
          onChange={set("project_id")}
          options={projectOptions}
          none=""
        />
        <Pick
          label={s("unit")}
          value={d["unit_id"]}
          onChange={pickUnit}
          options={unitsFor.map((u) => ({ value: u.id, label: u.unit_number }))}
          none=""
        />
        <TextIn label={s("client")} value={d["client_name"]} onChange={set("client_name")} />
        <TextIn label={s("tower")} value={d["tower"]} onChange={set("tower")} />
        <TextIn label={s("floor")} value={d["floor_label"]} onChange={set("floor_label")} />
        <TextIn label={s("address")} value={d["address"]} onChange={set("address")} />
        <TextIn
          label={s("grossArea")}
          type="number"
          value={d["gross_area_m2"]}
          onChange={set("gross_area_m2")}
        />
        <TextIn
          label={s("netArea")}
          type="number"
          value={d["net_area_m2"]}
          onChange={set("net_area_m2")}
        />
        <TextIn
          label={s("surveyDate")}
          type="date"
          value={d["survey_date"]}
          onChange={set("survey_date")}
        />
        <TextIn
          label={s("duration")}
          type="number"
          value={d["duration_days"]}
          onChange={set("duration_days")}
        />
        <Pick
          label={s("engineer")}
          value={d["engineer_id"]}
          onChange={set("engineer_id")}
          options={people}
          none=""
        />
        <Pick
          label={s("designer")}
          value={d["designer_id"]}
          onChange={set("designer_id")}
          options={people}
          none=""
        />
        <Pick
          label={s("pricer")}
          value={d["pricing_id"]}
          onChange={set("pricing_id")}
          options={people}
          none=""
        />
        <Pick
          label={s("scope")}
          value={d["scope"]}
          onChange={set("scope")}
          options={SCOPES.map((v) => ({ value: v, label: s(`sc_${v}`) }))}
        />
        <TextIn
          label={s("budget")}
          type="number"
          value={d["client_budget"]}
          onChange={set("client_budget")}
        />
        <Pick
          label={s("currency")}
          value={d["currency"]}
          onChange={set("currency")}
          options={[
            { value: "USD", label: "USD" },
            { value: "SYP", label: "SYP" },
          ]}
        />
        <TextIn label={s("fxRate")} type="number" value={d["fx_rate"]} onChange={set("fx_rate")} />
        <TextIn
          label={s("fxDate")}
          type="date"
          value={d["fx_rate_date"]}
          onChange={set("fx_rate_date")}
        />
        <Pick
          label={s("quotation")}
          value={d["quotation_id"]}
          onChange={set("quotation_id")}
          none=""
          options={(quotes.data ?? [])
            .filter((x) => !d["unit_id"] || x.unit_id === d["unit_id"])
            .map((x) => ({
              value: x.id,
              label: `${x.quotation_number}${x.client_name ? ` — ${x.client_name}` : ""}`,
            }))}
        />
        <div className="rounded-md border bg-muted/40 p-4 sm:col-span-2">
          <p className="mb-3 text-xs font-medium text-muted-foreground">{s("unitProfile")}</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {PROFILE_KEYS.map((k) => (
              <TextIn
                key={k}
                label={s(`pf_${k}`)}
                type={k === "bedrooms" || k === "bathrooms" || k === "ceiling" ? "number" : "text"}
                value={d[`pf_${k}`]}
                onChange={set(`pf_${k}`)}
              />
            ))}
          </div>
        </div>
        <AreaIn label={s("style")} value={d["style_notes"]} onChange={set("style_notes")} />
        <AreaIn label={s("notes")} value={d["notes"]} onChange={set("notes")} />
      </div>
      {initial?.source_ref && (
        <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
          {initial.source_ref}
          {initial.source_note ? ` — ${initial.source_note}` : ""}
        </p>
      )}
      <div className="flex justify-end">
        <Button onClick={() => void submit()} disabled={locked || !d["title"]?.trim()}>
          {s("save")}
        </Button>
      </div>
    </div>
  );
}
