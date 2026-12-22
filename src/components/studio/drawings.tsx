import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import {
  checkDrawingFile,
  DISCIPLINES,
  DRAWING_STATUS,
  fs,
  txt,
  useStudio,
  type FsDrawing,
} from "@/lib/studio";
import { formatBytes, safeFileName } from "@/lib/files";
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

export function useDrawings(fsId: string) {
  return useQuery({
    queryKey: ["studio", "drawings", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_drawings")
        .select("*")
        .eq("fs_project_id", fsId)
        .order("discipline")
        .order("drawing_number")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as FsDrawing[];
    },
  });
}

type Draft = Record<string, string>;
const blank = (): Draft => ({
  drawing_number: "",
  title: "",
  discipline: "architectural",
  drawing_type: "",
  revision: "A",
  drawing_date: "",
  scale: "",
  prepared_by: "",
  checked_by: "",
  approved_by: "",
  status: "draft",
});

export function DrawingsTab({ fsId, canWrite }: { fsId: string; canWrite: boolean }) {
  const { s } = useStudio();
  const drawings = useDrawings(fsId);
  const run = useRun([["studio", "drawings", fsId]]);
  const [edit, setEdit] = useState<{
    id: string | null;
    supersedes: string | null;
    d: Draft;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const list = drawings.data ?? [];
  const d = edit?.d;
  const set = (k: string) => (v: string) =>
    setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));
  const needsApprover =
    !!d &&
    ["approved", "issued_for_construction", "as_built"].includes(d["status"] ?? "") &&
    !d["approved_by"]?.trim();

  const openNew = (from?: FsDrawing) =>
    setEdit({
      id: null,
      supersedes: from?.id ?? null,
      d: from
        ? {
            ...blank(),
            drawing_number: from.drawing_number,
            title: from.title,
            discipline: from.discipline,
            scale: from.scale ?? "",
            revision: nextRevision(from.revision),
          }
        : blank(),
    });
  const openEdit = (r: FsDrawing) =>
    setEdit({
      id: r.id,
      supersedes: r.supersedes_id,
      d: {
        drawing_number: r.drawing_number,
        title: r.title,
        discipline: r.discipline,
        drawing_type: r.drawing_type ?? "",
        revision: r.revision,
        drawing_date: r.drawing_date ?? "",
        scale: r.scale ?? "",
        prepared_by: r.prepared_by ?? "",
        checked_by: r.checked_by ?? "",
        approved_by: r.approved_by ?? "",
        status: r.status,
      },
    });

  const save = async () => {
    if (!d || !edit || needsApprover) return;
    setBusy(true);
    try {
      const file = fileRef.current?.files?.[0];
      let filePart: Record<string, unknown> = {};
      if (file) {
        const mime = await checkDrawingFile(file);
        if (!mime) {
          toast.error(s("badFile"));
          return;
        }
        const path = `studio/${fsId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
        const up = await fs.storage
          .from("project-files")
          .upload(path, file, { contentType: mime, upsert: false });
        if (up.error) {
          toast.error(s("failed"));
          return;
        }
        filePart = { file_path: path, file_name: file.name, mime_type: mime, file_size: file.size };
      }
      const row = {
        drawing_number: d["drawing_number"]!.trim(),
        title: d["title"]!.trim(),
        discipline: d["discipline"],
        drawing_type: txt(d["drawing_type"]),
        revision: d["revision"] || "A",
        drawing_date: txt(d["drawing_date"]),
        scale: txt(d["scale"]),
        prepared_by: txt(d["prepared_by"]),
        checked_by: txt(d["checked_by"]),
        approved_by: txt(d["approved_by"]),
        status: d["status"],
        ...filePart,
      };
      const ok = await run(() =>
        edit.id
          ? fs.from("fs_drawings").update(row).eq("id", edit.id)
          : fs
              .from("fs_drawings")
              .insert({ ...row, fs_project_id: fsId, supersedes_id: edit.supersedes }),
      );
      if (ok) setEdit(null);
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (r: FsDrawing) => {
    if (!r.file_path) return;
    const { data, error } = await fs.storage
      .from("project-files")
      .createSignedUrl(r.file_path, 120);
    if (error || !data?.signedUrl) toast.error(s("failed"));
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const remove = async (r: FsDrawing) => {
    const ok = await run(() => fs.from("fs_drawings").delete().eq("id", r.id), false);
    if (ok && r.file_path) await fs.storage.from("project-files").remove([r.file_path]);
  };

  return (
    <div className="grid gap-4">
      {canWrite && (
        <div>
          <Button size="sm" onClick={() => openNew()}>
            <Plus className="size-4" /> {s("addDrawing")}
          </Button>
        </div>
      )}
      {list.length === 0 ? (
        <Empty text={s("addDrawing")} />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[
                  s("drawingNo"),
                  s("drawingTitle"),
                  s("discipline"),
                  s("revision"),
                  s("status"),
                  s("file"),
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
                  <td className="numeric px-3 py-2 font-medium" dir="ltr">
                    {r.drawing_number}
                  </td>
                  <td className="px-3 py-2">{r.title}</td>
                  <td className="px-3 py-2">{s(`d_${r.discipline}`)}</td>
                  <td className="numeric px-3 py-2" dir="ltr">
                    {r.revision}
                  </td>
                  <td className="px-3 py-2">{s(`ds_${r.status}`)}</td>
                  <td className="px-3 py-2">
                    {r.file_path ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void openFile(r)}
                        title={r.file_name ?? ""}
                      >
                        <ExternalLink className="size-4" /> {s("open")}
                        {r.file_size ? (
                          <span className="numeric text-xs text-muted-foreground" dir="ltr">
                            {formatBytes(r.file_size)}
                          </span>
                        ) : null}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">{s("noFile")}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    {canWrite && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => openNew(r)}>
                          {s("newRevision")}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>
                          {s("edit")}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={s("delete")}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => void remove(r)}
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
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{edit?.id ? s("edit") : s("addDrawing")}</DialogTitle>
          </DialogHeader>
          {d && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextIn
                label={s("drawingNo")}
                value={d["drawing_number"]}
                onChange={set("drawing_number")}
                ltr
              />
              <TextIn label={s("drawingTitle")} value={d["title"]} onChange={set("title")} />
              <Pick
                label={s("discipline")}
                value={d["discipline"]}
                onChange={set("discipline")}
                options={DISCIPLINES.map((v) => ({ value: v, label: s(`d_${v}`) }))}
              />
              <TextIn label={s("revision")} value={d["revision"]} onChange={set("revision")} ltr />
              <TextIn
                label={s("drawingDate")}
                type="date"
                value={d["drawing_date"]}
                onChange={set("drawing_date")}
              />
              <TextIn label={s("scale")} value={d["scale"]} onChange={set("scale")} ltr />
              <TextIn
                label={s("preparedBy")}
                value={d["prepared_by"]}
                onChange={set("prepared_by")}
              />
              <TextIn label={s("checkedBy")} value={d["checked_by"]} onChange={set("checked_by")} />
              <TextIn
                label={s("approvedBy")}
                value={d["approved_by"]}
                onChange={set("approved_by")}
              />
              <Pick
                label={s("status")}
                value={d["status"]}
                onChange={set("status")}
                options={DRAWING_STATUS.map((v) => ({ value: v, label: s(`ds_${v}`) }))}
              />
              <Field label={`${s("file")} — ${s("fileHint")}`} className="sm:col-span-2">
                <Input ref={fileRef} type="file" accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg,.webp" />
              </Field>
              {needsApprover && (
                <p className="text-xs text-destructive sm:col-span-2">{s("approverRequired")}</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>
              {s("cancel")}
            </Button>
            <Button
              onClick={() => void save()}
              disabled={
                busy || needsApprover || !d?.["drawing_number"]?.trim() || !d?.["title"]?.trim()
              }
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function nextRevision(rev: string) {
  if (/^[A-Y]$/i.test(rev)) return String.fromCharCode(rev.toUpperCase().charCodeAt(0) + 1);
  const n = Number(rev);
  return Number.isFinite(n) ? String(n + 1) : `${rev}.1`;
}
