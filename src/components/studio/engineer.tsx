import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fs,
  useStudio,
  type FsProduct,
  type FsProject,
  type FsRoom,
  type FsStep,
} from "@/lib/studio";
import type { FsBoq, FsDrawing } from "@/lib/studio";
import {
  factsFromFile,
  review,
  ENGINE_VERSION,
  type Check,
  type Fact,
  type ProjectInput,
  type QuantityDraft,
  type Selection,
  type Severity,
  type StageStatus,
  type Text,
} from "@/lib/engineer/engine";
import type { Plan } from "@/lib/engineer/plan";
import { cn } from "@/lib/utils";
import { LoadingState } from "@/components/erp";
import { AgentPanel } from "@/components/studio/agent";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { AreaIn, Empty, TextIn, useRun } from "./kit";

const TONE: Record<StageStatus, string> = {
  completed: "border-success/40 text-success",
  in_progress: "border-info/40 text-info",
  waiting_data: "border-warning/60 text-foreground",
  waiting_engineer: "border-warning/60 text-foreground",
  waiting_approval: "border-warning/60 text-foreground",
  blocked: "border-destructive/40 text-destructive",
  not_built: "text-muted-foreground",
};
const SEVERITY: Record<Severity, string> = {
  blocker: "border-destructive/40 text-destructive",
  warning: "border-warning/60 text-foreground",
  info: "text-muted-foreground",
};

export function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        className,
      )}
    >
      {children}
    </span>
  );
}

async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }>) {
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as T[];
}

/** Everything the review reads besides what the page already loaded. */
function useExtras(id: string, boq: FsBoq[], ready: boolean) {
  const ids = (k: "product_id" | "assembly_id") =>
    [...new Set(boq.map((b) => b[k]).filter((x): x is string => !!x))].sort();
  const boqProducts = ids("product_id");
  const assemblies = ids("assembly_id");
  return useQuery({
    queryKey: ["studio", "engineer", id, boqProducts, assemblies],
    enabled: ready,
    // Selections, schedule and visuals change on other tabs, so read them again each time this one opens.
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const own = (t: string, cols: string) => fs.from(t).select(cols).eq("fs_project_id", id);
      const [selections, schedule, visuals, versions, facts, plans, checks, steps] =
        await Promise.all([
          rows<Selection>(own("fs_room_products", "id,room_id,product_id,slot,role,tier")),
          rows<ProjectInput["schedule"][number]>(
            own("fs_schedule_items", "id,start_day,duration_days"),
          ),
          rows<ProjectInput["visuals"][number]>(own("fs_visuals", "id,is_generated")),
          rows<ProjectInput["versions"][number]>(own("fs_proposal_versions", "status")),
          rows<Fact>(own("me_facts", "*").order("version", { ascending: false })),
          rows<{ version: number; plan: Plan }>(
            own("me_plans", "version,plan").order("version", { ascending: false }).limit(1),
          ),
          rows<Check>(own("me_checks", "result,criterion")),
          assemblies.length
            ? rows<FsStep>(fs.from("fs_assembly_steps").select("*").in("assembly_id", assemblies))
            : [],
        ]);
      const wanted = [...new Set([...boqProducts, ...selections.map((x) => x.product_id)])];
      const products = wanted.length
        ? await rows<FsProduct>(fs.from("fs_products").select("*").in("id", wanted))
        : [];
      return {
        selections,
        schedule,
        visuals,
        versions,
        facts,
        plan: plans[0] ?? null,
        checks,
        steps,
        products,
      };
    },
  });
}

const SECTIONS = [
  "identity",
  "architecture",
  "civil",
  "mep",
  "products",
  "interior",
  "smart_home",
  "quantities",
  "costs",
  "execution",
  "quality",
  "approvals",
];

/** Latest version of each fact, plus the approved value when a newer proposal is waiting. */
function latestFacts(facts: Fact[]) {
  const map = new Map<string, { latest: Fact; approved: Fact | null; count: number }>();
  for (const f of [...facts].sort((a, b) => b.version - a.version)) {
    const k = `${f.section}|${f.key}|${f.basis}`;
    const e = map.get(k) ?? { latest: f, approved: null, count: 0 };
    if (!e.approved && f.state === "approved") e.approved = f;
    e.count++;
    map.set(k, e);
  }
  return [...map.values()].sort(
    (a, b) =>
      SECTIONS.indexOf(a.latest.section) - SECTIONS.indexOf(b.latest.section) ||
      a.latest.label.localeCompare(b.latest.label),
  );
}

