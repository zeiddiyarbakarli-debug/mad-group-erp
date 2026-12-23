import type Anthropic from "@anthropic-ai/sdk";
import { costOf, EngineError, type CallModel, type ModelRequest, type Price } from "./types";

/**
 * Engines without an SDK of their own here: Ollama on our own machine, and services with an OpenAI-compatible
 * address (OpenRouter, OpenAI).
 */
type Block = { type: string; [k: string]: unknown };
type Part = { text?: string; image?: { mime: string; data: string } };
type Turn =
  | { role: "user"; parts: Part[] }
  | { role: "assistant"; text: string; calls: { id: string; name: string; input: unknown }[] }
  | { role: "tool"; id: string; text: string };

/** Flattens the stored blocks. Reasoning blocks belong to the model that wrote them and are left out. */
export function toTurns(messages: ModelRequest["messages"]): Turn[] {
  const out: Turn[] = [];
  const part = (b: Block): Part => {
    if (b.type === "text") return { text: b["text"] as string };
    if (b.type === "image") {
      const s = b["source"] as { media_type: string; data: string };
      return { image: { mime: s.media_type, data: s.data } };
    }
    throw new EngineError("request", false, `This engine cannot read ${b.type}`);
  };
  for (const m of messages) {
    const blocks = (
      typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content
    ) as Block[];
    if (m.role === "assistant") {
      out.push({
        role: "assistant",
        text: blocks.flatMap((b) => (b.type === "text" ? [b["text"] as string] : [])).join("\n"),
        calls: blocks.flatMap((b) =>
          b.type === "tool_use"
            ? [{ id: b["id"] as string, name: b["name"] as string, input: b["input"] }]
            : [],
        ),
      });
      continue;
    }
    const after: Part[] = [];
    for (const b of blocks) {
      if (b.type !== "tool_result") {
        after.push(part(b));
        continue;
      }
      const content = b["content"];
      let text = typeof content === "string" ? content : "";
      if (Array.isArray(content)) {
        // Tool answers can only be text here, so a picture follows as a message of its own.
        after.push(...(content as Block[]).map(part));
        text = "The drawing follows.";
      }
      out.push({
        role: "tool",
        id: b["tool_use_id"] as string,
        text: b["is_error"] ? `Error: ${text}` : text,
      });
    }
    if (after.length) out.push({ role: "user", parts: after });
  }
  return out;
}

const reply = (
  text: string,
  calls: { id: string; name: string; input: unknown }[],
  stop: string,
) => ({
  content: [
    ...(text ? [{ type: "text", text }] : []),
    ...calls.map((c) => ({ type: "tool_use", ...c })),
  ] as Anthropic.Beta.BetaContentBlock[],
  stop: calls.length && stop === "end_turn" ? "tool_use" : stop,
});

async function post(url: string, body: unknown, headers: Record<string, string>, ms: number) {
  const send = async () => {
    try {
      return await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ms),
        // A redirect could carry a drawing to another host.
        redirect: "error",
      });
    } catch {
      throw new EngineError("provider", true, "unreachable or too slow", true);
    }
  };
  let res = await send();
  // Refused before any work was done: one more try, never more.
  if (res.status === 429 || res.status >= 500) {
    await new Promise((done) => setTimeout(done, 1500));
    res = await send();
  }
  if (res.ok) {
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch {
      throw new EngineError("provider", true, "unreadable answer", true);
    }
  }
  const s = res.status;
  if (s === 401 || s === 403) throw new EngineError("key", false);
  if (s === 402) throw new EngineError("credit", false);
  if (s === 429) throw new EngineError("rate", true);
  // OpenRouter answers 404 when no provider meets the data policy. Never retried with a weaker policy.
  if (s === 404) throw new EngineError("policy", false);
  throw new EngineError(s >= 500 ? "provider" : "request", s >= 500);
}

