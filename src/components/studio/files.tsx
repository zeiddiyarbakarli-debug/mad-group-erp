import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { useAuth } from "@/lib/auth";
import { fs, useStudio } from "@/lib/studio";
import { LoadingState } from "@/components/erp";
import { FilePreview, type PreviewFile } from "@/components/file-preview";
import { Chip } from "@/components/studio/engineer";
import { AreaIn, Empty, useRun } from "@/components/studio/kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Doc = {
  id: string;
  title: string | null;
  bucket: PreviewFile["bucket"];
  path: string;
  mime: string | null;
  kind: string | null;
  state: "queued" | "ready" | "needs_ocr" | "unsupported" | "failed";
  revision: number;
  unread_pages: number;
};
type Hit = Pick<Doc, "title" | "bucket" | "path" | "kind"> & {
  document_id: string;
  locator: string;
  content: string;
};
type Claim = {
  id: string;
  kind: string;
  value: string;
  unit: string | null;
  evidence: string;
  locator: string;
  status: "unverified" | "verified" | "rejected";
};
const TONE: Record<Doc["state"], string> = {
  queued: "text-muted-foreground",
  ready: "border-success/40 text-success",
  needs_ocr: "border-warning/60",
  unsupported: "text-muted-foreground",
  failed: "border-destructive/40 text-destructive",
};

/** Files read in the background: their state, a search inside them, and the values found. The database shows only files the reader may open. */
export function KnowledgeFiles() {
  const { s } = useStudio();
  const { role } = useAuth();
  const canManage = role === "super_admin" || role === "engineering_supervisor";
  const [term, setTerm] = useState("");
  const [file, setFile] = useState<PreviewFile | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const run = useRun([["knowledge"]]);
  const words = useDeferredValue(term.trim());
  const docs = useQuery({
    queryKey: ["knowledge", "documents"],
    // Reading goes on in the background, so the list follows while something waits.
    refetchInterval: (q) => (q.state.data?.some((d) => d.state === "queued") ? 15_000 : false),
    queryFn: async () => {
      const { data, error } = await fs
        .from("kn_documents")
        .select("id,title,bucket,path,mime,kind,state,revision,unread_pages")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Doc[];
    },
  });
  const hits = useQuery({
    queryKey: ["knowledge", "search", words],
    enabled: words.length > 1,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const { data, error } = await fs.rpc("kn_search", { _words: words });
      if (error) throw error;
      return (data ?? []) as Hit[];
    },
  });
  const show = (d: Pick<Doc, "bucket" | "path" | "title">) =>
    setFile({ bucket: d.bucket, path: d.path, name: d.title ?? d.path.split("/").pop()! });
  const searching = words.length > 1;
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{s("knHint")}</p>
      <Input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder={s("knSearch")}
        aria-label={s("knSearch")}
        className="max-w-md"
      />
      {(searching ? hits : docs).isLoading ? (
        <LoadingState />
      ) : (searching ? hits : docs).isError ? (
        <Empty text={s("failed")} />
      ) : searching ? (
        !hits.data?.length ? (
          <Empty text={s("knNone")} />
        ) : (
          hits.data.map((h) => (
            <article
              key={`${h.document_id}-${h.locator}-${h.content.slice(0, 40)}`}
              className="card-surface p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{h.title ?? s("knUntitled")}</h2>
                <Button variant="outline" size="sm" onClick={() => show(h)}>
                  {s("knOpen")}
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {s(`knK_${h.kind ?? "other"}`)} · <bdi>{h.locator}</bdi>
              </p>
              <p dir="auto" className="mt-2 line-clamp-6 whitespace-pre-wrap break-words text-sm">
                {h.content}
              </p>
            </article>
          ))
        )
      ) : !docs.data?.length ? (
        <Empty text={s("knEmpty")} />
      ) : (
        <ul className="card-surface divide-y">
          {docs.data.map((d) => (
            <li key={d.id} className="p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
                  onClick={() => show(d)}
                >
                  {d.title ?? s("knUntitled")}
                </button>
                <span className="text-xs text-muted-foreground">
                  {d.kind && s(`knK_${d.kind}`)}
                </span>
                <Chip className={TONE[d.state]}>{s(`kn_${d.state}`)}</Chip>
                <span className="ms-auto flex gap-2">
                  {d.state === "ready" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={open === d.id}
                      onClick={() => setOpen(open === d.id ? null : d.id)}
                    >
                      {s("knClaims")}
                    </Button>
                  )}
                  {canManage && d.state === "failed" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void run(() => fs.rpc("kn_retry", { _document: d.id }))}
                    >
                      {s("knRetry")}
                    </Button>
                  )}
                </span>
              </div>
              {d.unread_pages > 0 && d.state === "ready" && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {s("knUnread")}: <span dir="ltr">{d.unread_pages}</span>
                </p>
              )}
              {open === d.id && <Claims doc={d} canManage={canManage} />}
            </li>
          ))}
        </ul>
      )}
      <FilePreview file={file} onClose={() => setFile(null)} />
    </div>
  );
}

