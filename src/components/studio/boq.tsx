import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  boqFlags,
  boqTotals,
  tierTotals,
  fs,
  money,
  num,
  roomMetrics,
  TIERS,
  txt,
  UNITS,
  useStudio,
  type FsBoq,
  type FsProject,
  type FsRoom,
} from "@/lib/studio";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, Pick, TextIn, useRun } from "./kit";
import { useAssemblies } from "./assemblies";
import { productName, useProducts } from "./library";

export function useBoq(fsId: string) {
  return useQuery({
    queryKey: ["studio", "boq", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_boq_items")
        .select("*")
        .eq("fs_project_id", fsId)
        .order("sort_order")
        .order("item_code");
      if (error) throw error;
      return (data ?? []) as FsBoq[];
    },
  });
}

type Draft = Record<string, string>;
const blank = (code: string): Draft => ({
  item_code: code,
  description: "",
  specification: "",
  category: "",
  trade: "",
  room_id: "",
  assembly_id: "",
  product_id: "",
  unit: "m2",
  quantity: "",
  quantity_formula: "",
  quantity_source: "",
  quantity_changed_reason: "",
  waste_pct: "0",
  material_cost: "",
  labor_cost: "",
  equipment_cost: "",
  transport_cost: "",
  selling_unit_price: "",
  price_basis: "",
  tier: "",
  spec_status: "proposed",
});

