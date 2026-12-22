import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  AVAILABILITY,
  fs,
  money,
  num,
  priceExpired,
  txt,
  useStudio,
  type FsCategory,
  type FsProduct,
} from "@/lib/studio";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { uploadCatalogImage, useThumbUrls } from "@/lib/studio-images";
import { CsvImport } from "./csv-import";
import { VariantsDialog } from "./variants";
import { Empty, Pick, TextIn, useRun } from "./kit";

export function useCategories() {
  return useQuery({
    queryKey: ["studio", "categories"],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_catalog_categories")
        .select("*")
        .order("sort_order")
        .order("code");
      if (error) throw error;
      return (data ?? []) as FsCategory[];
    },
  });
}
export function useProducts() {
  return useQuery({
    queryKey: ["studio", "products"],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_products")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as FsProduct[];
    },
  });
}
export const productName = (p: FsProduct, language: "ar" | "en") =>
  (language === "ar" ? p.name_ar || p.name_en : p.name_en || p.name_ar) || p.model || p.sku || "—";

type Draft = Record<string, string>;
const blank = (category_id: string): Draft => ({
  category_id,
  name_ar: "",
  name_en: "",
  manufacturer: "",
  brand: "",
  model: "",
  sku: "",
  dimensions: "",
  color: "",
  finish: "",
  supplier_id: "",
  availability: "unknown",
  lead_time_days: "",
  purchase_price: "",
  selling_price: "",
  currency: "USD",
  price_source: "",
  price_date: "",
  price_valid_until: "",
  source_name: "",
  source_url: "",
  datasheet_url: "",
  image_url: "",
  image_rights: "",
});

