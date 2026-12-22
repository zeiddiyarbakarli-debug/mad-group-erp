import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/** The live Supabase project. Public by design: it ships in the browser bundle. */
export const PRODUCTION_REF = "kgnqsonykmrisibnoifi";

type Env = Record<string, string | undefined>;

/** The Cloudflare build of any branch other than main. Its preview link is public. */
export function isPreviewBuild(env: Env): boolean {
  return Boolean(env["WORKERS_CI"]) && env["WORKERS_CI_BRANCH"] !== "main";
}

/** Preview builds run in production mode, so they must be given the development values explicitly. */
export function applyDevelopmentDatabase(env: Env, file = ".env.development"): void {
  const values = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  for (const name of ["PROJECT_ID", "URL", "PUBLISHABLE_KEY"]) {
    for (const key of [`SUPABASE_${name}`, `VITE_SUPABASE_${name}`]) env[key] = values[key] ?? "";
  }
}

/** The owner's limit for the agent's trial, approved on 2026-12-22. Live needs its own value in the hosting settings. */
export const TRIAL_MONTHLY_USD = "20";

/**
 * Settings of the Cloudflare preview Worker. Previews inherit nothing from the live Worker, and server code
 * reads the database address when it runs. Only public values: this file and the build log are public.
 */
export function previewWorker(env: Env) {
  const vars: Record<string, string> = Object.fromEntries(
    ["PROJECT_ID", "URL", "PUBLISHABLE_KEY"].map((name) => [
      `SUPABASE_${name}`,
      env[`SUPABASE_${name}`] ?? "",
    ]),
  );
  vars["MAD_AGENT_MONTHLY_USD"] = TRIAL_MONTHLY_USD;
  return { cloudflare: { deployConfig: true, wrangler: { previews: { vars } } } };
}

/** Why this run must stop, or null when its database is acceptable. Only a production build may use the live one. */
export function databaseProblem(
  run: { command: "serve" | "build"; mode: string },
  env: Env,
): string | null {
  if (run.command === "build" && run.mode === "production" && !isPreviewBuild(env)) return null;
  const urls = [env["SUPABASE_URL"], env["VITE_SUPABASE_URL"]];
  if (urls.some((url) => url?.includes(PRODUCTION_REF)))
    return "Stopped: this is not a production build, but it is set to use the LIVE database.";
  if (urls.some((url) => !url))
    return "Stopped: no development database is configured. Fill in .env.development.";
  return null;
}
