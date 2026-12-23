import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { agentSettings } from "@/lib/agent.functions";
import { useAuth } from "@/lib/auth";
import { fs, txt, useStudio } from "@/lib/studio";
import type { Text } from "@/lib/engineer/engine";
import { TOOLS } from "@/lib/engineer/registry";
import { HeaderAction, LoadingState } from "@/components/erp";
import { ModulePage, pageHead } from "@/components/module-kit";
import { Chip } from "@/components/studio/engineer";
import { KnowledgeFiles } from "@/components/studio/files";
import { AreaIn, Empty, Pick, TextIn, useRun } from "@/components/studio/kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/engineer")({
  head: pageHead("MAD ENGINEER"),
  component: EngineerPage,
});

const KINDS = [
  "mandatory_code",
  "standard",
  "guideline",
  "manufacturer",
  "internal",
  "lesson",
  "price_reference",
];
const DISCIPLINES = [
  "architecture",
  "civil",
  "finishing",
  "waterproofing",
  "plumbing",
  "electrical",
  "hvac",
  "lighting",
  "smart_home",
  "interior",
  "furniture",
  "bim_cad",
  "quality",
  "pricing",
];
type Reference = {
  id: string;
  code: string;
  version: number;
  title: string;
  kind: string;
  discipline: string;
  publisher: string;
  document_version: string | null;
  published_on: string | null;
  market: string;
  applicability: string | null;
  source_url: string | null;
  content: string;
  status: "unverified" | "verified" | "withdrawn";
  decision_note: string | null;
};
const COLUMNS =
  "id,code,version,title,kind,discipline,publisher,document_version,published_on,market,applicability,source_url,content,status,decision_note";

function EngineerPage() {
  const { s, language } = useStudio();
  return (
    <ModulePage
      roles={["super_admin", "accountant", "engineering_supervisor"]}
      resource="finishing_studio"
      title="MAD ENGINEER"
      description={s("mePage")}
    >
      <Tabs defaultValue="knowledge" dir={language === "ar" ? "rtl" : "ltr"}>
        <TabsList className="mb-4">
          <TabsTrigger value="knowledge">{s("meKnowledge")}</TabsTrigger>
          <TabsTrigger value="files">{s("knFiles")}</TabsTrigger>
          <TabsTrigger value="tools">{s("meTools")}</TabsTrigger>
        </TabsList>
        <TabsContent value="knowledge">
          <Knowledge />
        </TabsContent>
        <TabsContent value="files">
          <KnowledgeFiles />
        </TabsContent>
        <TabsContent value="tools">
          <Tools />
        </TabsContent>
      </Tabs>
    </ModulePage>
  );
}

