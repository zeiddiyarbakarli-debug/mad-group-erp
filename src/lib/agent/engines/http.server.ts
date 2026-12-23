import type Anthropic from "@anthropic-ai/sdk";
import { costOf, EngineError, type CallModel, type ModelRequest, type Price } from "./types";

/**
 * Engines without an SDK of their own here: Ollama on our own machine, and services with an OpenAI-compatible
 * address (OpenRouter, OpenAI, Gemini, Groq).
 */
type Block = { type: string; [k: string]: unknown };
type Part = { text?: string; image?: { mime: string; data: string } };
/** `extra` is what Gemini wants back unchanged with the same call: its signed reasoning. */
type Call = { id: string; name: string; input: unknown; extra?: unknown };
type Turn =
  | { role: "user"; parts: Part[] }
  | { role: "assistant"; text: string; calls: Call[] }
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
            ? [
                {
                  id: b["id"] as string,
                  name: b["name"] as string,
                  input: b["input"],
                  ...(b["extra"] ? { extra: b["extra"] } : {}),
                },
              ]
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

const reply = (text: string, calls: Call[], stop: string) => ({
  content: [
    ...(text ? [{ type: "text", text }] : []),
    ...calls.map((c) => ({ type: "tool_use", ...c })),
  ] as Anthropic.Beta.BetaContentBlock[],
  stop: calls.length && stop === "end_turn" ? "tool_use" : stop,
});

async function post(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  ms: number,
  stop?: AbortSignal,
) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.any([AbortSignal.timeout(ms), ...(stop ? [stop] : [])]),
      // A redirect could carry a drawing to another host.
      redirect: "error",
      // Bun gives up after five silent minutes, whatever the signal says. A local model can think longer.
      ...({ timeout: false } as object),
    });
  } catch {
    throw new EngineError("provider", true, "unreachable or too slow", true);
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
  if (s === 429) {
    // Per minute: try again soon. Per day: only the next day helps.
    const text = await res.text().catch(() => "");
    const daily = /per[ -_]?day|daily/i.test(text) || Number(res.headers.get("retry-after")) > 3600;
    throw daily ? new EngineError("quota", false) : new EngineError("rate", true);
  }
  // OpenRouter answers 404 when no provider meets the data policy. Never retried with a weaker policy.
  if (s === 404) throw new EngineError("policy", false);
  if (s < 500) {
    // Google answers 400, not 401, to a wrong key.
    const text = await res.text().catch(() => "");
    throw new EngineError(/API[ _]key/i.test(text) ? "key" : "request", false);
  }
  // 503 and 529 mean the work was refused. Any other server error can come after the work, and after the charge.
  // Nothing is repeated here: the queue tries again later, and never on its own after a possible charge.
  throw new EngineError("provider", true, "provider", s !== 503 && s !== 529);
}

/** Ollama's own address, because the compatible one cannot set the context size and would cut long input silently. */
export function ollama(o: {
  url: string;
  model: string;
  contextTokens: number;
  maxOutput: number;
  timeoutMs: number;
}): CallModel {
  return async (req, abort) => {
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
    const ask = (attempt: number) =>
      post(
        new URL("/api/chat", o.url).href,
        {
          model: o.model,
          messages,
          stream: false,
          options: {
            num_ctx: o.contextTokens,
            num_predict: o.maxOutput,
            temperature: attempt * 0.3,
            seed: 7 + attempt,
          },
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
        abort,
      );
    // Ollama answers 500 when the model writes a tool call it cannot parse. The same settings give the same words
    // again, so the next tries differ. It is our own machine: nothing is charged.
    let r: Record<string, unknown> | null = null;
    for (let attempt = 0; !r; attempt++)
      try {
        r = await ask(attempt);
      } catch (e) {
        if (attempt >= 2 || !(e instanceof EngineError) || e.message !== "provider") throw e;
      }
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
  /** A free offer. OpenRouter is also told to refuse any company that would charge for the request. */
  free?: boolean;
  /** Invented test data only: also companies that keep the request. Most free offers do. */
  mayKeep?: boolean;
  /** Where the services differ. OpenRouter: only providers that neither store nor train on the request. */
  dialect: "openrouter" | "openai" | "gemini" | "groq";
}): CallModel {
  return async (req, abort) => {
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
                    ...(c.extra ? { extra_content: c.extra } : {}),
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
        ...(o.dialect === "openrouter"
          ? {
              max_tokens: o.maxOutput,
              provider: {
                ...(o.mayKeep ? {} : { data_collection: "deny", zdr: true }),
                require_parameters: true,
                ...(o.free ? { max_price: { prompt: 0, completion: 0 } } : {}),
              },
              usage: { include: true },
            }
          : o.dialect === "gemini"
            ? { max_tokens: o.maxOutput }
            : { max_completion_tokens: o.maxOutput }),
        ...(o.dialect === "openai" ? { store: false } : {}),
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
      abort,
    );
    const choice = (r["choices"] as Record<string, unknown>[] | undefined)?.[0];
    if (!choice) throw new EngineError("provider", true, "empty answer", true);
    const m = choice["message"] as {
      content?: string | null;
      refusal?: string | null;
      tool_calls?: {
        id: string;
        function: { name: string; arguments: string };
        extra_content?: unknown;
      }[];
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
      return {
        id: c.id || `call_${crypto.randomUUID()}`,
        name: c.function.name,
        input,
        ...(c.extra_content ? { extra: c.extra_content } : {}),
      };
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
