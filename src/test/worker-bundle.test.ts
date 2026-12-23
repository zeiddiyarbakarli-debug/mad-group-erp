import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps the Edge Function of the team equal to the code it is built from", () => {
  // Prints what to run when it is old.
  execFileSync("bash", ["scripts/team/build.sh", "--check"], { stdio: "pipe" });
});

it("gives the Edge Function the package versions the application is tested with", () => {
  const { imports } = JSON.parse(readFileSync("supabase/functions/team/deno.json", "utf8"));
  for (const [name, address] of Object.entries(imports)) {
    const { version } = JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8"));
    expect(address).toBe(`npm:${name}@${version}`);
  }
});
