import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MAX_BYTES = 2_000_000;

/** Hostnames that must never be fetched from the server: loopback, private ranges, link-local, bare IPs. */
function blockedHost(host: string) {
  const h = host.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".internal") ||
    h.endsWith(".local")
  )
    return true;
  if (!h.includes(".")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || h.startsWith("[")) return true;
  return false;
}

/**
 * Fetches a product feed (CSV or JSON) that a supplier published at a public https address.
 * Only design staff may call it; the text goes through the same validation as a CSV upload
 * (category, price source and date) on the client. No keys, no redirects, size and time capped.
 */
export const fetchCatalogFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ url: z.string().trim().url().max(600) }).parse(data))
  .handler(async ({ data, context }) => {
    const allowed = await Promise.all(
      ["super_admin", "engineering_supervisor"].map((r) =>
        context.supabase.rpc("has_role", { _user_id: context.userId, _role: r as never }),
      ),
    );
    if (!allowed.some((x) => x.data === true)) throw new Error("NOT_ALLOWED");
    const u = new URL(data.url);
    if (u.protocol !== "https:" || u.username || u.password || blockedHost(u.hostname))
      throw new Error("Only a public https address is allowed");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10_000);
    try {
      const res = await fetch(u.toString(), {
        redirect: "manual",
        signal: ctl.signal,
        headers: { accept: "text/csv, application/json, text/plain" },
      });
      if (!res.ok) throw new Error(`The address answered ${res.status}`);
      const type = res.headers.get("content-type") ?? "";
      if (!/(csv|json|text\/plain)/i.test(type)) throw new Error("The file must be CSV or JSON");
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) throw new Error("The file is larger than 2 MB");
      return { text: new TextDecoder("utf-8").decode(buf), host: u.hostname };
    } finally {
      clearTimeout(timer);
    }
  });
