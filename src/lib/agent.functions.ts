import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** The agent stays off until the owner has set both a key and a monthly limit in the hosting settings. */
function settings() {
  const month = Number(process.env["MAD_AGENT_MONTHLY_USD"]);
  const run = Number(process.env["MAD_AGENT_RUN_USD"]) || 5;
  const hasLimit = Number.isFinite(month) && month > 0;
  return {
    ready: Boolean(process.env["ANTHROPIC_API_KEY"]) && hasLimit,
    monthUsd: hasLimit ? month : 0,
    runUsd: Math.min(run, hasLimit ? month : run),
  };
}

export const agentSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(() => Promise.resolve(settings()));

/** One step of a run. The database checks the user's role before the model is called. */
export const agentAdvance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ run: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const limits = settings();
    if (!limits.ready) throw new Error("AGENT_NOT_READY");
    const [{ agentStep }, { callClaude }] = await Promise.all([
      import("./agent/step.server"),
      import("./agent/model.server"),
    ]);
    return { status: await agentStep(context.supabase as never, callClaude, data.run, limits) };
  });
