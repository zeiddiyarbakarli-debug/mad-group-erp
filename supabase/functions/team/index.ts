import { runTicket } from "./team.js";

// Called by the database (me_kick) with a one-time pass, which replaces a login, so JWT checking is off for this function.
// It answers at once and works on afterwards. Settings and AI keys are this function's secrets: docs/engineering/agent-worker.md.
const env = Deno.env.toObject();
const setup = {
  url: env["SUPABASE_URL"]!,
  serviceKey:
    env["SUPABASE_SERVICE_ROLE_KEY"] ?? JSON.parse(env["SUPABASE_SECRET_KEYS"] ?? "{}").default,
  publicKey:
    env["SUPABASE_ANON_KEY"] ?? JSON.parse(env["SUPABASE_PUBLISHABLE_KEYS"] ?? "{}").default,
  env,
};
// How long the platform lets a worker live: 150 seconds on the free plan, 400 on a paid one.
const lifetime = Math.min(400, Math.max(60, Number(env["MAD_WORKER_SECONDS"]) || 150));

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const body = await req.json().catch(() => null);
  try {
    const worker = `edge:${crypto.randomUUID().slice(0, 8)}`;
    const job = await runTicket({ ...setup, worker }, body?.ticket, lifetime);
    if (!job) return new Response(null, { status: 403 });
    EdgeRuntime.waitUntil(
      job().catch((e: Error) => console.error("team", e instanceof Error ? e.message : e)),
    );
    return new Response(null, { status: 202 });
  } catch (e) {
    console.error("team", e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
});