function Claims({ doc, canManage }: { doc: Doc; canManage: boolean }) {
  const { s } = useStudio();
  const [decide, setDecide] = useState<{ id: string; status: string; note: string } | null>(null);
  const key = ["knowledge", "claims", doc.id, doc.revision];
  const run = useRun([key]);
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await fs
        .from("kn_claims")
        .select("id,kind,value,unit,evidence,locator,status")
        .eq("document_id", doc.id)
        .eq("revision", doc.revision)
        .order("kind")
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Claim[];
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (!q.data?.length) return <Empty text={s(q.isError ? "failed" : "knNone")} />;
  return (
    <div className="mt-3 border-t pt-3">
      <p className="text-xs text-muted-foreground">{s("knClaimsHint")}</p>
      <ul className="mt-2 grid gap-3">
        {q.data.map((c) => (
          <li key={c.id}>
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {s(`knC_${c.kind}`)}:{" "}
                <strong dir="ltr">
                  {c.value} {c.unit}
                </strong>
              </span>
              <Chip
                className={
                  c.status === "verified"
                    ? "border-success/40 text-success"
                    : c.status === "rejected"
                      ? "border-destructive/40 text-destructive"
                      : "border-warning/60"
                }
              >
                {s(`knS_${c.status}`)}
              </Chip>
              {canManage && c.status === "unverified" && (
                <span className="ms-auto flex gap-2">
                  {(["verified", "rejected"] as const).map((status) => (
                    <Button
                      key={status}
                      variant="outline"
                      size="sm"
                      onClick={() => setDecide({ id: c.id, status, note: "" })}
                    >
                      {s(status === "verified" ? "knVerify" : "knReject")}
                    </Button>
                  ))}
                </span>
              )}
            </div>
            <p dir="auto" className="mt-1 break-words text-xs text-muted-foreground">
              <bdi>{c.locator}</bdi>: {c.evidence}
            </p>
          </li>
        ))}
      </ul>
      <Dialog open={!!decide} onOpenChange={(o) => !o && setDecide(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{s(decide?.status === "verified" ? "knVerify" : "knReject")}</DialogTitle>
          </DialogHeader>
          <AreaIn
            label={s("kbNote")}
            value={decide?.note}
            onChange={(note) => setDecide((d) => d && { ...d, note })}
          />
          <DialogFooter>
            <Button
              disabled={(decide?.note.trim().length ?? 0) < 3}
              onClick={() =>
                void run(() =>
                  fs.rpc("kn_decide", {
                    _claim: decide!.id,
                    _status: decide!.status,
                    _note: decide!.note.trim(),
                  }),
                ).then((ok) => ok && setDecide(null))
              }
            >
              {s(decide?.status === "verified" ? "knVerify" : "knReject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
