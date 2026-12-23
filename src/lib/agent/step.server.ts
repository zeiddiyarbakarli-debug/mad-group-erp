import { candidates, engineKey, estimateTokens, highestCost, type Gateway } from "./gateway.server";
import {
  EngineError,
  type Engine,
  type ModelReply,
  type ModelRequest,
  type RouteKind,
} from "./engines/types";
import { LEAD_SYSTEM, specialistSystem } from "./prompts";
import type { NewTask, Specialist } from "./roles";
import {
  findConflicts,
  LEAD_TOOLS,
  TEAM,
  toolsOf,
  type TaskResult,
  type TeamCtx,
  type TeamTask,
} from "./team";
import {
  drawingBytes,
  loadDrawing,
  loadInput,
  publicState,
  runTool,
  toolDefinitions,
  VIEW_MAX_BYTES,
  VIEWABLE,
  type Db,
  type LogEntry,
  type Placeholder,
  type ToolSet,
} from "./tools";

/** USD. Every limit is checked in the database before each call. */
export type Limits = {
  month: number;
  day: number;
  project: number;
  run: number;
};
export type RunStatus = "running" | "waiting" | "done" | "stopped" | "failed";
type Message = { role: "user" | "assistant"; content: unknown };
type Run = {
  id: string;
  fs_project_id: string;
  engine: string | null;
  turn: number;
  log: LogEntry[];
};
type Task = TeamTask & {
  title: string;
  brief: NewTask["brief"];
  depends_on: string[];
  engine: string | null;
  turn: number;
  messages: string[];
};
type Input = { key: string; agent: Specialist; engine: string | null; result: TaskResult };
type Unit =
  | { unit: "lead"; run: Run & { messages: string[] }; tasks: (Task & { messages: never })[] }
  | { unit: "task"; run: Run; task: Task; inputs: Input[] };

