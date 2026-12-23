import { createClient } from "@supabase/supabase-js";
import {
  candidates,
  engines,
  isInvented,
  paidApproved,
  routes,
  type Gateway,
} from "./gateway.server";
import { agentStep, type Limits, type RunStatus } from "./step.server";
import type { DataClass } from "./engines/types";
import type { Db } from "./tools";

/**
 * The part of the team that works without a page. The same code runs in two places:
 * - as the Supabase Edge Function `team`, called by the database with a one-time pass (runTicket);
 * - as a program on the company's own machine, which asks for work itself (runForever). Only there can a local
 *   model be reached, because nothing outside may call that machine.
 */
type Env = Record<string, string | undefined>;
export type Setup = {
  url: string;
  /** Belongs to the worker alone. It hands out steps and counts money; tools never use it for project data. */
  serviceKey: string;
  publicKey: string;
  env: Env;
  worker: string;
  /** Replaced in rehearsals and tests. */
  gateway?: Gateway;
};
const plain = { auth: { persistSession: false, autoRefreshToken: false } };
export const serviceDb = (o: Setup) => createClient(o.url, o.serviceKey, plain) as Db;

const usd = (v: string | undefined) => {
  const n = Number(v);
  return v?.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
};
/**
 * Settings of the worker can only lower the limits kept in the database. Without an approved paid model they are zero:
 * then the database itself refuses to set money aside, whatever an engine claims to cost.
 */
export const lower = (env: Env): Limits => {
  if (!paidApproved(env).length) return { month: 0, day: 0, project: 0, run: 0 };
  return Object.fromEntries(
    Object.entries({
      month: usd(env["MAD_AGENT_MONTHLY_USD"]),
      day: usd(env["MAD_AGENT_DAILY_USD"]),
      project: usd(env["MAD_AGENT_PROJECT_USD"]),
      run: usd(env["MAD_AGENT_RUN_USD"]),
    }).filter(([, v]) => v !== undefined),
  );
};
const dataClass = (env: Env) => (isInvented(env) ? "public" : "confidential");

/** Real sessions of the people the runs work for, so the access rules of the database hold for every tool. */
function people(o: Setup, service: Db) {
  const open = new Map<string, { db: Promise<Db>; at: number }>();
  const signIn = async (user: string) => {
    const { data: found } = await service.auth.admin.getUserById(user);
    const email = found.user?.email;
    if (!email) throw new Error("ACCOUNT_NOT_FOUND");
    // Creates a pass without sending an email. The person's password and other sessions stay as they are.
    // A person has one open pass, so another worker signing in at the same moment can take it away: try again.
    for (let i = 0; ; i++) {
      const { data: link } = await service.auth.admin.generateLink({ type: "magiclink", email });
      const db = createClient(o.url, o.publicKey, plain) as Db;
      const token_hash = link.properties?.hashed_token;
      if (token_hash) {
        const { data } = await db.auth.verifyOtp({ type: "magiclink", token_hash });
        if (data.user?.id === user) return db;
      }
      if (i === 4) throw new Error("ACCOUNT_REFUSED");
      await new Promise((done) => setTimeout(done, 200 + Math.random() * 1500));
    }
  };
  return {
    actAs: (user: string) => {
      const has = open.get(user);
      // A pass lasts an hour.
      if (has && Date.now() - has.at < 45 * 60_000) return has.db;
      const db = signIn(user);
      open.set(user, { db, at: Date.now() });
      db.catch(() => open.delete(user));
      return db;
    },
    close: async () => {
      for (const x of open.values())
        await x.db.then((db) => db.auth.signOut({ scope: "local" })).catch(() => {});
      open.clear();
    },
  };
}

/** Which engines are set up. Names and reasons only: no key, address or price is stored. */
export function describe(env: Env, own?: Gateway) {
  const { ready, states } = engines(env);
  const g = own ?? { engines: ready, routes: routes(env) };
  const can = (kind: "reasoning" | "vision") =>
    candidates(g, { kind, data: dataClass(env), vision: kind === "vision", pdf: false }).length > 0;
  return {
    ready: can("reasoning"),
    sees: can("vision"),
    engines: states,
    /** Companies that receive drawings and text, for the notice beside the upload. */
    receivers: g.engines
      .filter((e) => e.place === "external" && e.data === "confidential")
      .map((e) => e.id),
  };
}

