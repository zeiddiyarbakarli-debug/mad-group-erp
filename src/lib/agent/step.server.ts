import { modelProblem, type CallModel, type ModelReply, type ModelRequest } from "./model.server";
import { AUDIT_SCHEMA, AUDIT_SYSTEM, SYSTEM } from "./prompts";
import {
  drawingBytes,
  loadDrawing,
  loadInput,
  publicState,
  runTool,
  toolDefinitions,
  VIEW_MAX_BYTES,
  type Db,
  type LogEntry,
  type Placeholder,
} from "./tools";

export type Limits = { monthUsd: number; runUsd: number };
export type RunStatus = "running" | "waiting" | "done" | "stopped" | "failed";
type Run = {
  id: string;
  fs_project_id: string;
  status: RunStatus;
  audit: "none" | "due" | "done";
  turn: number;
  messages: { role: "user" | "assistant"; content: unknown }[];
  log: LogEntry[];
};
/** Files grow by a third when encoded and exist several times in memory; a Cloudflare Worker has 128 MB. */
const ALL_FILES_MAX = 12_000_000;

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Puts the drawing files where the conversation only names them. The same file always gives the same bytes. */
async function withFiles(db: Db, fsId: string, messages: Run["messages"]) {
  const cache = new Map<string, unknown>();
  let total = 0;
  const swap = async (v: unknown): Promise<unknown> => {
    if (Array.isArray(v)) {
      const out: unknown[] = [];
      for (const x of v) out.push(await swap(x));
      return out;
    }
    if (!v || typeof v !== "object") return v;
    const b = v as Placeholder | { type: string; content?: unknown };
    if (b.type === "tool_result")
      return { ...b, content: await swap((b as { content: unknown }).content) };
    if (b.type !== "mad_drawing") return v;
    const id = (b as Placeholder).id;
    if (!cache.has(id)) {
      const d = await loadDrawing({ db, fsId }, id);
      const bytes = await drawingBytes(db, d, VIEW_MAX_BYTES);
      total += bytes.byteLength;
      if (total > ALL_FILES_MAX) throw new Error("FILES_TOO_LARGE");
      const source = { type: "base64", media_type: d.mime_type, data: base64(bytes) };
      cache.set(id, { type: d.mime_type === "application/pdf" ? "document" : "image", source });
    }
    return cache.get(id);
  };
  const out = [];
  for (const x of messages)
    out.push({ role: x.role, content: x.role === "user" ? await swap(x.content) : x.content });
  return out as ModelRequest["messages"];
}

/** The drawings the conversation has opened. */
function viewed(v: unknown): string[] {
  if (Array.isArray(v)) return [...new Set(v.flatMap(viewed))];
  if (!v || typeof v !== "object") return [];
  const b = v as { type?: string; id?: string; content?: unknown };
  return b.type === "mad_drawing" ? [b.id!] : viewed(b.content);
}

/**
 * Carries a run forward by one model call and the tool calls it asks for. The page calls it until the run stops,
 * so no request lasts for the whole job and a closed page can continue later.
 */
