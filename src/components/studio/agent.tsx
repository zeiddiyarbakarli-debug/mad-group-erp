import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AreaIn, Empty, Field } from "@/components/studio/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EngineState } from "@/lib/agent/gateway.server";
import { reportHtml, type ReportInput } from "@/lib/agent/report";
import { downloadBlob } from "@/lib/csv";
import { safeFileName } from "@/lib/files";
import { checkDrawingFile, fs, useStudio } from "@/lib/studio";
import type { FsDrawing, FsProject, StudioKey } from "@/lib/studio";
import { cn } from "@/lib/utils";

type Entry = {
  k: string;
  at: string;
  agent?: string;
  task?: string;
  status?: string;
  engine?: string;
  agents?: string[];
  texts?: string[];
  points?: number;
  issues?: number;
  clashes?: number;
  priced?: number;
  unpriced?: number;
  text?: string;
  drawing?: string;
  label?: string;
  words?: string;
  why?: string;
  which?: string;
  rooms?: number;
  surfaces?: number;
  items?: number;
  routes?: number;
  estimated?: string[];
  findings?: { severity: string; text: string; evidence: string }[];
  left?: { agent: string; reason: string }[];
};
type Run = {
  id: string;
  status: "running" | "waiting" | "done" | "stopped" | "failed";
  log: Entry[];
  created_at: string;
  updated_at: string;
};
type Task = {
  id: string;
  key: string;
  agent: string;
  title: string;
  status: "planned" | "running" | "done" | "blocked";
  depends_on: string[];
  result: {
    status?: "complete" | "partial" | "blocked";
    reason?: string;
    verdict?: "pass" | "fail";
    confidence?: "low" | "medium" | "high";
    summary_ar?: string;
    outputs?: {
      key: string;
      label_ar: string;
      value: string;
      unit: string | null;
      basis: string;
      source: string;
    }[];
    assumptions?: string[];
    missing?: string[];
    needs_engineer?: string[];
    conflicts?: string[];
    findings?: { severity: string; agent: string; text: string; evidence: string }[];
  } | null;
};
const VIEW_LIMIT = 8_000_000;
const PROMINENT = new Set([
  "owner",
  "report",
  "question",
  "audit",
  "conflicts",
  "left_out",
  "blocked",
  "limit",
  "failed",
  "interrupted",
  "retry",
]);
/** Without a sign of life for this long the worker counts as switched off. */
const SILENT_MS = 30 * 60_000;

/** What the worker last said about itself. The page only watches; the work happens without it. */
export function useTeamWorker() {
  return useQuery({
    queryKey: ["studio-team-worker"],
    queryFn: async () => {
      const [worker, limits] = await Promise.all([
        fs.from("me_worker").select("state,seen_at").maybeSingle(),
        fs.from("me_limits").select("month_usd,run_usd").maybeSingle(),
      ]);
      if (worker.error) throw worker.error;
      if (limits.error) throw limits.error;
      const w = worker.data as {
        state: { ready?: boolean; sees?: boolean; engines?: EngineState[]; receivers?: string[] };
        seen_at: string | null;
      } | null;
      const alive = !!w?.seen_at && Date.now() - Date.parse(w.seen_at) < SILENT_MS;
      return {
        alive,
        ready: alive && !!w?.state.ready,
        sees: !!w?.state.sees,
        engines: w?.state.engines ?? [],
        receivers: w?.state.receivers ?? [],
        monthUsd: Number(limits.data?.["month_usd"] ?? 0),
        runUsd: Number(limits.data?.["run_usd"] ?? 0),
      };
    },
    refetchInterval: 60_000,
  });
}

