/**
 * The team's worker on the company's own machine, for a local model or as a second worker.
 *
 *   SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… MAD_OLLAMA_URL=http://127.0.0.1:11434 … bun scripts/team/worker.ts
 *
 * It opens no port. Ctrl+C lets the steps under way finish; a second one ends it at once and the steps are taken over.
 * Refuses the live project unless MAD_WORKER_LIVE=yes. Guide: docs/engineering/agent-worker.md.
 */
import { hostname } from "node:os";
import { runForever } from "@/lib/agent/worker";
import { PRODUCTION_REF } from "../dev/database-guard";
import { rehearsal } from "./rehearsal";

const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is missing`);
  return v;
};
const url = need("SUPABASE_URL");
// MAD_REHEARSAL=<seconds per answer>: fixed answers instead of an AI, to try the machinery on a test database.
const practice = Number(process.env["MAD_REHEARSAL"]) || 0;
if (practice && url.includes(PRODUCTION_REF)) throw new Error("No rehearsals on the LIVE project.");
if (url.includes(PRODUCTION_REF) && process.env["MAD_WORKER_LIVE"] !== "yes")
  throw new Error("This is the LIVE project. Nothing was started.");
const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    if (stop.signal.aborted) process.exit(1);
    console.log("Finishing the steps under way");
    stop.abort();
  });
const hands = Math.min(3, Math.max(1, Number(process.env["MAD_WORKER_HANDS"]) || 1));
console.log(`Worker started for ${new URL(url).host}, steps at once: ${hands}`);
await runForever(
  {
    url,
    serviceKey: need("SUPABASE_SERVICE_ROLE_KEY"),
    publicKey: need("SUPABASE_PUBLISHABLE_KEY"),
    env: process.env,
    ...(practice && {
      gateway: rehearsal(practice, (who, turn) =>
        console.log(`${new Date().toISOString()} call ${who} ${turn}`),
      ),
    }),
    worker: `own:${hostname()}:${process.pid}`.slice(0, 70),
  },
  { hands, stop: stop.signal },
);