function Knowledge() {
  const { s } = useStudio();
  const { role } = useAuth();
  const canWrite = role === "super_admin" || role === "engineering_supervisor";
  const [term, setTerm] = useState("");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [decide, setDecide] = useState<{ id: string; status: string; note: string } | null>(null);
  const run = useRun([["engineer", "references"]]);
  const q = useQuery({
    queryKey: ["engineer", "references", term.trim()],
    placeholderData: (previous) => previous,
    queryFn: async () => {
      let query = fs.from("me_references").select(COLUMNS);
      if (term.trim())
        query = query.textSearch("search", term.trim(), { type: "websearch", config: "simple" });
      const { data, error } = await query
        .order("code")
        .order("version", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Reference[];
    },
  });
  const set = (k: string) => (v: string) => setDraft((d) => d && { ...d, [k]: v });
  const required = ["code", "title", "publisher", "market", "content"];
  const valid =
    draft &&
    required.every((k) => draft[k]?.trim()) &&
    /^[A-Z0-9][A-Z0-9._-]{1,59}$/.test(draft["code"]!.trim()) &&
    draft["title"]!.trim().length >= 3 &&
    draft["content"]!.trim().length >= 10 &&
    (!draft["source_url"]?.trim() || /^https?:\/\//.test(draft["source_url"].trim()));
  const save = async () => {
    if (!draft || !valid) return;
    const code = draft["code"]!.trim();
    // The same code again is a new version; the earlier one stays.
    const { data, error } = await fs
      .from("me_references")
      .select("version")
      .eq("code", code)
      .order("version", { ascending: false })
      .limit(1);
    const version = error ? 1 : Number(data?.[0]?.["version"] ?? 0) + 1;
    const ok = await run(() =>
      fs.from("me_references").insert({
        code,
        version,
        title: draft["title"]!.trim(),
        kind: draft["kind"],
        discipline: draft["discipline"],
        publisher: draft["publisher"]!.trim(),
        document_version: txt(draft["document_version"]),
        published_on: txt(draft["published_on"]),
        market: draft["market"]!.trim(),
        applicability: txt(draft["applicability"]),
        source_url: txt(draft["source_url"]),
        content: draft["content"]!.trim(),
      }),
    );
    if (ok) setDraft(null);
  };
  const confirm = async () => {
    if (!decide) return;
    const ok = await run(() =>
      fs.rpc("me_decide_reference", {
        _id: decide.id,
        _status: decide.status,
        _note: decide.note,
      }),
    );
    if (ok) setDecide(null);
  };
  const list = q.data ?? [];
  return (
    <div className="grid gap-4">
      {canWrite && (
        <HeaderAction>
          <Button onClick={() => setDraft({ kind: "standard", discipline: "finishing" })}>
            <Plus className="size-4" /> {s("kbAdd")}
          </Button>
        </HeaderAction>
      )}
      <Input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder={s("kbSearch")}
        aria-label={s("kbSearch")}
        className="max-w-md"
      />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <Empty text={s("failed")} />
      ) : list.length === 0 ? (
        <Empty text={s("kbEmpty")} />
      ) : (
        list.map((r) => (
          <article key={r.id} className="card-surface p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{r.title}</h2>
              <Chip>{s(`kbK_${r.kind}`)}</Chip>
              <Chip
                className={
                  r.status === "verified"
                    ? "border-success/40 text-success"
                    : r.status === "withdrawn"
                      ? "border-destructive/40 text-destructive"
                      : "border-warning/60"
                }
              >
                {s(`kb_${r.status}`)}
              </Chip>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              <span dir="ltr">
                {r.code} v{r.version}
              </span>{" "}
              · {s(`kbD_${r.discipline}`)} · {r.publisher} · {r.market}
              {r.document_version && ` · ${r.document_version}`}
              {r.published_on && (
                <>
                  {" · "}
                  <span dir="ltr">{r.published_on}</span>
                </>
              )}
              {r.source_url && (
                <>
                  {" · "}
                  <a className="underline" href={r.source_url} target="_blank" rel="noreferrer">
                    {s("kbSource")}
                  </a>
                </>
              )}
            </p>
            <p className="mt-3 whitespace-pre-line text-sm">{r.content}</p>
            {r.applicability && (
              <p className="mt-2 text-xs text-muted-foreground">
                {s("kbApplies")}: {r.applicability}
              </p>
            )}
            {r.decision_note && (
              <p className="mt-2 text-xs text-muted-foreground">{r.decision_note}</p>
            )}
            {canWrite && r.status !== "withdrawn" && (
              <div className="mt-3 flex gap-2">
                {r.status === "unverified" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDecide({ id: r.id, status: "verified", note: "" })}
                  >
                    {s("kbVerify")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDecide({ id: r.id, status: "withdrawn", note: "" })}
                >
                  {s("kbWithdraw")}
                </Button>
              </div>
            )}
          </article>
        ))
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{s("kbAdd")}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextIn label={s("kbCode")} value={draft["code"]} onChange={set("code")} ltr />
              <TextIn label={s("kbTitle")} value={draft["title"]} onChange={set("title")} />
              <Pick
                label={s("kbKind")}
                value={draft["kind"]}
                onChange={set("kind")}
                options={KINDS.map((k) => ({ value: k, label: s(`kbK_${k}`) }))}
              />
              <Pick
                label={s("kbDiscipline")}
                value={draft["discipline"]}
                onChange={set("discipline")}
                options={DISCIPLINES.map((k) => ({ value: k, label: s(`kbD_${k}`) }))}
              />
              <TextIn
                label={s("kbPublisher")}
                value={draft["publisher"]}
                onChange={set("publisher")}
              />
              <TextIn label={s("kbMarket")} value={draft["market"]} onChange={set("market")} />
              <TextIn
                label={s("kbVersion")}
                value={draft["document_version"]}
                onChange={set("document_version")}
              />
              <TextIn
                label={s("kbDate")}
                type="date"
                value={draft["published_on"]}
                onChange={set("published_on")}
              />
              <TextIn
                label={s("kbUrl")}
                type="url"
                value={draft["source_url"]}
                onChange={set("source_url")}
                className="sm:col-span-2"
              />
              <AreaIn label={s("kbContent")} value={draft["content"]} onChange={set("content")} />
              <AreaIn
                label={s("kbApplies")}
                value={draft["applicability"]}
                onChange={set("applicability")}
              />
            </div>
          )}
          <DialogFooter>
            <Button disabled={!valid} onClick={() => void save()}>
              {s("kbAdd")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!decide} onOpenChange={(o) => !o && setDecide(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {s(decide?.status === "verified" ? "kbVerify" : "kbWithdraw")}
            </DialogTitle>
          </DialogHeader>
          <AreaIn
            label={s("kbNote")}
            value={decide?.note}
            onChange={(note) => setDecide((d) => d && { ...d, note })}
          />
          <DialogFooter>
            <Button disabled={(decide?.note.trim().length ?? 0) < 3} onClick={() => void confirm()}>
              {s(decide?.status === "verified" ? "kbVerify" : "kbWithdraw")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Which AI engines are set up, what each may receive, and the reason when one is off. */
function Engines() {
  const { s } = useStudio();
  const read = useServerFn(agentSettings);
  const q = useQuery({
    queryKey: ["studio-agent-settings"],
    queryFn: () => read(),
    staleTime: 300_000,
  });
  if (!q.data) return null;
  return (
    <section className="card-surface p-5 md:col-span-2">
      <h2 className="font-semibold">{s("enTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{s("enHint")}</p>
      <ul className="mt-3 divide-y">
        {q.data.engines.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div className="min-w-0">
              <strong dir="ltr">{e.id}</strong>{" "}
              <span className="text-muted-foreground">
                {e.model && <bdi>{e.model}</bdi>} {s(`enP_${e.place}`)}
              </span>
              <p className="mt-1 text-xs text-muted-foreground">
                {s(`enD_${e.data}`)}
                {" · "}
                {e.approved.length
                  ? e.approved.map((k) => s(`enK_${k}`)).join("، ")
                  : s("enNotApproved")}
              </p>
            </div>
            <Chip className={e.ready ? "border-success/40 text-success" : "text-muted-foreground"}>
              {s(e.why ? `enW_${e.why}` : "enReady")}
            </Chip>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tools() {
  const { s, language } = useStudio();
  const say = (t: Text) => t[language === "ar" ? 0 : 1];
  const health = useMemo(
    () =>
      Object.fromEntries(
        TOOLS.map((t) => {
          try {
            return [t.id, t.selfTest ? t.selfTest() : null];
          } catch {
            return [t.id, false];
          }
        }),
      ),
    [],
  );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Engines />
      {TOOLS.map((t) => (
        <article key={t.id} className="card-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{say(t.name)}</h2>
            <Chip
              className={
                t.status === "working"
                  ? "border-success/40 text-success"
                  : t.status === "partial"
                    ? "border-warning/60"
                    : "text-muted-foreground"
              }
            >
              {s(`tl_${t.status}`)}
            </Chip>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{say(t.purpose)}</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            {(
              [
                [
                  s("tlTest"),
                  health[t.id] == null ? s("tlNone") : s(health[t.id] ? "tlPass" : "tlFail"),
                ],
                [s("meVersion"), t.version],
                [s("tlDeps"), t.dependencies],
                [s("tlLicense"), t.license],
                [s("tlAccess"), t.permissions],
                [s("tlKeys"), t.credentials],
                [s("tlCost"), t.cost],
                [s("tlFallback"), say(t.fallback)],
                [s("tlDoc"), t.documentation],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="break-words">
                  <bdi>{v}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
    </div>
  );
}
