import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fs,
  txt,
  useStudio,
  type FsBoq,
  type FsProject,
  type FsRoom,
  type FsStep,
} from "@/lib/studio";
import type { Check } from "@/lib/engineer/engine";
import { LoadingState } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Chip } from "./engineer";
import { AreaIn, Empty, Pick, TextIn, useRun } from "./kit";

type Row = Check & {
  id: string;
  room_id: string | null;
  boq_item_id: string | null;
  step_id: string | null;
  trade: string | null;
  title: string;
  source: string | null;
  hold_point: boolean;
  history: { at: string; result?: string; note?: string; criterion?: string }[];
};
const TONE: Record<Check["result"], string> = {
  open: "border-warning/60",
  pass: "border-success/40 text-success",
  fail: "border-destructive/40 text-destructive",
  withdrawn: "text-muted-foreground",
};

/** Inspection plan. A check has no result until an engineer has stated what counts as a pass and where that comes from. */
export function QualityTab({
  project,
  rooms,
  boq,
  canWrite,
}: {
  project: FsProject;
  rooms: FsRoom[];
  boq: FsBoq[];
  canWrite: boolean;
}) {
  const { s, language } = useStudio();
  const run = useRun([
    ["studio", "checks", project.id],
    ["studio", "engineer", project.id],
  ]);
  const used = boq.filter((b) => b.assembly_id);
  const assemblies = [...new Set(used.map((b) => b.assembly_id!))].sort();
  const checks = useQuery({
    queryKey: ["studio", "checks", project.id],
    queryFn: async () => {
      const { data, error } = await fs
        .from("me_checks")
        .select("*")
        .eq("fs_project_id", project.id)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const steps = useQuery({
    queryKey: ["studio", "check-steps", assemblies],
    enabled: assemblies.length > 0,
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_assembly_steps")
        .select("*")
        .in("assembly_id", assemblies)
        .order("seq");
      if (error) throw error;
      return (data ?? []) as FsStep[];
    },
  });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [hold, setHold] = useState(false);
  const [rule, setRule] = useState<{ id: string; criterion: string; source: string } | null>(null);
  const [act, setAct] = useState<{ id: string; result: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (checks.isError) return <Empty text={s("failed")} />;
  if (!checks.data) return <LoadingState />;
  const list = checks.data;
  const live = list.filter((c) => c.result !== "withdrawn");
  // Confirmed steps bring their own specification; the others wait for an engineer to state one.
  const fresh = used.flatMap((b) =>
    (steps.data ?? [])
      .filter(
        (x) =>
          x.assembly_id === b.assembly_id &&
          !live.some((c) => c.boq_item_id === b.id && c.step_id === x.id),
      )
      .map((x) => {
        const known = !x.needs_confirmation && x.specification?.trim() && x.spec_source?.trim();
        return {
          fs_project_id: project.id,
          room_id: b.room_id,
          boq_item_id: b.id,
          step_id: x.id,
          trade: b.trade,
          title: `${b.item_code}: ${language === "ar" ? x.title_ar : x.title_en}`.slice(0, 300),
          criterion: known ? x.specification!.trim().slice(0, 1000) : null,
          source: known ? x.spec_source!.trim().slice(0, 400) : null,
        };
      }),
  );
  const work = async (job: Parameters<typeof run>[0], done: () => void) => {
    setBusy(true);
    if (await run(job)) done();
    setBusy(false);
  };
  const set = (k: string) => (v: string) => setForm((f) => f && { ...f, [k]: v });
  const valid =
    form &&
    (form["title"]?.trim().length ?? 0) >= 3 &&
    !!form["criterion"]?.trim() === !!form["source"]?.trim() &&
    (!form["criterion"]?.trim() ||
      (form["criterion"].trim().length >= 3 && form["source"]!.trim().length >= 3));
  const roomName = (id: string | null) => {
    const r = rooms.find((x) => x.id === id);
    return r && (language === "ar" ? r.name_ar : r.name_en || r.name_ar);
  };
  const tally = (r: Check["result"]) => live.filter((c) => c.result === r).length;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <p className="text-muted-foreground">{s("qcHint")}</p>
          <p className="mt-1">
            {(["open", "pass", "fail"] as const).map((r) => (
              <span key={r} className="me-4">
                {s(`qc_${r}`)}: <span className="numeric font-semibold">{tally(r)}</span>
              </span>
            ))}
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            {fresh.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void work(
                    () => fs.from("me_checks").insert(fresh),
                    () => undefined,
                  )
                }
              >
                {s("qcFromSteps")} <span className="numeric">({fresh.length})</span>
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                setHold(false);
                setForm({});
              }}
            >
              {s("qcAdd")}
            </Button>
          </div>
        )}
      </div>
      {list.length === 0 ? (
        <Empty text={s("qcEmpty")} />
      ) : (
        <ul className="card-surface divide-y px-5 text-sm">
          {list.map((c) => {
            const last = [...c.history].reverse().find((h) => h.result);
            return (
              <li key={c.id} className="flex flex-wrap items-start gap-3 py-3">
                <span className="min-w-56 flex-1">
                  <span className="font-medium">{c.title}</span>
                  {c.hold_point && <Chip className="ms-2 border-primary/50">{s("qcHold")}</Chip>}
                  <span className="block text-xs text-muted-foreground">
                    {[roomName(c.room_id), c.trade].filter(Boolean).join(" · ")}
                  </span>
                  <span className="mt-1 block">
                    {c.criterion ? (
                      <>
                        {c.criterion}{" "}
                        <span className="text-xs text-muted-foreground">
                          ({s("kbSource")}: {c.source})
                        </span>
                      </>
                    ) : (
                      <span className="text-warning-foreground">{s("qcNoRule")}</span>
                    )}
                  </span>
                  {last && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      <span dir="ltr">{last.at.slice(0, 10)}</span> · {s(`qc_${last.result}`)} ·{" "}
                      {last.note}
                    </span>
                  )}
                </span>
                <Chip className={TONE[c.result]}>{s(`qc_${c.result}`)}</Chip>
                {canWrite && (c.result === "open" || c.result === "fail") && (
                  <span className="flex flex-wrap gap-1">
                    {c.result === "open" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setRule({
                            id: c.id,
                            criterion: c.criterion ?? "",
                            source: c.source ?? "",
                          })
                        }
                      >
                        {s("qcRule")}
                      </Button>
                    )}
                    {(c.criterion ? ["pass", "fail", "withdrawn"] : ["withdrawn"]).map((r) => (
                      <Button
                        key={r}
                        size="sm"
                        variant={r === "pass" ? "outline" : "ghost"}
                        onClick={() => setAct({ id: c.id, result: r, note: "" })}
                      >
                        {s(`qcDo_${r}`)}
                      </Button>
                    ))}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{s("qcAdd")}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextIn
                label={s("qcTitle")}
                value={form["title"]}
                onChange={set("title")}
                className="sm:col-span-2"
              />
              <Pick
                label={s("room")}
                value={form["room_id"] || null}
                none=""
                onChange={set("room_id")}
                options={rooms.map((r) => ({ value: r.id, label: roomName(r.id)! }))}
              />
              <Pick
                label={s("qcItem")}
                value={form["boq_item_id"] || null}
                none=""
                onChange={set("boq_item_id")}
                options={boq.map((b) => ({
                  value: b.id,
                  label: `${b.item_code} ${b.description}`,
                }))}
              />
              <AreaIn
                label={s("qcCriterion")}
                value={form["criterion"]}
                onChange={set("criterion")}
              />
              <TextIn
                label={s("qcSource")}
                value={form["source"]}
                onChange={set("source")}
                className="sm:col-span-2"
              />
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Checkbox checked={hold} onCheckedChange={(v) => setHold(v === true)} />
                {s("qcHoldHint")}
              </label>
            </div>
          )}
          <DialogFooter>
            <Button
              disabled={busy || !valid}
              onClick={() =>
                void work(
                  () =>
                    fs.from("me_checks").insert({
                      fs_project_id: project.id,
                      title: form!["title"]!.trim(),
                      room_id: txt(form!["room_id"]),
                      boq_item_id: txt(form!["boq_item_id"]),
                      trade: boq.find((b) => b.id === form!["boq_item_id"])?.trade ?? null,
                      criterion: txt(form!["criterion"]),
                      source: txt(form!["source"]),
                      hold_point: hold,
                    }),
                  () => setForm(null),
                )
              }
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rule} onOpenChange={(o) => !o && setRule(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{s("qcRule")}</DialogTitle>
          </DialogHeader>
          <AreaIn
            label={s("qcCriterion")}
            value={rule?.criterion}
            onChange={(criterion) => setRule((r) => r && { ...r, criterion })}
          />
          <TextIn
            label={s("qcSource")}
            value={rule?.source}
            onChange={(source) => setRule((r) => r && { ...r, source })}
          />
          <DialogFooter>
            <Button
              disabled={
                busy ||
                (rule?.criterion.trim().length ?? 0) < 3 ||
                (rule?.source.trim().length ?? 0) < 3
              }
              onClick={() =>
                void work(
                  () =>
                    fs.rpc("me_set_criterion", {
                      _id: rule!.id,
                      _criterion: rule!.criterion,
                      _source: rule!.source,
                    }),
                  () => setRule(null),
                )
              }
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{act && s(`qcDo_${act.result}`)}</DialogTitle>
          </DialogHeader>
          <AreaIn
            label={s("qcNote")}
            value={act?.note}
            onChange={(note) => setAct((a) => a && { ...a, note })}
          />
          <DialogFooter>
            <Button
              disabled={busy || (act?.note.trim().length ?? 0) < 3}
              onClick={() =>
                void work(
                  () =>
                    fs.rpc("me_inspect", { _id: act!.id, _result: act!.result, _note: act!.note }),
                  () => setAct(null),
                )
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
