import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { fs, money, num, txt, useStudio, type FsProduct } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AreaIn, TextIn, useRun } from "./kit";

type Variant = {
  id: string;
  product_id: string;
  label: string;
  attributes: Record<string, string>;
  sku: string | null;
  purchase_price: number | null;
  selling_price: number | null;
  price_source: string | null;
  price_date: string | null;
};

const parseAttrs = (v: string) =>
  Object.fromEntries(
    v
      .split("\n")
      .map((l) => l.split("="))
      .filter((p) => p.length >= 2 && p[0]?.trim())
      .map((p) => [p[0]!.trim(), p.slice(1).join("=").trim()]),
  );

export function VariantsDialog({
  product,
  canEdit,
  canPrice,
  onClose,
}: {
  product: FsProduct | null;
  canEdit: boolean;
  canPrice: boolean;
  onClose: () => void;
}) {
  const { s, language } = useStudio();
  const run = useRun([["studio", "variants"]]);
  const [d, setD] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["studio", "variants", product?.id],
    enabled: !!product,
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_product_variants")
        .select("*")
        .eq("product_id", product!.id)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Variant[];
    },
  });
  const priced = num(d["purchase_price"]) != null || num(d["selling_price"]) != null;
  const bad = priced && (!d["price_source"]?.trim() || !d["price_date"]);

  const add = async () => {
    if (!product) return;
    const ok = await run(() =>
      fs.from("fs_product_variants").insert({
        product_id: product.id,
        label: (d["label"] ?? "").trim(),
        attributes: parseAttrs(d["attrs"] ?? ""),
        sku: txt(d["sku"]),
        purchase_price: canPrice ? num(d["purchase_price"]) : null,
        selling_price: canPrice ? num(d["selling_price"]) : null,
        price_source: priced ? txt(d["price_source"]) : null,
        price_date: priced ? txt(d["price_date"]) : null,
      }),
    );
    if (ok) {
      setD({});
      void q.refetch();
    }
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{s("variants")}</DialogTitle>
        </DialogHeader>
        {(q.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{s("noVariants")}</p>
        ) : (
          <ul className="grid gap-2">
            {q.data!.map((v) => (
              <li
                key={v.id}
                className="flex items-start justify-between gap-3 rounded-md border bg-card p-3"
              >
                <div className="text-sm">
                  <p className="font-medium">{v.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {Object.entries(v.attributes ?? {})
                      .map(([k, x]) => `${k}: ${x}`)
                      .join(" · ")}
                  </p>
                  {v.selling_price != null && (
                    <p className="numeric text-xs" dir="ltr">
                      {money(Number(v.selling_price), product?.currency ?? "USD", language)}
                      {v.price_source ? ` · ${v.price_source}` : ""}
                      {v.price_date ? ` · ${v.price_date}` : ""}
                    </p>
                  )}
                </div>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={s("delete")}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      void run(
                        () => fs.from("fs_product_variants").delete().eq("id", v.id),
                        false,
                      ).then(() => q.refetch())
                    }
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {(canEdit || canPrice) && (
          <div className="grid gap-4 rounded-md border bg-muted/40 p-4 sm:grid-cols-2">
            <TextIn
              label={s("variantLabel")}
              value={d["label"]}
              onChange={(v) => setD({ ...d, label: v })}
            />
            <TextIn
              label={s("sku")}
              ltr
              value={d["sku"]}
              onChange={(v) => setD({ ...d, sku: v })}
            />
            <AreaIn
              label={s("variantAttrs")}
              value={d["attrs"]}
              onChange={(v) => setD({ ...d, attrs: v })}
            />
            {canPrice && (
              <>
                <TextIn
                  label={s("purchasePrice")}
                  type="number"
                  value={d["purchase_price"]}
                  onChange={(v) => setD({ ...d, purchase_price: v })}
                />
                <TextIn
                  label={s("sellingPrice")}
                  type="number"
                  value={d["selling_price"]}
                  onChange={(v) => setD({ ...d, selling_price: v })}
                />
                <TextIn
                  label={s("priceSource")}
                  value={d["price_source"]}
                  onChange={(v) => setD({ ...d, price_source: v })}
                />
                <TextIn
                  label={s("priceDate")}
                  type="date"
                  value={d["price_date"]}
                  onChange={(v) => setD({ ...d, price_date: v })}
                />
              </>
            )}
            {bad && (
              <p className="text-xs text-destructive sm:col-span-2">{s("priceNeedsSource")}</p>
            )}
            <div className="sm:col-span-2">
              <Button size="sm" disabled={!d["label"]?.trim() || bad} onClick={() => void add()}>
                {s("addVariant")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
