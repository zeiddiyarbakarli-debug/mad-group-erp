import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ollama, openAiCompatible } from "@/lib/agent/engines/http.server";
import type { ModelRequest } from "@/lib/agent/engines/types";
import {
  candidates,
  engines,
  estimateTokens,
  highestCost,
  isPrivateAddress,
  price,
  routes,
} from "@/lib/agent/gateway.server";
import { lower } from "@/lib/agent/worker";
import { clashes } from "@/lib/engineer/clash";
import type { Item, Plan } from "@/lib/engineer/plan";

/* A stand-in service on this machine. No real provider is called, so this proves our side of the format only. */
let server: Server;
let url = "";
let answers: { status?: number; body: unknown }[] = [];
let got: { path: string; auth: string | undefined; body: Record<string, unknown> }[] = [];
beforeAll(async () => {
  server = createServer((q, r) => {
    let text = "";
    q.on("data", (d) => (text += d));
    q.on("end", () => {
      got.push({ path: q.url!, auth: q.headers.authorization, body: JSON.parse(text) });
      const a = answers.shift() ?? { status: 500, body: {} };
      r.writeHead(a.status ?? 200, { "content-type": "application/json", location: "/elsewhere" });
      r.end(typeof a.body === "string" ? a.body : JSON.stringify(a.body));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => void server.close());
beforeEach(() => {
  answers = [];
  got = [];
});

const conversation: ModelRequest = {
  system: "S",
  tools: [{ name: "look", description: "d", input_schema: { type: "object" } }],
  messages: [
    { role: "user", content: "go" },
    {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "private", signature: "x" },
        { type: "tool_use", id: "c1", name: "look", input: { a: 1 } },
        { type: "tool_use", id: "c2", name: "look", input: {} },
      ],
    },
    {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "c1",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } },
          ],
        },
        { type: "tool_result", tool_use_id: "c2", content: "no such thing", is_error: true },
      ],
    },
  ],
};
const compatible = (over = {}) =>
  openAiCompatible({
    url,
    key: "k",
    model: "vendor/model",
    price: price("1/2")!,
    maxOutput: 100,
    timeoutMs: 2000,
    dialect: "openrouter" as const,
    ...over,
  });
const answer = (message: unknown, finish_reason = "stop", extra = {}) => ({
  body: {
    model: "vendor/model-2026",
    provider: "SomeHost",
    choices: [{ message, finish_reason }],
    usage: { prompt_tokens: 1000, completion_tokens: 100 },
    ...extra,
  },
});

