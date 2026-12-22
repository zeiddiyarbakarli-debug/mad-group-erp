import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  fs,
  money,
  priceExpired,
  TIERS,
  txt,
  useStudio,
  type FsProduct,
  type FsProject,
  type FsRoom,
} from "@/lib/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, Pick, TextIn, useRun } from "./kit";
import { productName, useProducts } from "./library";

type Sel = {
  id: string;
  room_id: string;
  product_id: string;
  slot: string;
  role: string;
  tier: string | null;
  notes: string | null;
};

export function SelectionsTab({
  project,
  rooms,
  canWrite,
}: {
  project: FsProject;
  rooms: FsRoom[];
  canWrite: boolean;
}) {
  const { s, language } = useStudio();
  const products = useProducts();
  const run = useRun([["studio", "selections", project.id]]);
  const q = useQuery({
    queryKey: ["studio", "selections", project.id],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_room_products")
        .select("*")
        .eq("fs_project_id", project.id)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Sel[];
    },
  });
  const [d, setD] = useState<Record<string, string> | null>(null);
  const set = (k: string) => (v: string) => setD((p) => (p ? { ...p, [k]: v } : p));
  const sels = q.data ?? [];
  const prod = (id: string) => (products.data ?? []).find((p) => p.id === id);
  const roomName = (r: FsRoom) => (language === "ar" ? r.name_ar : r.name_en || r.name_ar);
  const locked = project.status === "approved" || project.status === "converted";

  const save = async () => {
    if (!d?.["room_id"] || !d["product_id"] || !d["slot"]?.trim()) return;
    const ok = await run(() =>
      fs.from("fs_room_products").insert({
        fs_project_id: project.id,
        room_id: d["room_id"],
        product_id: d["product_id"],
        slot: d["slot"]!.trim(),
        role: d["role"] || "selected",
        tier: txt(d["tier"]),
        notes: txt(d["notes"]),
      }),
    );
    if (ok) setD(null);
  };

  const row = (p: FsProduct | undefined, x: Sel) => (
    <tr key={x.id} className="border-b last:border-0">
      <td className="px-3 py-2">{p ? productName(p, language) : "—"}</td>
      <td className="px-3 py-2 text-xs">
        {s(`role_${x.role}`)}
        {x.tier ? ` · ${s(`tier_${x.tier}`)}` : ""}
      </td>
      <td className="numeric px-3 py-2" dir="ltr">
        {p?.selling_price != null ? (
          money(Number(p.selling_price), p.currency, language)
        ) : (
          <span className="text-muted-foreground">{s("noPriceYet")}</span>
        )}
        {p?.selling_price != null && priceExpired(p) && (
          <span className="ms-2 text-xs text-destructive">{s("priceExpired")}</span>
        )}
      </td>
      <td className="px-3 py-2 text-xs">{p ? s(`av_${p.availability}`) : "—"}</td>
      <td className="numeric px-3 py-2 text-xs" dir="ltr">
        {p?.lead_time_days ?? "—"}
      </td>
      <td className="px-3 py-2 text-end">
        {canWrite && !locked && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={s("delete")}
            className="text-muted-foreground hover:text-destructive"
            onClick={() =>
              void run(() => fs.from("fs_room_products").delete().eq("id", x.id), false)
            }
          >
            <Trash2 className="size-4" />
          </Button>
        )}
      </td>
    </tr>
  );

  return (
    <div className="grid gap-4">
      {canWrite && !locked && (
        <div>
          <Button
            size="sm"
            onClick={() => setD({ role: "selected" })}
            disabled={rooms.length === 0 || (products.data ?? []).length === 0}
          >
            <Plus className="size-4" /> {s("addSelection")}
          </Button>
        </div>
      )}
      {sels.length === 0 ? (
        <Empty text={s("noSelections")} />
      ) : (
        rooms
          .filter((r) => sels.some((x) => x.room_id === r.id))
          .map((r) => {
            const slots = Array.from(
              new Set(sels.filter((x) => x.room_id === r.id).map((x) => x.slot)),
            );
            return (
              <section key={r.id} className="card-surface">
                <h3 className="border-b p-3 text-sm font-semibold">{roomName(r)}</h3>
                {slots.map((slot) => {
                  const rows = sels.filter((x) => x.room_id === r.id && x.slot === slot);
                  return (
                    <div key={slot} className="overflow-x-auto">
                      <p className="px-3 pt-3 text-xs font-medium text-muted-foreground">
                        {slot}
                        {rows.length > 1 ? ` · ${s("compare")}` : ""}
                      </p>
                      <table className="min-w-full text-sm">
                        <thead className="text-xs text-muted-foreground">
                          <tr>
                            {[
                              s("product"),
                              s("roleSel"),
                              s("sellingPrice"),
                              s("availability"),
                              s("leadTime"),
                              "",
                            ].map((h, i) => (
                              <th
                                key={i}
                                className="whitespace-nowrap px-3 py-1.5 text-start font-medium"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>{rows.map((x) => row(prod(x.product_id), x))}</tbody>
                      </table>
                    </div>
                  );
                })}
              </section>
            );
          })
      )}
      <Dialog open={!!d} onOpenChange={(o) => !o && setD(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{s("addSelection")}</DialogTitle>
          </DialogHeader>
          {d && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Pick
                label={s("room")}
                value={d["room_id"]}
                onChange={set("room_id")}
                none=""
                options={rooms.map((r) => ({ value: r.id, label: roomName(r) }))}
              />
              <TextIn label={s("slot")} value={d["slot"]} onChange={set("slot")} />
              <Pick
                label={s("product")}
                value={d["product_id"]}
                onChange={set("product_id")}
                none=""
                className="sm:col-span-2"
                options={(products.data ?? []).map((p) => ({
                  value: p.id,
                  label: productName(p, language),
                }))}
              />
              <Pick
                label={s("roleSel")}
                value={d["role"]}
                onChange={set("role")}
                options={["selected", "alternative"].map((v) => ({
                  value: v,
                  label: s(`role_${v}`),
                }))}
              />
              <Pick
                label={s("tier")}
                value={d["tier"]}
                onChange={set("tier")}
                none=""
                options={TIERS.map((t) => ({ value: t, label: s(`tier_${t}`) }))}
              />
              <TextIn
                label={s("notes")}
                value={d["notes"]}
                onChange={set("notes")}
                className="sm:col-span-2"
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setD(null)}>
              {s("cancel")}
            </Button>
            <Button
              onClick={() => void save()}
              disabled={!d?.["room_id"] || !d["product_id"] || !d["slot"]?.trim()}
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