function Compare({ fact, design }: { fact: Fact; design: Fact | null }) {
  const { s } = useStudio();
  if (!design) return null;
  const [a, b] = [Number(fact.value), Number(design.value)];
  const gap = Number.isFinite(a) && Number.isFinite(b) ? Math.round((a - b) * 100) / 100 : null;
  return (
    <>
      {" · "}
      {s("meDesign")} <span dir="ltr">{`${design.value} ${design.unit ?? ""}`}</span>
      {gap !== null && (
        <>
          {" · "}
          {s("meGap")}{" "}
          <span dir="ltr" className={gap ? "font-semibold text-destructive" : ""}>
            {gap > 0 ? `+${gap}` : gap}
          </span>
        </>
      )}
    </>
  );
}

export function EngineerTab({
  project,
  rooms,
  drawings,
  boq,
  loading,
  canWrite,
  onOpen,
}: {
  project: FsProject;
  rooms: FsRoom[];
  drawings: FsDrawing[];
  boq: FsBoq[];
  loading: boolean;
  canWrite: boolean;
  onOpen: (tab: string) => void;
}) {
  const { s, language } = useStudio();
  const say = (t: Text) => t[language === "ar" ? 0 : 1];
  const extras = useExtras(project.id, boq, !loading);
  const run = useRun([
    ["studio", "engineer", project.id],
    ["studio", "engineer-runs", project.id],
    ["studio", "boq", project.id],
  ]);
  const runs = useQuery({
    queryKey: ["studio", "engineer-runs", project.id],
    queryFn: () =>
      rows<{ id: string; created_at: string; progress: { completed: number; total: number } }>(
        fs
          .from("me_runs")
          .select("id,created_at,progress:report->progress")
          .eq("fs_project_id", project.id)
          .order("created_at", { ascending: false })
          .limit(5),
      ),
  });
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [built, setBuilt] = useState<{ f: Fact; value: string; source: string } | null>(null);
  const [reject, setReject] = useState<{ id: string; note: string } | null>(null);
  if (extras.isError || runs.isError) return <Empty text={s("failed")} />;
  if (loading || !extras.data) return <LoadingState />;

  const input: ProjectInput = { project, rooms, drawings, boq, ...extras.data };
  // The engine judges the current master file, so older versions are left out.
  const facts = latestFacts(extras.data.facts);
  input.facts = facts.map((f) => f.latest);
  const report = review(input);
  const picked = report.drafts.filter((d) => !off.has(d.code));
  const locked = project.status === "approved" || project.status === "converted";

  /** An as-built value is compared with the approved design value, not with a newer proposal. */
  const designOf = (f: Fact) =>
    facts.find(
      (x) =>
        x.latest.basis === "design" && x.latest.section === f.section && x.latest.key === f.key,
    )?.approved ?? null;

  const work = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    work(async () => {
      for (const f of factsFromFile(input)) {
        const { error } = await fs.rpc("me_record_fact", {
          _fs: project.id,
          _section: f.section,
          _key: f.key,
          _label: f.label,
          _value: f.value,
          _source: f.source,
          _confidence: f.confidence,
          _origin: "engine",
          _unit: f.unit ?? null,
          _source_date: f.source_date ?? null,
          _calculation: f.calculation ?? null,
          _assumptions: f.assumptions ?? null,
        });
        if (error) return void toast.error(s("failed"));
      }
      await run(() =>
        fs
          .from("me_runs")
          .insert({ fs_project_id: project.id, engine_version: ENGINE_VERSION, report }),
      );
    });
  const addDrafts = () =>
    work(() =>
      run(() =>
        fs.from("fs_boq_items").insert(
          picked.map((d: QuantityDraft, i) => ({
            fs_project_id: project.id,
            room_id: d.room_id,
            item_code: d.code,
            trade: d.trade,
            description: say(d.description),
            unit: d.unit,
            quantity: d.quantity,
            quantity_formula: d.formula,
            quantity_source: d.assumptions ? `${d.source}. ${say(d.assumptions)}` : d.source,
            currency: project.currency,
            spec_status: "needs_confirmation",
            sort_order: boq.length + i,
          })),
        ),
      ),
    );
  const decide = (id: string, approve: boolean, note: string | null) =>
    work(async () => {
      if (await run(() => fs.rpc("me_decide_fact", { _id: id, _approve: approve, _note: note })))
        setReject(null);
    });

  return (
    <div className="grid gap-5">
      <AgentPanel project={project} drawings={drawings} canWrite={canWrite && !locked} />
      <section className="card-surface flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-semibold">{s("meTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{s("meHint")}</p>
          <p className="mt-2 text-sm">
            {s("meStagesDone")}{" "}
            <span className="numeric font-semibold" dir="ltr">
              {report.progress.completed} / {report.progress.total}
            </span>
            {runs.data?.[0] && (
              <span className="text-muted-foreground">
                {" · "}
                {s("meLastSaved")}{" "}
                <span className="numeric" dir="ltr">
                  {runs.data[0].created_at.slice(0, 16).replace("T", " ")} UTC (
                  {runs.data[0].progress.completed}/{runs.data[0].progress.total})
                </span>
              </span>
            )}
          </p>
        </div>
        {canWrite && (
          <Button variant="outline" onClick={() => void save()} disabled={busy}>
            {s("meSave")}
          </Button>
        )}
      </section>

      {report.questions.length > 0 && (
        <section className="card-surface p-5">
          <h3 className="text-sm font-semibold">{s("meQuestions")}</h3>
          <ol className="mt-3 list-decimal space-y-1 ps-5 text-sm">
            {report.questions.map((q) => (
              <li key={q[1]}>{say(q)}</li>
            ))}
          </ol>
        </section>
      )}

      <section className="card-surface p-5">
        <h3 className="text-sm font-semibold">{s("meStages")}</h3>
        <ol className="mt-3 grid gap-x-6 sm:grid-cols-2">
          {report.stages.map((x, i) => (
            <li key={x.id} className="flex items-start justify-between gap-3 border-b py-2 text-sm">
              <span>
                <span className="numeric text-muted-foreground">{i + 1}.</span> {s(`me_${x.id}`)}
                <span className="block text-xs text-muted-foreground">{say(x.reason)}</span>
              </span>
              <Chip className={TONE[x.status]}>{s(`meS_${x.status}`)}</Chip>
            </li>
          ))}
        </ol>
      </section>

      <section className="card-surface p-5">
        <h3 className="text-sm font-semibold">
          {s("meFindings")} <span className="numeric">({report.findings.length})</span>
        </h3>
        <ul className="mt-3 divide-y text-sm">
          {report.findings.map((f) => (
            <li key={f.code} className="flex flex-wrap items-center gap-2 py-2">
              <Chip className={SEVERITY[f.severity]}>{s(`meV_${f.severity}`)}</Chip>
              <span className="min-w-48 flex-1">
                {say(f.text)}
                <span className="block text-xs text-muted-foreground">
                  {s(`meA_${f.agent}`)} · {s(`meN_${f.needs}`)}
                </span>
              </span>
              {f.tab !== "engineer" && (
                <Button variant="ghost" size="sm" onClick={() => onOpen(f.tab)}>
                  {s("meOpen")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {report.drafts.length > 0 && (
        <section className="card-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{s("meDrafts")}</h3>
            {canWrite && !locked && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || picked.length === 0}
                onClick={() => void addDrafts()}
              >
                {s("meAddDrafts")} <span className="numeric">({picked.length})</span>
              </Button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{s("meDraftsHint")}</p>
          <ul className="mt-3 divide-y text-sm">
            {report.drafts.map((d) => (
              <li key={d.code} className="flex items-start gap-3 py-2">
                {canWrite && !locked && (
                  <Checkbox
                    className="mt-1"
                    aria-label={say(d.description)}
                    checked={!off.has(d.code)}
                    onCheckedChange={(v) =>
                      setOff((o) => {
                        const next = new Set(o);
                        if (v) next.delete(d.code);
                        else next.add(d.code);
                        return next;
                      })
                    }
                  />
                )}
                <span className="flex-1">
                  {say(d.description)}
                  <span className="block text-xs text-muted-foreground">
                    <span dir="ltr">{d.formula}</span> · <span dir="ltr">{d.source}</span>
                    {d.assumptions && ` · ${say(d.assumptions)}`}
                  </span>
                </span>
                <span className="numeric whitespace-nowrap" dir="ltr">
                  {d.quantity} m²
                </span>
                <Chip>{s(`meC_${d.confidence}`)}</Chip>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card-surface p-5">
        <h3 className="text-sm font-semibold">{s("meMaster")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{s("meMasterHint")}</p>
        {facts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{s("meMasterEmpty")}</p>
        ) : (
          <ul className="mt-3 divide-y text-sm">
            {facts.map(({ latest: f, approved, count }) => (
              <li key={f.id} className="flex flex-wrap items-start gap-3 py-2">
                <span className="min-w-56 flex-1">
                  {f.label}:{" "}
                  <span className="font-semibold" dir="ltr">
                    {f.value} {f.unit}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {s(`meF_${f.section}`)} · <span dir="ltr">{f.source}</span>
                    {f.calculation && (
                      <>
                        {" · "}
                        <span dir="ltr">{f.calculation}</span>
                      </>
                    )}{" "}
                    · {s("meVersion")} <span className="numeric">{f.version}</span>
                    {count > 1 && approved && approved.id !== f.id && (
                      <>
                        {" · "}
                        {s("meApprovedValue")}{" "}
                        <span dir="ltr">
                          {approved.value} {approved.unit}
                        </span>
                      </>
                    )}
                    {f.decision_note && ` · ${f.decision_note}`}
                    {f.basis === "as_built" && <Compare fact={f} design={designOf(f)} />}
                  </span>
                </span>
                {f.basis === "as_built" ? (
                  <Chip className="border-info/40 text-info">{s("meAsBuilt")}</Chip>
                ) : (
                  <Chip>{s(`meC_${f.confidence}`)}</Chip>
                )}
                <Chip
                  className={
                    f.state === "approved"
                      ? TONE.completed
                      : f.state === "rejected"
                        ? TONE.blocked
                        : TONE.waiting_approval
                  }
                >
                  {s(`meT_${f.state}`)}
                </Chip>
                {canWrite && f.basis === "design" && f.state === "approved" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setBuilt({ f, value: "", source: "" })}
                  >
                    {s("meRecordBuilt")}
                  </Button>
                )}
                {canWrite && f.state === "proposed" && (
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void decide(f.id, true, null)}
                    >
                      {s("meApprove")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setReject({ id: f.id, note: "" })}
                    >
                      {s("meReject")}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={!!built} onOpenChange={(o) => !o && setBuilt(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{s("meRecordBuilt")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm">
            {built?.f.label}:{" "}
            <span dir="ltr">
              {built?.f.value} {built?.f.unit}
            </span>
          </p>
          <TextIn
            label={`${s("meBuiltValue")}${built?.f.unit ? ` (${built.f.unit})` : ""}`}
            value={built?.value}
            onChange={(value) => setBuilt((b) => b && { ...b, value })}
          />
          <TextIn
            label={s("meBuiltSource")}
            value={built?.source}
            onChange={(source) => setBuilt((b) => b && { ...b, source })}
          />
          <DialogFooter>
            <Button
              disabled={busy || !built?.value.trim() || built.source.trim().length < 3}
              onClick={() =>
                void work(async () => {
                  const { f, value, source } = built!;
                  const ok = await run(() =>
                    fs.rpc("me_record_fact", {
                      _fs: project.id,
                      _section: f.section,
                      _key: f.key,
                      _label: f.label,
                      _value: value.trim(),
                      _source: source.trim(),
                      _confidence: "medium",
                      _origin: "person",
                      _unit: f.unit,
                      _basis: "as_built",
                    }),
                  );
                  if (ok) setBuilt(null);
                })
              }
            >
              {s("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reject} onOpenChange={(o) => !o && setReject(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{s("meReject")}</DialogTitle>
          </DialogHeader>
          <AreaIn
            label={s("meReason")}
            value={reject?.note}
            onChange={(note) => setReject((r) => r && { ...r, note })}
          />
          <DialogFooter>
            <Button
              disabled={busy || (reject?.note.trim().length ?? 0) < 3}
              onClick={() => reject && void decide(reject.id, false, reject.note)}
            >
              {s("meReject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
