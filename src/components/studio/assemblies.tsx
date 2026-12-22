import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, CircleAlert, Plus, Trash2 } from "lucide-react";
import { fs, txt, useStudio, type FsAssembly, type FsStep } from "@/lib/studio";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, TextIn, useRun } from "./kit";

export function useAssemblies() {
  return useQuery({
    queryKey: ["studio", "assemblies"],
    queryFn: async () => {
      const [a, st] = await Promise.all([
        fs.from("fs_assemblies").select("*").order("code"),
        fs.from("fs_assembly_steps").select("*").order("seq"),
      ]);
      if (a.error) throw a.error;
      if (st.error) throw st.error;
      return { assemblies: (a.data ?? []) as FsAssembly[], steps: (st.data ?? []) as FsStep[] };
    },
  });
}

function StepRow({
  step,
  canWrite,
  onSaved,
}: {
  step: FsStep;
  canWrite: boolean;
  onSaved: () => void;
}) {
  const { s } = useStudio();
  const { localize } = useLanguage();
  const run = useRun([["studio", "assemblies"]]);
  const [spec, setSpec] = useState(step.specification ?? "");
  const [source, setSource] = useState(step.spec_source ?? "");
  const [by, setBy] = useState(step.confirmed_by ?? "");
  const dirty = spec !== (step.specification ?? "") || source !== (step.spec_source ?? "");

  const save = async (confirm: boolean) => {
    if (confirm && (!spec.trim() || !by.trim())) {
      toast.error(s("confirmNeedsSpec"));
      return;
    }
    const ok = await run(() =>
      fs
        .from("fs_assembly_steps")
        .update({
          specification: txt(spec),
          spec_source: txt(source),
          needs_confirmation: !confirm,
          confirmed_by: confirm ? by.trim() : null,
        })
        .eq("id", step.id),
    );
    if (ok) onSaved();
  };

  return (
    <li className="rounded-md border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          <span className="numeric me-2 text-muted-foreground">{step.seq}</span>
          {localize(step.title_ar, step.title_en)}
        </p>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          {step.needs_confirmation ? (
            <CircleAlert className="size-3.5" aria-hidden />
          ) : (
            <CheckCircle2 className="size-3.5" aria-hidden />
          )}
          {step.needs_confirmation
            ? s("needsConfirm")
            : `${s("confirmedBy")}: ${step.confirmed_by ?? ""}`}
        </span>
      </div>
      {canWrite && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Textarea
            rows={2}
            placeholder={s("spec")}
            value={spec}
            onChange={(e) => setSpec(e.target.value)}
            className="sm:col-span-2"
          />
          <Input
            placeholder={s("specSource")}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
          <Input
            placeholder={s("confirmedBy")}
            value={by}
            onChange={(e) => setBy(e.target.value)}
          />
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button size="sm" variant="outline" disabled={!dirty} onClick={() => void save(false)}>
              {s("save")}
            </Button>
            {step.needs_confirmation && (
              <Button size="sm" onClick={() => void save(true)}>
                {s("confirm")}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ms-auto text-muted-foreground hover:text-destructive"
              onClick={() => {
                void run(() => fs.from("fs_assembly_steps").delete().eq("id", step.id), false).then(
                  (ok) => ok && onSaved(),
                );
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              {s("delete")}
            </Button>
          </div>
        </div>
      )}
      {!canWrite && step.specification && (
        <p className="mt-2 text-xs text-muted-foreground">{step.specification}</p>
      )}
    </li>
  );
}

export function AssembliesTab({ canWrite }: { canWrite: boolean }) {
  const { s } = useStudio();
  const { localize } = useLanguage();
  const q = useAssemblies();
  const run = useRun([["studio", "assemblies"]]);
  const [open, setOpen] = useState<string | null>(null);
  const [asm, setAsm] = useState<Record<string, string> | null>(null);
  const [stepDraft, setStepDraft] = useState<Record<string, string>>({});
  const list = q.data?.assemblies ?? [];

  const saveAsm = async () => {
    if (!asm) return;
    const ok = await run(() =>
      fs.from("fs_assemblies").insert({
        code: (asm["code"] ?? "").trim(),
        trade: (asm["trade"] ?? "").trim(),
        name_ar: (asm["name_ar"] ?? "").trim(),
        name_en: (asm["name_en"] ?? "").trim(),
        description: txt(asm["description"]),
      }),
    );
    if (ok) setAsm(null);
  };
  const addStep = async (a: FsAssembly, seq: number) => {
    const ar = (stepDraft["ar"] ?? "").trim();
    const en = (stepDraft["en"] ?? "").trim() || ar;
    if (!ar) return;
    const ok = await run(() =>
      fs.from("fs_assembly_steps").insert({ assembly_id: a.id, seq, title_ar: ar, title_en: en }),
    );
    if (ok) setStepDraft({});
  };
  return (
    <div className="grid gap-4">
      <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
        {s("asmHint")}
      </p>
      {canWrite && (
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setAsm({ code: "", trade: "", name_ar: "", name_en: "", description: "" })
            }
          >
            <Plus className="size-4" aria-hidden />
            {s("newAssembly")}
          </Button>
        </div>
      )}
      {list.length === 0 ? (
        <Empty text={s("asmHint")} />
      ) : (
        list.map((a) => {
          const steps = (q.data?.steps ?? []).filter((x) => x.assembly_id === a.id);
          const pending = steps.filter((x) => x.needs_confirmation).length;
          return (
            <section key={a.id} className="card-surface">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 p-4 text-start"
                onClick={() => setOpen(open === a.id ? null : a.id)}
                aria-expanded={open === a.id}
              >
                <span>
                  <span className="block text-sm font-semibold">
                    {localize(a.name_ar, a.name_en)}
                  </span>
                  <span className="numeric text-xs text-muted-foreground" dir="ltr">
                    {a.code}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {s("template")} · {pending}/{steps.length} {s("needsConfirm")}
                </span>
              </button>
              {open === a.id && (
                <ol className="grid gap-2 border-t p-4">
                  {steps.map((st) => (
                    <StepRow
                      key={st.id}
                      step={st}
                      canWrite={canWrite}
                      onSaved={() => void q.refetch()}
                    />
                  ))}
                  {canWrite && (
                    <li className="grid gap-2 rounded-md border bg-muted/40 p-3 sm:grid-cols-[1fr_1fr_auto]">
                      <TextIn
                        label={s("stepTitleAr")}
                        value={stepDraft["ar"]}
                        onChange={(v) => setStepDraft((d) => ({ ...d, ar: v }))}
                      />
                      <TextIn
                        label={s("stepTitleEn")}
                        value={stepDraft["en"]}
                        onChange={(v) => setStepDraft((d) => ({ ...d, en: v }))}
                      />
                      <div className="flex items-end gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            void addStep(a, Math.max(0, ...steps.map((x) => x.seq)) + 1)
                          }
                        >
                          {s("addStep")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={s("delete")}
                          onClick={() =>
                            void run(() => fs.from("fs_assemblies").delete().eq("id", a.id), false)
                          }
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      </div>
                    </li>
                  )}
                </ol>
              )}
            </section>
          );
        })
      )}
      <Dialog open={!!asm} onOpenChange={(o) => !o && setAsm(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{s("newAssembly")}</DialogTitle>
          </DialogHeader>
          {asm && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextIn
                label={s("code")}
                ltr
                value={asm["code"]}
                onChange={(v) => setAsm({ ...asm, code: v })}
              />
              <TextIn
                label={s("trade")}
                value={asm["trade"]}
                onChange={(v) => setAsm({ ...asm, trade: v })}
              />
              <TextIn
                label={s("nameAr")}
                value={asm["name_ar"]}
                onChange={(v) => setAsm({ ...asm, name_ar: v })}
              />
              <TextIn
                label={s("nameEn")}
                value={asm["name_en"]}
                onChange={(v) => setAsm({ ...asm, name_en: v })}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsm(null)}>
              {s("cancel")}
            </Button>
            <Button
              onClick={() => void saveAsm()}
              disabled={!["code", "trade", "name_ar", "name_en"].every((k) => asm?.[k]?.trim())}
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
