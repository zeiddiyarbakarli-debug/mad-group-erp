import { work } from "./work.ts";

// Called by the database scheduler only (kn_kick). Its one-time pass replaces a login, so JWT checking is off for this function.
const url = Deno.env.get("SUPABASE_URL")!;
const key =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const auth = { apikey: key, authorization: `Bearer ${key}` };

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const body = await req.json().catch(() => null);
  try {
    const result = await work(body?.ticket, {
      rpc: async (name, args) => {
        const r = await fetch(`${url}/rest/v1/rpc/${name}`, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify(args),
        });
        if (!r.ok) throw new Error(`RPC_${r.status}`);
        return r.json();
      },
      download: async (bucket, path) => {
        const where = path.split("/").map(encodeURIComponent).join("/");
        const r = await fetch(`${url}/storage/v1/object/${bucket}/${where}`, { headers: auth });
        if (!r.ok) throw new Error(`DOWNLOAD_${r.status}`);
        return new Uint8Array(await r.arrayBuffer());
      },
    });
    return Response.json({ result }, { status: result === "refused" ? 403 : 200 });
  } catch (x) {
    console.error("knowledge", x instanceof Error ? x.message : x);
    return Response.json({ result: "error" }, { status: 500 });
  }
});