export async function agentStep(
  db: Db,
  call: CallModel,
  runId: string,
  limits: Limits,
): Promise<RunStatus> {
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(error.message || "DATABASE_ERROR");
    return data;
  };
  const row = (await rpc("me_agent_claim", { _run: runId })) as Omit<Run, "messages"> & {
    messages: string[];
  };
  const run: Run = { ...row, messages: row.messages.map((x) => JSON.parse(x)) };
  const fsId = run.fs_project_id;
  const added: Run["messages"] = [];
  const entries: LogEntry[] = [];
  const log = (k: string, data: Record<string, unknown> = {}) =>
    void entries.push({ k, at: new Date().toISOString(), ...data });
  let audit = run.audit;
  const save = async (status: RunStatus) => {
    await rpc("me_agent_save", {
      _run: runId,
      _turn: run.turn,
      _messages: added.map((x) => JSON.stringify(x)),
      _log: entries,
      _status: status,
      _audit: audit,
    });
    return status;
  };
  const ask = async (req: Parameters<CallModel>[0]): Promise<ModelReply> => {
    const reply = await call(req);
    // Charged before anything else, so a later failure cannot hide what was spent.
    await rpc("me_agent_charge", {
      _run: runId,
      _model: reply.model,
      _input: reply.usage.input,
      _cache_write: reply.usage.cacheWrite,
      _cache_read: reply.usage.cacheRead,
      _output: reply.usage.output,
      _cost: reply.cost,
    });
    return reply;
  };

  try {
    const spent = (await rpc("me_agent_spent", { _run: runId })) as { month: number; run: number };
    const over =
      Number(spent.month) >= limits.monthUsd
        ? "month"
        : Number(spent.run) >= limits.runUsd
          ? "run"
          : null;
    if (over) {
      log("limit", { which: over });
      return await save("waiting");
    }

    if (run.audit === "due" && run.messages.at(-1)?.role === "assistant") {
      const state = publicState(await loadInput(db, fsId));
      const files = viewed(run.messages).map((id) => ({ type: "mad_drawing", id }));
      const owner = run.log.filter((x) => x.k === "owner").map((x) => x["text"]);
      const reply = await ask({
        system: AUDIT_SYSTEM,
        schema: AUDIT_SCHEMA,
        messages: await withFiles(db, fsId, [
          {
            role: "user",
            content: [
              ...files,
              {
                type: "text",
                text: `What the owner said:\n${owner.join("\n---\n")}\n\nEntered data:\n${JSON.stringify(state)}`,
              },
            ],
          },
        ]),
      });
      if (reply.stop !== "end_turn") {
        log("failed", { why: `audit_${reply.stop}` });
        return await save("failed");
      }
      const text = reply.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const { findings } = JSON.parse(text) as {
        findings: { severity: string; text: string; evidence: string }[];
      };
      audit = "done";
      log("audit", { findings });
      if (!findings.length) return await save(ending(run, entries));
      added.push({
        role: "user",
        content: [
          {
            type: "text",
            text: `The independent auditor compared your work with the drawings and reports:\n${JSON.stringify(findings)}\nCheck each point against the drawing. Correct what is right, and update the quantities if the plan changes. If a point is wrong, leave the data as it is. Then write the final report to the owner again, complete, and mention any point that is still open.`,
          },
        ],
      });
      return await save("running");
    }

    const reply = await ask({
      system: SYSTEM,
      tools: toolDefinitions() as NonNullable<ModelRequest["tools"]>,
      messages: await withFiles(db, fsId, run.messages),
    });
    const words = reply.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();

    if (reply.stop === "tool_use") {
      added.push({ role: "assistant", content: reply.content });
      const results = [];
      // One after the other: later calls often depend on what earlier ones saved.
      for (const b of reply.content) {
        if (b.type !== "tool_use") continue;
        const r = await runTool({ db, fsId, log }, b.name, b.input);
        if (r.wrote && audit === "none") audit = "due";
        results.push({
          type: "tool_result",
          tool_use_id: b.id,
          content: r.content,
          ...(r.isError ? { is_error: true } : {}),
        });
      }
      added.push({ role: "user", content: results });
      return await save("running");
    }
    if (reply.stop === "end_turn" && words) {
      added.push({ role: "assistant", content: reply.content });
      log("report", { text: words });
      return await save(audit === "due" ? "running" : ending(run, entries));
    }
    // Cut off or declined: such a turn may hold half a tool call, so none of it is kept.
    log("failed", { why: String(reply.stop) });
    return await save("failed");
  } catch (e) {
    console.error("agent step", e instanceof Error ? e.message : e);
    entries.length = 0;
    added.length = 0;
    audit = run.audit;
    log("failed", {
      why: e instanceof Error && e.message === "FILES_TOO_LARGE" ? "files" : modelProblem(e),
    });
    try {
      return await save("failed");
    } catch {
      // Stopped by the user during the step, or taken over by another page.
      return "stopped";
    }
  }
}

/** Waiting when a question was asked since the owner last wrote; otherwise finished. */
function ending(run: Run, fresh: LogEntry[]): RunStatus {
  const all = [...run.log, ...fresh];
  const last = all.map((x) => x.k).lastIndexOf("owner");
  return all.slice(last + 1).some((x) => x.k === "question") ? "waiting" : "done";
}