export function BoqTab({
  project,
  rooms,
  canWrite,
  canPrice,
}: {
  project: FsProject;
  rooms: FsRoom[];
  canWrite: boolean;
  canPrice: boolean;
}) {
  const { s, language } = useStudio();
  const { localize } = useLanguage();
  const boq = useBoq(project.id);
  const products = useProducts();
  const asm = useAssemblies();
  const run = useRun([["studio", "boq", project.id]]);
  const [edit, setEdit] = useState<{ id: string | null; d: Draft; hadFormula: boolean } | null>(
    null,
  );
  const items = boq.data ?? [];
  const d = edit?.d;
  const locked = project.status === "approved" || project.status === "converted";
  const editable = canWrite && !locked;
  const set = (k: string) => (v: string) =>
    setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));
  const totals = boqTotals(items);
  const flags = boqFlags(items);
  const tt = tierTotals(items);
  const nextCode = `B${String(items.length + 1).padStart(3, "0")}`;

  const open = (r?: FsBoq) =>
    setEdit({
      id: r?.id ?? null,
      hadFormula: !!r?.quantity_formula,
      d: r
        ? {
            item_code: r.item_code,
            description: r.description,
            specification: r.specification ?? "",
            category: r.category ?? "",
            trade: r.trade ?? "",
            room_id: r.room_id ?? "",
            assembly_id: r.assembly_id ?? "",
            product_id: r.product_id ?? "",
            unit: r.unit,
            quantity: String(r.quantity),
            quantity_formula: r.quantity_formula ?? "",
            quantity_source: r.quantity_source ?? "",
            quantity_changed_reason: r.quantity_changed_reason ?? "",
            waste_pct: String(r.waste_pct),
            material_cost: String(r.material_cost),
            labor_cost: String(r.labor_cost),
            equipment_cost: String(r.equipment_cost),
            transport_cost: String(r.transport_cost),
            selling_unit_price: String(r.selling_unit_price),
            price_basis: r.price_basis ?? "",
            tier: r.tier ?? "",
            spec_status: r.spec_status,
          }
        : blank(nextCode),
    });

  const fromRoom = (metric: "floor" | "wall" | "ceiling") => {
    const room = rooms.find((r) => r.id === d?.["room_id"]);
    if (!room) return;
    const m = roomMetrics(room);
    const value =
      metric === "floor"
        ? (room.floor_area_m2 ?? m.floor)
        : metric === "wall"
          ? (room.wall_area_m2 ?? m.wall)
          : (room.ceiling_area_m2 ?? m.ceiling);
    if (value == null) return;
    const label = language === "ar" ? room.name_ar : room.name_en || room.name_ar;
    setEdit((e) =>
      e
        ? {
            ...e,
            d: {
              ...e.d,
              unit: "m2",
              quantity: String(value),
              quantity_formula: `${label}.${metric}_area`,
              quantity_source: `${s(`ms_${room.measure_source}`)}: ${label}`,
            },
          }
        : e,
    );
  };

  const reasonMissing =
    !!edit?.id &&
    edit.hadFormula &&
    !d?.["quantity_changed_reason"]?.trim() &&
    num(d?.["quantity"]) !== Number(items.find((i) => i.id === edit.id)?.quantity);

  const save = async () => {
    if (!d || !edit || !d["item_code"]?.trim() || !d["description"]?.trim() || reasonMissing)
      return;
    const row = {
      item_code: d["item_code"].trim(),
      description: d["description"].trim(),
      specification: txt(d["specification"]),
      category: txt(d["category"]),
      trade: txt(d["trade"]),
      room_id: txt(d["room_id"]),
      assembly_id: txt(d["assembly_id"]),
      product_id: txt(d["product_id"]),
      unit: d["unit"],
      quantity: num(d["quantity"]) ?? 0,
      quantity_formula: txt(d["quantity_formula"]),
      quantity_source: txt(d["quantity_source"]),
      quantity_changed_reason: txt(d["quantity_changed_reason"]),
      waste_pct: num(d["waste_pct"]) ?? 0,
      material_cost: num(d["material_cost"]) ?? 0,
      labor_cost: num(d["labor_cost"]) ?? 0,
      equipment_cost: num(d["equipment_cost"]) ?? 0,
      transport_cost: num(d["transport_cost"]) ?? 0,
      selling_unit_price: num(d["selling_unit_price"]) ?? 0,
      price_basis: txt(d["price_basis"]),
      tier: txt(d["tier"]),
      spec_status: d["spec_status"],
      currency: project.currency,
    };
    const ok = await run(() =>
      edit.id
        ? fs.from("fs_boq_items").update(row).eq("id", edit.id)
        : fs
            .from("fs_boq_items")
            .insert({ ...row, fs_project_id: project.id, sort_order: items.length }),
    );
    if (ok) setEdit(null);
  };

  const fmt = (v: number) =>
    new Intl.NumberFormat(language === "ar" ? "ar-SY-u-nu-latn" : "en-US", {
      maximumFractionDigits: 3,
    }).format(v);
  const roomName = (id: string | null) => {
    const r = rooms.find((x) => x.id === id);
    return r ? (language === "ar" ? r.name_ar : r.name_en || r.name_ar) : "—";
  };

  return (
    <div className="grid gap-4">
      <p className="text-xs text-muted-foreground">
        {s("currencyFixed")} ({project.currency})
      </p>
      {locked && <p className="rounded-md border bg-muted/40 p-3 text-xs">{s("boqLocked")}</p>}
      {editable && (
        <div>
          <Button size="sm" onClick={() => open()}>
            <Plus className="size-4" /> {s("addItem")}
          </Button>
        </div>
      )}
      {tt.hasTiers && (
        <div className="card-surface p-4 text-sm">
          <p className="mb-2 text-xs font-medium text-muted-foreground">{s("tierCompare")}</p>
          <ul className="grid gap-1">
            <li className="flex justify-between">
              <span>{s("tierBase")}</span>
              <span className="numeric" dir="ltr">
                {money(tt.basePrice, project.currency, language)}
              </span>
            </li>
            {TIERS.filter((x) => tt.tiers[x] != null).map((x) => (
              <li key={x} className="flex justify-between font-medium">
                <span>{s(`tier_${x}`)}</span>
                <span className="numeric" dir="ltr">
                  {money(tt.tiers[x] ?? 0, project.currency, language)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {items.length > 0 && (
        <div className="card-surface grid gap-4 p-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">{s("totalCost")}</p>
            <p className="numeric text-lg font-semibold" dir="ltr">
              {canPrice || canWrite ? money(totals.cost, project.currency, language) : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{s("totalPrice")}</p>
            <p className="numeric text-lg font-semibold" dir="ltr">
              {money(totals.price, project.currency, language)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{s("margin")}</p>
            <p className="numeric text-lg font-semibold" dir="ltr">
              {totals.margin == null ? "—" : `${totals.margin.toFixed(1)}%`}
            </p>
          </div>
          <ul className="text-xs text-muted-foreground">
            {flags.noPrice > 0 && (
              <li>
                {s("flagNoPrice")}: <b className="numeric">{flags.noPrice}</b>
              </li>
            )}
            {flags.noSource > 0 && (
              <li>
                {s("flagNoSource")}: <b className="numeric">{flags.noSource}</b>
              </li>
            )}
            {flags.unconfirmed > 0 && (
              <li>
                {s("flagUnconfirmed")}: <b className="numeric">{flags.unconfirmed}</b>
              </li>
            )}
          </ul>
        </div>
      )}
      {items.length === 0 ? (
        <Empty text={s("noItems")} />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[
                  s("itemCode"),
                  s("description"),
                  s("room"),
                  s("unitLabel"),
                  s("netQty"),
                  s("unitPrice"),
                  s("totalPrice"),
                  s("specStatus"),
                  "",
                ].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="numeric px-3 py-2" dir="ltr">
                    {r.item_code}
                  </td>
                  <td className="px-3 py-2">
                    {r.description}
                    {!r.quantity_source && (
                      <span className="ms-2 text-xs text-muted-foreground">
                        ({s("needsInput")})
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{roomName(r.room_id)}</td>
                  <td className="px-3 py-2">{r.unit}</td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(Number(r.net_quantity))}
                  </td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(Number(r.selling_unit_price))}
                  </td>
                  <td className="numeric px-3 py-2 font-medium" dir="ltr">
                    {fmt(Number(r.total_price))}
                  </td>
                  <td className="px-3 py-2 text-xs">{s(`ss_${r.spec_status}`)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    {editable && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => open(r)}>
                          {s("edit")}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={s("delete")}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            void run(() => fs.from("fs_boq_items").delete().eq("id", r.id), false)
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{edit?.id ? s("edit") : s("addItem")}</DialogTitle>
          </DialogHeader>
          {d && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextIn
                label={s("itemCode")}
                value={d["item_code"]}
                onChange={set("item_code")}
                ltr
              />
              <TextIn
                label={s("description")}
                value={d["description"]}
                onChange={set("description")}
              />
              <TextIn label={s("category")} value={d["category"]} onChange={set("category")} />
              <TextIn label={s("trade")} value={d["trade"]} onChange={set("trade")} />
              <Pick
                label={s("room")}
                value={d["room_id"]}
                onChange={set("room_id")}
                none=""
                options={rooms.map((r) => ({
                  value: r.id,
                  label: language === "ar" ? r.name_ar : r.name_en || r.name_ar,
                }))}
              />
              <Pick
                label={s("assembly")}
                value={d["assembly_id"]}
                onChange={set("assembly_id")}
                none=""
                options={(asm.data?.assemblies ?? []).map((a) => ({
                  value: a.id,
                  label: localize(a.name_ar, a.name_en),
                }))}
              />
              <Pick
                label={s("product")}
                value={d["product_id"]}
                onChange={set("product_id")}
                none=""
                options={(products.data ?? []).map((p) => ({
                  value: p.id,
                  label: productName(p, language),
                }))}
                className="sm:col-span-2"
              />
              <TextIn
                label={s("spec")}
                value={d["specification"]}
                onChange={set("specification")}
                className="sm:col-span-2"
              />
              <div className="rounded-md border bg-muted/40 p-4 sm:col-span-2">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Pick
                    label={s("unitLabel")}
                    value={d["unit"]}
                    onChange={set("unit")}
                    options={UNITS.map((u) => ({ value: u, label: u }))}
                  />
                  <TextIn
                    label={s("quantity")}
                    type="number"
                    value={d["quantity"]}
                    onChange={set("quantity")}
                  />
                  <TextIn
                    label={s("waste")}
                    type="number"
                    value={d["waste_pct"]}
                    onChange={set("waste_pct")}
                  />
                  <TextIn
                    label={s("formula")}
                    value={d["quantity_formula"]}
                    onChange={set("quantity_formula")}
                    className="sm:col-span-2"
                  />
                  <TextIn
                    label={s("qtySource")}
                    value={d["quantity_source"]}
                    onChange={set("quantity_source")}
                  />
                  {edit?.hadFormula && (
                    <TextIn
                      label={s("qtyReason")}
                      value={d["quantity_changed_reason"]}
                      onChange={set("quantity_changed_reason")}
                      className="sm:col-span-3"
                    />
                  )}
                </div>
                {d["room_id"] && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">{s("fromRoom")}:</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => fromRoom("floor")}
                    >
                      {s("floorArea")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => fromRoom("wall")}
                    >
                      {s("wallArea")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => fromRoom("ceiling")}
                    >
                      {s("ceilingArea")}
                    </Button>
                  </div>
                )}
                {reasonMissing && <p className="mt-3 text-xs text-destructive">{s("qtyReason")}</p>}
              </div>
              {(canPrice || canWrite) && (
                <div className="rounded-md border bg-muted/40 p-4 sm:col-span-2">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <TextIn
                      label={s("materialCost")}
                      type="number"
                      value={d["material_cost"]}
                      onChange={set("material_cost")}
                    />
                    <TextIn
                      label={s("laborCost")}
                      type="number"
                      value={d["labor_cost"]}
                      onChange={set("labor_cost")}
                    />
                    <TextIn
                      label={s("equipmentCost")}
                      type="number"
                      value={d["equipment_cost"]}
                      onChange={set("equipment_cost")}
                    />
                    <TextIn
                      label={s("transportCost")}
                      type="number"
                      value={d["transport_cost"]}
                      onChange={set("transport_cost")}
                    />
                    <TextIn
                      label={s("unitPrice")}
                      type="number"
                      value={d["selling_unit_price"]}
                      onChange={set("selling_unit_price")}
                    />
                    <TextIn
                      label={s("priceBasis")}
                      value={d["price_basis"]}
                      onChange={set("price_basis")}
                    />
                  </div>
                </div>
              )}
              <Pick
                label={s("tier")}
                value={d["tier"]}
                onChange={set("tier")}
                none=""
                options={TIERS.map((t) => ({ value: t, label: s(`tier_${t}`) }))}
              />
              <Pick
                label={s("specStatus")}
                value={d["spec_status"]}
                onChange={set("spec_status")}
                options={["proposed", "needs_confirmation", "approved"].map((v) => ({
                  value: v,
                  label: s(`ss_${v}`),
                }))}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>
              {s("cancel")}
            </Button>
            <Button
              onClick={() => void save()}
              disabled={!d?.["item_code"]?.trim() || !d?.["description"]?.trim() || reasonMissing}
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
