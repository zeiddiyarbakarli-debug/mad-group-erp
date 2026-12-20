import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { errorKey } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { defaultLabel, translationKeys, useLanguage, type TranslationKey } from "@/lib/i18n";
import { ErrorState, ListSkeleton } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/settings")({ component: SettingsTab });

type Bilingual = { ar: string; en: string };
type Draft = {
  header: Bilingual;
  footer: Bilingual;
  digits: string;
  density: string;
  currency: string;
  fxRate: string;
  labels: { ar: Record<string, string>; en: Record<string, string> };
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) => (typeof value === "string" ? value : "");
const strings = (value: unknown) =>
  Object.fromEntries(
    Object.entries(record(value)).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );

function SettingsTab() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [labelSearch, setLabelSearch] = useState("");
  const query = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("key,value");
      if (error) throw error;
      return data;
    },
  });
  const saved = useMemo<Draft | null>(() => {
    if (!query.data) return null;
    const get = (key: string) => record(query.data.find((row) => row.key === key)?.value);
    const labels = get("labels.overrides");
    const rate = get("finance.default_fx_rate")["usd_to_syp"];
    return {
      header: { ar: text(get("print.header")["ar"]), en: text(get("print.header")["en"]) },
      footer: { ar: text(get("print.footer")["ar"]), en: text(get("print.footer")["en"]) },
      digits: get("display.digits")["format"] === "arabic-indic" ? "arabic-indic" : "western",
      density: get("display.density")["default"] === "compact" ? "compact" : "comfortable",
      currency: get("display.currency")["primary"] === "SYP" ? "SYP" : "USD",
      fxRate: typeof rate === "number" ? String(rate) : "",
      labels: { ar: strings(labels["ar"]), en: strings(labels["en"]) },
    };
  }, [query.data]);
  useEffect(() => {
    if (saved) setDraft(saved);
  }, [saved]);
  const fxInvalid = !!draft && draft.fxRate !== "" && !(Number(draft.fxRate) > 0);
  const save = useMutation({
    mutationFn: async (value: Draft) => {
      const clean = (labels: Record<string, string>) =>
        Object.fromEntries(
          Object.entries(labels)
            .map(([key, label]) => [key, label.trim()] as const)
            .filter(([, label]) => label !== ""),
        );
      const rows: { key: string; value: NonNullable<Json>; is_public: boolean }[] = [
        { key: "print.header", value: value.header, is_public: true },
        { key: "print.footer", value: value.footer, is_public: true },
        { key: "display.digits", value: { format: value.digits }, is_public: true },
        { key: "display.density", value: { default: value.density }, is_public: true },
        { key: "display.currency", value: { primary: value.currency }, is_public: true },
        {
          key: "finance.default_fx_rate",
          value: { usd_to_syp: value.fxRate === "" ? null : Number(value.fxRate) },
          is_public: false,
        },
        {
          key: "labels.overrides",
          value: { ar: clean(value.labels.ar), en: clean(value.labels.en) },
          is_public: true,
        },
      ];
      const { error } = await supabase.from("app_settings").upsert(
        rows.map((row) => ({ ...row, updated_by: user?.id ?? null })),
        { onConflict: "key" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("saved"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      void queryClient.invalidateQueries({ queryKey: ["settings-public"] });
    },
    onError: (error) => {
      toast.error(t(errorKey(error)));
    },
  });
  if (query.isLoading || !draft)
    return query.isError ? (
      <ErrorState retry={() => void query.refetch()} error={query.error} />
    ) : (
      <div className="card-surface">
        <ListSkeleton />
      </div>
    );
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const setLabel = (lang: "ar" | "en", key: string, value: string) =>
    set({ labels: { ...draft.labels, [lang]: { ...draft.labels[lang], [key]: value } } });
  const needle = labelSearch.trim().toLowerCase();
  const keys = translationKeys.filter(
    (key) =>
      !needle ||
      key.toLowerCase().includes(needle) ||
      defaultLabel("ar", key).includes(needle) ||
      defaultLabel("en", key).toLowerCase().includes(needle) ||
      (draft.labels.ar[key] ?? "").includes(needle) ||
      (draft.labels.en[key] ?? "").toLowerCase().includes(needle),
  );
  const overridden = translationKeys.filter(
    (key) => (draft.labels.ar[key] ?? "") !== "" || (draft.labels.en[key] ?? "") !== "",
  ).length;
  const shown = needle
    ? keys.slice(0, 60)
    : keys
        .filter((key) => (draft.labels.ar[key] ?? "") !== "" || (draft.labels.en[key] ?? "") !== "")
        .slice(0, 60);
  const section = (title: TranslationKey, hint: TranslationKey, body: React.ReactNode) => (
    <section className="card-surface p-5">
      <h2 className="text-sm font-semibold">{t(title)}</h2>
      <p className="mt-1 text-xs text-muted-foreground">{t(hint)}</p>
      <div className="mt-4">{body}</div>
    </section>
  );
  const pair = (
    id: string,
    label: TranslationKey,
    value: Bilingual,
    change: (value: Bilingual) => void,
  ) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-ar`}>{t(label)} · العربية</Label>
        <Input
          id={`${id}-ar`}
          dir="rtl"
          maxLength={200}
          value={value.ar}
          onChange={(event) => change({ ...value, ar: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-en`}>{t(label)} · English</Label>
        <Input
          id={`${id}-en`}
          dir="ltr"
          maxLength={200}
          value={value.en}
          onChange={(event) => change({ ...value, en: event.target.value })}
        />
      </div>
    </div>
  );
  const choice = (
    label: TranslationKey,
    value: string,
    change: (value: string) => void,
    options: { value: string; label: string }[],
  ) => (
    <div className="space-y-1.5">
      <Label>{t(label)}</Label>
      <Select value={value} onValueChange={change}>
        <SelectTrigger aria-label={t(label)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <div className="space-y-4 pb-24">
      {section(
        "setPrint",
        "setPrintHint",
        <div className="space-y-4">
          {pair("print-header", "printHeader", draft.header, (header) => set({ header }))}
          {pair("print-footer", "printFooter", draft.footer, (footer) => set({ footer }))}
        </div>,
      )}
      {section(
        "setDisplay",
        "setDisplayHint",
        <div className="grid gap-3 sm:grid-cols-3">
          {choice("digitFormat", draft.digits, (digits) => set({ digits }), [
            { value: "western", label: "0123456789" },
            { value: "arabic-indic", label: "٠١٢٣٤٥٦٧٨٩" },
          ])}
          {choice("tableDensity", draft.density, (density) => set({ density }), [
            { value: "comfortable", label: t("comfortable") },
            { value: "compact", label: t("compact") },
          ])}
          {choice("primaryCurrency", draft.currency, (currency) => set({ currency }), [
            { value: "USD", label: "USD" },
            { value: "SYP", label: "SYP" },
          ])}
        </div>,
      )}
      {section(
        "setFinance",
        "setFinanceHint",
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="fx-default">{t("defaultFxRate")}</Label>
          <Input
            id="fx-default"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            dir="ltr"
            className="numeric"
            aria-invalid={fxInvalid}
            value={draft.fxRate}
            onChange={(event) => set({ fxRate: event.target.value })}
          />
          {fxInvalid ? (
            <p className="text-[11px] text-destructive" role="alert">
              {t("vPositive")}
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">{t("fxHint")}</p>
          )}
        </div>,
      )}
      {section(
        "setLabels",
        "setLabelsHint",
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-80">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                className="h-9 ps-9 text-xs"
                placeholder={t("searchLabels")}
                aria-label={t("searchLabels")}
                value={labelSearch}
                onChange={(event) => setLabelSearch(event.target.value)}
              />
            </div>
            <span className="text-xs text-muted-foreground">
              {t("customLabels")}:{" "}
              <span className="numeric">{formatNumber(overridden, language)}</span>
            </span>
          </div>
          {shown.length === 0 ? (
            <p className="rounded-md border border-dashed p-5 text-center text-xs text-muted-foreground">
              {t(needle ? "noResults" : "labelsEmpty")}
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {shown.map((key) => (
                <li
                  key={key}
                  className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                >
                  <div className="space-y-1">
                    <Label
                      htmlFor={`label-ar-${key}`}
                      className="text-[11px] text-muted-foreground"
                    >
                      {defaultLabel("ar", key)}
                    </Label>
                    <Input
                      id={`label-ar-${key}`}
                      dir="rtl"
                      maxLength={80}
                      className="h-9 text-xs"
                      placeholder={defaultLabel("ar", key)}
                      value={draft.labels.ar[key] ?? ""}
                      onChange={(event) => setLabel("ar", key, event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`label-en-${key}`}
                      className="text-[11px] text-muted-foreground"
                    >
                      {defaultLabel("en", key)}
                    </Label>
                    <Input
                      id={`label-en-${key}`}
                      dir="ltr"
                      maxLength={80}
                      className="h-9 text-xs"
                      placeholder={defaultLabel("en", key)}
                      value={draft.labels.en[key] ?? ""}
                      onChange={(event) => setLabel("en", key, event.target.value)}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label={t("resetLabel")}
                    title={t("resetLabel")}
                    disabled={!draft.labels.ar[key] && !draft.labels.en[key]}
                    onClick={() =>
                      set({
                        labels: {
                          ar: { ...draft.labels.ar, [key]: "" },
                          en: { ...draft.labels.en, [key]: "" },
                        },
                      })
                    }
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>,
      )}
      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-md border bg-card p-3 shadow-md">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {dirty ? t("unsavedChanges") : t("allSaved")}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!dirty || save.isPending}
            onClick={() => setDraft(saved)}
          >
            {t("discard")}
          </Button>
          <Button
            disabled={!dirty || fxInvalid || save.isPending}
            onClick={() => save.mutate(draft)}
          >
            {save.isPending ? t("saving") : t("save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
