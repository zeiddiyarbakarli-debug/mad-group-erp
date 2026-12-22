import Anthropic from "@anthropic-ai/sdk";

/** The only file that talks to the AI provider. The key exists on the server alone. */
export const MODEL = "claude-opus-5-6";
/** USD per million tokens, from the provider's price list, read on 2026-12-22. */
const PRICE = { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 };
/** A request declined by a safety filter can be answered by an older model. This covers the dearest of them. */
const FALLBACK_PRICE = { input: 5, cacheWrite: 6.25, cacheRead: 0.5, output: 25 };

export type ModelRequest = {
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools?: Anthropic.Beta.BetaTool[];
  schema?: Record<string, unknown>;
};
export type ModelReply = {
  content: Anthropic.Beta.BetaContentBlock[];
  model: string;
  stop: string | null;
  usage: { input: number; cacheWrite: number; cacheRead: number; output: number };
  cost: number;
};
export type CallModel = (req: ModelRequest) => Promise<ModelReply>;

export function costOf(u: ModelReply["usage"], model = MODEL) {
  const p = model === MODEL ? PRICE : FALLBACK_PRICE;
  return (
    (u.input * p.input +
      u.cacheWrite * p.cacheWrite +
      u.cacheRead * p.cacheRead +
      u.output * p.output) /
    1e6
  );
}

export const callClaude: CallModel = async (req) => {
  const client = new Anthropic({ maxRetries: 1, timeout: 5 * 60_000 });
  const reply = await client.beta.messages
    .stream({
      model: MODEL,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 32000,
      cache_control: { type: "ephemeral" },
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        ...(req.schema ? { format: { type: "json_schema", schema: req.schema } } : {}),
      },
      system: req.system,
      messages: req.messages,
      ...(req.tools ? { tools: req.tools } : {}),
    })
    .finalMessage();
  const usage = {
    input: reply.usage.input_tokens,
    cacheWrite: reply.usage.cache_creation_input_tokens ?? 0,
    cacheRead: reply.usage.cache_read_input_tokens ?? 0,
    output: reply.usage.output_tokens,
  };
  return {
    content: reply.content,
    model: reply.model,
    stop: reply.stop_reason,
    usage,
    cost: costOf(usage, reply.model),
  };
};

/** A short code for the screen; provider messages can contain account details. */
export function modelProblem(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return "key";
  if (e instanceof Anthropic.RateLimitError) return "rate";
  if (e instanceof Anthropic.BadRequestError)
    return /credit balance/i.test(e.message) ? "credit" : "request";
  if (e instanceof Anthropic.APIError) return "provider";
  return "internal";
}
