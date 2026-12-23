import { parseFile } from "./parse.ts";

export type Ports = {
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  download: (bucket: string, path: string) => Promise<Uint8Array>;
};
type Job = { job: string; attempt: number; bucket: string; path: string; bytes: number | null };
const MAX_BYTES = 26_214_400;

/** Reads one waiting file. A call without a valid one-time pass from the database does nothing. */
export async function work(ticket: unknown, { rpc, download }: Ports) {
  if (typeof ticket !== "string" || !/^[0-9a-f-]{36}$/.test(ticket)) return "refused";
  if ((await rpc("kn_take", { _ticket: ticket })) !== true) return "refused";
  const j = (await rpc("kn_claim", {})) as Job | null;
  if (!j) return "nothing";
  const id = { _job: j.job, _attempt: j.attempt };
  try {
    if ((j.bytes ?? 0) > MAX_BYTES) throw new Error("FILE_TOO_LARGE");
    const bytes = await download(j.bucket, j.path);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice().buffer));
    const sha256 = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
    const saved = await rpc("kn_done", { ...id, _result: { ...(await parseFile(bytes)), sha256 } });
    return saved ? "done" : "superseded";
  } catch (x) {
    // The reason only: a message may repeat text of a private file.
    const e = x instanceof Error ? x : new Error("UNKNOWN");
    const reason = /^[A-Z_0-9]+$/.test(e.message) ? e.message : `READ_${e.name}`;
    return `failed: ${await rpc("kn_fail", { ...id, _error: reason })}`;
  }
}
