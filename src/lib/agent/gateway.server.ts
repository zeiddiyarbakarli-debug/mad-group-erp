import { claude, CLAUDE, CLAUDE_MAX_OUTPUT, CLAUDE_MAX_PRICE } from "./engines/anthropic.server";
import { ollama, openAiCompatible } from "./engines/http.server";
import {
  costOf,
  ROUTE_KINDS,
  type DataClass,
  type Engine,
  type EngineId,
  type ModelRequest,
  type Price,
  type RouteKind,
} from "./engines/types";

/**
 * MAD AI Gateway: the only place that knows which AI engines exist, what each may receive and which one does what.
 * An engine is off until its settings are complete, including a price and the kinds of work it was approved for.
 * Decision: docs/decisions/0007-ai-gateway.md.
 */
type Env = Record<string, string | undefined>;
export type EngineState = {
  id: EngineId;
  model: string | null;
  place: "local" | "external";
  ready: boolean;
  /** Why it is off, as a code the screen translates. */
  why:
    | "not_eligible"
    | "no_key"
    | "no_limit"
    | "no_model"
    | "bad_model"
    | "bad_address"
    | "no_price"
    | "paid_blocked"
    | null;
  approved: RouteKind[];
  data: DataClass;
  free: boolean;
};

const RANK: Record<DataClass, number> = { public: 0, internal: 1, confidential: 2 };
const words = (v: string | undefined) => (v ?? "").split(/[\s,]+/).filter(Boolean);
const usd = (v: string | undefined) => {
  const n = Number(v);
  return v?.trim() && Number.isFinite(n) && n > 0 ? n : null;
};
const whole = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};
/** "input/output" in USD per million tokens. An unknown price means unknown spending, so the engine stays off. */
export function price(v: string | undefined): Price | null {
  const m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(v?.trim() ?? "");
  if (!m) return null;
  const [input, output] = [Number(m[1]), Number(m[2])];
  return { input, cacheWrite: input, cacheRead: input, output };
}

/** Local means this machine or a private network. Anything else would send drawings over the internet. */
export function isPrivateAddress(v: string | undefined) {
  if (!v || !URL.canParse(v)) return false;
  const u = new URL(v);
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  const h = u.hostname;
  return (
    h === "localhost" ||
    h === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(h) ||
    /^10\.\d+\.\d+\.\d+$/.test(h) ||
    /^192\.168\.\d+\.\d+$/.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)
  );
}

/**
 * Paid use is off. It needs MAD_PAID_APPROVED to name the exact engine and model, such as "openrouter:vendor/model",
 * after the owner approved that one. Without any, the worker also sets every spending limit to zero.
 */
export const paidApproved = (env: Env) => words(env["MAD_PAID_APPROVED"]);
/** Invented drawings on a test database. Set by the worker's program, which refuses the live project with it. */
export const isInvented = (env: Env) => env["MAD_TEST_DATA"] === "invented";

