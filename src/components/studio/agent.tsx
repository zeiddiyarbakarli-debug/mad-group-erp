import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AreaIn, Empty, Field } from "@/components/studio/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agentAdvance, agentSettings } from "@/lib/agent.functions";
import { safeFileName } from "@/lib/files";
import { checkDrawingFile, fs, useStudio } from "@/lib/studio";
import type { FsDrawing, FsProject, StudioKey } from "@/lib/studio";
import { cn } from "@/lib/utils";

type Entry = {
  k: string;
  at: string;
  text?: string;
  drawing?: string;
  label?: string;
  words?: string;
  why?: string;
  rooms?: number;
  surfaces?: number;
  items?: number;
  routes?: number;
  estimated?: string[];
  findings?: { severity: string; text: string; evidence: string }[];
};
type Run = {
  id: string;
  status: "running" | "waiting" | "done" | "stopped" | "failed";
  log: Entry[];
  created_at: string;
};
const VIEW_LIMIT = 8_000_000;
const PROMINENT = new Set(["owner", "report", "question", "audit", "limit", "failed"]);

function useAgentRun(fsId: string) {
  return useQuery({
    queryKey: ["studio", "agent", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("me_agent_runs")
        .select("id,status,log,created_at")
        .eq("fs_project_id", fsId)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      const run = ((data ?? []) as Run[])[0] ?? null;
      const spent = await fs.rpc("me_agent_spent", { _run: run?.id ?? null });
      if (spent.error) throw spent.error;
      return { run, spent: spent.data as { month: number; run: number } };
    },
  });
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Carries an open run forward step by step. It lives beside the tabs, so changing tabs does not pause the work. */
export function AgentDriver({ fsId, canWrite }: { fsId: string; canWrite: boolean }) {
  const { data } = useAgentRun(fsId);
  const qc = useQueryClient();
  const { s } = useStudio();
  const advance = useServerFn(agentAdvance);
  const latest = useRef({ advance, s });
  latest.current = { advance, s };
  const runId = canWrite && data?.run?.status === "running" ? data.run.id : null;
  useEffect(() => {
    if (!runId) return;
    let live = true;
    const refresh = () => qc.invalidateQueries({ queryKey: ["studio"] });
    void (async () => {
      let failures = 0;
      while (live && failures < 3) {
        try {
          const { status } = await latest.current.advance({ data: { run: runId } });
          failures = 0;
          await refresh();
          if (status !== "running") return;
        } catch (e) {
          const code = e instanceof Error ? e.message : "";
          await refresh();
          if (code.includes("NOT_RUNNING")) return;
          // Another page is working on this run: follow its progress.
          if (!code.includes("BUSY")) failures++;
          await wait(10_000);
        }
      }
      if (live) toast.error(latest.current.s("agF_other"));
    })();
    return () => {
      live = false;
    };
  }, [runId, qc]);
  return null;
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
  const { s } = useStudio();
  const qc = useQueryClient();
  const readSettings = useServerFn(agentSettings);
  const settings = useQuery({
    queryKey: ["studio-agent-settings"],
    queryFn: () => readSettings(),
    staleTime: 300_000,
  });
  const state = useAgentRun(project.id);
  const [text, setText] = useState("");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  if (state.isPending || settings.isPending) return null;
  if (state.isError || settings.isError) return <Empty text={s("failed")} />;
  const run = fresh ? null : state.data.run;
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
      }
    });
  const say = () =>
    work(async () => {
      if (!(await upload())) return void qc.invalidateQueries({ queryKey: ["studio"] });
      if (await call("me_agent_say", { _run: run!.id, _text: text })) setText("");
    });

  const detail = (e: Entry) => {
    if (e.k === "failed") return s(FAILURES[e.why ?? ""] ?? "agF_other");
    if (e.k === "plan")
      return [
        `${e.rooms} ${s("agRooms")}`,
        e.estimated?.length ? `${s("agEstimated")}: ${e.estimated.join("، ")}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    if (e.k === "fitout")
      return `${s("fitLayers")}: ${e.surfaces} · ${s("pl3_items")}: ${e.items} · ${s("pl3_routes")}: ${e.routes}`;
    if (e.k === "audit" && !e.findings?.length) return s("agClean");
    return e.text ?? e.label ?? e.drawing ?? e.words ?? "";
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

      {!ready && <p className="mt-4 rounded-md border bg-muted p-3 text-sm">{s("agOff")}</p>}

      {run && (
        <ol className="mt-4 grid gap-2 text-sm" aria-live="polite">
          {run.log.map((e, i) => (
            <li
              key={`${e.at}-${i}`}
              className={cn(PROMINENT.has(e.k) ? "rounded-md border p-3" : "text-muted-foreground")}
            >
              <span className={cn(PROMINENT.has(e.k) && "block text-xs font-semibold")}>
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
          ))}
        </ol>
      )}

      {run?.status === "running" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{s("agOpenPage")}</p>
          {canWrite && (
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

      {canWrite && ready && run?.status !== "running" && (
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
          <p className="text-xs text-muted-foreground sm:col-span-2">{s("agPrivacy")}</p>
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
    </section>
  );
}

const FAILURES: Record<string, StudioKey> = {
  key: "agF_key",
  credit: "agF_credit",
  rate: "agF_rate",
  files: "agF_files",
};
