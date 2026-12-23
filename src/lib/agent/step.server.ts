import { candidates, engineKey, estimateTokens, highestCost, type Gateway } from "./gateway.server";
import {
  EngineError,
  type DataClass,
  type Engine,
  type ModelReply,
  type ModelRequest,
  type RouteKind,
} from "./engines/types";
import { LEAD_SYSTEM, specialistSystem } from "./prompts";
import type { NewTask, Specialist } from "./roles";
import { uncovered } from "./scope";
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
  needsReading,
  publicState,
  withoutSizes,
  type SheetFinding,
  runTool,
  toolDefinitions,
  VIEW_MAX_BYTES,
  VIEWABLE,
  type Db,
  type LogEntry,
  type Placeholder,
  type ToolSet,
} from "./tools";

/** USD, from the worker's own settings. The limits themselves are in the database (me_limits); these only lower them. */
export type Limits = Partial<Record<"month" | "day" | "project" | "run", number>>;
/** What a worker brings along. */
export type Work = {
  /** The worker's own access: hands out steps, saves them, counts money. */
  service: Db;
  /** Access with the rights of the person the run works for; every tool goes through it. */
  actAs: (user: string) => Promise<Db>;
  gateway: Gateway;
  limits: Limits;
  /** Model calls a run may make in all, so a run that goes in circles ends. */
  maxCalls?: number;
  /** What the drawings are. Everything is confidential, except the invented flat on a test database. */
  data?: DataClass;
  worker: string;
  /** How often to tell the database that the step is alive, in milliseconds. */
  beatMs?: number;
};
export type RunStatus = "running" | "waiting" | "done" | "stopped" | "failed";
type Message = { role: "user" | "assistant"; content: unknown };
type Run = {
  id: string;
  fs_project_id: string;
  acts_for: string;
  engine: string | null;
  log: LogEntry[];
};
type Task = TeamTask & {
  title: string;
  brief: NewTask["brief"];
  depends_on: string[];
  engine: string | null;
  messages: string[];
  pending: string | null;
};
type Input = { key: string; agent: Specialist; engine: string | null; result: TaskResult };
type Unit = { lease: string } & (
  | { unit: "lead"; run: Run & { messages: string[]; pending: string | null }; tasks: Task[] }
  | { unit: "task"; run: Run; task: Task; inputs: Input[] }
);
type End = { result: TaskResult; status: "done" | "blocked" };
/** A step after its answer arrived. It is stored with the payment and after every tool, so another worker can go on. */
type Kept = {
  added: Message[];
  entries: LogEntry[];
  used: string;
  reply: Pick<ModelReply, "content" | "stop">;
  canPdf: boolean;
  results: Record<string, unknown>[];
  done: string[];
  end: End | null;
  tasks: NewTask[];
  /** The same refused call came back too often. */
  stuck?: boolean;
};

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
/** How often exactly this call got exactly this answer. A model that repeats itself would do so until its turns run out. */
function sameBefore(messages: Message[], name: string, input: unknown, answer: unknown) {
  const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
  const first = text(answer);
  const same = JSON.stringify(input);
  const ids = new Set<string>();
  let n = 0;
  for (const x of messages)
    for (const b of Array.isArray(x.content) ? (x.content as Record<string, unknown>[]) : []) {
      if (b["type"] === "tool_use" && b["name"] === name && JSON.stringify(b["input"]) === same)
        ids.add(b["id"] as string);
      if (
        b["type"] === "tool_result" &&
        ids.delete(b["tool_use_id"] as string) &&
        (text(b["content"]).startsWith(first) || text(b["content"]).startsWith(SHOWN))
      )
        n++;
    }
  return n;
}
/** The list a search answers with, and how many searches in a row may find nothing: a library is asked for many things. */
const SEARCH: Record<string, { list: string; most: number }> = {
  search_files: { list: "hits", most: 5 },
  search_materials: { list: "products", most: 12 },
};
/** Searches with this tool since the last one that found something, refused ones included. */
function fruitless(messages: Message[], name: string) {
  const blocks = messages.flatMap((x) =>
    Array.isArray(x.content) ? (x.content as Record<string, unknown>[]) : [],
  );
  const ids = new Set(
    blocks.filter((b) => b["type"] === "tool_use" && b["name"] === name).map((b) => b["id"]),
  );
  let n = 0;
  for (const b of blocks)
    if (b["type"] === "tool_result" && ids.has(b["tool_use_id"])) {
      const nothing = b["is_error"] || String(b["content"]).includes(`"${SEARCH[name]!.list}":[]`);
      n = nothing ? n + 1 : 0;
    }
  return n;
}
const CUT_OFF =
  "Your answer reached the length limit and nothing of it was used. Send it again much shorter: compact JSON, evidence in two or three words, no entry twice, no routes the drawing does not show, no repetition of what the file already holds.";
