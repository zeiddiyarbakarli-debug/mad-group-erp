import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { fs, num, txt, useStudio, type FsProject } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, TextIn, useRun } from "./kit";

type Item = {
  id: string;
  trade: string | null;
  title: string;
  start_day: number;
  duration_days: number;
  notes: string | null;
};

export function ScheduleTab({ project, canWrite }: { project: FsProject; canWrite: boolean }) {
  const { s } = useStudio();
  const run = useRun([["studio", "schedule", project.id]]);
  const q = useQuery({
    queryKey: ["studio", "schedule", project.id],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_schedule_items")
        .select("*")
        .eq("fs_project_id", project.id)
        .order("start_day")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Item[];
    },
  });
  const [edit, setEdit] = useState<{ id: string | null; d: Record<string, string> } | null>(null);
  const list = q.data ?? [];
  const span = list.reduce((m, i) => Math.max(m, i.start_day + i.duration_days), 0);
  const d = edit?.d;
  const set = (k: string) => (v: string) =>
    setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));
  const locked = project.status === "approved" || project.status === "converted";

  const save = async () => {
    if (
      !d ||
      !edit ||
      !d["title"]?.trim() ||
      !(num(d["duration_days"]) && num(d["duration_days"])! > 0)
    )
      return;
    const row = {
      title: d["title"].trim(),
      trade: txt(d["trade"]),
      start_day: Math.max(0, Math.round(num(d["start_day"]) ?? 0)),
      duration_days: Math.round(num(d["duration_days"])!),
      notes: txt(d["notes"]),
    };
    const ok = await run(() =>
      edit.id
        ? fs.from("fs_schedule_items").update(row).eq("id", edit.id)
        : fs
            .from("fs_schedule_items")
            .insert({ ...row, fs_project_id: project.id, sort_order: list.length }),
    );
    if (ok) setEdit(null);
  };

  return (
    <div className="grid gap-4">
      <p className="text-xs text-muted-foreground">{s("scheduleHint")}</p>
      {canWrite && !locked && (
        <div>
          <Button size="sm" onClick={() => setEdit({ id: null, d: { start_day: "0" } })}>
            <Plus className="size-4" /> {s("addTask")}
          </Button>
        </div>
      )}
      {list.length === 0 ? (
        <Empty text={s("noSchedule")} />
      ) : (
        <div className="card-surface p-4">
          <p className="mb-3 text-xs text-muted-foreground">
            {s("scheduleSpan")}:{" "}
            <b className="numeric" dir="ltr">
              {span}
            </b>{" "}
            {s("days")}
            {project.duration_days ? (
              <>
                {" "}
                · {s("duration")}:{" "}
                <b className="numeric" dir="ltr">
                  {project.duration_days}
                </b>
              </>
            ) : null}
          </p>
          {project.duration_days && span > project.duration_days && (
            <p className="mb-3 text-xs text-destructive">{s("scheduleOver")}</p>
          )}
          <ul className="grid gap-2">
            {list.map((i) => (
              <li
                key={i.id}
                className="grid items-center gap-2 text-sm sm:grid-cols-[14rem_1fr_auto]"
              >
                <span className="truncate">
                  {i.title}
                  {i.trade ? (
                    <span className="ms-2 text-xs text-muted-foreground">{i.trade}</span>
                  ) : null}
                </span>
                <div
                  className="relative h-5 rounded bg-muted"
                  dir="ltr"
                  title={`${i.start_day} → ${i.start_day + i.duration_days}`}
                >
                  <div
                    className="absolute inset-y-0 rounded bg-foreground"
                    style={{
                      left: `${(i.start_day / span) * 100}%`,
                      width: `${(i.duration_days / span) * 100}%`,
                    }}
                  />
                </div>
                <span className="whitespace-nowrap text-end">
                  <span className="numeric me-2 text-xs text-muted-foreground" dir="ltr">
                    {i.start_day}+{i.duration_days}
                  </span>
                  {canWrite && !locked && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setEdit({
                            id: i.id,
                            d: {
                              title: i.title,
                              trade: i.trade ?? "",
                              start_day: String(i.start_day),
                              duration_days: String(i.duration_days),
                              notes: i.notes ?? "",
                            },
                          })
                        }
                      >
                        {s("edit")}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={s("delete")}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          void run(
                            () => fs.from("fs_schedule_items").delete().eq("id", i.id),
                            false,
                          )
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{edit?.id ? s("edit") : s("addTask")}</DialogTitle>
          </DialogHeader>
          {d && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextIn
                label={s("drawingTitle")}
                value={d["title"]}
                onChange={set("title")}
                className="sm:col-span-2"
              />
              <TextIn label={s("trade")} value={d["trade"]} onChange={set("trade")} />
              <TextIn
                label={s("startDay")}
                type="number"
                value={d["start_day"]}
                onChange={set("start_day")}
              />
              <TextIn
                label={s("durationDays")}
                type="number"
                value={d["duration_days"]}
                onChange={set("duration_days")}
              />
              <TextIn label={s("notes")} value={d["notes"]} onChange={set("notes")} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>
              {s("cancel")}
            </Button>
            <Button
              onClick={() => void save()}
              disabled={
                !d?.["title"]?.trim() ||
                !(num(d?.["duration_days"]) && num(d?.["duration_days"])! > 0)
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
