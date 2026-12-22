import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { fs, num, ROOM_KINDS, roomMetrics, txt, useStudio, type FsRoom } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, Pick, TextIn, useRun } from "./kit";

const DxfImport = lazy(() => import("./dxf-import").then((m) => ({ default: m.DxfImport })));

export function useRooms(fsId: string) {
  return useQuery({
    queryKey: ["studio", "rooms", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_rooms")
        .select("*")
        .eq("fs_project_id", fsId)
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as FsRoom[];
    },
  });
}

type Draft = Record<string, string>;
const empty = (): Draft => ({
  kind: "custom",
  name_ar: "",
  name_en: "",
  length_m: "",
  width_m: "",
  height_m: "",
  openings_area_m2: "",
  floor_area_m2: "",
  wall_area_m2: "",
  ceiling_area_m2: "",
  measure_source: "unverified",
  measure_note: "",
});

export function RoomsTab({ fsId, canWrite }: { fsId: string; canWrite: boolean }) {
  const { s, language } = useStudio();
  const rooms = useRooms(fsId);
  const run = useRun([["studio", "rooms", fsId]]);
  const [edit, setEdit] = useState<{ id: string | null; d: Draft } | null>(null);
  const list = rooms.data ?? [];
  const d = edit?.d;
  const set = (k: string) => (v: string) =>
    setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));

  const open = (r?: FsRoom) =>
    setEdit({
      id: r?.id ?? null,
      d: r
        ? {
            kind: r.kind,
            name_ar: r.name_ar,
            name_en: r.name_en ?? "",
            length_m: r.length_m?.toString() ?? "",
            width_m: r.width_m?.toString() ?? "",
            height_m: r.height_m?.toString() ?? "",
            openings_area_m2: r.openings_area_m2?.toString() ?? "",
            floor_area_m2: r.floor_area_m2?.toString() ?? "",
            wall_area_m2: r.wall_area_m2?.toString() ?? "",
            ceiling_area_m2: r.ceiling_area_m2?.toString() ?? "",
            measure_source: r.measure_source,
            measure_note: r.measure_note ?? "",
          }
        : empty(),
    });

  const save = async () => {
    if (!d || !d["name_ar"]?.trim()) return;
    const base = {
      length_m: num(d["length_m"]),
      width_m: num(d["width_m"]),
      height_m: num(d["height_m"]),
      openings_area_m2: num(d["openings_area_m2"]),
    };
    const m = roomMetrics(base);
    // Areas typed by hand win; otherwise they are computed from the entered dimensions, never guessed.
    const floor = num(d["floor_area_m2"]) ?? m.floor;
    const row = {
      fs_project_id: fsId,
      kind: d["kind"],
      name_ar: d["name_ar"]!.trim(),
      name_en: txt(d["name_en"]),
      ...base,
      floor_area_m2: floor,
      ceiling_area_m2: num(d["ceiling_area_m2"]) ?? m.ceiling,
      wall_area_m2: num(d["wall_area_m2"]) ?? m.wall,
      measure_source:
        d["measure_source"] === "unverified" && m.floor && !num(d["floor_area_m2"])
          ? "computed"
          : d["measure_source"],
      measure_note: txt(d["measure_note"]),
      sort_order: edit?.id ? undefined : list.length,
    };
    const ok = await run(() =>
      edit?.id
        ? fs.from("fs_rooms").update(row).eq("id", edit.id)
        : fs.from("fs_rooms").insert(row),
    );
    if (ok) setEdit(null);
  };

  const addKinds = async () => {
    const rows = (
      ["entrance", "living", "master_bedroom", "kitchen", "main_bathroom"] as const
    ).map((k, i) => ({
      fs_project_id: fsId,
      kind: k,
      name_ar: AR[k],
      name_en: EN[k],
      sort_order: list.length + i,
    }));
    await run(() => fs.from("fs_rooms").insert(rows));
  };

  const totalFloor = list.reduce((a, r) => a + Number(r.floor_area_m2 ?? 0), 0);
  const fmt = (v: number | null) =>
    v == null
      ? "—"
      : new Intl.NumberFormat(language === "ar" ? "ar-SY-u-nu-latn" : "en-US", {
          maximumFractionDigits: 2,
        }).format(v);

  return (
    <div className="grid gap-4">
      <p className="text-xs text-muted-foreground">{s("roomsHint")}</p>
      {canWrite && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => open()}>
            <Plus className="size-4" /> {s("addRoom")}
          </Button>
          {list.length === 0 && (
            <Button size="sm" variant="outline" onClick={() => void addKinds()}>
              {s("stdRooms")}
            </Button>
          )}
          <Suspense fallback={null}>
            <DxfImport fsId={fsId} count={list.length} />
          </Suspense>
        </div>
      )}
      {list.length === 0 ? (
        <Empty text={s("addRoom")} />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[
                  s("roomName"),
                  s("length"),
                  s("width"),
                  s("height"),
                  s("floorArea"),
                  s("wallArea"),
                  s("measureSource"),
                  "",
                ].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">
                    {language === "ar" ? r.name_ar : r.name_en || r.name_ar}
                  </td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(r.length_m)}
                  </td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(r.width_m)}
                  </td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(r.height_m)}
                  </td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(r.floor_area_m2)}
                  </td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {fmt(r.wall_area_m2)}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {s(`ms_${r.measure_source}`)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    {canWrite && (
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
                            void run(() => fs.from("fs_rooms").delete().eq("id", r.id), false)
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
            <tfoot>
              <tr className="bg-muted/40 font-semibold">
                <td className="px-3 py-2" colSpan={4}>
                  {s("total")}
                </td>
                <td className="numeric px-3 py-2" dir="ltr">
                  {fmt(totalFloor)}
                </td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{edit?.id ? s("edit") : s("addRoom")}</DialogTitle>
          </DialogHeader>
          {d && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Pick
                label={s("room")}
                value={d["kind"]}
                onChange={set("kind")}
                options={ROOM_KINDS.map((k) => ({ value: k, label: s(`kind_${k}`) }))}
              />
              <TextIn label={s("roomName")} value={d["name_ar"]} onChange={set("name_ar")} />
              <TextIn label={s("roomNameEn")} value={d["name_en"]} onChange={set("name_en")} />
              <Pick
                label={s("measureSource")}
                value={d["measure_source"]}
                onChange={set("measure_source")}
                options={["unverified", "from_drawing", "site_survey", "computed"].map((v) => ({
                  value: v,
                  label: s(`ms_${v}`),
                }))}
              />
              <TextIn
                label={s("length")}
                type="number"
                value={d["length_m"]}
                onChange={set("length_m")}
              />
              <TextIn
                label={s("width")}
                type="number"
                value={d["width_m"]}
                onChange={set("width_m")}
              />
              <TextIn
                label={s("height")}
                type="number"
                value={d["height_m"]}
                onChange={set("height_m")}
              />
              <TextIn
                label={s("openings")}
                type="number"
                value={d["openings_area_m2"]}
                onChange={set("openings_area_m2")}
              />
              <TextIn
                label={s("floorArea")}
                type="number"
                value={d["floor_area_m2"]}
                onChange={set("floor_area_m2")}
              />
              <TextIn
                label={s("wallArea")}
                type="number"
                value={d["wall_area_m2"]}
                onChange={set("wall_area_m2")}
              />
              <TextIn
                label={s("ceilingArea")}
                type="number"
                value={d["ceiling_area_m2"]}
                onChange={set("ceiling_area_m2")}
              />
              <TextIn label={s("notes")} value={d["measure_note"]} onChange={set("measure_note")} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>
              {s("cancel")}
            </Button>
            <Button onClick={() => void save()} disabled={!d?.["name_ar"]?.trim()}>
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const AR: Record<string, string> = {
  entrance: "مدخل",
  living: "صالون",
  master_bedroom: "غرفة نوم ماستر",
  kitchen: "مطبخ",
  main_bathroom: "حمام رئيسي",
};
const EN: Record<string, string> = {
  entrance: "Entrance",
  living: "Living room",
  master_bedroom: "Master bedroom",
  kitchen: "Kitchen",
  main_bathroom: "Main bathroom",
};
