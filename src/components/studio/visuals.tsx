import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { fs, txt, useStudio, type FsRoom } from "@/lib/studio";
import { checkFile, PHOTO_TYPES, safeFileName } from "@/lib/files";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Empty, Field, Pick, TextIn, useRun } from "./kit";

type Visual = {
  id: string;
  room_id: string | null;
  kind: string;
  title: string;
  caption: string | null;
  file_path: string;
  is_generated: boolean;
  client_visible: boolean;
  sort_order: number;
};
const BUCKET = "studio-visuals";
export const visualUrl = (path: string) =>
  fs.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

export function VisualsTab({
  fsId,
  rooms,
  canWrite,
  locked,
}: {
  fsId: string;
  rooms: FsRoom[];
  canWrite: boolean;
  locked: boolean;
}) {
  const { s, language } = useStudio();
  const run = useRun([["studio", "visuals", fsId]]);
  const q = useQuery({
    queryKey: ["studio", "visuals", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_visuals")
        .select("*")
        .eq("fs_project_id", fsId)
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Visual[];
    },
  });
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Record<string, string>>({});
  const [gen, setGen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: string) => (v: string) => setD((p) => ({ ...p, [k]: v }));
  const list = q.data ?? [];
  const roomName = (id: string | null) => {
    const r = rooms.find((x) => x.id === id);
    return r ? (language === "ar" ? r.name_ar : r.name_en || r.name_ar) : null;
  };

  const save = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file || !d["title"]?.trim()) return;
    setBusy(true);
    try {
      const check = await checkFile(file, PHOTO_TYPES);
      if (!check.ok || file.size > 10 * 1024 * 1024) {
        toast.error(s("badImage"));
        return;
      }
      const path = `${fsId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const up = await fs.storage
        .from(BUCKET)
        .upload(path, file, { contentType: check.mime, upsert: false });
      if (up.error) {
        toast.error(s("failed"));
        return;
      }
      const ok = await run(() =>
        fs.from("fs_visuals").insert({
          fs_project_id: fsId,
          room_id: txt(d["room_id"]),
          kind: d["kind"] || "mood_board",
          title: d["title"]!.trim(),
          caption: txt(d["caption"]),
          file_path: path,
          file_name: file.name,
          file_size: file.size,
          is_generated: gen,
          client_visible: d["client_visible"] !== "no",
          sort_order: list.length,
        }),
      );
      if (ok) {
        setOpen(false);
        setD({});
        setGen(false);
      } else await fs.storage.from(BUCKET).remove([path]);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (v: Visual) => {
    if (await run(() => fs.from("fs_visuals").delete().eq("id", v.id), false))
      await fs.storage.from(BUCKET).remove([v.file_path]);
  };

  return (
    <div className="grid gap-4">
      <p className="text-xs text-muted-foreground">{s("visualsHint")}</p>
      {canWrite && !locked && (
        <div>
          <Button
            size="sm"
            onClick={() => {
              setD({ kind: "mood_board", client_visible: "yes" });
              setOpen(true);
            }}
          >
            <Plus className="size-4" /> {s("addVisual")}
          </Button>
        </div>
      )}
      {list.length === 0 ? (
        <Empty text={s("noVisuals")} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((v) => (
            <figure key={v.id} className="card-surface overflow-hidden">
              <img
                src={visualUrl(v.file_path)}
                alt={v.title}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
              <figcaption className="grid gap-1 p-3 text-sm">
                <span className="font-medium">{v.title}</span>
                <span className="text-xs text-muted-foreground">
                  {s(`vk_${v.kind}`)}
                  {roomName(v.room_id) ? ` · ${roomName(v.room_id)}` : ""}
                  {v.is_generated ? ` · ${s("illustrative")}` : ""}
                  {!v.client_visible ? ` · ${s("clientVisible")}: ✗` : ""}
                </span>
                {v.caption && <span className="text-xs">{v.caption}</span>}
                {canWrite && !locked && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={s("delete")}
                    className="justify-self-end text-muted-foreground hover:text-destructive"
                    onClick={() => void remove(v)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{s("addVisual")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextIn
              label={s("visualTitle")}
              value={d["title"]}
              onChange={set("title")}
              className="sm:col-span-2"
            />
            <Pick
              label={s("visualKind")}
              value={d["kind"]}
              onChange={set("kind")}
              options={["mood_board", "reference", "render", "material_sample", "photo"].map(
                (v) => ({ value: v, label: s(`vk_${v}`) }),
              )}
            />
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
            <TextIn
              label={s("caption")}
              value={d["caption"]}
              onChange={set("caption")}
              className="sm:col-span-2"
            />
            <Field label={s("file")} className="sm:col-span-2">
              <Input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={gen} onChange={(e) => setGen(e.target.checked)} />{" "}
              {s("isGenerated")}
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={d["client_visible"] !== "no"}
                onChange={(e) => set("client_visible")(e.target.checked ? "yes" : "no")}
              />{" "}
              {s("clientVisible")}
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {s("cancel")}
            </Button>
            <Button onClick={() => void save()} disabled={busy || !d["title"]?.trim()}>
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
