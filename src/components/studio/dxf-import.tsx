import { useState } from "react";
import { toast } from "sonner";
import { fs, num, roomMetrics, useStudio } from "@/lib/studio";
import { DXF_MAX_BYTES, readDxf, type DxfResult } from "@/lib/engineer/dxf";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Pick, TextIn, useRun } from "./kit";

const ALL = "__all";
type Row = DxfResult["rooms"][number] & { on: boolean; title: string };

/** Reads room outlines from a DXF file. Nothing is saved until the user has checked the list. */
export function DxfImport({ fsId, count }: { fsId: string; count: number }) {
  const { s } = useStudio();
  const run = useRun([["studio", "rooms", fsId]]);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [layer, setLayer] = useState(ALL);
  const [unit, setUnit] = useState("");
  const [height, setHeight] = useState("");
  const [result, setResult] = useState<DxfResult | null>(null);
  const [list, setList] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);

  const read = (f: { name: string; text: string }, l: string, u: string) => {
    try {
      const r = readDxf(f.text, {
        ...(l !== ALL ? { layer: l } : {}),
        ...(num(u) ? { unitM: num(u)! } : {}),
      });
      setFile(f);
      setLayer(l);
      setUnit(u);
      setResult(r);
      setList(r.rooms.map((x) => ({ ...x, on: true, title: x.name ?? "" })));
    } catch {
      toast.error(s("dxfBad"));
    }
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.dxf$/i.test(f.name) || f.size > DXF_MAX_BYTES) return void toast.error(s("dxfBad"));
    read({ name: f.name, text: await f.text() }, ALL, "");
  };
  const chosen = list.filter((r) => r.on);
  const ready = chosen.length > 0 && chosen.every((r) => r.title.trim());
  const h = num(height);

  const save = async () => {
    if (!file || !ready) return;
    setBusy(true);
    const ok = await run(() =>
      fs.from("fs_rooms").insert(
        chosen.map((r, i) => {
          const base = {
            length_m: r.length_m,
            width_m: r.width_m,
            height_m: h && h > 0 ? h : null,
            openings_area_m2: null,
          };
          return {
            fs_project_id: fsId,
            kind: "custom",
            name_ar: r.title.trim().slice(0, 120),
            ...base,
            floor_area_m2: r.area_m2,
            ceiling_area_m2: r.area_m2,
            wall_area_m2:
              roomMetrics(base).wall ??
              (base.height_m ? Math.round(r.perimeter_m * base.height_m * 100) / 100 : null),
            measure_source: "from_drawing",
            measure_note:
              `${file.name}, layer ${r.layer}, perimeter ${r.perimeter_m} m, 1 unit = ${result?.metresPerUnit} m` +
              (result?.unitStated && !unit ? "" : " (unit typed by user)"),
            sort_order: count + i,
          };
        }),
      ),
    );
    setBusy(false);
    if (ok) setFile(null);
  };

  return (
    <>
      <Button size="sm" variant="outline" asChild>
        <label className="cursor-pointer">
          {s("dxfImport")}
          <input
            type="file"
            accept=".dxf"
            className="sr-only"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </Button>
      <Dialog open={!!file} onOpenChange={(o) => !o && setFile(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{s("dxfImport")}</DialogTitle>
          </DialogHeader>
          {file && result && (
            <div className="grid gap-4">
              <p className="text-sm text-muted-foreground">{s("dxfHint")}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Pick
                  label={s("dxfLayer")}
                  value={layer}
                  onChange={(l) => read(file, l, unit)}
                  options={[
                    { value: ALL, label: s("dxfAllLayers") },
                    ...result.layers.map((l) => ({
                      value: l.name,
                      label: `${l.name} (${l.closed})`,
                    })),
                  ]}
                />
                <TextIn
                  label={s("dxfUnit")}
                  type="number"
                  value={unit || (result.unitStated ? result.metresPerUnit : "")}
                  onChange={(u) => read(file, layer, u)}
                />
                <TextIn label={s("dxfHeight")} type="number" value={height} onChange={setHeight} />
              </div>
              {result.warnings.map((w) => (
                <p
                  key={w}
                  className="rounded-md border border-warning/60 p-2 text-xs"
                  role="status"
                >
                  {s(`dxf_${w}`)}
                </p>
              ))}
              <ul className="divide-y text-sm">
                {list.map((r, i) => {
                  const set = (v: Partial<Row>) =>
                    setList((x) => x.map((y, j) => (j === i ? { ...y, ...v } : y)));
                  return (
                    <li key={i} className="flex items-center gap-3 py-2">
                      <Checkbox
                        checked={r.on}
                        aria-label={r.title || r.layer}
                        onCheckedChange={(v) => set({ on: v === true })}
                      />
                      <Input
                        value={r.title}
                        placeholder={s("dxfName")}
                        aria-label={s("dxfName")}
                        onChange={(e) => set({ title: e.target.value })}
                      />
                      <span className="numeric whitespace-nowrap text-xs" dir="ltr">
                        {r.area_m2} m²
                        {r.length_m ? ` (${r.length_m} × ${r.width_m})` : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button disabled={!ready || busy} onClick={() => void save()}>
              {s("dxfSave")} <span className="numeric">({chosen.length})</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
