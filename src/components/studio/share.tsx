import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { fs, useStudio, type FsVersion } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { useRun } from "./kit";

export type Link = {
  id: string;
  version_id: string;
  token: string;
  revoked_at: string | null;
  expires_at: string | null;
  created_at: string;
};
type Resp = {
  id: string;
  link_id: string;
  item_code: string;
  decision: string;
  comment: string | null;
  client_name: string | null;
  created_at: string;
};

export function useShareData(fsId: string) {
  return useQuery({
    queryKey: ["studio", "links", fsId],
    queryFn: async () => {
      const links = await fs
        .from("fs_share_links")
        .select("*")
        .eq("fs_project_id", fsId)
        .order("created_at", { ascending: false });
      if (links.error) throw links.error;
      const ids = ((links.data ?? []) as Link[]).map((l) => l.id);
      const resp = ids.length
        ? await fs
            .from("fs_client_responses")
            .select("*")
            .in("link_id", ids)
            .order("created_at", { ascending: false })
        : { data: [], error: null };
      if (resp.error) throw resp.error;
      return { links: (links.data ?? []) as Link[], responses: (resp.data ?? []) as Resp[] };
    },
    refetchInterval: 60_000,
  });
}

export function SharePanel({
  fsId,
  versions,
  canWrite,
}: {
  fsId: string;
  versions: FsVersion[];
  canWrite: boolean;
}) {
  const { s } = useStudio();
  const run = useRun([["studio", "links", fsId]]);
  const q = useShareData(fsId);
  const links = q.data?.links ?? [];
  const sharable = versions.filter((v) => v.status === "issued" || v.status === "approved");
  const urlOf = (l: Link) => `${window.location.origin}/proposal/${l.token}`;

  const copy = async (l: Link) => {
    try {
      await navigator.clipboard.writeText(urlOf(l));
      toast.success(s("linkCopied"));
    } catch {
      toast.error(s("failed"));
    }
  };

  return (
    <section className="card-surface no-print p-5">
      <h3 className="mb-1 text-sm font-semibold">{s("share")}</h3>
      <p className="mb-4 text-xs text-muted-foreground">{s("shareHint")}</p>
      {canWrite && sharable.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {sharable.map((v) => (
            <Button
              key={v.id}
              size="sm"
              variant="outline"
              onClick={() =>
                void run(() =>
                  fs.from("fs_share_links").insert({ fs_project_id: fsId, version_id: v.id }),
                )
              }
            >
              {s("createLink")} · R{v.revision}
            </Button>
          ))}
        </div>
      )}
      <ul className="grid gap-3">
        {links.map((l) => {
          const v = versions.find((x) => x.id === l.version_id);
          const resp = (q.data?.responses ?? []).filter((r) => r.link_id === l.id);
          return (
            <li key={l.id} className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  R{v?.revision ?? "?"} ·{" "}
                  <span className="numeric" dir="ltr">
                    {l.created_at.slice(0, 10)}
                  </span>
                  {l.revoked_at && (
                    <span className="ms-2 text-xs text-muted-foreground">{s("revoked")}</span>
                  )}
                </span>
                {!l.revoked_at && (
                  <span className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => void copy(l)}>
                      {s("copyLink")}
                    </Button>
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          void run(() =>
                            fs
                              .from("fs_share_links")
                              .update({ revoked_at: new Date().toISOString() })
                              .eq("id", l.id),
                          )
                        }
                      >
                        {s("revoke")}
                      </Button>
                    )}
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs font-medium">{s("responses")}</p>
              {resp.length === 0 ? (
                <p className="text-xs text-muted-foreground">{s("noResponses")}</p>
              ) : (
                <ul className="mt-1 grid gap-1 text-xs">
                  {resp.map((r) => (
                    <li key={r.id}>
                      <span className="numeric" dir="ltr">
                        {r.item_code === "__all__"
                          ? "ALL"
                          : r.item_code.startsWith("__tier__")
                            ? `${s("chosenTier")}: ${s(`tier_${r.item_code.slice(8)}`)}`
                            : r.item_code}
                      </span>{" "}
                      · {s(`dec_${r.decision}`)}
                      {r.client_name ? ` · ${r.client_name}` : ""}
                      {r.comment ? ` — ${r.comment}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