const SHOWN = "This drawing is already above in this conversation.";
/** A question may come back a little more often than a mistake. */
const SAME = { refused: 3, answered: 4 };
/** Everything since the owner last wrote. */
const sinceOwner = (log: LogEntry[]) => log.slice(log.map((x) => x.k).lastIndexOf("owner") + 1);

/** The call may have been charged although no answer came. Asking again is for a person to decide. */
class Unsure extends Error {}

/**
 * Carries a run forward by one model call and the tool calls it asks for. The database hands out the next piece of
 * work: a task whose dependencies are finished, or the lead when no task is open. The worker calls this until the
 * run stops, several times side by side. No page takes part, and a worker that disappears is replaced.
 */
export async function agentStep(w: Work, runId: string): Promise<RunStatus> {
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await w.service.rpc(name, args);
    if (error) throw new Error(error.message || "DATABASE_ERROR");
    return data;
  };
  const unit = (await rpc("me_team_next", { _run: runId, _worker: w.worker })) as Unit | null;
  if (!unit) return "stopped";
  const { run, lease } = unit;
  const fsId = run.fs_project_id;
  const isTask = unit.unit === "task";
  const who = isTask ? unit.task.agent : "lead";
  const stored = isTask ? unit.task.messages : unit.run.messages;
  const before = stored.map((x) => JSON.parse(x) as Message);
  const pending = isTask ? unit.task.pending : unit.run.pending;
  let kept = pending ? (JSON.parse(pending) as Kept) : null;
  const pinned = isTask ? unit.task.engine : run.engine;

  let added: Message[] = kept?.added ?? [];
  let entries: LogEntry[] = kept?.entries ?? [];
  let used: string | null = kept?.used ?? null;
  let db!: Db;
  const stop = new AbortController();
  const beat = async (state: Kept | null) => {
    const alive = await rpc("me_step_beat", {
      _lease: lease,
      _pending: state ? JSON.stringify(state) : null,
    });
    if (!alive) throw new Error("NOT_RUNNING");
  };
  const log = (k: string, data: Record<string, unknown> = {}) =>
    void entries.push({ k, at: new Date().toISOString(), agent: who, ...data });

  const save = async (o: {
    run?: RunStatus;
    task?: { status: "running" | "done" | "blocked"; result?: TaskResult; plan?: number | null };
    tasks?: NewTask[];
    reported?: string[];
  }): Promise<RunStatus> => {
    const common = {
      _lease: lease,
      _messages: added.map((x) => JSON.stringify(x)),
      _log: entries,
      _engine: used,
    };
    if (isTask)
      return (await rpc("me_task_save", {
        ...common,
        _status: o.task?.status ?? "running",
        _result: o.task?.result ?? null,
        _plan_version: o.task?.plan ?? null,
        _run_status: o.run && o.run !== "running" ? o.run : null,
      })) as RunStatus;
    const status = o.run ?? "running";
    await rpc("me_lead_save", {
      ...common,
      _status: status,
      _tasks: o.tasks ?? [],
      _reported: o.reported ?? [],
    });
    return status;
  };

  /** Calls recorded for a run, or for a provider since midnight UTC, and whether one of them was charged. */
  const callsSoFar = async (by: { run_id: string } | { provider: string }, today = false) => {
    const [key, value] = Object.entries(by)[0]!;
    const q = w.service.from("me_agent_calls").select("cost_usd,state").eq(key, value);
    const { data, error } = await (
      today ? q.gte("created_at", `${new Date().toISOString().slice(0, 10)}T00:00:00Z`) : q
    ).limit(1000);
    if (error) throw new Error("DATABASE_ERROR");
    const rows = (data ?? []) as { cost_usd: number; state: string }[];
    return { count: rows.length, charged: rows.some((r) => Number(r.cost_usd) > 0) };
  };

  /** One model call: choose the engine, set the highest cost aside, call, and record what it really was. */
  const think = async (
    req: ModelRequest,
    want: { kind: RouteKind; vision: boolean; pdf: boolean; avoid?: string[] },
  ): Promise<Kept> => {
    const data = w.data ?? "confidential";
    const allowed = candidates(w.gateway, { ...want, data });
    // A conversation stays with the engine that began it: another one could not continue its reasoning.
    const list = pinned ? allowed.filter((e) => engineKey(e) === pinned) : allowed;
    if (!list.length) throw new EngineError("policy", false);
    const size = estimateTokens(req);
    let last: unknown = new Error("FILES_TOO_LARGE");
    if (w.maxCalls && (await callsSoFar({ run_id: runId })).count >= w.maxCalls)
      throw new Error("LIMIT_calls");
    let begunFree = false;
    for (const e of list) {
      if (size + e.maxOutput > e.contextTokens) continue;
      // A free engine that is busy or used up is waited for. It is never replaced by one that costs money.
      if (begunFree && !e.free) break;
      begunFree ||= e.free;
      if (e.dailyRequests) {
        const today = await callsSoFar({ provider: e.id }, true);
        if (today.count >= e.dailyRequests) {
          last = new EngineError("quota", false);
          log("engine", { engine: e.id, why: "quota" });
          continue;
        }
        if (today.charged) throw new Error("LIMIT_charged");
      }
      const call = await rpc("me_agent_reserve", {
        _lease: lease,
        _provider: e.id,
        _model: e.model.slice(0, 80),
        _class: data,
        _max: highestCost(e, req),
        _limits: { ...w.limits, ...(e.monthUsd ? { provider: e.monthUsd } : {}) },
      });
      const began = Date.now();
      const settle = (
        r: Pick<ModelReply, "model" | "usage" | "cost">,
        ok: boolean,
        state: Kept | null = null,
      ) =>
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
          _pending: state ? JSON.stringify(state) : null,
        });
      let reply: ModelReply;
      try {
        reply = await e.call(req, stop.signal);
      } catch (err) {
        const usage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
        // If the provider may charge although no answer came, the whole reservation counts as spent.
        const cost = err instanceof EngineError && !err.maybeBilled ? 0 : highestCost(e, req);
        await settle({ model: e.model.slice(0, 80), usage, cost }, false);
        if (cost > 0) throw new Unsure();
        last = err;
        if (err instanceof EngineError && err.problem !== "request") {
          log("engine", { engine: e.id, why: err.problem });
          continue;
        }
        throw err;
      }
      used = engineKey(e);
      const { content, stop: why } = reply;
      const state: Kept = {
        ...{ added, entries, used, reply: { content, stop: why }, canPdf: e.can.pdf },
        ...{ results: [], done: [], end: null, tasks: [] },
      };
      // The payment and the answer are recorded together, so a paid answer is never asked for twice.
      if (!(await settle(reply, true, state))) throw new Error("NOT_RUNNING");
      // The cost is recorded, and the check before each call stops this engine for the rest of the day.
      if (e.free && reply.cost > 0) throw new Error("LIMIT_charged");
      return state;
    }
    throw last;
  };

  /** Runs the tools the answer asks for, going on where an earlier worker stopped. */
  const applyTools = async (
    state: Kept,
    tools: ToolSet,
    ctx: Omit<TeamCtx, "db" | "fsId" | "log" | "done">,
  ) => {
    const done = new Set([...succeeded(before), ...state.done]);
    // One after the other: later calls often depend on what earlier ones saved.
    const wanted = state.reply.content.filter((b) => b.type === "tool_use");
    for (const b of wanted.slice(state.results.length)) {
      const empty = Object.hasOwn(SEARCH, b.name)
        ? fruitless(
            [
              ...before,
              { role: "assistant", content: state.reply.content },
              { role: "user", content: state.results },
            ],
            b.name,
          )
        : 0;
      const most = SEARCH[b.name]?.most ?? Infinity;
      // Asking on after three refusals ends the work.
      if (empty >= most + 2) state.stuck = true;
      const r =
        empty >= most
          ? {
              content: `Not searched: ${empty} searches in a row found nothing, so other words will not help. Hand in what you have and name what was not found under missing.`,
              isError: true,
              wrote: false,
            }
          : await runTool({ ...ctx, db, fsId, log, done } as TeamCtx, tools, b.name, b.input);
      const times = sameBefore(before, b.name, b.input, r.content) + 1;
      const again = r.isError ? SAME.refused : SAME.answered;
      if (times >= again) state.stuck = true;
      if (times > 1 && typeof r.content !== "string") r.content = SHOWN;
      if (times > 1)
        r.content += `\n\nYou already sent exactly this and got this same answer. ${
          r.isError
            ? "Change what the message names, or hand in what you have as partial with the problem under missing."
            : "Asking again changes nothing. Go on, or hand in what you have."
        } After ${again} identical calls your work is stopped.`;
      if (!r.isError) {
        done.add(b.name);
        state.done.push(b.name);
      }
      state.results.push({
        type: "tool_result",
        tool_use_id: b.id,
        content: r.content,
        ...(r.isError ? { is_error: true } : {}),
      });
      state.entries = entries;
      await beat(state);
    }
    added = [
      ...added,
      { role: "assistant", content: state.reply.content },
      { role: "user", content: state.results },
    ];
  };
  const words = (reply: Kept["reply"]) =>
    reply.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();

  async function taskStep(): Promise<RunStatus> {
    const { task, inputs } = unit as Extract<Unit, { unit: "task" }>;
    const role = TEAM[task.agent];
    const block = (reason: string, missing: string[] = []) => {
      log("blocked", { task: task.title, why: reason, missing });
      return save({
        task: { status: "blocked", result: { status: "blocked", reason, missing } },
      });
    };
    if (!kept && !before.length) {
      const input = await loadInput(db, fsId);
      const missing = role.needs?.(input) ?? null;
      if (missing) return block("PRECONDITION", [missing]);
      const owner = ownerWords();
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
        text.push(
          `Entered data:\n${JSON.stringify(needsReading(input).length ? withoutSizes(input) : publicState(input))}`,
        );
      }
      open.push({ type: "text", text: text.filter(Boolean).join("\n\n") });
      added.push({ role: "user", content: open });
      log("task", { task: task.title });
    } else if (!kept && before.filter((x) => x.role === "assistant").length >= TASK_TURNS)
      return block("TURN_LIMIT");

    const conversation = [...before, ...added];
    const drawings = !kept && role.sees ? (await loadInput(db, fsId)).drawings : [];
    // A file that is measured by code needs no engine that sees. Only pictures and PDF do.
    const toSee = drawings.filter((d) => d.file_path && VIEWABLE.includes(d.mime_type ?? ""));
    kept ??= await think(
      {
        system: specialistSystem(task.agent),
        tools: toolDefinitions(toolsOf(task.agent)) as NonNullable<ModelRequest["tools"]>,
        messages: await withFiles(db, fsId, conversation),
      },
      {
        kind: role.route,
        vision: toSee.length > 0,
        pdf: !pinned && toSee.some((d) => d.mime_type === "application/pdf"),
        avoid: task.agent === "quality" ? inputs.flatMap((x) => (x.engine ? [x.engine] : [])) : [],
      },
    );
    const state = kept;
    const { reply } = state;
    if (reply.stop === "tool_use") {
      await applyTools(state, toolsOf(task.agent), {
        agent: task.agent,
        taskId: task.id,
        canPdf: state.canPdf,
        finish: (result, status) => (state.end = { result, status }),
      });
      const done = state.end;
      if (!done) return state.stuck ? block("REPEATED") : save({});
      const now = (await loadInput(db, fsId)).plan?.version ?? null;
      if (task.agent === "quality") {
        // Differences the system calculated stand, whatever verdict the auditor gave.
        const own = [...run.log, ...entries].flatMap((x) =>
          x.k === "readings" && x["task"] === task.id ? (x["findings"] as SheetFinding[]) : [],
        );
        const more = (done.result.findings ?? []).filter(
          (f) => !own.some((o) => o.text === f.text),
        );
        const findings = [...own, ...more];
        const verdict = findings.some((f) => f.severity === "error") ? "fail" : "pass";
        done.result = { ...done.result, findings, verdict };
      }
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
    // Cut off once: ask for a shorter answer. A second time the task ends as blocked.
    if (reply.stop === "max_tokens" && !before.some((x) => x.content === CUT_OFF)) {
      added.push({ role: "user", content: CUT_OFF });
      return save({});
    }
    // Cut off or declined: such a turn may hold half a tool call, so none of it is used.
    added = [];
    return block(String(reply.stop).toUpperCase());
  }

  const ownerWords = () =>
    run.log.filter((x) => x.k === "owner").map((x) => String(x["text"] ?? ""));

  async function leadStep(): Promise<RunStatus> {
    const tasks = (unit as Extract<Unit, { unit: "lead" }>).tasks;
    const recent = sinceOwner(run.log);
    const fresh = tasks.filter((t) => !t.reported);
    const rounds = recent.filter((x) => x.k === "assign").length;
    if (!kept && fresh.length) {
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
    if (!kept && all.slice(start).filter((x) => x.role === "assistant").length >= LEAD_TURNS) {
      added = [];
      log("failed", { why: "turns" });
      return save({ run: "failed" });
    }
    const reported = fresh.map((t) => t.id);
    kept ??= await think(
      {
        system: LEAD_SYSTEM,
        tools: toolDefinitions(LEAD_TOOLS) as NonNullable<ModelRequest["tools"]>,
        messages: all as ModelRequest["messages"],
      },
      { kind: "reasoning", vision: false, pdf: false },
    );
    const state = kept;
    const { reply } = state;
    if (reply.stop === "tool_use") {
      await applyTools(state, LEAD_TOOLS, {
        agent: "lead",
        tasks,
        roundsLeft: Math.max(0, ROUNDS - rounds),
        owner: ownerWords(),
        assign: (t) => (state.tasks = t),
      });
      if (state.stuck && !state.tasks.length) {
        log("failed", { why: "repeated" });
        return save({ run: "failed" });
      }
      return save({ tasks: state.tasks, reported });
    }
    const report = words(reply);
    if (reply.stop === "end_turn" && report) {
      added.push({ role: "assistant", content: reply.content });
      log("report", { text: report });
      // The lead may report without giving out work. What the owner named is then still not done.
      const decided = [...run.log, ...entries].flatMap((x) =>
        x.k === "left_out" ? (x["left"] as { agent: string }[]).map((l) => l.agent) : [],
      );
      const open = uncovered(ownerWords(), [...tasks.map((t) => t.agent), ...decided]);
      if (open.length)
        log("left_out", { left: open.map((o) => ({ agent: o.by[0], reason: o.word })) });
      const asked = [...recent, ...entries].some((x) => x.k === "question");
      return save({ run: asked ? "waiting" : "done", reported });
    }
    added = [];
    log("failed", { why: String(reply.stop) });
    return save({ run: "failed" });
  }

  const alive = setInterval(() => {
    // Only a clear "no" ends the call; a failed beat is tried again.
    beat(null).catch((e: Error) => e.message === "NOT_RUNNING" && stop.abort());
  }, w.beatMs ?? 30_000);
  try {
    db = await w.actAs(run.acts_for);
    return isTask ? await taskStep() : await leadStep();
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    // Stopped by a person during the step, or taken over by another worker.
    if (message.includes("NOT_RUNNING")) return "stopped";
    console.error("agent step", who, message);
    // Nothing of this step is kept here, except which engines did not answer. A paid answer stays in the database.
    added = [];
    entries = entries.filter((x) => x.k === "engine");
    used = null;
    const later = async (why: string, counts = true) =>
      (await rpc("me_step_retry", {
        ...{ _lease: lease, _log: entries, _why: why, _counts: counts },
      })) as RunStatus;
    const limit = /LIMIT_(\w+)/.exec(message);
    try {
      if (message.includes("BUSY")) {
        // Other calls hold the budget for a moment.
        await later("budget", false);
      } else if (limit) {
        log("limit", { which: limit[1] });
        return await save({ run: "waiting" });
      } else if (e instanceof EngineError && e.problem === "quota") {
        log("limit", { which: "requests" });
        return await save({ run: "waiting" });
      } else if (e instanceof Unsure) {
        log("interrupted");
        return await save({ run: "waiting" });
      } else if (message === "FILES_TOO_LARGE" && unit.unit === "task") {
        // One task that does not fit must not take the finished work of the others with it. The lead reports it.
        log("blocked", { task: unit.task.title, why: "TOO_LARGE", missing: [] });
        const result = { status: "blocked" as const, reason: "TOO_LARGE", missing: [] };
        return await save({ task: { status: "blocked", result } });
      } else if (message === "FILES_TOO_LARGE" || (e instanceof EngineError && !e.passing)) {
        log("failed", { why: e instanceof EngineError ? e.problem : "files" });
        return await save({ run: "failed" });
      } else return await later(e instanceof EngineError ? e.problem : "internal");
    } catch (x) {
      if (x instanceof Error && x.message.includes("NOT_RUNNING")) return "stopped";
      throw x;
    }
    throw new Error("BUSY");
  } finally {
    clearInterval(alive);
  }
}