export function engines(env: Env): { ready: Engine[]; states: EngineState[] } {
  const trusted = new Set(words(env["MAD_CONFIDENTIAL_ENGINES"] ?? "anthropic"));
  // External services sell to some countries and owners only. Each stays off until the owner has checked its terms.
  const eligible = new Set(words(env["MAD_ELIGIBLE_ENGINES"]));
  const paid = new Set(paidApproved(env));
  const hasLimit = usd(env["MAD_AGENT_MONTHLY_USD"]) !== null;
  const ready: Engine[] = [];
  const states: EngineState[] = [];
  const add = (why: EngineState["why"], model: string | null, make: () => Engine, off: Off) => {
    const e = why ? null : make();
    if (e) ready.push(e);
    states.push({ ...off, model, why, ready: !why });
  };
  type Off = Pick<EngineState, "id" | "place" | "approved" | "data" | "free">;
  const kinds = (name: string, fallback: RouteKind[] = []) =>
    env[name] === undefined ? fallback : ROUTE_KINDS.filter((k) => words(env[name]).includes(k));
  const timeoutMs = whole(env["MAD_AI_TIMEOUT_SECONDS"], 300) * 1000;

  {
    const off: Off = {
      id: "anthropic",
      place: "external",
      approved: kinds("MAD_ANTHROPIC_TASKS", ROUTE_KINDS),
      data: trusted.has("anthropic") ? "confidential" : "internal",
      free: false,
    };
    add(
      !eligible.has("anthropic")
        ? "not_eligible"
        : !env["ANTHROPIC_API_KEY"]
          ? "no_key"
          : !paid.has(`anthropic:${CLAUDE}`)
            ? "paid_blocked"
            : !hasLimit
              ? "no_limit"
              : null,
      CLAUDE,
      () => ({
        ...off,
        model: CLAUDE,
        dailyRequests: null,
        can: { vision: true, pdf: true, tools: true },
        price: CLAUDE_MAX_PRICE,
        maxOutput: CLAUDE_MAX_OUTPUT,
        contextTokens: 1_000_000,
        monthUsd: usd(env["MAD_ANTHROPIC_MONTHLY_USD"]),
        call: claude({ key: env["ANTHROPIC_API_KEY"]!, timeoutMs }),
      }),
      off,
    );
  }
  {
    const url = env["MAD_OLLAMA_URL"];
    const model = env["MAD_OLLAMA_MODEL"] || null;
    const off: Off = {
      id: "ollama",
      place: "local",
      approved: kinds("MAD_OLLAMA_TASKS"),
      data: "confidential",
      free: true,
    };
    const contextTokens = whole(env["MAD_OLLAMA_CONTEXT"], 16384);
    const maxOutput = Math.min(4096, Math.floor(contextTokens / 3));
    add(
      !model ? "no_model" : !isPrivateAddress(url) ? "bad_address" : null,
      model,
      () => ({
        ...off,
        model: model!,
        dailyRequests: null,
        can: { vision: /vl|vision|llava|gemma/i.test(model!), pdf: false, tools: true },
        price: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
        maxOutput,
        contextTokens,
        monthUsd: null,
        call: ollama({ url: url!, model: model!, contextTokens, maxOutput, timeoutMs }),
      }),
      off,
    );
  }
  for (const x of [
    { id: "openrouter", url: "https://openrouter.ai/api/v1" },
    { id: "openai", url: "https://api.openai.com/v1" },
    { id: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai" },
    { id: "groq", url: "https://api.groq.com/openai/v1" },
  ] as const) {
    const up = x.id.toUpperCase();
    const key = env[`${up}_API_KEY`];
    const model = env[`MAD_${up}_MODEL`] || null;
    const cost = price(env[`MAD_${up}_PRICE`]);
    /**
     * OpenRouter marks its free models in the name. At Gemini and Groq the same model is free or paid depending on the
     * account, which no answer tells, so somebody has to state that the account has no billing. OpenAI has nothing free.
     */
    const free =
      cost?.input === 0 &&
      cost.output === 0 &&
      (x.id === "openrouter"
        ? /:free$/.test(model ?? "")
        : x.id !== "openai" && env[`MAD_${up}_ACCOUNT`] === "no-billing");
    const off: Off = {
      id: x.id,
      place: "external",
      approved: kinds(`MAD_${up}_TASKS`),
      data: trusted.has(x.id) ? "confidential" : "public",
      free,
    };
    const maxOutput = whole(env[`MAD_${up}_MAX_OUTPUT`], 8192);
    add(
      !eligible.has(x.id)
        ? "not_eligible"
        : !key
          ? "no_key"
          : !model
            ? "no_model"
            : // Names like openrouter/auto or gemini-flash-latest change their model, so results could not be repeated.
              /^openrouter\/|(^|[-/])latest$/.test(model)
              ? "bad_model"
              : !cost
                ? "no_price"
                : !free && !paid.has(`${x.id}:${model}`)
                  ? "paid_blocked"
                  : !free && !hasLimit
                    ? "no_limit"
                    : null,
      model,
      () => ({
        ...off,
        model: model!,
        dailyRequests: free ? whole(env[`MAD_${up}_DAILY_REQUESTS`], 50) : null,
        can: { vision: env[`MAD_${up}_VISION`] === "yes", pdf: false, tools: true },
        price: cost!,
        maxOutput,
        contextTokens: whole(env[`MAD_${up}_CONTEXT`], 128_000),
        monthUsd: usd(env[`MAD_${up}_MONTHLY_USD`]),
        call: openAiCompatible({
          url: x.url,
          dialect: x.id,
          key: key!,
          model: model!,
          price: cost!,
          maxOutput,
          timeoutMs,
          free,
          mayKeep: isInvented(env),
        }),
      }),
      off,
    );
  }
  return { ready, states };
}

/** The first choice per kind of work. MAD_ROUTE_<KIND> replaces a line once benchmark results speak for it. */
export const DEFAULT_ROUTES: Record<RouteKind, EngineId[]> = {
  extract: ["ollama", "groq", "gemini", "openrouter", "openai", "anthropic"],
  // Drawings stay on our own machine as soon as a local model has been approved for them.
  vision: ["ollama", "anthropic", "gemini", "openai", "openrouter", "groq"],
  reasoning: ["anthropic", "gemini", "openai", "openrouter", "groq", "ollama"],
  review: ["anthropic", "gemini", "openai", "openrouter", "groq", "ollama"],
};
export function routes(env: Env): Record<RouteKind, EngineId[]> {
  const out = { ...DEFAULT_ROUTES };
  for (const k of ROUTE_KINDS) {
    const own = words(env[`MAD_ROUTE_${k.toUpperCase()}`]).filter((x): x is EngineId =>
      DEFAULT_ROUTES.review.includes(x as EngineId),
    );
    if (own.length) out[k] = own;
  }
  return out;
}

export type Gateway = {
  engines: Engine[];
  routes: Record<RouteKind, EngineId[]>;
};
export const engineKey = (e: Engine) => `${e.id}:${e.model}`;

/**
 * The engines that may do this work, best first. Data class and approval are hard limits: when nothing fits, the
 * list is empty and the work stops, it is never sent to an engine that is not allowed to see it.
 */
export function candidates(
  g: Gateway,
  want: { kind: RouteKind; data: DataClass; vision: boolean; pdf: boolean; avoid?: string[] },
): Engine[] {
  const fit = g.routes[want.kind].flatMap((id) =>
    g.engines.filter(
      (e) =>
        e.id === id &&
        e.approved.includes(want.kind) &&
        RANK[e.data] >= RANK[want.data] &&
        e.can.tools &&
        (!want.vision || e.can.vision) &&
        (!want.pdf || e.can.pdf),
    ),
  );
  // A check is worth more from another model than the one that did the work, if there is one.
  const others = fit.filter((e) => !want.avoid?.includes(engineKey(e)));
  return [...others, ...fit.filter((e) => !others.includes(e))];
}

/** An upper estimate of the tokens, on the high side: Arabic text needs more tokens per letter than English. */
export function estimateTokens(req: ModelRequest) {
  let n = 0;
  const walk = (v: unknown): void => {
    if (typeof v === "string") n += v.length / 2;
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const b = v as { type?: string; source?: { data: string } };
      if (b.type === "image") n += 5000;
      else if (b.type === "document") n += pdfPages(b.source!.data) * 5000;
      else Object.values(v).forEach(walk);
    }
  };
  walk(req.system);
  walk(req.messages);
  walk(req.tools ?? []);
  return Math.ceil(n);
}
function pdfPages(data: string) {
  const found = atob(data).match(/\/Type\s*\/Page(?![a-z])/gi)?.length;
  // Compressed files hide their page list; twenty is more than an apartment's drawing set usually has.
  return found || 20;
}
/** The most a call can cost, set aside before it is made. */
export const highestCost = (e: Engine, req: ModelRequest) =>
  costOf(
    { input: 0, cacheWrite: estimateTokens(req), cacheRead: 0, output: e.maxOutput },
    { ...e.price, cacheWrite: Math.max(e.price.input, e.price.cacheWrite) },
  );
