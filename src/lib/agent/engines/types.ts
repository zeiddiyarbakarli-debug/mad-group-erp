import type Anthropic from "@anthropic-ai/sdk";

/**
 * The one shape every engine takes and returns. Conversations are stored in Anthropic's block format, because it
 * is the most detailed; the other engines translate from and to it.
 */
export type ModelRequest = {
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools?: Anthropic.Beta.BetaTool[];
  schema?: Record<string, unknown>;
};
export type Usage = { input: number; cacheWrite: number; cacheRead: number; output: number };
export type ModelReply = {
  content: Anthropic.Beta.BetaContentBlock[];
  /** The model that really answered, and behind a gateway also the company that ran it. */
  model: string;
  stop: string | null;
  usage: Usage;
  cost: number;
};
/** The signal ends the call when the owner stops the run. */
export type CallModel = (req: ModelRequest, signal?: AbortSignal) => Promise<ModelReply>;

/** What a request contains. Everything taken from a Studio file is confidential. */
export type DataClass = "public" | "internal" | "confidential";
/** The kind of work, which decides the order of engines. */
export type RouteKind = "extract" | "reasoning" | "vision" | "review";
export const ROUTE_KINDS: RouteKind[] = ["extract", "reasoning", "vision", "review"];
export type EngineId = "anthropic" | "ollama" | "openrouter" | "openai" | "gemini" | "groq";
export type Price = { input: number; cacheWrite: number; cacheRead: number; output: number };

export type Engine = {
  id: EngineId;
  model: string;
  place: "local" | "external";
  /** Costs nothing: our own machine, or a free offer. Work begun on a free engine never moves to a paid one. */
  free: boolean;
  /** Requests a day (UTC), so a free allowance is not run into blindly. Null for our own machine. */
  dailyRequests: number | null;
  can: { vision: boolean; pdf: boolean; tools: boolean };
  /** USD per million tokens. Zero for a model on our own machine. */
  price: Price;
  maxOutput: number;
  contextTokens: number;
  /** The kinds of work it was approved for, after a benchmark. */
  approved: RouteKind[];
  /** The most sensitive data it may receive. */
  data: DataClass;
  /** Its own monthly limit in USD; null means only the general limit. */
  monthUsd: number | null;
  call: CallModel;
};

/**
 * Short codes for the screen: provider messages can contain account details.
 * quota: the allowance of the day is used up, so trying again soon is useless.
 */
export type Problem =
  "key" | "credit" | "rate" | "quota" | "request" | "provider" | "policy" | "internal";
export class EngineError extends Error {
  constructor(
    readonly problem: Problem,
    /** Another try, here or elsewhere, can succeed. */
    readonly passing: boolean,
    message: string = problem,
    /** The connection broke after sending, so the provider may still charge for the call. */
    readonly maybeBilled = false,
  ) {
    super(message);
  }
}
export const costOf = (u: Usage, p: Price) =>
  (u.input * p.input +
    u.cacheWrite * p.cacheWrite +
    u.cacheRead * p.cacheRead +
    u.output * p.output) /
  1e6;