function useAgentRun(fsId: string, chosen: string | null) {
  return useQuery({
    queryKey: ["studio", "agent", fsId, chosen],
    queryFn: async () => {
      const { data, error } = await fs
        .from("me_agent_runs")
        .select("id,status,log,created_at,updated_at")
        .eq("fs_project_id", fsId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      const runs = (data ?? []) as Run[];
      const run = runs.find((r) => r.id === chosen) ?? runs[0] ?? null;
      const [spent, tasks, steps] = await Promise.all([
        fs.rpc("me_agent_spent", { _run: run?.id ?? null }),
        run
          ? fs
              .from("me_agent_tasks")
              .select("id,key,agent,title,status,depends_on,result")
              .eq("run_id", run.id)
              .order("seq")
          : { data: [], error: null },
        run
          ? fs.from("me_agent_steps").select("outcome,resumed").eq("run_id", run.id)
          : { data: [], error: null },
      ]);
      for (const x of [spent, tasks, steps]) if (x.error) throw x.error;
      return {
        runs,
        run,
        tasks: (tasks.data ?? []) as Task[],
        steps: (steps.data ?? []) as { outcome: string; resumed: boolean }[],
        spent: spent.data as { month: number; run: number },
      };
    },
    refetchInterval: (q) => (q.state.data?.run?.status === "running" ? 4000 : 30_000),
  });
}

export function AgentPanel({
  project,
  drawings,
  canWrite,
}: {
  project: FsProject;
  drawings: FsDrawing[];
  canWrite: boolean;
}) {
  const { s, language } = useStudio();
  const qc = useQueryClient();
  const settings = useTeamWorker();
  const [chosen, setChosen] = useState<string | null>(null);
  const state = useAgentRun(project.id, chosen);
  const [text, setText] = useState("");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  if (state.isPending || settings.isPending) return null;
  if (state.isError || settings.isError) return <Empty text={s("failed")} />;
  const run = fresh ? null : state.data.run;
  // An earlier run is only shown; the team works on the newest one.
  const past = !!run && run.id !== state.data.runs[0]?.id;
  const lost = state.data.steps.filter((x) => x.outcome === "lost").length;
  const ready = settings.data.ready;
  const readable = drawings.filter(
    (d) =>
      d.file_path &&
      d.mime_type !== "application/acad" &&
      !drawings.some((x) => x.supersedes_id === d.id),
  );

  const call = async (name: string, args: Record<string, unknown>) => {
    const { error } = await fs.rpc(name, args);
    await qc.invalidateQueries({ queryKey: ["studio"] });
    if (error) toast.error(s("failed"));
    return !error;
  };
  const work = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  /** Adds the chosen files to the drawing register as drafts. False when one was refused. */
  const upload = async () => {
    const chosen = [...(files.current?.files ?? [])];
    const checked = [];
    for (const file of chosen) {
      const mime = await checkDrawingFile(file);
      if (!mime || mime === "application/acad") return (toast.error(s("badFile")), false);
      if (mime !== "image/vnd.dxf" && file.size > VIEW_LIMIT)
        return (toast.error(`${file.name}: ${s("agTooBig")}`), false);
      checked.push({ file, mime });
    }
    let n = drawings.length;
    for (const { file, mime } of checked) {
      const path = `studio/${project.id}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const up = await fs.storage
        .from("project-files")
        .upload(path, file, { contentType: mime, upsert: false });
      if (up.error) return (toast.error(s("failed")), false);
      do n++;
      while (drawings.some((d) => d.drawing_number === `P-${n}`));
      const { error } = await fs.from("fs_drawings").insert({
        fs_project_id: project.id,
        drawing_number: `P-${n}`,
        title: file.name.slice(0, 200),
        discipline: "architectural",
        file_path: path,
        file_name: file.name,
        mime_type: mime,
        file_size: file.size,
      });
      if (error) {
        await fs.storage.from("project-files").remove([path]);
        return (toast.error(s("failed")), false);
      }
    }
    if (files.current) files.current.value = "";
    return true;
  };
  const start = () =>
    work(async () => {
      if (!(await upload())) return void qc.invalidateQueries({ queryKey: ["studio"] });
      if (await call("me_agent_start", { _fs: project.id, _text: text })) {
        setText("");
        setFresh(false);
        setChosen(null);
      }
    });
  const say = () =>
    work(async () => {
      if (!(await upload())) return void qc.invalidateQueries({ queryKey: ["studio"] });
      if (await call("me_agent_say", { _run: run!.id, _text: text })) setText("");
    });

  const reason = (why?: string) => s(REASONS[why ?? ""] ?? "agR_other");
  const detail = (e: Entry) => {
    if (e.k === "failed") return s(FAILURES[e.why ?? ""] ?? "agF_other");
    if (e.k === "plan")
      return [
        `${e.rooms} ${s("agRooms")}`,
        e.estimated?.length ? `${s("agEstimated")}: ${e.estimated.join("، ")}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    if (e.k === "fitout") return `${s("fitLayers")}: ${e.surfaces} · ${s("pl3_items")}: ${e.items}`;
    if (e.k === "services")
      return `${s("agPoints")}: ${e.points} · ${s("pl3_routes")}: ${e.routes}`;
    if (e.k === "model") return `${s("agIssues")}: ${e.issues} · ${s("agClashes")}: ${e.clashes}`;
    if (e.k === "cost") return `${s("agPriced")}: ${e.priced} · ${s("agUnpriced")}: ${e.unpriced}`;
    if (e.k === "assign") return (e.agents ?? []).map((a) => s(`agA_${a}` as StudioKey)).join("، ");
    if (e.k === "conflicts") return (e.texts ?? []).join("\n");
    if (e.k === "left_out")
      return (e.left ?? [])
        .map((x) => `${s(`agA_${x.agent}` as StudioKey)}: ${x.reason}`)
        .join("\n");
    if (e.k === "engine") return e.engine ?? "";
    if (e.k === "blocked") return [e.task, reason(e.why)].filter(Boolean).join(": ");
    if (e.k === "interrupted") return s("agInterrupted");
    if (e.k === "retry") return s(FAILURES[e.why ?? ""] ?? "agRetry");
    if (e.k === "limit") return e.which ? s(`agW_${e.which}` as StudioKey) : "";
    if (e.k === "audit" && !e.findings?.length) return s("agClean");
    return e.text ?? e.task ?? e.label ?? e.drawing ?? e.words ?? "";
  };
  const steps = run?.log.filter((e) => !PROMINENT.has(e.k)) ?? [];
  const entry = (e: Entry, i: number) => (
    <li
      key={`${e.at}-${i}`}
      className={cn(PROMINENT.has(e.k) ? "rounded-md border p-3" : "text-muted-foreground")}
    >
      <span className={cn(PROMINENT.has(e.k) && "block text-xs font-semibold")}>
        {e.agent && e.agent !== "lead" && `${s(`agA_${e.agent}` as StudioKey)}: `}
        {s(`agL_${e.k}` as StudioKey)}
      </span>{" "}
      <span dir="auto" className="whitespace-pre-wrap break-words">
        {detail(e)}
      </span>
      {!!e.findings?.length && (
        <ul className="mt-2 grid gap-2">
          {e.findings.map((f) => (
            <li key={f.text}>
              <strong>{s(f.severity === "error" ? "agError" : "agUnclear")}</strong>{" "}
              <span dir="auto">{f.text}</span>
              <span dir="auto" className="block text-xs text-muted-foreground">
                {f.evidence}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
  const download = async () => {
    if (!run) return;
    const { data, error } = await fs
      .from("me_facts")
      .select("label,value,unit,source,calculation,state")
      .eq("fs_project_id", project.id)
      .order("section");
    if (error) return void toast.error(s("failed"));
    const html = reportHtml(
      {
        title: project.title,
        status: s(`agSt_${run.status}`),
        date: run.updated_at.slice(0, 10),
        lead: run.log.filter((e) => e.k === "report").at(-1)?.text ?? "",
        facts: (data ?? []) as ReportInput["facts"],
        tasks: state.data.tasks as ReportInput["tasks"],
      },
      s,
      language === "ar",
    );
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), "mad-engineer-report.html");
  };
  const fileField = (
    <Field label={s("agFiles")} className="sm:col-span-2">
      <Input ref={files} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.dxf" />
    </Field>
  );

  return (
    <section className="card-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{s("agTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{s("agHint")}</p>
        </div>
        {run && (
          <span
            className={cn(
              "whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold",
              run.status === "running" && "border-primary text-primary",
              run.status === "failed" && "border-destructive text-destructive",
            )}
            role="status"
          >
            {s(`agSt_${run.status}`)}
          </span>
        )}
      </div>

      {!ready && (
        <p className="mt-4 rounded-md border bg-muted p-3 text-sm">
          {s(settings.data.alive ? "agOff" : "agSilent")}
        </p>
      )}
      {ready && !settings.data.sees && (
        <p className="mt-4 rounded-md border bg-muted p-3 text-sm">{s("agBlind")}</p>
      )}

      {run && state.data.tasks.length > 0 && (
        <TaskList tasks={state.data.tasks} working={run.status === "running"} reason={reason} />
      )}
      {run && run.status !== "running" && state.data.tasks.length > 0 && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void download()}>
          {s("rpDownload")}
        </Button>
      )}

      {run && (
        <ol className="mt-4 grid gap-2 text-sm" aria-live="polite">
          {run.log.filter((e) => PROMINENT.has(e.k)).map(entry)}
        </ol>
      )}
      {run && steps.length > 0 && (
        <details className="mt-4 text-sm" open={run.status === "running" || undefined}>
          <summary className="cursor-pointer text-xs text-muted-foreground">
            {s("agSteps")} <span dir="ltr">({steps.length})</span>
          </summary>
          <ol className="mt-2 grid gap-2">{steps.map(entry)}</ol>
        </details>
      )}

      {run?.status === "running" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{s("agMayClose")}</p>
          {canWrite && !past && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void work(() => call("me_agent_stop", { _run: run.id }))}
            >
              {s("agStop")}
            </Button>
          )}
        </div>
      )}

      {canWrite && ready && !past && run?.status !== "running" && (
        <div className="mt-4 grid gap-4">
          <AreaIn
            label={s(run ? "agAnswer" : "agBrief")}
            value={text}
            onChange={(v) => setText(v.slice(0, 8000))}
          />
          {fileField}
          {!run && readable.length > 0 && (
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {s("agHave")}:{" "}
              <span dir="ltr">{readable.map((d) => d.drawing_number).join(", ")}</span>
            </p>
          )}
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {settings.data.receivers.length ? (
              <>
                {s("agSentTo")}{" "}
                <span dir="ltr">
                  {settings.data.receivers.map((r) => PROVIDERS[r] ?? r).join(", ")}
                </span>
                . {s("agPrivacy")}
              </>
            ) : (
              s("agLocal")
            )}
          </p>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button disabled={busy || !text.trim()} onClick={() => void (run ? say() : start())}>
              {s(run ? "agSend" : "agStart")}
            </Button>
            {run && run.status !== "done" && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void work(() => call("me_agent_say", { _run: run.id }))}
              >
                {s("agResume")}
              </Button>
            )}
            {run && run.status !== "waiting" && (
              <Button variant="ghost" disabled={busy} onClick={() => setFresh(true)}>
                {s("agNew")}
              </Button>
            )}
          </div>
        </div>
      )}

      {ready && (
        <p className="mt-4 text-xs text-muted-foreground">
          {run && state.data.steps.length > 0 && (
            <>
              {s("agStepCount")} <span dir="ltr">{state.data.steps.length}</span>
              {lost > 0 && (
                <>
                  {" "}
                  ({s("agTakenOver")} <span dir="ltr">{lost}</span>)
                </>
              )}
              {" · "}
            </>
          )}
          {run && (
            <>
              {s("agCost")} <span dir="ltr">${Number(state.data.spent.run).toFixed(2)}</span>
              {" · "}
            </>
          )}
          {s("agMonth")}{" "}
          <span dir="ltr">
            ${Number(state.data.spent.month).toFixed(2)} / ${settings.data.monthUsd}
          </span>
        </p>
      )}
      {state.data.runs.length > 1 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            {s("agHistory")} <span dir="ltr">({state.data.runs.length})</span>
          </summary>
          <ul className="mt-2 grid gap-1">
            {state.data.runs.map((r) => (
              <li key={r.id}>
                <Button
                  variant={r.id === run?.id ? "secondary" : "ghost"}
                  size="sm"
                  className="h-auto w-full justify-start whitespace-normal py-2 text-start"
                  onClick={() => {
                    setFresh(false);
                    setChosen(r.id);
                  }}
                >
                  <span dir="ltr">{r.created_at.slice(0, 16).replace("T", " ")}</span>
                  <span>{s(`agSt_${r.status}`)}</span>
                  <span dir="auto" className="min-w-0 truncate text-muted-foreground">
                    {r.log.find((e) => e.k === "owner")?.text}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const FAILURES: Record<string, StudioKey> = {
  key: "agF_key",
  credit: "agF_credit",
  rate: "agF_rate",
  files: "agF_files",
  policy: "agF_policy",
  turns: "agF_turns",
  repeated: "agR_repeated",
  access: "agF_access",
  crash: "agF_crash",
};
const REASONS: Record<string, StudioKey> = {
  PRECONDITION: "agR_need",
  REPEATED: "agR_repeated",
  TOO_LARGE: "agF_files",
  DEPENDENCY: "agR_wait",
  TURN_LIMIT: "agF_turns",
  STOPPED: "agF_crash",
};
const PROVIDERS: Record<string, string> = {
  anthropic: "Anthropic",
  openrouter: "OpenRouter",
  openai: "OpenAI",
  gemini: "Google Gemini",
  groq: "Groq",
  nvidia: "NVIDIA Nemotron",
};

/** Who does what, and what each specialist handed in with its sources. */
function TaskList({
  tasks,
  working,
  reason,
}: {
  tasks: Task[];
  /** False while the run waits: a task in the middle of its work then waits too. */
  working: boolean;
  reason: (why?: string) => string;
}) {
  const { s } = useStudio();
  const name = (a: string) => s(`agA_${a}` as StudioKey);
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold">{s("agTeam")}</h3>
      <ul className="mt-2 grid gap-2 text-sm">
        {tasks.map((t) => {
          const r = t.result;
          const active = t.status === "running" && working;
          const state = r?.verdict
            ? `agV_${r.verdict}`
            : `agT_${r?.status ?? (t.status === "running" && !working ? "planned" : t.status)}`;
          const lists = (
            [
              ["agMissing", r?.missing],
              ["agNeedsEngineer", r?.needs_engineer],
              ["agConflicts", r?.conflicts],
              ["agAssumed", r?.assumptions],
            ] as [StudioKey, string[] | undefined][]
          ).filter(([, x]) => x?.length);
          return (
            <li key={t.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <strong>{name(t.agent)}</strong> <span dir="auto">{t.title}</span>
                </span>
                <span
                  className={cn(
                    "whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                    active && "border-primary text-primary",
                    (t.status === "blocked" || r?.verdict === "fail") &&
                      "border-destructive text-destructive",
                  )}
                >
                  {s(state as StudioKey)}
                  {r?.confidence && ` · ${s("agConfidence")}: ${s(`agC_${r.confidence}`)}`}
                </span>
              </div>
              {r?.reason && <p className="mt-1 text-xs">{reason(r.reason)}</p>}
              {r && (r.summary_ar || lists.length > 0) && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    {s("agDetails")}
                  </summary>
                  {r.summary_ar && (
                    <p dir="auto" className="mt-2 whitespace-pre-wrap break-words">
                      {r.summary_ar}
                    </p>
                  )}
                  {!!r.outputs?.length && (
                    <ul className="mt-2 grid gap-1">
                      {r.outputs.map((o) => (
                        <li key={o.key}>
                          <span dir="auto">{o.label_ar}</span>:{" "}
                          <bdi>
                            {o.value} {o.unit}
                          </bdi>{" "}
                          <span dir="auto" className="block text-xs text-muted-foreground">
                            {s(`agB_${o.basis}` as StudioKey)} · {o.source}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {lists.map(([k, x]) => (
                    <div key={k} className="mt-2">
                      <strong className="text-xs">{s(k)}</strong>
                      <ul className="list-disc ps-5">
                        {x!.map((v) => (
                          <li key={v} dir="auto">
                            {v}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