describe("engine formats", () => {
  it("translates a conversation with tools and pictures, and asks for private handling", async () => {
    answers = [
      answer(
        { content: null, tool_calls: [{ id: "n1", function: { name: "look", arguments: "{}" } }] },
        "tool_calls",
      ),
    ];
    const r = await compatible()(conversation);
    const sent = got[0]!.body;
    expect((sent["messages"] as { role: string }[]).map((m) => m.role)).toEqual([
      "system",
      "user",
      "assistant",
      "tool",
      "tool",
      "user",
    ]);
    expect(JSON.stringify(sent)).toContain("data:image/png;base64,QUJD");
    expect(JSON.stringify(sent)).toContain("Error: no such thing");
    expect(JSON.stringify(sent)).not.toContain("private");
    expect(sent["provider"]).toEqual({
      data_collection: "deny",
      zdr: true,
      require_parameters: true,
    });
    expect(got[0]!.auth).toBe("Bearer k");
    expect(r).toMatchObject({
      stop: "tool_use",
      model: "vendor/model-2026 via SomeHost",
      content: [{ type: "tool_use", id: "n1", name: "look", input: {} }],
    });
    expect(r.cost).toBeCloseTo(0.0012);
  });

  it("marks cut-off, declined and unreadable answers", async () => {
    answers = [
      answer({ content: "half" }, "length"),
      answer({ content: "", refusal: "no" }),
      answer({ tool_calls: [{ id: "a", function: { name: "look", arguments: "{bad" } }] }),
    ];
    const call = compatible();
    expect((await call(conversation)).stop).toBe("max_tokens");
    expect((await call(conversation)).stop).toBe("refusal");
    expect((await call(conversation)).content[0]).toMatchObject({
      input: { INVALID_JSON: "{bad" },
    });
  });

  it("does not keep the request at OpenAI and uses the higher of both cost figures", async () => {
    answers = [answer({ content: "x" }, "stop", { usage: { cost: 7 } })];
    const r = await compatible({ dialect: "openai" })(conversation);
    expect(got[0]!.body).toMatchObject({ store: false });
    expect(got[0]!.body).not.toHaveProperty("provider");
    expect(r.cost).toBe(7);
  });

  it("names the problem, repeats nothing by itself, says what may have been charged, and never follows a redirect", async () => {
    const one = async (...list: typeof answers) => {
      answers = list;
      got = [];
      const e = await compatible()(conversation).catch((x) => x);
      return [e.problem, e.passing, e.maybeBilled, got.length];
    };
    expect(await one({ status: 401, body: {} })).toEqual(["key", false, false, 1]);
    expect(await one({ status: 402, body: {} })).toEqual(["credit", false, false, 1]);
    expect(await one({ status: 404, body: {} })).toEqual(["policy", false, false, 1]);
    expect(await one({ status: 400, body: {} })).toEqual(["request", false, false, 1]);
    const google = [{ error: { code: 400, message: "Please pass a valid API key" } }];
    expect(await one({ status: 400, body: google })).toEqual(["key", false, false, 1]);
    expect(await one({ status: 429, body: {} })).toEqual(["rate", true, false, 1]);
    expect(await one({ status: 503, body: {} })).toEqual(["provider", true, false, 1]);
    // A server error can come after the work was done.
    expect(await one({ status: 500, body: {} })).toEqual(["provider", true, true, 1]);
    expect(await one({ status: 200, body: { choices: [] } })).toEqual(["provider", true, true, 1]);
    expect(await one({ status: 200, body: "not json" })).toEqual(["provider", true, true, 1]);
    expect(await one({ status: 307, body: {} })).toEqual(["provider", true, true, 1]);
  }, 10_000);

  it("speaks to Gemini and Groq in their own way, and returns Gemini's signature with the call", async () => {
    const extra_content = { google: { thought_signature: "s1" } };
    const calls = [{ id: "a", function: { name: "look", arguments: "{}" }, extra_content }];
    answers = [answer({ tool_calls: calls }), answer({ content: "x" }), answer({ content: "x" })];
    const gemini = compatible({ dialect: "gemini" });
    const first = await gemini(conversation);
    await gemini({
      ...conversation,
      messages: [
        { role: "user", content: "go" },
        { role: "assistant", content: first.content as never },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: "ok" }] },
      ],
    });
    expect(got[0]!.body).toMatchObject({ max_tokens: 100 });
    for (const k of ["store", "provider"]) expect(got[0]!.body).not.toHaveProperty(k);
    expect(got[1]!.body["messages"]).toMatchObject([
      {},
      {},
      { tool_calls: [{ id: "a", extra_content }] },
      { tool_call_id: "a" },
    ]);
    await compatible({ dialect: "groq" })(conversation);
    expect(got[2]!.body).toMatchObject({ max_completion_tokens: 100 });
    expect(got[2]!.body).not.toHaveProperty("store");
  });

  it("tells OpenRouter to refuse paid companies, and asks for private handling except for invented data", async () => {
    answers = [answer({ content: "x" }), answer({ content: "x" })];
    await compatible({ free: true })(conversation);
    await compatible({ free: true, mayKeep: true })(conversation);
    const max_price = { prompt: 0, completion: 0 };
    expect(got[0]!.body["provider"]).toMatchObject({
      zdr: true,
      data_collection: "deny",
      max_price,
    });
    expect(got[1]!.body["provider"]).toEqual({ require_parameters: true, max_price });
  });

  it("tells a used-up day from a busy minute", async () => {
    const day = { error: { message: "Rate limit exceeded: free-models-per-day" } };
    answers = [{ status: 429, body: day }];
    const e = await compatible()(conversation).catch((x) => x);
    expect([e.problem, e.passing]).toEqual(["quota", false]);
  });

  it("ends a call when the owner stops the run", async () => {
    const stop = new AbortController();
    stop.abort();
    const e = await compatible()(conversation, stop.signal).catch((x) => x);
    expect(e.problem).toBe("provider");
  });

  it("gives a local model its context size, and costs nothing", async () => {
    answers = [
      {
        body: {
          model: "qwen3-vl:4b",
          message: {
            content: "",
            tool_calls: [{ function: { name: "look", arguments: { b: 2 } } }],
          },
          done_reason: "stop",
          prompt_eval_count: 50,
          eval_count: 5,
        },
      },
    ];
    const r = await ollama({
      url,
      model: "qwen3-vl:4b",
      contextTokens: 9000,
      maxOutput: 700,
      timeoutMs: 2000,
    })(conversation);
    expect(got[0]!.path).toBe("/api/chat");
    expect(got[0]!.body).toMatchObject({
      stream: false,
      options: { num_ctx: 9000, num_predict: 700 },
    });
    expect((got[0]!.body["messages"] as Record<string, unknown>[]).at(-1)).toMatchObject({
      images: ["QUJD"],
    });
    expect(r).toMatchObject({
      stop: "tool_use",
      cost: 0,
      usage: { input: 50, output: 5 },
      content: [{ name: "look", input: { b: 2 } }],
    });
  });
  it("asks Ollama again with other settings when it could not parse its own tool call", async () => {
    const broken = { status: 500, body: { error: "parse" } };
    answers = [broken, { body: { model: "m", message: { content: "ok" }, done_reason: "stop" } }];
    const engine = ollama({ url, model: "m", contextTokens: 9, maxOutput: 9, timeoutMs: 2000 });
    expect((await engine(conversation)).stop).toBe("end_turn");
    const seeds = got.map((x) => (x.body["options"] as { seed: number }).seed);
    expect(new Set(seeds.slice(-2)).size).toBe(2);
    answers = [broken, broken, broken];
    await expect(engine(conversation)).rejects.toMatchObject({ problem: "provider" });
  });
});

