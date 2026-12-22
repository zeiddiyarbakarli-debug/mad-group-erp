import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import {
  fs,
  money,
  num,
  useStudio,
  type FsBoq,
  type FsProduct,
  type FsProject,
} from "@/lib/studio";
import {
  figures,
  ITEM_KINDS,
  r2,
  ROUTE_KINDS,
  routeLength,
  SURFACES,
  type Item,
  type ItemKind,
  type Layer,
  type Plan,
  type PlanRoom,
  type Route,
  type RouteKind,
  type Surface,
} from "@/lib/engineer/plan";
import {
  fitoutDiff,
  fitoutRow,
  ITEM_NAMES,
  LAYER_NAMES,
  ROUTE_NAMES,
  usablePrice,
} from "@/lib/engineer/fitout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Pick, TextIn, useRun } from "./kit";
import { productName, useProducts } from "./library";

const uid = (): string => crypto.randomUUID();

/** A number that is committed on Enter or when the field is left, so half-typed values never reach the plan. */
export function NumIn({
  label,
  value,
  onChange,
  min,
  optional,
  disabled,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min: number;
  optional?: boolean;
  disabled?: boolean;
}) {
  const [t, setT] = useState(value?.toString() ?? "");
  useEffect(() => setT(value?.toString() ?? ""), [value]);
  const commit = () => {
    const v = num(t);
    if (v === value) return;
    if ((v === null && optional) || (v !== null && v >= min)) onChange(v);
    else setT(value?.toString() ?? "");
  };
  return (
    <fieldset
      disabled={disabled}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className="min-w-0"
    >
      <TextIn label={label} type="number" value={t} onChange={setT} />
    </fieldset>
  );
}

