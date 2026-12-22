import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { errorKey } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { useLookups, useRpc } from "@/lib/modules";
import {
  quotationDocumentSchema,
  downloadQuotationPdf,
  type QuotationDocumentData,
} from "@/lib/quotation-pdf";
import {
  quoteTotals,
  scheduleValid,
  unitCostIn,
  priceFromMargin,
  type Milestone,
} from "@/lib/quotation-math";
import { QuotationDocument } from "@/components/quotation-document";
import { ModulePage, pageHead } from "@/components/module-kit";
import { DataTable } from "@/components/admin/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/erp";

type Line = {
  option_id: string | null;
  name_ar: string;
  name_en: string;
  category_ar: string;
  category_en: string;
  unit: string;
  specification: string;
  quantity: number;
  unit_price: number;
  cost: number;
};
export const Route = createFileRoute("/_authenticated/quotations")({
  validateSearch: z.object({ page: z.number().default(1).catch(1) }),
  head: pageHead("Quotations"),
  component: QuotationsPage,
});
function QuotationsPage() {
  const { t, language, localize } = useLanguage();
  const { role, user } = useAuth();
  const rpc = useRpc();
  const cache = useQueryClient();
  const lookups = useLookups();
  const navigate = Route.useNavigate();
  const page = Math.max(1, Math.floor(Route.useSearch().page));
  const admin = role === "super_admin";
  const [preview, setPreview] = useState<QuotationDocumentData | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unit, setUnit] = useState("");
  const [client, setClient] = useState("");
  const [area, setArea] = useState(1);
  const [currency, setCurrency] = useState<"USD" | "SYP">("USD");
  const [fx, setFx] = useState(0);
  const [margin, setMargin] = useState(20);
  const [valid, setValid] = useState("");
  const [terms, setTerms] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [schedule, setSchedule] = useState<Milestone[]>([]);
  const documentRef = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ["quotations", user?.id, page],
    enabled: !!user && ["super_admin", "accountant"].includes(role ?? ""),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotation_documents")
        .select("*")
        .order("quote_date", { ascending: false })
        .order("id")
        .range((page - 1) * 25, page * 25 - 1);
      if (error) throw error;
      return data.map((row) => ({ id: row.id!, document: quotationDocumentSchema.parse(row) }));
    },
  });
  const catalog = useQuery({
    queryKey: ["quotations", "catalog", user?.id],
    enabled: admin && creating,
    queryFn: async () => {
      const [options, categories, costs, templates] = await Promise.all([
        supabase
          .from("boq_options")
          .select("id,name_ar,name_en,category_id,technical_description,unit")
          .eq("active", true)
          .order("sort_order")
          .order("id"),
        supabase.from("boq_categories").select("id,name_ar,name_en").eq("active", true),
        supabase.from("boq_option_costs").select("*"),
        supabase
          .from("payment_schedule_templates")
          .select("id,name_ar,name_en,milestones")
          .eq("active", true),
      ]);
      for (const result of [options, categories, costs, templates])
        if (result.error) throw result.error;
      return {
        options: options.data ?? [],
        categories: categories.data ?? [],
        costs: costs.data ?? [],
        templates: templates.data ?? [],
      };
    },
  });
  const settings = useQuery({
    queryKey: ["quotations", "print-settings", language],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("key,value")
        .in("key", ["print.header", "print.footer"]);
      if (error) throw error;
      const value = (key: string) => {
        const row = data.find((item) => item.key === key);
        const parsed = z
          .object({ ar: z.string().optional(), en: z.string().optional() })
          .safeParse(row?.value);
        return parsed.success ? (parsed.data[language] ?? "") : "";
      };
      return { header: value("print.header"), footer: value("print.footer") };
    },
  });
  const totals = quoteTotals(
    lines.map((line, i) => ({
      key: String(i),
      quantity: line.quantity,
      unitCost: line.cost,
      unitPrice: line.unit_price,
      overridden: true,
    })),
    area,
  );
  const updateLine = (index: number, patch: Partial<Line>) =>
    setLines((all) => all.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const selectOption = (id: string) => {
    const option = catalog.data?.options.find((item) => item.id === id);
    if (!option) return;
    const category = catalog.data?.categories.find((item) => item.id === option.category_id);
    const cost = unitCostIn(
      currency,
      catalog.data?.costs.find((item) => item.option_id === id),
      fx,
    );
    if (cost.converted) toast.info(t("qConverted"));
    setLines((all) => [
      ...all,
      {
        option_id: id,
        name_ar: option.name_ar,
        name_en: option.name_en,
        category_ar: category?.name_ar ?? "",
        category_en: category?.name_en ?? "",
        unit: option.unit,
        specification: option.technical_description ?? "",
        quantity: 1,
        cost: cost.value,
        unit_price: priceFromMargin(cost.value, margin),
      },
    ]);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !lines.length ||
      lines.some(
        (line) =>
          !line.name_ar.trim() ||
          !line.name_en.trim() ||
          !Number.isFinite(line.quantity) ||
          line.quantity <= 0 ||
          !Number.isFinite(line.unit_price) ||
          line.unit_price < 0 ||
          !Number.isFinite(line.cost) ||
          line.cost < 0,
      ) ||
      !scheduleValid(schedule) ||
      schedule.some(
        (item) => !Number.isFinite(item.percent) || item.percent <= 0 || item.offset_days < 0,
      )
    ) {
      toast.error(t("qInvalid"));
      return;
    }
    setBusy(true);
    try {
      const id = await rpc("save_quotation", {
        _id: null,
        _header: {
          unit_id: unit,
          client_name: client,
          currency,
          manual_fx_rate: fx,
          area_sqm: area,
          valid_until: valid,
          terms,
          payment_schedule: schedule,
        },
        _items: lines.map(({ cost: _cost, ...line }, i) => ({
          ...line,
          sort_order: i,
          price_overridden: true,
        })),
        _financials: {
          total_internal_cost: totals.cost,
          profit_margin_percentage: totals.margin,
          item_costs: Object.fromEntries(lines.map((line, i) => [String(i), line.cost])),
        },
      });
      const { data, error } = await supabase
        .from("quotation_documents")
        .select("*")
        .eq("id", String(id))
        .single();
      if (error) throw error;
      setPreview(quotationDocumentSchema.parse(data));
      setCreating(false);
      await cache.invalidateQueries({ queryKey: ["quotations"] });
    } catch (error) {
      toast.error(t(errorKey(error)));
    } finally {
      setBusy(false);
    }
  };
  const exportPdf = async () => {
    if (!documentRef.current || !preview) return;
    setBusy(true);
    try {
      await downloadQuotationPdf(
        documentRef.current,
        preview.quotation_number ?? "MAD-Group-quotation",
      );
    } catch {
      toast.error(t("qPdfError"));
    } finally {
      setBusy(false);
    }
  };
  const action = async (name: string, args: Record<string, unknown>) => {
    setBusy(true);
    try {
      await rpc(name, args);
      await cache.invalidateQueries({ queryKey: ["quotations"] });
    } catch {
      /* toast from RPC */
    } finally {
      setBusy(false);
    }
  };
  const input = (
    label: string,
    value: string | number,
    change: (value: string) => void,
    type = "text",
  ) => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type={type}
        value={value}
        onChange={(e) => change(e.target.value)}
        required
        {...(type === "number" ? { min: 0, step: "any" } : {})}
      />
    </label>
  );
  return (
    <ModulePage
      roles={["super_admin", "accountant"]}
      resource="quotations"
      title={t("qTitle")}
      description={t("qDescription")}
      actions={
        admin && (
          <Button
            onClick={() => {
              setLines([]);
              setSchedule([]);
              setUnit("");
              setClient("");
              setTerms("");
              setCreating(true);
            }}
          >
            {t("qNew")}
          </Button>
        )
      }
    >
      <DataTable
        rows={query.data ?? []}
        rowKey={(row) => row.id}
        loading={query.isLoading}
        error={query.error ?? undefined}
        onRetry={() => void query.refetch()}
        columns={[
          { key: "number", header: t("qNumber"), cell: (row) => row.document.quotation_number },
          { key: "client", header: t("qClient"), cell: (row) => row.document.client_name ?? "—" },
          { key: "unit", header: t("unit"), cell: (row) => row.document.unit_number },
          {
            key: "total",
            header: t("total"),
            cell: (row) =>
              formatMoney(
                row.document.selling_total ?? 0,
                row.document.currency ?? "USD",
                language,
              ),
          },
          {
            key: "status",
            header: t("status"),
            cell: (row) => <StatusBadge status={row.document.status ?? "draft"} />,
          },
        ]}
        actions={(row) => (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPreview(row.document)}>
              {t("qPreviewPdf")}
            </Button>
            {admin && row.document.status === "draft" && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void action("set_quotation_status", { _id: row.id, _status: "sent" })
                }
              >
                {t("qMarkSent")}
              </Button>
            )}
            {admin && row.document.status === "sent" && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void action("set_quotation_status", { _id: row.id, _status: "approved" })
                }
              >
                {t("approve")}
              </Button>
            )}
            {admin && row.document.status === "approved" && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void action("create_schedule_from_quotation", {
                    _id: row.id,
                    _start: new Date().toISOString().slice(0, 10),
                  })
                }
              >
                {t("qCreatePayments")}
              </Button>
            )}
          </div>
        )}
      />
      <div className="mt-4 flex gap-2">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => void navigate({ search: { page: page - 1 } })}
        >
          {t("previous")}
        </Button>
        <span className="p-2">{page}</span>
        <Button
          variant="outline"
          disabled={(query.data?.length ?? 0) < 25}
          onClick={() => void navigate({ search: { page: page + 1 } })}
        >
          {t("next")}
        </Button>
      </div>
      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetTitle>{t("qNew")}</SheetTitle>
          <SheetDescription>{t("qDescription")}</SheetDescription>
          <form className="mt-5 grid gap-5" onSubmit={(e) => void save(e)}>
            <label className="grid gap-1 text-sm">
              {t("unit")}
              <Select
                value={unit}
                onValueChange={(id) => {
                  setUnit(id);
                  setArea(Number(lookups.units.find((item) => item.id === id)?.area_sqm ?? 1));
                }}
              >
                <SelectTrigger aria-label={t("unit")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lookups.units.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {lookups.projectLabel(item.project_id)} · {item.unit_number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {input(t("qClient"), client, setClient)}
              {input(t("area"), area, (v) => setArea(Number(v)), "number")}
              {input(t("fxRate"), fx, (v) => setFx(Number(v)), "number")}
              {input(t("qValidUntil"), valid, setValid, "date")}
            </div>
            <label className="grid gap-1 text-sm">
              {t("currency")}
              <Select
                value={currency}
                onValueChange={(v) => {
                  if (lines.length) {
                    toast.error(t("qCurrencyLock"));
                    return;
                  }
                  setCurrency(v === "SYP" ? "SYP" : "USD");
                }}
              >
                <SelectTrigger aria-label={t("currency")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="SYP">SYP</SelectItem>
                </SelectContent>
              </Select>
            </label>
            {input(t("qMarkup"), margin, (v) => setMargin(Number(v)), "number")}
            {catalog.isError && <p role="alert">{t("qCatalogError")}</p>}
            <Select value="" onValueChange={selectOption}>
              <SelectTrigger aria-label={t("qAddCatalog")}>
                <SelectValue placeholder={t("qAddCatalog")} />
              </SelectTrigger>
              <SelectContent>
                {(catalog.data?.options ?? []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {localize(item.name_ar, item.name_en)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setLines((all) => [
                  ...all,
                  {
                    option_id: null,
                    name_ar: "",
                    name_en: "",
                    category_ar: "",
                    category_en: "",
                    unit: "m²",
                    specification: "",
                    quantity: 1,
                    unit_price: 0,
                    cost: 0,
                  },
                ])
              }
            >
              {t("qManualItem")}
            </Button>
            {lines.map((line, i) => (
              <fieldset key={i} className="grid gap-3 rounded-md border bg-muted/40 p-4">
                <legend>
                  {t("qItem")} {i + 1}
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {input(t("qNameAr"), line.name_ar, (v) => updateLine(i, { name_ar: v }))}
                  {input(t("qNameEn"), line.name_en, (v) => updateLine(i, { name_en: v }))}
                  {input(
                    t("quantity"),
                    line.quantity,
                    (v) => updateLine(i, { quantity: Number(v) }),
                    "number",
                  )}
                  {input(
                    t("qUnitPrice"),
                    line.unit_price,
                    (v) => updateLine(i, { unit_price: Number(v) }),
                    "number",
                  )}
                  {input(
                    t("qInternalCost"),
                    line.cost,
                    (v) => updateLine(i, { cost: Number(v) }),
                    "number",
                  )}
                  {input(t("unit"), line.unit, (v) => updateLine(i, { unit: v }))}
                </div>
                <label className="grid gap-1 text-sm">
                  {t("qSpecifications")}
                  <Textarea
                    maxLength={3000}
                    value={line.specification}
                    onChange={(e) => updateLine(i, { specification: e.target.value })}
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setLines((all) => all.filter((_, index) => index !== i))}
                >
                  {t("remove")}
                </Button>
              </fieldset>
            ))}
            <p className="font-semibold">
              {t("total")}: {formatMoney(totals.selling, currency, language)} · {t("qInternalCost")}
              : {formatMoney(totals.cost, currency, language)}
            </p>
            <Select
              value=""
              onValueChange={(id) => {
                const template = catalog.data?.templates.find((item) => item.id === id);
                const parsed = z
                  .array(
                    z.object({
                      label_ar: z.string(),
                      label_en: z.string(),
                      percent: z.number(),
                      offset_days: z.number(),
                    }),
                  )
                  .safeParse(template?.milestones);
                if (parsed.success) setSchedule(parsed.data);
              }}
            >
              <SelectTrigger aria-label={t("qSchedule")}>
                <SelectValue placeholder={t("qSchedule")} />
              </SelectTrigger>
              <SelectContent>
                {(catalog.data?.templates ?? []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {localize(item.name_ar, item.name_en)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {schedule.map((item, i) => (
              <label key={i} className="grid gap-1 text-sm">
                {localize(item.label_ar, item.label_en)} (%)
                <Input
                  type="number"
                  min={1}
                  max={100}
                  step="any"
                  value={item.percent}
                  onChange={(e) =>
                    setSchedule((all) =>
                      all.map((entry, index) =>
                        index === i ? { ...entry, percent: Number(e.target.value) } : entry,
                      ),
                    )
                  }
                />
              </label>
            ))}
            <label className="grid gap-1 text-sm">
              {t("qTerms")}
              <Textarea
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                maxLength={12000}
              />
            </label>
            <Button
              disabled={
                busy ||
                !unit ||
                !(area > 0) ||
                !(fx > 0) ||
                !scheduleValid(schedule) ||
                !lines.length
              }
            >
              {busy ? t("saving") : t("qSavePreview")}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
      <Sheet open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetTitle>{t("qPreviewPdf")}</SheetTitle>
          <SheetDescription>{t("qPdfSafe")}</SheetDescription>
          <Button className="my-4" disabled={busy} onClick={() => void exportPdf()}>
            {busy ? t("qGenerating") : t("qDownloadPdf")}
          </Button>
          {preview && (
            <QuotationDocument
              ref={documentRef}
              data={preview}
              header={settings.data?.header ?? ""}
              footer={settings.data?.footer ?? ""}
            />
          )}
        </SheetContent>
      </Sheet>
    </ModulePage>
  );
}
