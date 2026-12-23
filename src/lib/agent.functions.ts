import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Limits } from "./agent/step.server";

const usd = (name: string) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : null;
};
/** Without a monthly limit nothing that costs money may run; a local engine still can. */
function limits(): Limits {
  const month = usd("MAD_AGENT_MONTHLY_USD") ?? 0;
  const upTo = (name: string, otherwise: number) => Math.min(usd(name) ?? otherwise, month);
  return {
    month,
    day: upTo("MAD_AGENT_DAILY_USD", month),
    project: upTo("MAD_AGENT_PROJECT_USD", month),
    run: upTo("MAD_AGENT_RUN_USD", 5),
  };
}

/** Which engines are set up. Names and reasons only: no key, address or price leaves the server. */
export const agentSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { candidates, engines, routes } = await import("./agent/gateway.server");
    const { ready, states } = engines(process.env);
    const g = { engines: ready, routes: routes(process.env) };
    const can = (kind: "reasoning" | "vision") =>
      candidates(g, { kind, data: "confidential", vision: kind === "vision", pdf: false });
    return {
      ready: can("reasoning").length > 0,
      sees: can("vision").length > 0,
      monthUsd: limits().month,
      engines: states,
      /** Companies that receive drawings and text, for the notice beside the upload. */
      receivers: ready
        .filter((e) => e.place === "external" && e.data === "confidential")
        .map((e) => e.id),
    };
  });

/** One step of a run. The database checks the user's role before the model is called. */
export const agentAdvance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ run: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const [{ agentStep }, { engines, routes }] = await Promise.all([
      import("./agent/step.server"),
      import("./agent/gateway.server"),
    ]);
    const { ready } = engines(process.env);
    if (!ready.length) throw new Error("AGENT_NOT_READY");
    return {
      status: await agentStep(
        context.supabase as never,
        { engines: ready, routes: routes(process.env) },
        data.run,
        limits(),
      ),
    };
  });