function WordIn({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  const commit = () => t.trim() !== value && onChange(t.trim().slice(0, 300));
  return (
    <fieldset
      disabled={disabled}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className="min-w-0"
    >
      <TextIn label={label} value={t} onChange={setT} />
    </fieldset>
  );
}

function ColorIn({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const { s } = useStudio();
  const [t, setT] = useState(value ?? "#ffffff");
  useEffect(() => setT(value ?? "#ffffff"), [value]);
  return (
    <label className="flex items-center gap-2 text-xs">
      <input
        type="color"
        value={t}
        disabled={disabled}
        className="h-8 w-10 rounded border bg-card"
        onChange={(e) => setT(e.target.value)}
        onBlur={() => t !== (value ?? "#ffffff") && onChange(t)}
      />
      {s("fitColor")}
    </label>
  );
}

function ProductIn({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (p: FsProduct | null) => void;
  disabled?: boolean;
}) {
  const { s, language } = useStudio();
  const all = useProducts().data ?? [];
  const [find, setFind] = useState("");
  const now = all.find((p) => p.id === value);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = all.filter((p) => {
    const text =
      `${p.name_ar} ${p.name_en} ${p.brand} ${p.model} ${p.material} ${p.sku}`.toLowerCase();
    return (
      p.id !== value &&
      p.active &&
      p.availability !== "discontinued" &&
      words.every((w) => text.includes(w))
    );
  });
  const shown = [...(now ? [now] : []), ...hits.slice(0, 50)];
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-2">
      {all.length > 12 && !disabled && (
        <TextIn label={s("fitFind")} value={find} onChange={setFind} />
      )}
      <Pick
        label={s("fitProduct")}
        value={value}
        none={s("fitNoProduct")}
        onChange={(v) => onChange(all.find((p) => p.id === v) ?? null)}
        options={shown.map((p) => ({ value: p.id, label: productName(p, language) }))}
      />
    </fieldset>
  );
}

/** The build-up of a room's floor, walls and ceiling. The last layer is the one people see. */
export function FinishPanel({
  room,
  plan,
  canWrite,
  onRoom,
  onPlan,
}: {
  room: PlanRoom;
  plan: Plan;
  canWrite: boolean;
  onRoom: (v: Partial<PlanRoom>) => void;
  onPlan: (p: Plan) => void;
}) {
  const { s, language } = useStudio();
  const [face, setFace] = useState<Surface>("floor");
  const [open, setOpen] = useState<string | null>(null);
  const [own, setOwn] = useState("");
  const list = room.finish?.[face] ?? [];
  // Whatever a person edits is theirs from then on, so the agent no longer replaces it.
  const put = (next: Layer[]) =>
    onRoom({ finish: { ...room.finish, [face]: next.map(({ by: _, ...l }) => l) } });
  const change = (id: string, v: Partial<Layer>) =>
    put(list.map((l) => (l.id === id ? { ...l, ...v } : l)));
  const add = (name: string, existing = false) => {
    const id = uid();
    put([...list, { id, name, existing, product: null, mm: null, source: "", color: null }]);
    setOpen(id);
  };
  const move = (i: number, by: number) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x!);
    put(next);
  };
  const bare = plan.rooms.filter((r) => r.id !== room.id && !r.finish?.[face]?.length);
  const i = language === "ar" ? 0 : 1;
  return (
    <section className="card-surface grid gap-3 p-4">
      <h3 className="font-semibold">{s("fitLayers")}</h3>
      <div className="flex gap-1" role="group" aria-label={s("fitLayers")}>
        {SURFACES.map((f) => (
          <Button
            key={f}
            size="sm"
            variant={face === f ? "secondary" : "ghost"}
            aria-pressed={face === f}
            onClick={() => setFace(f)}
          >
            {s(`sf_${f}`)}
          </Button>
        ))}
      </div>
      {list.length === 0 && <p className="text-xs text-muted-foreground">{s("fitNone")}</p>}
      <ol className="divide-y">
        {list.map((l, k) => (
          <li key={l.id} className="py-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-4 shrink-0 rounded border"
                style={l.color ? { backgroundColor: l.color } : undefined}
              />
              <button
                type="button"
                className="min-w-0 flex-1 text-start"
                aria-expanded={open === l.id}
                onClick={() => setOpen(open === l.id ? null : l.id)}
              >
                <span className="font-medium">{l.name}</span>{" "}
                <span className="text-xs text-muted-foreground">
                  {l.existing ? (
                    s("fitExisting")
                  ) : l.mm === null ? (
                    s("fitNoMm")
                  ) : (
                    <span className="numeric" dir="ltr">
                      {l.mm} mm
                    </span>
                  )}
                  {l.by === "agent" && ` · ${s("fitAgent")}`}
                </span>
              </button>
            </div>
            {open === l.id && (
              <div className="mt-2 grid gap-2">
                <WordIn
                  label={s("fitName")}
                  value={l.name}
                  disabled={!canWrite}
                  onChange={(name) => name && change(l.id, { name })}
                />
                <NumIn
                  label={s("fitMm")}
                  value={l.mm}
                  optional
                  min={0.01}
                  disabled={!canWrite}
                  onChange={(mm) => change(l.id, { mm })}
                />
                <WordIn
                  label={s("fitSource")}
                  value={l.source}
                  disabled={!canWrite}
                  onChange={(source) => change(l.id, { source })}
                />
                {l.mm !== null && !l.source && (
                  <p className="text-xs text-destructive">{s("fitNeedsSource")}</p>
                )}
                <ProductIn
                  value={l.product}
                  disabled={!canWrite}
                  onChange={(p) => change(l.id, { product: p?.id ?? null })}
                />
                <ColorIn
                  value={l.color}
                  disabled={!canWrite}
                  onChange={(color) => change(l.id, { color })}
                />
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={l.existing}
                    disabled={!canWrite}
                    onCheckedChange={(v) => change(l.id, { existing: v === true })}
                  />
                  {s("fitIsExisting")}
                </label>
                {canWrite && (
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={s("fitUp")}
                      disabled={k === 0}
                      onClick={() => move(k, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={s("fitDown")}
                      disabled={k === list.length - 1}
                      onClick={() => move(k, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={s("delete")}
                      onClick={() => put(list.filter((x) => x.id !== l.id))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      {canWrite && (
        <>
          <Pick
            label={s("fitAdd")}
            value={null}
            none={s("planChoose")}
            onChange={(v) => {
              const n = LAYER_NAMES[face][Number(v)];
              if (v && n) add(n[i], n[2]);
            }}
            options={LAYER_NAMES[face].map((n, k) => ({ value: String(k), label: n[i] }))}
          />
          <div className="flex items-end gap-2">
            <TextIn
              label={s("fitOther")}
              value={own}
              onChange={setOwn}
              className="min-w-0 flex-1"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!own.trim()}
              onClick={() => {
                add(own.trim().slice(0, 120));
                setOwn("");
              }}
            >
              {s("add")}
            </Button>
          </div>
          {list.length > 0 && bare.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onPlan({
                  ...plan,
                  rooms: plan.rooms.map((r) =>
                    bare.includes(r)
                      ? {
                          ...r,
                          finish: {
                            ...r.finish,
                            [face]: list.map(({ by: _, ...l }) => ({ ...l, id: uid() })),
                          },
                        }
                      : r,
                  ),
                })
              }
            >
              {s("fitCopy")} <span className="numeric">({bare.length})</span>
            </Button>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">{s("fitOrder")}</p>
      {face === "wall" && figures(plan, room).wall === null && (
        <p className="text-xs text-destructive">{s("fitNoWall")}</p>
      )}
    </section>
  );
}

const kindOptions = (language: "ar" | "en") =>
  ITEM_KINDS.map((k) => ({ value: k, label: ITEM_NAMES[k][language === "ar" ? 0 : 1] }));
const routeOptions = (language: "ar" | "en") =>
  (Object.keys(ROUTE_KINDS) as RouteKind[]).map((k) => ({
    value: k,
    label: ROUTE_NAMES[k][language === "ar" ? 0 : 1],
  }));

export type ItemDraft = { kind: ItemKind; w: string; d: string; h: string };
export function ItemBar({
  value,
  onChange,
}: {
  value: ItemDraft;
  onChange: (v: ItemDraft) => void;
}) {
  const { s, language } = useStudio();
  return (
    <div className="grid grid-cols-2 gap-2 border-b p-3 sm:grid-cols-4">
      <Pick
        label={s("tool_item")}
        value={value.kind}
        onChange={(kind) => onChange({ ...value, kind: kind as ItemKind })}
        options={kindOptions(language)}
      />
      {(["w", "d", "h"] as const).map((k) => (
        <TextIn
          key={k}
          type="number"
          label={s(`fit_${k}`)}
          value={value[k]}
          onChange={(v) => onChange({ ...value, [k]: v })}
        />
      ))}
    </div>
  );
}

export function RouteBar({
  kind,
  onKind,
  points,
  onDone,
}: {
  kind: RouteKind;
  onKind: (k: RouteKind) => void;
  points: number;
  onDone: () => void;
}) {
  const { s, language } = useStudio();
  return (
    <div className="flex flex-wrap items-end gap-3 border-b p-3">
      <Pick
        label={s("tool_route")}
        value={kind}
        onChange={(v) => onKind(v as RouteKind)}
        options={routeOptions(language)}
        className="w-48"
      />
      <Button size="sm" variant="outline" disabled={points < 2} onClick={onDone}>
        {s("fitRouteDone")}
      </Button>
      <p className="text-xs text-muted-foreground">{s("fitRouteHint")}</p>
    </div>
  );
}

function RemoveRow({ onClick }: { onClick: () => void }) {
  const { s } = useStudio();
  return (
    <Button size="sm" variant="ghost" className="justify-self-start" onClick={onClick}>
      <Trash2 className="size-4" /> {s("delete")}
    </Button>
  );
}

export function ItemPanel({
  item,
  canWrite,
  onChange,
  onRemove,
}: {
  item: Item;
  canWrite: boolean;
  onChange: (v: Partial<Item>) => void;
  onRemove: () => void;
}) {
  const { s, language } = useStudio();
  return (
    <section className="card-surface grid gap-3 p-4">
      <h3 className="font-semibold">
        {item.name}
        {item.by === "agent" && (
          <span className="ms-2 text-xs font-normal text-muted-foreground">{s("fitAgent")}</span>
        )}
      </h3>
      <WordIn
        label={s("fitName")}
        value={item.name}
        disabled={!canWrite}
        onChange={(name) => name && onChange({ name })}
      />
      <fieldset disabled={!canWrite} className="min-w-0">
        <Pick
          label={s("tool_item")}
          value={item.kind}
          onChange={(kind) => onChange({ kind: kind as ItemKind })}
          options={kindOptions(language)}
        />
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        {(["w", "d", "h", "z", "rot"] as const).map((k) => (
          <NumIn
            key={k}
            label={s(`fit_${k}`)}
            value={item[k]}
            optional={k === "h"}
            min={k === "z" ? 0 : k === "rot" ? -360 : 0.01}
            disabled={!canWrite}
            onChange={(v) => onChange({ [k]: v })}
          />
        ))}
      </div>
      <ProductIn
        value={item.product}
        disabled={!canWrite}
        onChange={(p) => onChange({ product: p?.id ?? null })}
      />
      <ColorIn value={item.color} disabled={!canWrite} onChange={(color) => onChange({ color })} />
      {canWrite && <RemoveRow onClick={onRemove} />}
    </section>
  );
}

export function RoutePanel({
  route,
  canWrite,
  onChange,
  onRemove,
}: {
  route: Route;
  canWrite: boolean;
  onChange: (v: Partial<Route>) => void;
  onRemove: () => void;
}) {
  const { s, language } = useStudio();
  return (
    <section className="card-surface grid gap-3 p-4">
      <h3 className="font-semibold">{ROUTE_NAMES[route.kind][language === "ar" ? 0 : 1]}</h3>
      <p>
        {s("fitLength")}{" "}
        <span className="numeric font-semibold" dir="ltr">
          {r2(routeLength(route.pts))} m
        </span>
      </p>
      <NumIn
        label={s("planMount")}
        value={route.z}
        optional
        min={0}
        disabled={!canWrite}
        onChange={(z) => onChange({ z })}
      />
      <WordIn
        label={s("fitRouteSource")}
        value={route.source}
        disabled={!canWrite}
        onChange={(source) => onChange({ source })}
      />
      <p className="text-xs text-muted-foreground">{s("fitRouteNote")}</p>
      {canWrite && <RemoveRow onClick={onRemove} />}
    </section>
  );
}

/** Shows what the saved plan would change in the BOQ, and writes it only after confirmation. */
export function FitoutSync({
  project,
  plan,
  version,
  boq,
  ready,
}: {
  project: FsProject;
  plan: Plan;
  version: number;
  boq: FsBoq[];
  ready: boolean;
}) {
  const { s, language } = useStudio();
  const products = useProducts().data ?? [];
  const run = useRun([["studio", "boq", project.id]]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [priced, setPriced] = useState<Record<string, boolean>>({});
  const { changes, gone, unclear, skipped } = fitoutDiff(plan, boq);
  const count = changes.length + gone.length;
  const of = (id: string | null) => products.find((p) => p.id === id);
  if (!count && !unclear.length && !skipped.length) return null;

  const save = async () => {
    setBusy(true);
    const rows = changes.map((c) => ({
      c,
      row: fitoutRow(c, of(c.line.product_id), Boolean(priced[c.line.code]), version),
    }));
    const add = rows.filter((x) => !x.c.old);
    let ok = true;
    if (add.length)
      ok = await run(
        () =>
          fs.from("fs_boq_items").insert(
            add.map(({ c, row }, i) => ({
              // One insert needs the same columns in every row.
              product_id: null,
              material_cost: 0,
              selling_unit_price: 0,
              price_basis: null,
              ...row,
              room_product_id: null,
              fs_project_id: project.id,
              item_code: c.line.code,
              room_id: c.line.room_id,
              trade: c.line.trade,
              description: c.line.description,
              unit: c.line.unit,
              currency: project.currency,
              spec_status: "needs_confirmation",
              sort_order: boq.length + i,
            })),
          ),
        false,
      );
    for (const { c, row } of rows)
      if (ok && c.old) {
        const id = c.old.id;
        ok = await run(() => fs.from("fs_boq_items").update(row).eq("id", id), false);
      }
    if (ok && gone.length)
      ok = await run(
        () =>
          fs
            .from("fs_boq_items")
            .delete()
            .in(
              "id",
              gone.map((b) => b.id),
            ),
        false,
      );
    setBusy(false);
    if (ok) {
      setOpen(false);
      setPriced({});
    }
  };

  return (
    <section className="card-surface grid gap-2 p-4">
      <h3 className="font-semibold">{s("fitSync")}</h3>
      <p className="text-xs text-muted-foreground">{s("fitSyncHint")}</p>
      {skipped.length > 0 && (
        <p className="text-xs">
          {s("fitSkipped")} {skipped.join("، ")}
        </p>
      )}
      {unclear.length > 0 && (
        <p className="text-xs">
          {s("fitUnclear")} {unclear.join("، ")}
        </p>
      )}
      {count > 0 && (
        <Button
          size="sm"
          variant="outline"
          className="justify-self-start"
          disabled={!ready}
          title={ready ? undefined : s("fitReady")}
          onClick={() => setOpen(true)}
        >
          {s("fitReview")} <span className="numeric">({count})</span>
        </Button>
      )}
      {!ready && count > 0 && <p className="text-xs text-muted-foreground">{s("fitReady")}</p>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{s("fitSync")}</DialogTitle>
          </DialogHeader>
          <ul className="divide-y text-sm">
            {changes.map((c) => {
              const p = of(c.line.product_id);
              const usable = usablePrice(p, project.currency);
              const was = c.old ? Number(c.old.selling_unit_price) : 0;
              return (
                <li key={c.line.code} className="grid gap-1 py-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>
                      {c.line.description}{" "}
                      <span className="text-xs text-muted-foreground">
                        {s(c.old ? "planUpdate" : "planInsert")}
                      </span>
                    </span>
                    <span className="numeric" dir="ltr">
                      {c.old && Number(c.old.quantity) !== c.line.quantity
                        ? `${Number(c.old.quantity)} → `
                        : ""}
                      {c.line.quantity} {c.line.unit}
                    </span>
                  </div>
                  {c.newProduct && p && (
                    <div className="text-xs">
                      {s("fitProduct")}: {productName(p, language)}
                      {usable ? (
                        <label className="mt-1 flex items-center gap-2">
                          <Checkbox
                            checked={Boolean(priced[c.line.code])}
                            onCheckedChange={(v) =>
                              setPriced((x) => ({ ...x, [c.line.code]: v === true }))
                            }
                          />
                          {s("fitUsePrice")}{" "}
                          <span className="numeric" dir="ltr">
                            {money(
                              Number(p.selling_price ?? p.purchase_price),
                              p.currency,
                              language,
                            )}{" "}
                            / {c.line.unit}
                          </span>
                        </label>
                      ) : (
                        <p className="text-muted-foreground">{s("fitNoPrice")}</p>
                      )}
                      {was > 0 && !priced[c.line.code] && (
                        <p className="text-destructive">{s("fitPriceCleared")}</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            {gone.map((b) => (
              <li key={b.id} className="flex flex-wrap justify-between gap-2 py-2 text-destructive">
                <span>
                  {b.description} <span className="text-xs">{s("fitGone")}</span>
                </span>
                {Number(b.total_price) > 0 && (
                  <span className="numeric" dir="ltr">
                    {money(Number(b.total_price), b.currency, language)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button disabled={busy} onClick={() => void save()}>
              {s("fitApply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
