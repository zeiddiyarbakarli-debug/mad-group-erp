import Anthropic from "@anthropic-ai/sdk";
import { costOf, EngineError, type CallModel, type Price } from "./types";

export const CLAUDE = "claude-opus-5-6";
/** USD per million tokens, from the provider's price list, read on 2026-12-22. */
const PRICE: Price = { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 };
/** A request declined by a safety filter can be answered by an older model. This covers the dearest of them. */
export const CLAUDE_MAX_PRICE: Price = { input: 5, cacheWrite: 6.25, cacheRead: 0.5, output: 25 };
export const CLAUDE_MAX_OUTPUT = 32000;

export const claude =
  (o: { key: string; timeoutMs: number }): CallModel =>
  async (req, signal) => {
    // No retry here: the SDK would also repeat a call whose connection broke, which may already have been charged.
    const client = new Anthropic({ apiKey: o.key, maxRetries: 0, timeout: o.timeoutMs });
    try {
      const reply = await client.beta.messages
        .stream(
          {
            model: CLAUDE,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            max_tokens: CLAUDE_MAX_OUTPUT,
            cache_control: { type: "ephemeral" },
            thinking: { type: "adaptive" },
            output_config: {
              effort: "medium",
              ...(req.schema ? { format: { type: "json_schema", schema: req.schema } } : {}),
            },
            system: req.system,
            messages: req.messages,
            ...(req.tools ? { tools: req.tools } : {}),
          },
          { signal },
        )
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
        cost: costOf(usage, reply.model === CLAUDE ? PRICE : CLAUDE_MAX_PRICE),
      };
    } catch (e) {
      if (
        e instanceof Anthropic.AuthenticationError ||
        e instanceof Anthropic.PermissionDeniedError
      )
        throw new EngineError("key", false);
      if (e instanceof Anthropic.RateLimitError) throw new EngineError("rate", true);
      if (e instanceof Anthropic.BadRequestError)
        throw new EngineError(/credit balance/i.test(e.message) ? "credit" : "request", false);
      if (e instanceof Anthropic.APIError)
        throw new EngineError("provider", true, "provider", e.status !== 503 && e.status !== 529);
      // Also a structured answer the SDK could not read: it was made, so it was charged.
      throw new EngineError("provider", true, "unreadable answer", true);
    }
  };