export function LibraryTab({ canWrite, canPrice }: { canWrite: boolean; canPrice: boolean }) {
  const { s, language } = useStudio();
  const { localize } = useLanguage();
  const cats = useCategories();
  const prods = useProducts();
  const suppliers = useQuery({
    queryKey: ["studio", "suppliers"],
    queryFn: async () => {
      const { data, error } = await fs.from("suppliers").select("id,name").order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const run = useRun([
    ["studio", "categories"],
    ["studio", "products"],
  ]);
  const [filter, setFilter] = useState("");
  const [prod, setProd] = useState<{
    id: string | null;
    d: Draft;
    specs: Record<string, string>;
  } | null>(null);
  const [cat, setCat] = useState<Draft | null>(null);
  const [varOf, setVarOf] = useState<FsProduct | null>(null);
  const categories = (cats.data ?? []).filter((c) => c.active);
  const [q, setQ] = useState("");
  const [brand, setBrand] = useState("");
  const [noSell, setNoSell] = useState(false);
  const [page, setPage] = useState(0);
  const [margin, setMargin] = useState<string | null>(null);
  const brands = useMemo(
    () =>
      Array.from(
        new Set((prods.data ?? []).map((p) => p.brand).filter((b): b is string => !!b)),
      ).sort(),
    [prods.data],
  );
  const list = (prods.data ?? []).filter((p) => {
    if (filter && p.category_id !== filter) return false;
    if (brand && p.brand !== brand) return false;
    if (noSell && p.selling_price != null) return false;
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return [p.name_ar, p.name_en, p.sku, p.model, p.color]
      .filter(Boolean)
      .some((x) => String(x).toLowerCase().includes(needle));
  });
  const PAGE = 25;
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = list.slice(cur * PAGE, cur * PAGE + PAGE);
  const thumbOf = useThumbUrls(shown.map((p) => p.image_url));
  const marginPct = Number(margin);
  const marginRows = list.filter(
    (p) => p.purchase_price != null && p.selling_price == null && p.price_source && p.price_date,
  );
  const applyMargin = async () => {
    if (!(marginPct >= 0) || margin === "" || marginRows.length === 0) return;
    let ok = 0;
    for (const p of marginRows) {
      const sell = Math.round(Number(p.purchase_price) * (1 + marginPct / 100) * 100) / 100;
      const { error } = await fs
        .from("fs_products")
        .update({
          selling_price: sell,
          price_source: `${p.price_source} + ${s("marginNote")} ${marginPct}%`.slice(0, 400),
        })
        .eq("id", p.id);
      if (!error) ok++;
    }
    void prods.refetch();
    toast[ok > 0 ? "success" : "error"](`${s("marginDone")}: ${ok}/${marginRows.length}`);
    setMargin(null);
  };
  const [imgBusy, setImgBusy] = useState(false);
  /** Files are matched to products by SKU (file name without extension, case-insensitive). */
  const uploadImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setImgBusy(true);
    let ok = 0;
    let missed = 0;
    try {
      for (const f of Array.from(files)) {
        const sku = f.name.replace(/\.[^.]+$/, "");
        const p = (prods.data ?? []).find((x) => x.sku?.toLowerCase() === sku.toLowerCase());
        if (!p?.sku) {
          missed++;
          continue;
        }
        try {
          const path = await uploadCatalogImage(p.sku, f);
          const { error } = await fs.from("fs_products").update({ image_url: path }).eq("id", p.id);
          if (error) throw error;
          ok++;
        } catch {
          missed++;
        }
      }
    } finally {
      setImgBusy(false);
      void prods.refetch();
      toast[ok > 0 ? "success" : "error"](
        `${s("imagesUploaded")}: ${ok} · ${s("csvSkipped")}: ${missed}`,
      );
    }
  };
  const catOf = (id: string) => cats.data?.find((c) => c.id === id);
  const d = prod?.d;
  const set = (k: string) => (v: string) =>
    setProd((p) => (p ? { ...p, d: { ...p.d, [k]: v } } : p));
  const schema = d ? (catOf(d["category_id"] ?? "")?.field_schema ?? []) : [];
  const priceEntered = !!(
    d &&
    (num(d["purchase_price"]) != null || num(d["selling_price"]) != null)
  );
  const priceInvalid = priceEntered && (!d?.["price_source"]?.trim() || !d?.["price_date"]);

  const openProd = (p?: FsProduct) =>
    setProd({
      id: p?.id ?? null,
      specs: p?.specs ?? {},
      d: p
        ? {
            category_id: p.category_id,
            name_ar: p.name_ar ?? "",
            name_en: p.name_en ?? "",
            manufacturer: p.manufacturer ?? "",
            brand: p.brand ?? "",
            model: p.model ?? "",
            sku: p.sku ?? "",
            dimensions: p.dimensions ?? "",
            color: p.color ?? "",
            finish: p.finish ?? "",
            supplier_id: p.supplier_id ?? "",
            availability: p.availability,
            lead_time_days: p.lead_time_days?.toString() ?? "",
            purchase_price: p.purchase_price?.toString() ?? "",
            selling_price: p.selling_price?.toString() ?? "",
            currency: p.currency,
            price_source: p.price_source ?? "",
            price_date: p.price_date ?? "",
            price_valid_until: p.price_valid_until ?? "",
            source_name: p.source_name ?? "",
            source_url: p.source_url ?? "",
            datasheet_url: p.datasheet_url ?? "",
            image_url: p.image_url ?? "",
            image_rights: p.image_rights ?? "",
          }
        : blank(filter || categories[0]?.id || ""),
    });

  const saveProd = async () => {
    if (!d || !prod || priceInvalid || !d["category_id"]) return;
    const row = {
      category_id: d["category_id"],
      name_ar: txt(d["name_ar"]),
      name_en: txt(d["name_en"]),
      manufacturer: txt(d["manufacturer"]),
      brand: txt(d["brand"]),
      model: txt(d["model"]),
      sku: txt(d["sku"]),
      dimensions: txt(d["dimensions"]),
      color: txt(d["color"]),
      finish: txt(d["finish"]),
      supplier_id: txt(d["supplier_id"]),
      availability: d["availability"],
      lead_time_days: num(d["lead_time_days"]),
      purchase_price: num(d["purchase_price"]),
      selling_price: num(d["selling_price"]),
      currency: d["currency"],
      price_source: txt(d["price_source"]),
      price_date: txt(d["price_date"]),
      price_valid_until: txt(d["price_valid_until"]),
      source_name: txt(d["source_name"]),
      source_url: txt(d["source_url"]),
      datasheet_url: txt(d["datasheet_url"]),
      image_url: txt(d["image_url"]),
      image_rights: txt(d["image_rights"]),
      specs: Object.fromEntries(Object.entries(prod.specs).filter(([, v]) => v.trim())),
    };
    const ok = await run(() =>
      prod.id
        ? fs.from("fs_products").update(row).eq("id", prod.id)
        : fs.from("fs_products").insert(row),
    );
    if (ok) setProd(null);
  };

  const saveCat = async () => {
    if (!cat?.["code"]?.trim() || !cat["name_ar"]?.trim() || !cat["name_en"]?.trim()) return;
    const fields = (cat["fields"] ?? "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((label) => ({
        key:
          label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_|_$/g, "") || `f${Math.random().toString(36).slice(2, 6)}`,
        label_ar: label,
        label_en: label,
        type: "text",
      }));
    const ok = await run(() =>
      fs.from("fs_catalog_categories").insert({
        code: cat["code"]!.trim(),
        name_ar: cat["name_ar"]!.trim(),
        name_en: cat["name_en"]!.trim(),
        field_schema: fields,
        sort_order: categories.length * 10 + 10,
      }),
    );
    if (ok) setCat(null);
  };

  return (
    <div className="grid gap-4">
      <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
        {s("noProducts")}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-56">
          <Pick
            label={s("category")}
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setPage(0);
            }}
            none={s("allCategories")}
            options={categories.map((c) => ({
              value: c.id,
              label: localize(c.name_ar, c.name_en),
            }))}
          />
        </div>
        <div className="w-48">
          <Pick
            label={s("brand")}
            value={brand}
            onChange={(v) => {
              setBrand(v);
              setPage(0);
            }}
            none={s("allBrands")}
            options={brands.map((b) => ({ value: b, label: b }))}
          />
        </div>
        <div className="w-56">
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            placeholder={s("searchProducts")}
            aria-label={s("searchProducts")}
          />
        </div>
        <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={noSell}
            onChange={(e) => {
              setNoSell(e.target.checked);
              setPage(0);
            }}
          />
          {s("noSelling")}
        </label>
        {(canWrite || canPrice) && (
          <Button size="sm" variant="outline" onClick={() => setMargin("")}>
            {s("applyMargin")}
          </Button>
        )}
        {canWrite && (
          <>
            <Button size="sm" onClick={() => openProd()} disabled={categories.length === 0}>
              <Plus className="size-4" /> {s("addProduct")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCat({ code: "", name_ar: "", name_en: "", fields: "" })}
            >
              {s("addCategory")}
            </Button>
          </>
        )}
      </div>
      {canWrite && <CsvImport categories={categories} />}
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="fs-img-batch">
            {s("uploadImages")}
          </label>
          <input
            id="fs-img-batch"
            type="file"
            multiple
            accept="image/webp,image/jpeg,image/png"
            disabled={imgBusy}
            className="h-9 max-w-xs text-xs"
            onChange={(e) => {
              void uploadImages(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="text-xs text-muted-foreground">{s("imagesHint")}</span>
        </div>
      )}
      {list.length === 0 ? (
        <Empty text={s("noProducts")} />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[
                  s("product"),
                  s("category"),
                  s("brand"),
                  s("availability"),
                  s("sellingPrice"),
                  s("priceSource"),
                  "",
                ].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const c = catOf(p.category_id);
                return (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">
                      <span className="flex items-center gap-3">
                        {thumbOf(p.image_url) ? (
                          <img
                            src={thumbOf(p.image_url)}
                            alt=""
                            loading="lazy"
                            className="size-10 shrink-0 rounded-md border bg-muted object-contain"
                          />
                        ) : null}
                        {productName(p, language)}
                      </span>
                    </td>
                    <td className="px-3 py-2">{c ? localize(c.name_ar, c.name_en) : "—"}</td>
                    <td className="px-3 py-2">{p.brand || p.manufacturer || "—"}</td>
                    <td className="px-3 py-2 text-xs">{s(`av_${p.availability}`)}</td>
                    <td className="numeric px-3 py-2" dir="ltr">
                      {p.selling_price != null ? (
                        money(Number(p.selling_price), p.currency, language)
                      ) : p.purchase_price != null ? (
                        <span className="text-muted-foreground">
                          {s("purchasePrice")}:{" "}
                          {money(Number(p.purchase_price), p.currency, language)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{s("noPriceYet")}</span>
                      )}
                      {p.selling_price != null && priceExpired(p) && (
                        <span className="ms-2 text-xs text-destructive">{s("priceExpired")}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {p.price_source
                        ? `${p.price_source}${p.price_date ? ` · ${p.price_date}` : ""}`
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-end">
                      <Button size="sm" variant="ghost" onClick={() => setVarOf(p)}>
                        {s("variants")}
                      </Button>
                      {(canWrite || canPrice) && (
                        <Button size="sm" variant="ghost" onClick={() => openProd(p)}>
                          {s("edit")}
                        </Button>
                      )}
                      {canWrite && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={s("delete")}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            void run(() => fs.from("fs_products").delete().eq("id", p.id), false)
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {list.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="numeric" dir="ltr">
            {list.length} {s("resultsCount")}
          </span>
          {pages > 1 && (
            <span className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={cur === 0}
                onClick={() => setPage(cur - 1)}
              >
                {s("prev")}
              </Button>
              <span className="numeric" dir="ltr">
                {s("pageOf")} {cur + 1} / {pages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={cur >= pages - 1}
                onClick={() => setPage(cur + 1)}
              >
                {s("next")}
              </Button>
            </span>
          )}
        </div>
      )}

      <Dialog open={margin !== null} onOpenChange={(o) => !o && setMargin(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{s("applyMargin")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <p className="text-xs text-muted-foreground">{s("marginHint")}</p>
            <TextIn
              label={s("marginPct")}
              type="number"
              value={margin ?? ""}
              onChange={setMargin}
            />
            <p className="numeric text-sm" dir="ltr">
              {marginRows.length} {s("marginAffects")}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMargin(null)}>
              {s("cancel")}
            </Button>
            <Button
              onClick={() => void applyMargin()}
              disabled={margin === "" || !(marginPct >= 0) || marginRows.length === 0}
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VariantsDialog
        product={varOf}
        canEdit={canWrite}
        canPrice={canWrite || canPrice}
        onClose={() => setVarOf(null)}
      />
      <Dialog open={!!prod} onOpenChange={(o) => !o && setProd(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{prod?.id ? s("edit") : s("addProduct")}</DialogTitle>
          </DialogHeader>
          {d && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Pick
                label={s("category")}
                value={d["category_id"]}
                onChange={set("category_id")}
                options={categories.map((c) => ({
                  value: c.id,
                  label: localize(c.name_ar, c.name_en),
                }))}
              />
              <Pick
                label={s("availability")}
                value={d["availability"]}
                onChange={set("availability")}
                options={AVAILABILITY.map((v) => ({ value: v, label: s(`av_${v}`) }))}
              />
              <TextIn label={s("nameAr")} value={d["name_ar"]} onChange={set("name_ar")} />
              <TextIn label={s("nameEn")} value={d["name_en"]} onChange={set("name_en")} />
              <TextIn
                label={s("manufacturer")}
                value={d["manufacturer"]}
                onChange={set("manufacturer")}
              />
              <TextIn label={s("brand")} value={d["brand"]} onChange={set("brand")} />
              <TextIn label={s("model")} value={d["model"]} onChange={set("model")} ltr />
              <TextIn label={s("sku")} value={d["sku"]} onChange={set("sku")} ltr />
              <TextIn
                label={s("dimensions")}
                value={d["dimensions"]}
                onChange={set("dimensions")}
                ltr
              />
              <TextIn label={s("color")} value={d["color"]} onChange={set("color")} />
              <TextIn label={s("finish")} value={d["finish"]} onChange={set("finish")} />
              <Pick
                label={s("supplier")}
                value={d["supplier_id"]}
                onChange={set("supplier_id")}
                none=""
                options={(suppliers.data ?? []).map((x) => ({ value: x.id, label: x.name }))}
              />
              {schema.map((f) => (
                <TextIn
                  key={f.key}
                  label={localize(f.label_ar, f.label_en)}
                  value={prod?.specs[f.key]}
                  onChange={(v) =>
                    setProd((p) => (p ? { ...p, specs: { ...p.specs, [f.key]: v } } : p))
                  }
                />
              ))}
              <div className="rounded-md border bg-muted/40 p-4 sm:col-span-2">
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextIn
                    label={s("purchasePrice")}
                    type="number"
                    value={d["purchase_price"]}
                    onChange={set("purchase_price")}
                  />
                  <TextIn
                    label={s("sellingPrice")}
                    type="number"
                    value={d["selling_price"]}
                    onChange={set("selling_price")}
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
                  <TextIn
                    label={s("priceSource")}
                    value={d["price_source"]}
                    onChange={set("price_source")}
                  />
                  <TextIn
                    label={s("priceDate")}
                    type="date"
                    value={d["price_date"]}
                    onChange={set("price_date")}
                  />
                  <TextIn
                    label={s("validUntil")}
                    type="date"
                    value={d["price_valid_until"]}
                    onChange={set("price_valid_until")}
                  />
                </div>
                {priceInvalid && (
                  <p className="mt-3 text-xs text-destructive">{s("priceNeedsSource")}</p>
                )}
              </div>
              <TextIn
                label={s("leadTime")}
                type="number"
                value={d["lead_time_days"]}
                onChange={set("lead_time_days")}
              />
              <TextIn
                label={s("sourceName")}
                value={d["source_name"]}
                onChange={set("source_name")}
              />
              <TextIn
                label={s("sourceUrl")}
                type="url"
                value={d["source_url"]}
                onChange={set("source_url")}
              />
              <TextIn
                label={s("datasheetUrl")}
                type="url"
                value={d["datasheet_url"]}
                onChange={set("datasheet_url")}
              />
              <TextIn
                label={s("imageUrl")}
                type="url"
                value={d["image_url"]}
                onChange={set("image_url")}
              />
              <Pick
                label={s("imageRights")}
                value={d["image_rights"]}
                onChange={set("image_rights")}
                none=""
                options={["own", "licensed", "manufacturer_permitted", "unknown"].map((v) => ({
                  value: v,
                  label: s(`ir_${v}`),
                }))}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setProd(null)}>
              {s("cancel")}
            </Button>
            <Button onClick={() => void saveProd()} disabled={priceInvalid || !d?.["category_id"]}>
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cat} onOpenChange={(o) => !o && setCat(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{s("addCategory")}</DialogTitle>
          </DialogHeader>
          {cat && (
            <div className="grid gap-4">
              <TextIn
                label={s("catCode")}
                value={cat["code"]}
                onChange={(v) => setCat({ ...cat, code: v })}
                ltr
              />
              <TextIn
                label={s("catNameAr")}
                value={cat["name_ar"]}
                onChange={(v) => setCat({ ...cat, name_ar: v })}
              />
              <TextIn
                label={s("catNameEn")}
                value={cat["name_en"]}
                onChange={(v) => setCat({ ...cat, name_en: v })}
              />
              <TextIn
                label={s("catFields")}
                value={cat["fields"]}
                onChange={(v) => setCat({ ...cat, fields: v })}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCat(null)}>
              {s("cancel")}
            </Button>
            <Button onClick={() => void saveCat()}>{s("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
