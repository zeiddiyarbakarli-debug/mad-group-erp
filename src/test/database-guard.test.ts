import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  databaseProblem,
  isPreviewBuild,
  PRODUCTION_REF,
  applyDevelopmentDatabase,
  previewWorker,
} from "../../scripts/dev/database-guard";

const live = `https://${PRODUCTION_REF}.supabase.co`;
const dev = "https://devproject.supabase.co";
const urls = (server: string, browser = server) => ({
  SUPABASE_URL: server,
  VITE_SUPABASE_URL: browser,
});
const serve = { command: "serve", mode: "development" } as const;
const build = { command: "build", mode: "production" } as const;
const preview = { WORKERS_CI: "1", WORKERS_CI_BRANCH: "claude/some-branch" };

describe("database guard", () => {
  it("stops local development on the live database, whichever setting points to it", () => {
    expect(databaseProblem(serve, urls(live))).toContain("LIVE");
    expect(databaseProblem(serve, urls(dev, live))).toContain("LIVE");
    expect(databaseProblem(serve, urls(live, dev))).toContain("LIVE");
    expect(databaseProblem({ command: "serve", mode: "production" }, urls(live))).toContain("LIVE");
    expect(databaseProblem({ command: "build", mode: "development" }, urls(live))).toContain(
      "LIVE",
    );
  });

  it("stops when no development database is configured", () => {
    expect(databaseProblem(serve, {})).toContain(".env.development");
    expect(databaseProblem(serve, urls("", ""))).toContain(".env.development");
  });

  it("allows development on another database, and production builds on the live one", () => {
    expect(databaseProblem(serve, urls(dev))).toBeNull();
    expect(databaseProblem(build, urls(live))).toBeNull();
    expect(
      databaseProblem(build, { ...urls(live), WORKERS_CI: "1", WORKERS_CI_BRANCH: "main" }),
    ).toBeNull();
  });

  it("treats every Cloudflare branch build except main as a preview", () => {
    expect(isPreviewBuild(preview)).toBe(true);
    expect(isPreviewBuild({ WORKERS_CI: "1" })).toBe(true);
    expect(isPreviewBuild({})).toBe(false);
    expect(databaseProblem(build, { ...urls(live), ...preview })).toContain("LIVE");
  });

  it("replaces live values in a preview build, even when Cloudflare sets them", () => {
    const file = join(mkdtempSync(join(tmpdir(), "guard-")), ".env.development");
    writeFileSync(file, `SUPABASE_URL="${dev}"\nVITE_SUPABASE_URL="${dev}"\n`);
    const env: Record<string, string | undefined> = { ...urls(live), ...preview };
    applyDevelopmentDatabase(env, file);
    expect(env["SUPABASE_URL"]).toBe(dev);
    expect(databaseProblem(build, env)).toBeNull();
    applyDevelopmentDatabase(env, `${file}.missing`);
    expect(databaseProblem(build, env)).toContain(".env.development");
  });

  it("gives the preview Worker the development address and no secrets", () => {
    const { vars } = previewWorker({ ...urls(dev), SUPABASE_SERVICE_ROLE_KEY: "secret" }).cloudflare
      .wrangler.previews;
    expect(vars["SUPABASE_URL"]).toBe(dev);
    expect(Object.keys(vars)).toEqual([
      "SUPABASE_PROJECT_ID",
      "SUPABASE_URL",
      "SUPABASE_PUBLISHABLE_KEY",
      "MAD_AGENT_MONTHLY_USD",
    ]);
  });
});