describe("gateway", () => {
  const FULL = {
    MAD_PAID_APPROVED:
      "anthropic:claude-opus-5-6 openrouter:vendor/model openai:some-model gemini:gemini-some-model groq:vendor/some-model",
    MAD_ELIGIBLE_ENGINES: "anthropic openrouter openai gemini groq",
    GEMINI_API_KEY: "d",
    MAD_GEMINI_MODEL: "gemini-some-model",
    MAD_GEMINI_PRICE: "1/4",
    GROQ_API_KEY: "e",
    MAD_GROQ_MODEL: "vendor/some-model",
    MAD_GROQ_PRICE: "1/4",
    ANTHROPIC_API_KEY: "a",
    MAD_AGENT_MONTHLY_USD: "20",
    MAD_OLLAMA_URL: "http://10.0.0.5:11434",
    MAD_OLLAMA_MODEL: "qwen3-vl:4b",
    MAD_OLLAMA_TASKS: "vision,review",
    OPENROUTER_API_KEY: "b",
    MAD_OPENROUTER_MODEL: "vendor/model",
    MAD_OPENROUTER_PRICE: "0/0",
    MAD_OPENROUTER_TASKS: "extract",
    OPENAI_API_KEY: "c",
    MAD_OPENAI_MODEL: "some-model",
    MAD_OPENAI_PRICE: "1/4",
    MAD_OPENAI_TASKS: "review",
    MAD_OPENAI_VISION: "yes",
  };
  const why = (env: Record<string, string>) =>
    Object.fromEntries(engines(env).states.map((s) => [s.id, s.why]));

  it("keeps an engine off until everything about it is stated", () => {
    const external = ["anthropic", "openrouter", "openai", "gemini", "groq"];
    const all = (v: string | null) => Object.fromEntries(external.map((x) => [x, v]));
    expect(why({})).toEqual({ ...all("not_eligible"), ollama: "no_model" });
    expect(why({ MAD_ELIGIBLE_ENGINES: external.join() })).toEqual({
      ...all("no_key"),
      ollama: "no_model",
    });
    expect(why(FULL)).toEqual({ ...all(null), ollama: null });
    // A key alone opens nothing: somebody has to confirm that the provider serves us.
    expect(why({ ...FULL, MAD_ELIGIBLE_ENGINES: "openai" })["anthropic"]).toBe("not_eligible");
    expect(why({ ...FULL, MAD_GEMINI_MODEL: "gemini-flash-latest" })["gemini"]).toBe("bad_model");
    expect(why({ ...FULL, MAD_AGENT_MONTHLY_USD: "" })).toMatchObject({
      anthropic: "no_limit",
      ollama: null,
      openai: "no_limit",
    });
    expect(why({ ...FULL, MAD_OPENAI_PRICE: "cheap" })["openai"]).toBe("no_price");
    expect(why({ ...FULL, MAD_OPENROUTER_MODEL: "openrouter/auto" })["openrouter"]).toBe(
      "bad_model",
    );
    expect(why({ ...FULL, MAD_OLLAMA_URL: "https://ollama.example.com" })["ollama"]).toBe(
      "bad_address",
    );
    // Nothing secret in what the screen receives.
    expect(JSON.stringify(engines(FULL).states)).not.toMatch(/API_KEY|10\.0\.0|"(a|b|c|d|e)"/);
  });

  it("blocks everything that costs money until that exact model is approved", () => {
    const { MAD_PAID_APPROVED: _none, ...free } = FULL;
    // Keys, prices, limits and eligibility are all there, and still nothing external opens.
    expect(why(free)).toEqual({
      ...{ anthropic: "paid_blocked", openrouter: "paid_blocked", openai: "paid_blocked" },
      ...{ gemini: "paid_blocked", groq: "paid_blocked", ollama: null },
    });
    expect(why({ ...free, MAD_PAID_APPROVED: "openai:other-model" })["openai"]).toBe(
      "paid_blocked",
    );
    expect(why({ ...free, MAD_PAID_APPROVED: "openai:some-model" })["openai"]).toBe(null);
    // A free model by name, but only with the price stated as zero.
    const own = { ...free, MAD_OPENROUTER_MODEL: "vendor/model:free" };
    expect(why(own)["openrouter"]).toBe(null);
    expect(why({ ...own, MAD_OPENROUTER_PRICE: "0/1" })["openrouter"]).toBe("paid_blocked");
    // At Gemini and Groq the account decides, so zero as a price is not enough.
    const zero = { ...free, MAD_GROQ_PRICE: "0/0", MAD_OPENAI_PRICE: "0/0" };
    expect(why(zero)).toMatchObject({ groq: "paid_blocked", openai: "paid_blocked" });
    expect(why({ ...zero, MAD_GROQ_ACCOUNT: "no-billing" })["groq"]).toBe(null);
    const e = engines(own).ready.find((x) => x.id === "openrouter")!;
    expect(e).toMatchObject({ free: true, dailyRequests: 50 });
    expect(highestCost(e, conversation)).toBe(0);
    // The database gets limits of zero as well, so it refuses to set any money aside.
    expect(lower(free)).toEqual({ month: 0, day: 0, project: 0, run: 0 });
    expect(lower(FULL)).toEqual({ month: 20 });
  });

  it("accepts only private addresses for a local model", () => {
    for (const ok of [
      "http://localhost:11434",
      "http://127.0.0.1",
      "http://192.168.1.4:1",
      "http://172.20.0.2",
      "http://[::1]:11434",
    ])
      expect(isPrivateAddress(ok)).toBe(true);
    for (const no of [
      "",
      "http://8.8.8.8",
      "http://172.32.0.1",
      "http://10.0.0.1.evil.com",
      "http://localhost.evil.com",
      "http://u:p@10.0.0.1",
      "file:///etc/passwd",
    ])
      expect(isPrivateAddress(no)).toBe(false);
  });

  it("sends confidential work only to engines approved for it", () => {
    const g = { engines: engines(FULL).ready, routes: routes(FULL) };
    const ids = (
      kind: "vision" | "extract" | "review",
      data: "confidential" | "public",
      over = {},
    ) => candidates(g, { kind, data, vision: false, pdf: false, ...over }).map((e) => e.id);
    expect(ids("extract", "confidential")).toEqual(["anthropic"]);
    expect(ids("extract", "public")).toEqual(["openrouter", "anthropic"]);
    expect(ids("vision", "confidential", { vision: true })).toEqual(["ollama", "anthropic"]);
    expect(ids("vision", "confidential", { vision: true, pdf: true })).toEqual(["anthropic"]);
    expect(ids("review", "confidential", { avoid: ["anthropic:claude-opus-5-6"] })).toEqual([
      "ollama",
      "anthropic",
    ]);
    const local = { ...FULL, MAD_CONFIDENTIAL_ENGINES: "" };
    const only = { engines: engines(local).ready, routes: routes(local) };
    const want = { data: "confidential", vision: false, pdf: false } as const;
    expect(candidates(only, { ...want, kind: "vision" }).map((e) => e.id)).toEqual(["ollama"]);
    expect(candidates(only, { ...want, kind: "reasoning" })).toEqual([]);
  });

  it("lets settings change the order of engines", () => {
    expect(routes({ MAD_ROUTE_REVIEW: "openai, nonsense anthropic" }).review).toEqual([
      "openai",
      "anthropic",
    ]);
  });

  it("estimates the highest cost on the high side", () => {
    const e = engines(FULL).ready.find((x) => x.id === "anthropic")!;
    const text = { system: "س".repeat(2000), messages: [] };
    expect(estimateTokens(text)).toBe(1000);
    // 1000 tokens written to the cache and a full answer, at the dearest price that can apply.
    expect(highestCost(e, text)).toBeCloseTo((1000 * 6.25 + 32000 * 25) / 1e6);
    const pdf = {
      system: "",
      messages: [
        {
          role: "user" as const,
          content: [
            {
              type: "document" as const,
              source: {
                type: "base64" as const,
                media_type: "application/pdf" as const,
                data: btoa("/Type /Page x /Type/Page y /Type /Pages"),
              },
            },
          ],
        },
      ],
    };
    expect(estimateTokens(pdf)).toBeGreaterThanOrEqual(10_000);
  });
});

