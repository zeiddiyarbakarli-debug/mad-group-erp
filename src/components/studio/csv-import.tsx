import { useRef, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { fetchCatalogFeed } from "@/lib/studio.functions";
import { downloadCsv } from "@/lib/csv";
import { AVAILABILITY, fs, num, txt, useStudio, type FsCategory } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRun } from "./kit";

export const CSV_HEADERS = [
  "category_code",
  "name_ar",
  "name_en",
  "manufacturer",
  "brand",
  "model",
  "sku",
  "selling_price",
  "currency",
  "price_source",
  "price_date",
  "source_url",
] as const;

/** Minimal RFC 4180 parser: quoted cells, doubled quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function CsvImport({ categories }: { categories: FsCategory[] }) {
  const { s } = useStudio();
  const run = useRun([["studio", "products"]]);
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const fetchFeed = useServerFn(fetchCatalogFeed);
  const [feedUrl, setFeedUrl] = useState("");

  /** A JSON feed is an array of objects (or {products:[...]}) using the same column names as the CSV. */
  const jsonToRows = (text: string): string[][] | null => {
    const trimmed = text.trim();
    if (!/^[[{]/.test(trimmed)) return null;
    const parsed: unknown = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { products?: unknown })?.products)
        ? (parsed as { products: unknown[] }).products
        : [];
    const objs = list.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
    const keys = Array.from(new Set(objs.flatMap((o) => Object.keys(o))));
    const cell = (v: unknown) =>
      v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return [keys, ...objs.map((o) => keys.map((k) => cell(o[k])))];
  };

  const onFeed = async () => {
    setBusy(true);
    try {
      const { text } = await fetchFeed({ data: { url: feedUrl } });
      await importText(text);
    } catch (e) {
      toast.error(e instanceof Error && e.message !== "NOT_ALLOWED" ? e.message : s("failed"));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await importText(await file.text());
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  const importText = async (text: string) => {
    {
      const rows = jsonToRows(text) ?? parseCsv(text);
      const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
      const idx = (k: string) => head.indexOf(k);
      if (idx("category_code") < 0) {
        toast.error(s("csvHint"));
        return;
      }
      const existing = await fs.from("fs_products").select("sku").not("sku", "is", null);
      const known = new Set(((existing.data ?? []) as { sku: string }[]).map((x) => x.sku));
      const good: Record<string, unknown>[] = [];
      let skipped = 0;
      for (const r of rows.slice(1)) {
        const get = (k: string) => (idx(k) >= 0 ? (r[idx(k)] ?? "").trim() : "");
        const cat = categories.find((c) => c.code === get("category_code"));
        const sell = num(get("selling_price"));
        const buy = num(get("purchase_price"));
        const currency = get("currency").toUpperCase() || "USD";
        const url = get("source_url");
        const image = get("image_url");
        const named = get("name_ar") || get("name_en") || get("model") || get("sku");
        const priced = sell != null || buy != null;
        const priceOk =
          !priced || (!!get("price_source") && /^\d{4}-\d{2}-\d{2}$/.test(get("price_date")));
        let specs: Record<string, unknown> = {};
        try {
          if (get("specs")) specs = JSON.parse(get("specs")) as Record<string, unknown>;
        } catch {
          specs = {};
        }
        const sku = get("sku");
        if (
          !cat ||
          !named ||
          !priceOk ||
          !["USD", "SYP"].includes(currency) ||
          (url && !/^https?:\/\//.test(url)) ||
          (image && !/^(https:\/\/|\/[^/]|studio-catalog\/)/.test(image)) ||
          (sku && known.has(sku))
        ) {
          skipped++;
          continue;
        }
        if (sku) known.add(sku);
        const rights = get("image_rights");
        const avail = get("availability");
        good.push({
          category_id: cat.id,
          name_ar: txt(get("name_ar")),
          name_en: txt(get("name_en")),
          manufacturer: txt(get("manufacturer")),
          brand: txt(get("brand")),
          model: txt(get("model")),
          sku: txt(sku),
          color: txt(get("color")),
          specs,
          selling_price: sell,
          purchase_price: buy,
          currency,
          price_source: priced ? get("price_source") : null,
          price_date: priced ? get("price_date") : null,
          source_url: txt(url),
          source_name: txt(get("price_source")),
          image_url: txt(image),
          image_rights: ["own", "licensed", "manufacturer_permitted", "unknown"].includes(rights)
            ? rights
            : image
              ? "unknown"
              : null,
          availability: (AVAILABILITY as readonly string[]).includes(avail)
            ? avail
            : "global_reference",
        });
      }
      if (good.length > 0 && (await run(() => fs.from("fs_products").insert(good), false)))
        toast.success(`${s("csvResult")}: ${good.length} · ${s("csvSkipped")}: ${skipped}`);
      else if (good.length === 0) toast.error(`${s("csvSkipped")}: ${skipped}`);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => downloadCsv("studio-products-template.csv", CSV_HEADERS, [])}
      >
        {s("csvTemplate")}
      </Button>
      <Input
        ref={ref}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        className="h-9 max-w-xs"
        disabled={busy}
        aria-label={s("importCsv")}
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <span className="text-xs text-muted-foreground">{s("csvHint")}</span>
      <div className="flex w-full flex-wrap items-center gap-2">
        <Input
          type="url"
          dir="ltr"
          className="h-9 max-w-md"
          placeholder="https://supplier.example/products.csv"
          value={feedUrl}
          disabled={busy}
          aria-label={s("feedUrl")}
          onChange={(e) => setFeedUrl(e.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !feedUrl.startsWith("https://")}
          onClick={() => void onFeed()}
        >
          {s("importFeed")}
        </Button>
        <span className="text-xs text-muted-foreground">{s("feedHint")}</span>
      </div>
    </div>
  );
}
