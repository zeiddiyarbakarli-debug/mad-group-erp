/**
 * The team's worker on the company's own machine, for a local model or as a second worker.
 *
 *   SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… MAD_OLLAMA_URL=http://127.0.0.1:11434 … bun scripts/team/worker.ts
 *
 * It opens no port. Ctrl+C lets the steps under way finish; a second one ends it at once and the steps are taken over.
 * Refuses the live project unless MAD_WORKER_LIVE=yes. Guide: docs/engineering/agent-worker.md.
 */
import { hostname } from "node:os";
import { runForever, serviceDb } from "@/lib/agent/worker";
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
// Free services that keep requests may see the invented flat only, so never together with the live project.
if (process.env["MAD_TEST_DATA"] && url.includes(PRODUCTION_REF))
  throw new Error("MAD_TEST_DATA is for test databases.");
const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    if (stop.signal.aborted) process.exit(1);
    console.log("Finishing the steps under way");
    stop.abort();
  });
const hands = Math.min(3, Math.max(1, Number(process.env["MAD_WORKER_HANDS"]) || 1));
console.log(`Worker started for ${new URL(url).host}, steps at once: ${hands}`);
const own = {
  url,
  serviceKey: need("SUPABASE_SERVICE_ROLE_KEY"),
  publicKey: need("SUPABASE_PUBLISHABLE_KEY"),
  // The invented price of a rehearsal needs a limit above zero. No engine has this name, so nothing is opened by it.
  env: practice ? { ...process.env, MAD_PAID_APPROVED: "rehearsal" } : process.env,
  worker: `own:${hostname()}:${process.pid}`.slice(0, 70),
};
/**
 * A worker that crashed here holds its step for two more minutes. With few hands, new work begun in that time can hide
 * the lost step behind a long call, so a new worker waits until the step is free and takes it over first.
 */
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as { code?: string }).code === "EPERM";
  }
};
const held = await serviceDb(own)
  .from("me_agent_steps")
  .select("worker")
  .eq("outcome", "working")
  .like("worker", `own:${hostname()}:%`);
if (held.error) console.error("team worker", held.error.message);
// A program that was just killed counts as alive for a moment.
if (held.data?.length) await Bun.sleep(3000);
const crashed = (held.data ?? []).some(({ worker }) => {
  const pid = Number(/:(\d+)\/\d+$/.exec(worker)?.[1]);
  return pid && (pid === process.pid || !isAlive(pid));
});
if (crashed) {
  console.log("An earlier worker was interrupted. Waiting two minutes to take over its step");
  for (let i = 0; i < 125 && !stop.signal.aborted; i++) await Bun.sleep(1000);
}
await runForever(
  {
    ...own,
    ...(practice && {
      gateway: rehearsal(practice, (who, turn) =>
        console.log(`${new Date().toISOString()} call ${who} ${turn}`),
      ),
    }),
  },
  { hands, stop: stop.signal },
);