describe("clashes between disciplines", () => {
  const item = (over: Partial<Item>): Item => ({
    id: "i",
    kind: "wardrobe",
    name: "خزانة",
    x: 2.5,
    y: 0.3,
    w: 1,
    d: 0.6,
    h: 2,
    z: 0,
    rot: 0,
    product: null,
    color: null,
    ...over,
  });
  const plan = (items: Item[], kind: "door" | "window" = "door"): Plan => ({
    v: 1,
    rooms: [
      {
        id: "r",
        name: "غرفة",
        kind: "custom",
        height: 3,
        pts: [
          [0, 0],
          [5, 0],
          [5, 4],
          [0, 4],
        ],
      },
    ],
    openings: [
      {
        id: "o",
        room: "r",
        edge: 0,
        at: 2,
        kind,
        width: 1,
        height: 1.2,
        sill: kind === "door" ? null : 0.9,
      },
    ],
    points: [{ id: "p", kind: "socket", x: 4.5, y: 0.02, z: 0.4, note: "" }],
    items,
  });
  const codes = (p: Plan) => clashes(p).map((c) => c.code);

  it("finds a unit in front of a door, before a window and over a socket", () => {
    expect(codes(plan([item({})]))).toEqual(["door_blocked"]);
    expect(codes(plan([item({ y: 1.2 })]))).toEqual(["door_blocked"]);
    expect(codes(plan([item({})], "window"))).toEqual(["window_covered"]);
    expect(codes(plan([item({ x: 4.5 })]))).toEqual(["point_behind_item"]);
  });
  it("leaves alone what is clear", () => {
    expect(codes(plan([item({ y: 3 })]))).toEqual([]);
    expect(codes(plan([item({ h: 0.8 })], "window"))).toEqual([]);
    expect(codes(plan([item({ x: 4.5, z: 0.6 })]))).toEqual([]);
    expect(codes(plan([item({ kind: "curtain" })]))).toEqual([]);
  });
});