/** Files grow by a third when encoded and exist several times in memory; a Cloudflare Worker has 128 MB. */
const ALL_FILES_MAX = 12_000_000;
/** Bounds that end a conversation which does not come to an end by itself. */
const TASK_TURNS = 25;
const LEAD_TURNS = 20;
const ROUNDS = 3;

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Puts the drawing files where the conversation only names them. The same file always gives the same bytes. */
async function withFiles(db: Db, fsId: string, messages: Message[]) {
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

/** The tools that worked so far in a conversation. */
function succeeded(messages: Message[]) {
  const names = new Map<string, string>();
  const done = new Set<string>();
  for (const x of messages)
    for (const b of Array.isArray(x.content) ? (x.content as Record<string, unknown>[]) : []) {
      if (b["type"] === "tool_use") names.set(b["id"] as string, b["name"] as string);
      if (b["type"] === "tool_result" && !b["is_error"])
        done.add(names.get(b["tool_use_id"] as string) ?? "");
    }
  return done;
}
/** Everything since the owner last wrote. */
const sinceOwner = (log: LogEntry[]) => log.slice(log.map((x) => x.k).lastIndexOf("owner") + 1);

class Stop extends Error {}

/**
 * Carries a run forward by one model call and the tool calls it asks for. The database hands out the next piece of
 * work: a task whose dependencies are finished, or the lead when no task is open. The page calls this until the run
 * stops, several times side by side, so no request lasts for the whole job and a closed page can continue later.
 */
export async function agentStep(
  db: Db,
  gateway: Gateway,
  runId: string,
  limits: Limits,
): Promise<RunStatus> {
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(error.message || "DATABASE_ERROR");
    return data;
  };
  const unit = (await rpc("me_team_next", { _run: runId })) as Unit;
  const { run } = unit;
  const fsId = run.fs_project_id;
  const isTask = unit.unit === "task";
  const who = isTask ? unit.task.agent : "lead";
  const stored = isTask ? unit.task.messages : unit.run.messages;
  const before = stored.map((x) => JSON.parse(x) as Message);
  const turn = isTask ? unit.task.turn : run.turn;
  const pinned = isTask ? unit.task.engine : run.engine;

  let added: Message[] = [];
  let entries: LogEntry[] = [];
  let used: string | null = null;
  const log = (k: string, data: Record<string, unknown> = {}) =>
    void entries.push({ k, at: new Date().toISOString(), agent: who, ...data });

  const save = async (o: {
    run?: RunStatus;
    task?: { status: "running" | "done" | "blocked"; result?: TaskResult; plan?: number | null };
    tasks?: NewTask[];
    reported?: string[];
  }): Promise<RunStatus> => {
    const common = {
      _turn: turn,
      _messages: added.map((x) => JSON.stringify(x)),
      _log: entries,
      _engine: used,
    };
    if (isTask)
      return (await rpc("me_task_save", {
        _task: unit.task.id,
        ...common,
        _status: o.task?.status ?? "running",
        _result: o.task?.result ?? null,
        _plan_version: o.task?.plan ?? null,
        _run_status: o.run && o.run !== "running" ? o.run : null,
      })) as RunStatus;
    const status = o.run ?? "running";
    await rpc("me_lead_save", {
      _run: runId,
      ...common,
      _status: status,
      _tasks: o.tasks ?? [],
      _reported: o.reported ?? [],
    });
    return status;
  };

  /** One model call: choose the engine, set the highest cost aside, call, and record what it really was. */
  const think = async (
    req: ModelRequest,
    want: { kind: RouteKind; vision: boolean; pdf: boolean; avoid?: string[] },
  ): Promise<{ reply: ModelReply; engine: Engine }> => {
    const allowed = candidates(gateway, { ...want, data: "confidential" });
    // A conversation stays with the engine that began it: another one could not continue its reasoning.
    const list = pinned ? allowed.filter((e) => engineKey(e) === pinned) : allowed;
    if (!list.length) throw new EngineError("policy", false);
    const size = estimateTokens(req);
    let last: unknown = new Error("FILES_TOO_LARGE");
    for (const e of list) {
      if (size + e.maxOutput > e.contextTokens) continue;
      const call = await rpc("me_agent_reserve", {
        _run: runId,
        _task: isTask ? unit.task.id : null,
        _agent: who,
        _provider: e.id,
        _model: e.model.slice(0, 80),
        _class: "confidential",
        _max: highestCost(e, req),
        _limits: { ...limits, provider: e.monthUsd ?? limits.month },
      });
      const began = Date.now();
      const settle = (r: Pick<ModelReply, "model" | "usage" | "cost">, ok: boolean) =>
        rpc("me_agent_settle", {
          _call: call,
          _model: r.model,
          _input: r.usage.input,
          _cache_write: r.usage.cacheWrite,
          _cache_read: r.usage.cacheRead,
          _output: r.usage.output,
          _cost: r.cost,
          _latency: Date.now() - began,
          _ok: ok,
        });
      let reply: ModelReply;
      try {
        reply = await e.call(req);
      } catch (err) {
        const usage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
        // If the provider may charge although no answer came, the whole reservation counts as spent.
        const cost = err instanceof EngineError && err.maybeBilled ? highestCost(e, req) : 0;
        await settle({ model: e.model.slice(0, 80), usage, cost }, false);
        last = err;
        if (err instanceof EngineError && err.problem !== "request") {
          log("engine", { engine: e.id, why: err.problem });
          continue;
        }
        throw err;
      }
      await settle(reply, true);
      used = engineKey(e);
      return { reply, engine: e };
    }
    throw last;
  };

  const applyTools = async (reply: ModelReply, tools: ToolSet, ctx: TeamCtx) => {
    added.push({ role: "assistant", content: reply.content });
    const results = [];
    // One after the other: later calls often depend on what earlier ones saved.
    for (const b of reply.content) {
      if (b.type !== "tool_use") continue;
      const r = await runTool(ctx, tools, b.name, b.input);
      if (!r.isError) ctx.done.add(b.name);
      results.push({
        type: "tool_result",
        tool_use_id: b.id,
        content: r.content,
        ...(r.isError ? { is_error: true } : {}),
      });
    }
    added.push({ role: "user", content: results });
  };
  const words = (reply: ModelReply) =>
    reply.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();

  async function taskStep(): Promise<RunStatus> {
    if (!isTask) throw new Stop();
    const { task, inputs } = unit as Extract<Unit, { unit: "task" }>;
    const role = TEAM[task.agent];
    const block = (reason: string, missing: string[] = []) => {
      log("blocked", { task: task.title, why: reason, missing });
      return save({
        task: { status: "blocked", result: { status: "blocked", reason, missing } },
      });
    };
    if (!before.length) {
      const input = await loadInput(db, fsId);
      const missing = role.needs?.(input) ?? null;
      if (missing) return block("PRECONDITION", [missing]);
      const owner = run.log.filter((x) => x.k === "owner").map((x) => x["text"]);
      const text = [
        `Your task: ${task.title}\n${task.brief.instructions}`,
        task.brief.revises
          ? `This corrects your earlier task ${task.brief.revises}. Change only what the instructions ask for.`
          : "",
        `What the owner said:\n${owner.join("\n---\n")}`,
        inputs.length
          ? `Results of the tasks this one builds on:\n${JSON.stringify(inputs.map(({ key, agent, result }) => ({ key, agent, result })))}`
          : "",
      ];
      const open: unknown[] = [];
      if (task.agent === "quality") {
        // The auditor sees the drawings themselves, not only what others say about them.
        const files = input.drawings.filter(
          (d) =>
            d.file_path &&
            VIEWABLE.includes(d.mime_type ?? "") &&
            !input.drawings.some((x) => x.supersedes_id === d.id),
        );
        let total = 0;
        for (const d of files) {
          total += d.file_size ?? 0;
          if ((d.file_size ?? 0) > VIEW_MAX_BYTES || total > ALL_FILES_MAX) {
            text.push(
              `Drawing ${d.drawing_number} is too large to attach; say it was not checked.`,
            );
            continue;
          }
          open.push({ type: "mad_drawing", id: d.id } satisfies Placeholder);
        }
        text.push(`Entered data:\n${JSON.stringify(publicState(input))}`);
      }
      open.push({ type: "text", text: text.filter(Boolean).join("\n\n") });
      added.push({ role: "user", content: open });
      log("task", { task: task.title });
    } else if (before.filter((x) => x.role === "assistant").length >= TASK_TURNS)
      return block("TURN_LIMIT");

    const conversation = [...before, ...added];
    const drawings = role.sees && !pinned ? (await loadInput(db, fsId)).drawings : [];
    const { reply, engine } = await think(
      {
        system: specialistSystem(task.agent),
        tools: toolDefinitions(toolsOf(task.agent)) as NonNullable<ModelRequest["tools"]>,
        messages: await withFiles(db, fsId, conversation),
      },
      {
        kind: role.route,
        vision: role.sees,
        pdf: drawings.some((d) => d.file_path && d.mime_type === "application/pdf"),
        avoid: task.agent === "quality" ? inputs.flatMap((x) => (x.engine ? [x.engine] : [])) : [],
      },
    );
    if (reply.stop === "tool_use") {
      let end: { result: TaskResult; status: "done" | "blocked" } | null = null;
      await applyTools(reply, toolsOf(task.agent), {
        db,
        fsId,
        log,
        agent: task.agent,
        canPdf: engine.can.pdf,
        done: succeeded(before),
        finish: (result, status) => (end = { result, status }),
      });
      const done = end as { result: TaskResult; status: "done" | "blocked" } | null;
      if (!done) return save({});
      const now = (await loadInput(db, fsId)).plan?.version ?? null;
      if (task.agent === "quality") log("audit", { findings: done.result.findings });
      else log("result", { task: task.title, status: done.result.status });
      return save({ task: { ...done, plan: now } });
    }
    if (reply.stop === "end_turn") {
      added.push({ role: "assistant", content: reply.content });
      added.push({
        role: "user",
        content: "Your task ends only when you hand in the result with the submit tool.",
      });
      return save({});
    }
    // Cut off or declined: such a turn may hold half a tool call, so none of it is used.
    added = [];
    return block(String(reply.stop).toUpperCase());
  }

  async function leadStep(): Promise<RunStatus> {
    const tasks = (unit as Extract<Unit, { unit: "lead" }>).tasks;
    const recent = sinceOwner(run.log);
    const fresh = tasks.filter((t) => !t.reported);
    const rounds = recent.filter((x) => x.k === "assign").length;
    if (fresh.length) {
      const { plan } = await loadInput(db, fsId);
      const drawn = run.log.filter((x) => x.k === "plan").map((x) => Number(x["version"]));
      const conflicts = findConflicts(
        tasks,
        plan ? { version: plan.version, geometry: Math.max(0, ...drawn) } : null,
      );
      if (conflicts.length) log("conflicts", { texts: conflicts });
      added.push({
        role: "user",
        content: [
          {
            type: "text",
            text: `The tasks have finished:\n${JSON.stringify(
              fresh.map(({ key, agent, status, result }) => ({ key, agent, status, result })),
            )}\n\nConflicts the system found:\n${JSON.stringify(conflicts)}\n\nRounds left: ${Math.max(0, ROUNDS - rounds)}. Correct what the team can correct, otherwise write the report.`,
          },
        ],
      });
    }
    const all = [...before, ...added];
    const start = all.map((x) => typeof x.content === "string").lastIndexOf(true);
    if (all.slice(start).filter((x) => x.role === "assistant").length >= LEAD_TURNS) {
      added = [];
      log("failed", { why: "turns" });
      return save({ run: "failed" });
    }
    const reported = fresh.map((t) => t.id);
    const { reply } = await think(
      {
        system: LEAD_SYSTEM,
        tools: toolDefinitions(LEAD_TOOLS) as NonNullable<ModelRequest["tools"]>,
        messages: all as ModelRequest["messages"],
      },
      { kind: "reasoning", vision: false, pdf: false },
    );
    if (reply.stop === "tool_use") {
      let assigned: NewTask[] = [];
      await applyTools(reply, LEAD_TOOLS, {
        db,
        fsId,
        log,
        agent: "lead",
        done: new Set(),
        tasks,
        roundsLeft: Math.max(0, ROUNDS - rounds),
        assign: (t) => (assigned = t),
      });
      return save({ tasks: assigned, reported });
    }
    const report = words(reply);
    if (reply.stop === "end_turn" && report) {
      added.push({ role: "assistant", content: reply.content });
      log("report", { text: report });
      const asked = [...recent, ...entries].some((x) => x.k === "question");
      return save({ run: asked ? "waiting" : "done", reported });
    }
    added = [];
    log("failed", { why: String(reply.stop) });
    return save({ run: "failed" });
  }

  try {
    return isTask ? await taskStep() : await leadStep();
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    console.error("agent step", who, message);
    // Nothing of this step is kept, except which engines did not answer.
    added = [];
    entries = entries.filter((x) => x.k === "engine");
    used = null;
    const limit = /LIMIT_(\w+)/.exec(message);
    try {
      if (message.includes("BUSY")) {
        // Other calls hold the budget for a moment. Give the work back and try again shortly.
        await save({});
        throw new Stop("BUSY");
      }
      if (limit) {
        log("limit", { which: limit[1] });
        return await save({ run: "waiting" });
      }
      log("failed", {
        why:
          message === "FILES_TOO_LARGE"
            ? "files"
            : e instanceof EngineError
              ? e.problem
              : "internal",
      });
      return await save({ run: "failed" });
    } catch (x) {
      if (x instanceof Stop) throw new Error(x.message);
      // Stopped by the user during the step, or taken over by another page.
      if (x instanceof Error && x.message.includes("NOT_RUNNING")) return "stopped";
      throw x;
    }
  }
}