/** Ollama's own address, because the compatible one cannot set the context size and would cut long input silently. */
export function ollama(o: {
  url: string;
  model: string;
  contextTokens: number;
  maxOutput: number;
  timeoutMs: number;
}): CallModel {
  return async (req) => {
    const messages = [
      { role: "system", content: req.system },
      ...toTurns(req.messages).map((t) => {
        if (t.role === "tool") return { role: "tool", content: t.text };
        if (t.role === "assistant")
          return {
            role: "assistant",
            content: t.text,
            ...(t.calls.length
              ? {
                  tool_calls: t.calls.map((c) => ({
                    function: { name: c.name, arguments: c.input },
                  })),
                }
              : {}),
          };
        const images = t.parts.flatMap((p) => (p.image ? [p.image.data] : []));
        return {
          role: "user",
          content: t.parts.flatMap((p) => (p.text ? [p.text] : [])).join("\n") || "The drawing.",
          ...(images.length ? { images } : {}),
        };
      }),
    ];
    const r = await post(
      new URL("/api/chat", o.url).href,
      {
        model: o.model,
        messages,
        stream: false,
        options: { num_ctx: o.contextTokens, num_predict: o.maxOutput, temperature: 0, seed: 7 },
        ...(req.schema ? { format: req.schema } : {}),
        ...(req.tools
          ? {
              tools: req.tools.map((t) => ({
                type: "function",
                function: {
                  name: t.name,
                  description: t.description,
                  parameters: t.input_schema,
                },
              })),
            }
          : {}),
      },
      {},
      o.timeoutMs,
    );
    const m = (r["message"] ?? {}) as {
      content?: string;
      tool_calls?: { function: { name: string; arguments: unknown } }[];
    };
    const usage = {
      input: Number(r["prompt_eval_count"] ?? 0),
      cacheWrite: 0,
      cacheRead: 0,
      output: Number(r["eval_count"] ?? 0),
    };
    return {
      ...reply(
        m.content ?? "",
        (m.tool_calls ?? []).map((c) => ({
          id: `call_${crypto.randomUUID()}`,
          name: c.function.name,
          input: c.function.arguments,
        })),
        r["done_reason"] === "length" ? "max_tokens" : "end_turn",
      ),
      model: String(r["model"] ?? o.model),
      usage,
      cost: 0,
    };
  };
}

export function openAiCompatible(o: {
  url: string;
  key: string;
  model: string;
  price: Price;
  maxOutput: number;
  timeoutMs: number;
  /** OpenRouter: only providers that neither store nor train on the request, and no silent change of provider. */
  strictPrivacy: boolean;
}): CallModel {
  return async (req) => {
    const messages = [
      { role: "system", content: req.system },
      ...toTurns(req.messages).map((t) => {
        if (t.role === "tool") return { role: "tool", tool_call_id: t.id, content: t.text };
        if (t.role === "assistant")
          return {
            role: "assistant",
            content: t.text || null,
            ...(t.calls.length
              ? {
                  tool_calls: t.calls.map((c) => ({
                    id: c.id,
                    type: "function",
                    function: { name: c.name, arguments: JSON.stringify(c.input) },
                  })),
                }
              : {}),
          };
        return {
          role: "user",
          content: t.parts.map((p) =>
            p.image
              ? {
                  type: "image_url",
                  image_url: { url: `data:${p.image.mime};base64,${p.image.data}` },
                }
              : { type: "text", text: p.text },
          ),
        };
      }),
    ];
    const r = await post(
      `${o.url}/chat/completions`,
      {
        model: o.model,
        messages,
        ...(o.strictPrivacy
          ? {
              max_tokens: o.maxOutput,
              provider: { data_collection: "deny", zdr: true, require_parameters: true },
              usage: { include: true },
            }
          : { max_completion_tokens: o.maxOutput, store: false }),
        ...(req.schema
          ? {
              response_format: {
                type: "json_schema",
                json_schema: { name: "result", strict: true, schema: req.schema },
              },
            }
          : {}),
        ...(req.tools
          ? {
              tools: req.tools.map((t) => ({
                type: "function",
                function: {
                  name: t.name,
                  description: t.description,
                  parameters: t.input_schema,
                },
              })),
            }
          : {}),
      },
      { authorization: `Bearer ${o.key}` },
      o.timeoutMs,
    );
    const choice = (r["choices"] as Record<string, unknown>[] | undefined)?.[0];
    if (!choice) throw new EngineError("provider", true, "empty answer");
    const m = choice["message"] as {
      content?: string | null;
      refusal?: string | null;
      tool_calls?: { id: string; function: { name: string; arguments: string } }[];
    };
    const u = (r["usage"] ?? {}) as {
      prompt_tokens?: number;
      completion_tokens?: number;
      cost?: number;
      prompt_tokens_details?: { cached_tokens?: number };
    };
    const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
    const usage = {
      input: (u.prompt_tokens ?? 0) - cached,
      cacheWrite: 0,
      cacheRead: cached,
      output: u.completion_tokens ?? 0,
    };
    const calls = (m.tool_calls ?? []).map((c) => {
      let input: unknown;
      try {
        input = JSON.parse(c.function.arguments);
      } catch {
        // The tool's own check refuses it and tells the model why.
        input = { INVALID_JSON: c.function.arguments.slice(0, 500) };
      }
      return { id: c.id, name: c.function.name, input };
    });
    const finish = String(choice["finish_reason"]);
    const stop =
      m.refusal || finish === "content_filter"
        ? "refusal"
        : finish === "length"
          ? "max_tokens"
          : "end_turn";
    const provider = r["provider"] ? ` via ${String(r["provider"])}` : "";
    return {
      ...reply(m.content ?? "", calls, stop),
      model: `${String(r["model"] ?? o.model)}${provider}`.slice(0, 80),
      usage,
      cost: Math.max(costOf(usage, o.price), Number(u.cost ?? 0)),
    };
  };
}