async function prepare(o: Setup, service: Db, timeoutSeconds?: number) {
  const { data, error } = await service.from("me_limits").select("month_usd").single();
  if (error) throw new Error("DATABASE_ERROR");
  const asked = Number(o.env["MAD_AI_TIMEOUT_SECONDS"]) || 300;
  const env: Env = {
    ...o.env,
    MAD_AGENT_MONTHLY_USD: o.env["MAD_AGENT_MONTHLY_USD"] ?? String(data["month_usd"]),
    MAD_AI_TIMEOUT_SECONDS: String(Math.min(asked, timeoutSeconds ?? asked)),
  };
  const state = describe(env, o.gateway);
  const told = await service.rpc("me_worker_report", { _state: { ...state, worker: o.worker } });
  if (told.error) throw new Error(told.error.message);
  const gateway = o.gateway ?? { engines: engines(env).ready, routes: routes(env) };
  return {
    ready: state.ready,
    gateway,
    limits: lower(o.env),
    data: dataClass(o.env) as DataClass,
    maxCalls: Number(o.env["MAD_RUN_CALLS"]) || 200,
  };
}

/** Does steps of one run until nothing is ready, the run ends or `more` says no. */
async function work(step: () => Promise<RunStatus>, more: () => boolean) {
  do {
    try {
      const status = await step();
      if (status !== "running") return status;
    } catch (e) {
      const why = e instanceof Error ? e.message : "";
      if (why.includes("BUSY")) return "busy";
      // The lease ends by itself and another worker takes over.
      console.error("team worker", why);
      return "error";
    }
  } while (more());
  return "running";
}

/** One call by the database. Null when the pass is not valid: then nothing at all is done. */
export async function runTicket(o: Setup, ticket: unknown, lifetimeSeconds: number) {
  if (typeof ticket !== "string" || !/^[0-9a-f-]{36}$/.test(ticket)) return null;
  const began = Date.now();
  const service = serviceDb(o);
  const { data: pass, error } = await service.rpc("me_take", { _ticket: ticket });
  if (error) throw new Error("DATABASE_ERROR");
  if (!pass) return null;
  return async () => {
    const run = (pass as { run: string | null }).run;
    // A model call has to end, and be recorded, before the platform ends this worker.
    const { ready, ...rest } = await prepare(o, service, lifetimeSeconds - 25);
    if (!run || !ready) return "hello";
    const users = people(o, service);
    try {
      const status = await work(
        () => agentStep({ service, actAs: users.actAs, worker: o.worker, ...rest }, run),
        () => Date.now() - began < 10_000,
      );
      // The next step gets a fresh worker with its full time.
      if (status !== "error") await service.rpc("me_kick");
      return status;
    } finally {
      await users.close();
    }
  };
}

/** Asks for work until told to stop. `hands` is how many steps may run at once on this machine. */
export async function runForever(
  o: Setup,
  { hands, stop, idleMs = 5000 }: { hands: number; stop: AbortSignal; idleMs?: number },
) {
  const service = serviceDb(o);
  const users = people(o, service);
  const wait = () => new Promise((done) => setTimeout(done, idleMs));
  const hand = async (n: number) => {
    let told = 0;
    let now: Awaited<ReturnType<typeof prepare>> | null = null;
    while (!stop.aborted) {
      try {
        if (!now || Date.now() - told > 5 * 60_000) {
          now = await prepare(o, service);
          told = Date.now();
        }
        const { ready, ...rest } = now;
        const { data, error } = await service.rpc("me_waiting");
        if (error) throw new Error(error.message);
        const open = ((data ?? []) as { run: string; n: number }[]).filter((x) => x.n > 0);
        // Interrupted work before new work: a long new step would hide it.
        const { data: begun } = await service
          .from("me_agent_steps")
          .select("run_id")
          .eq("outcome", "working");
        const rank = (r: string) => ((begun ?? []).some((s) => s["run_id"] === r) ? 0 : 1);
        open.sort((a, b) => rank(a.run) - rank(b.run));
        const next = open[n % (open.length || 1)];
        if (ready && next) {
          const w = { service, actAs: users.actAs, worker: `${o.worker}/${n + 1}`, ...rest };
          const status = await work(
            () => agentStep(w, next.run),
            () => !stop.aborted,
          );
          if (status !== "busy" && status !== "error") continue;
        }
      } catch (e) {
        console.error("team worker", e instanceof Error ? e.message : e);
      }
      if (!stop.aborted) await wait();
    }
  };
  await Promise.all(Array.from({ length: hands }, (_, n) => hand(n)));
  await users.close();
}
